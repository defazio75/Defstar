// Private shared-password dashboard. Never expose credentials, guest records or
// private inbound feed URLs or outbound capabilities in static files or unauthenticated responses.
import {createHash,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {properties} from './rates.mjs';
import {propertyToday} from '../data/booking-dates.mjs';
import {nextDay,nightsBetween} from '../data/stay-dates.mjs';
import {localAvailability,expireHolds} from './db/inventory.mjs';
import {calendarExportLinks} from './calendar-export.mjs';
import {reservationAdmin} from './admin-reservations.mjs';
import {cleanersAdmin} from './admin-cleaners.mjs';
import {emailTemplatesAdmin} from './admin-email-templates.mjs';
import {propertyDetailsAdmin} from './property-settings.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
const matches=(a,b)=>timingSafeEqual(Buffer.from(hash(a),'hex'),Buffer.from(hash(b),'hex'));
const sessionLength=4*60*60*1000;
const overlap=(range,start,end)=>range.start<end&&range.end>start;
const validDate=d=>typeof d==='string'&&Boolean(nextDay(d));
const validRange=(start,end,max)=>validDate(start)&&validDate(end)&&nightsBetween(start,end)>0&&nightsBetween(start,end)<=max;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const error=(status,message)=>Object.assign(Error(message),{status});
async function readBody(req){
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>8192)throw error(413,'Request too large.');chunks.push(chunk);}
  try{const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data;}
  catch{throw error(400,'Invalid request.');}
}
const activeHoldSQL="(r.state='held' AND (r.hold_expires_at>clock_timestamp() OR EXISTS (SELECT 1 FROM defstar.stripe_checkouts s WHERE s.reservation_id=r.id)))";
const reservationSelectSQL=`
SELECT r.reference,r.property_slug,r.source,r.state,r.check_in::text,r.check_out::text,r.guests,r.bringing_pets,
 g.full_name AS guest_name,g.email AS guest_email,g.phone AS guest_phone,r.internal_notes,r.updated_at::text AS version,
 r.lodging_cents,r.cleaning_cents,r.pet_fee_cents,r.discount_cents,r.tax_cents,r.total_due_cents,r.security_required_cents,
 coalesce(pay.paid,0)::int AS paid_cents,coalesce(pay.refunded,0)::int AS refunded_cents,
 security.status AS security_status,
 (SELECT status FROM defstar.email_outbox o WHERE o.reservation_id=r.id AND o.notification_type='guest_confirmation' ORDER BY o.created_at DESC LIMIT 1) AS email_status,
 ${activeHoldSQL} AS active_hold
 FROM defstar.reservations r LEFT JOIN defstar.guests g ON r.guest_id=g.id
 LEFT JOIN LATERAL (SELECT sum(amount_cents) FILTER(WHERE kind='full_payment' AND status='succeeded') AS paid,
 sum(amount_cents) FILTER(WHERE kind='refund' AND status='succeeded') AS refunded FROM defstar.payments WHERE reservation_id=r.id) pay ON true
 LEFT JOIN LATERAL (SELECT status FROM defstar.security_authorizations WHERE reservation_id=r.id ORDER BY created_at DESC,id DESC LIMIT 1) security ON true
`;
const reservationsSQL=reservationSelectSQL+` WHERE r.check_in<$2::date AND r.check_out>=$1::date AND r.state<>'draft'
 ORDER BY r.check_in,r.reference LIMIT 501`;
