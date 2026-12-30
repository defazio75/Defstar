// Outbound availability-only calendar capabilities. A distinct unguessable
// token for each listing is necessary because Airbnb cannot sign into /admin.
import {createHmac,createHash,timingSafeEqual} from 'node:crypto';
import {properties} from './rates.mjs';
import {propertyToday} from '../data/booking-dates.mjs';
import {nextDay} from '../data/stay-dates.mjs';
const origin='https://defstar-booking-api.onrender.com';
const slugOK=slug=>Object.hasOwn(properties,slug);
function secret(env){const value=env.DEFSTAR_ICAL_EXPORT_SECRET;return typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)?value:null;}
function tokenFor(key,slug){return createHmac('sha256',Buffer.from(key,'hex')).update('defstar-calendar-export-v1:'+slug).digest('hex');}
export function calendarExportLinks(env=process.env){
  const key=secret(env);
  return key?Object.fromEntries(Object.keys(properties).map(slug=>[slug,`${origin}/v1/ical/${slug}/${tokenFor(key,slug)}.ics`])):{};
}
export function verifyCalendarPath(path,env=process.env){
  const key=secret(env),match=/^\/v1\/ical\/([a-z-]+)\/([a-f0-9]{64})\.ics$/.exec(path);
  if(!key||!match||!slugOK(match[1]))return null;
  const expected=tokenFor(key,match[1]);
  return timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(match[2],'hex'))?match[1]:null;
}
const stamp=value=>new Date(value).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
function calendarBody(slug,rows){
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//DefStar Management//Availability Calendar//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
  for(const event of rows){
    if(!nextDay(event.start)||!nextDay(event.end)||event.end<=event.start)throw Error('Invalid calendar date');
    // Stable opaque UID, independent of guest data and secret rotation.
    const uid=createHash('sha256').update('defstar-ical-v1:'+slug+':'+event.event_key).digest('hex').slice(0,32)+'@defstarmanagement.com';
    lines.push('BEGIN:VEVENT','UID:'+uid,'DTSTAMP:'+stamp(event.changed_at),'DTSTART;VALUE=DATE:'+event.start.replaceAll('-',''),'DTEND;VALUE=DATE:'+event.end.replaceAll('-',''),'SUMMARY:Unavailable','TRANSP:OPAQUE','STATUS:CONFIRMED','END:VEVENT');
  }
  return lines.concat('END:VCALENDAR','').join('\r\n');
}
export async function exportCalendar(pool,slug,today=propertyToday()){
  if(!pool||!slugOK(slug)||!nextDay(today))throw Error('Calendar unavailable');
  // Do not re-export Airbnb/OTA reservations, provider echoes, expired or
  // unpaid checkout holds. Local maintenance blocks are outbound availability.
  // No guest fields, financial data, raw IDs or upstream links enter the feed.
  const {rows}=await pool.query(`
    SELECT 'stay:'||id::text AS event_key,check_in::text AS start,check_out::text AS end,updated_at AS changed_at
    FROM defstar.reservations
    WHERE property_slug=$1 AND source IN ('direct','phone','manual','owner')
      AND state IN ('confirmed','checked_in','checked_out') AND check_out>$2::date
    UNION ALL
    SELECT 'block:'||id::text AS event_key,start_date::text AS start,end_date::text AS end,last_seen_at AS changed_at
    FROM defstar.external_calendar_blocks
    WHERE property_slug=$1 AND source='maintenance' AND end_date>$2::date
    ORDER BY start,event_key`,[slug,today]);
  return calendarBody(slug,rows);
}