export function createAdminRoutes({pool,load,env=process.env,now=()=>Date.now()}){
  const password=env.DEFSTAR_ADMIN_PASSWORD||'';
  // The shared password is configured privately in Render. Use at least
  // ten characters; the login rate limit still applies.
  if(typeof password!=='string'||password.length<10||password.length>128){
    console.warn('DefStar admin dashboard disabled: configure a password of 10–128 characters.');
    return null;
  }
  const sessions=new Map();
  const amendments=reservationAdmin({pool,load,now});
  const cleaners=cleanersAdmin({pool,load,now});
  const emailTemplates=emailTemplatesAdmin({pool});
  const propertyDetails=propertyDetailsAdmin({pool,env,now});
  let loginWindow=0,failures=0;
  function clean(){for(const [key,s] of sessions)if(s.expiry<=now())sessions.delete(key);}
  function requireSession(req){
    clean();const auth=req.headers.authorization||'';
    if(!/^Bearer [a-f0-9]{64}$/.test(auth))throw error(401,'Please sign in.');
    const key=hash(auth.slice(7)),session=sessions.get(key);
    if(!session)throw error(401,'Session expired. Please sign in again.');
    if(now()-session.window>=60000){session.window=now();session.calls=0;}
    if(++session.calls>90)throw error(429,'Too many requests. Please wait a minute.');
    return key;
  }
  async function getDashboard(url){
    const start=url.searchParams.get('start'),end=url.searchParams.get('end');
    if(!validRange(start,end,366))throw error(400,'Select a valid date range.');
    const {rows}=await pool.query(reservationsSQL,[start,end]);
    const reservations=rows.slice(0,500).map(r=>({...r,active_hold:Boolean(r.active_hold)}));
    const {rows:blockRows}=await pool.query(`SELECT id,property_slug,source,start_date::text AS start,end_date::text AS end,
      (source='maintenance' AND fingerprint LIKE 'dashboard:%') AS manageable
      FROM defstar.external_calendar_blocks WHERE source<>'airbnb' AND start_date<$2::date AND end_date>$1::date ORDER BY start_date`,[start,end]);
    const result=await Promise.all(Object.entries(properties).map(async([slug,property])=>{
      const upstream=await load(property);
      return {slug,capacity:property.capacity,feedVerified:Boolean(upstream),
        syncedAt:upstream?new Date(upstream.time).toISOString():null,
        externalRanges:upstream?.ranges.filter(r=>overlap(r,start,end)).map(r=>({start:r.start,end:r.end}))||[],
        localBlocks:blockRows.filter(b=>b.property_slug===slug)};
    }));
    // iCal records are date-only, deliberately not represented as paid reservations.
    return {today:propertyToday(new Date(now())),start,end,reservations,properties:result,calendarExportLinks:calendarExportLinks(env),truncated:rows.length>500};
  }
  // Independent of the calendar month; never fetch upstream calendars to list
  // persisted bookings. POST keeps guest-search terms out of request URLs.
  async function listReservations(input){
    const {direction='upcoming',property='all',status='all',query='',page=1}=input;
    if(!['upcoming','previous'].includes(direction)||!(property==='all'||Object.hasOwn(properties,property))||!['all','active','held','cancelled','expired'].includes(status)||typeof query!=='string'||query.length>120||!Number.isInteger(page)||page<1||page>10000)throw error(400,'Invalid reservation filters.');
    const today=propertyToday(new Date(now()));
    const upcoming=direction==='upcoming';
    const dateFilter=upcoming?"r.check_out >= $1::date AND r.state <> 'checked_out'":"(r.check_out < $1::date OR r.state = 'checked_out')";
    const sort=upcoming?'ASC':'DESC';
    const {rows}=await pool.query(reservationSelectSQL+` WHERE r.state<>'draft' AND ${dateFilter}
      AND ($2::text='all' OR r.property_slug=$2)
      AND ($3::text='all' OR ($3='active' AND r.state IN ('confirmed','checked_in','checked_out')) OR ($3='held' AND ${activeHoldSQL}) OR ($3 IN ('cancelled','expired') AND r.state=$3))
      AND ($4::text='' OR strpos(lower(concat_ws(' ',g.full_name,r.reference,r.property_slug,r.source,
        CASE WHEN r.property_slug='nickel-plate-beach-cottage' THEN 'Front house' ELSE 'Back house' END)),lower($4))>0)
      ORDER BY r.check_in ${sort},r.reference ${sort} LIMIT 51 OFFSET $5`,[today,property,status,query.trim(),(page-1)*50]);
    return {reservations:rows.slice(0,50).map(r=>({...r,active_hold:Boolean(r.active_hold)})),page,hasMore:rows.length>50,today};
  }
  async function blockDates(input){
    const {slug,start,end}=input;
    if(!Object.hasOwn(properties,slug)||!validRange(start,end,184)||start<propertyToday(new Date(now())))throw error(400,'Choose valid future blocked dates, up to 184 nights.');
    // Do not trust stale availability; serialize with the checkout engine.
    const feed=await load(properties[slug],{fresh:true});
    if(!feed||!Array.isArray(feed.ranges))throw error(409,'Airbnb availability could not be verified. No dates were changed.');
    if(feed.ranges.some(r=>overlap(r,start,end)))throw error(409,'These dates overlap an Airbnb calendar block.');
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      const {rows:[p]}=await client.query('SELECT active FROM defstar.properties WHERE slug=$1 FOR UPDATE',[slug]);
      const {rows:[clock]}=await client.query('SELECT clock_timestamp() AS now');
      const age=new Date(clock.now).getTime()-feed.time;
      if(!p?.active||!Number.isFinite(age)||age>30000||age< -5000)throw error(409,'Availability could not be verified. Try again.');
      await expireHolds(client,slug);
      const local=await localAvailability(client,slug,start,end);
      if(local.some(r=>overlap(r,start,end)))throw error(409,'These dates overlap a reservation or existing block.');
      const {rows:[block]}=await client.query(`INSERT INTO defstar.external_calendar_blocks(property_slug,source,fingerprint,start_date,end_date)
        VALUES($1,'maintenance',$2,$3,$4) RETURNING id`,[slug,'dashboard:'+randomUUID(),start,end]);
      await client.query(`INSERT INTO defstar.admin_calendar_events(block_id,property_slug,action,start_date,end_date) VALUES($1,$2,'blocked',$3,$4)`,[block.id,slug,start,end]);
      await client.query('COMMIT');return {ok:true,id:block.id};
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
  }
  async function releaseBlock(input){
    if(typeof input.id!=='string'||!uuid.test(input.id))throw error(400,'Invalid block.');
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      const {rows:[original]}=await client.query(`SELECT property_slug FROM defstar.external_calendar_blocks WHERE id=$1 AND source='maintenance' AND fingerprint LIKE 'dashboard:%'`,[input.id]);
      if(!original)throw error(404,'No matching dashboard block.');
      await client.query('SELECT slug FROM defstar.properties WHERE slug=$1 FOR UPDATE',[original.property_slug]);
      const {rows:[block]}=await client.query(`DELETE FROM defstar.external_calendar_blocks WHERE id=$1 AND source='maintenance' AND fingerprint LIKE 'dashboard:%'
        RETURNING id,property_slug,start_date::text AS start,end_date::text AS end`,[input.id]);
      if(!block)throw error(404,'No matching dashboard block.');
      await client.query(`INSERT INTO defstar.admin_calendar_events(block_id,property_slug,action,start_date,end_date) VALUES($1,$2,'released',$3,$4)`,[block.id,block.property_slug,block.start,block.end]);
      await client.query('COMMIT');return {ok:true};
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
  }
  return {async handle(req,url,send){
    const action=url.pathname.slice('/v1/admin/'.length);
    try{
      if(action==='login'&&req.method==='POST'){
        if(now()-loginWindow>=300000){loginWindow=now();failures=0;}
        if(failures>=20)throw error(429,'Too many sign-in attempts. Please try again in five minutes.');
        const input=await readBody(req);
        if(typeof input.password!=='string'||input.password.length>128||!matches(input.password,password)){failures++;throw error(401,'Incorrect password.');}
        clean();if(sessions.size>=50)throw error(429,'Too many open sessions. Try again later.');
        const token=randomBytes(32).toString('hex');sessions.set(hash(token),{expiry:now()+sessionLength,window:now(),calls:0});
        return send(200,{token,expiresIn:sessionLength/1000});
      }
      const key=requireSession(req);
      if(action==='logout'&&req.method==='POST'){sessions.delete(key);return send(200,{ok:true});}
      if(action==='dashboard'&&req.method==='GET')return send(200,await getDashboard(url));
      if(action==='property-details'&&req.method==='GET')return send(200,await propertyDetails.get(url.searchParams.get('slug')));
      if(action==='reveal-property-code'&&req.method==='POST')return send(200,await propertyDetails.reveal(await readBody(req)));
      if(action==='save-door-code'&&req.method==='POST')return send(200,await propertyDetails.saveDoor(await readBody(req)));
      if(action==='save-discount-code'&&req.method==='POST')return send(200,await propertyDetails.savePromo(await readBody(req)));
      if(action==='rotate-owner-test'&&req.method==='POST')return send(200,await propertyDetails.rotateOwnerTest(await readBody(req)));
      if(action==='settings'&&req.method==='GET')return send(200,{calendarExportLinks:calendarExportLinks(env)});
      if(action==='email-templates'&&req.method==='GET')return send(200,await emailTemplates.get());
      if(action==='save-email-template'&&req.method==='POST')return send(200,await emailTemplates.save(await readBody(req)));
      if(action==='preview-email-template'&&req.method==='POST')return send(200,emailTemplates.preview(await readBody(req)));
      if(action==='cleaners'&&req.method==='GET')return send(200,await cleaners.week(url.searchParams.get('start')));
      if(action==='save-cleaning'&&req.method==='POST')return send(200,await cleaners.saveTask(await readBody(req)));
      if(action==='add-cleaning-supply'&&req.method==='POST')return send(200,await cleaners.addSupply(await readBody(req)));
      if(action==='update-cleaning-supply'&&req.method==='POST')return send(200,await cleaners.setSupply(await readBody(req)));
      if(action==='reservations'&&req.method==='POST')return send(200,await listReservations(await readBody(req)));
      if(action==='edit-reservation'&&req.method==='POST')return send(200,await amendments.edit(await readBody(req)));
      if(action==='cancel-reservation'&&req.method==='POST')return send(200,await amendments.cancel(await readBody(req)));
      if(action==='block'&&req.method==='POST')return send(200,await blockDates(await readBody(req)));
      if(action==='release-block'&&req.method==='POST')return send(200,await releaseBlock(await readBody(req)));
      return send(404,{error:'Not found.'});
    }catch(e){if(Number.isInteger(e.status))return send(e.status,{error:e.message});console.error('Private dashboard request failed');return send(503,{error:'Dashboard temporarily unavailable. Please retry.'});}
  }};
}
