import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {calendarExportLinks,exportCalendar,verifyCalendarPath} from '../../calendar-export.mjs';
import {parseBlockedRanges} from '../../ical.mjs';
import {createServer} from '../../server.mjs';
const db=new PGlite();
await db.exec(await readFile(new URL('../migrations/001_reservations.sql',import.meta.url),'utf8'));
const env={DEFSTAR_ICAL_EXPORT_SECRET:'a'.repeat(64)};
const front='nickel-plate-beach-cottage',back='nickel-plate-beach-house',today='2027-01-01';
const links=calendarExportLinks(env);
const path=slug=>new URL(links[slug]).pathname;
const {rows:[guest]}=await db.query("INSERT INTO defstar.guests(full_name,email,phone) VALUES('Private Guest','private@example.invalid','555-0100') RETURNING id");
async function stay(slug,source,state,start,end){
  return (await db.query(`INSERT INTO defstar.reservations(property_slug,guest_id,source,state,check_in,check_out,guests,hold_expires_at)
   VALUES($1,$2,$3,$4,$5,$6,2,clock_timestamp()+interval '1 hour') RETURNING id,reference`,[slug,guest.id,source,state,start,end])).rows[0];
}
const one=await stay(front,'direct','confirmed','2027-01-02','2027-01-05');
await stay(back,'direct','confirmed','2027-01-07','2027-01-09');
await stay(front,'airbnb','confirmed','2027-01-10','2027-01-11');
await stay(front,'direct','held','2027-01-12','2027-01-13');
await stay(front,'direct','cancelled','2027-01-14','2027-01-15');
await db.query("INSERT INTO defstar.external_calendar_blocks(property_slug,source,fingerprint,start_date,end_date) VALUES($1,'maintenance','fixture','2027-01-17','2027-01-18'),($1,'airbnb','echo','2027-01-20','2027-01-21')",[front]);
test('separate bearer URLs; valid property token only; no configuration means no feed',()=>{
 assert.equal(Object.keys(links).length,2);assert.notEqual(path(front),path(back));
 assert.equal(verifyCalendarPath(path(front),env),front);
 assert.equal(verifyCalendarPath(path(front).replace(front,back),env),null);
 assert.equal(verifyCalendarPath(path(front),{}),null);assert.deepEqual(calendarExportLinks({}),{});
});
test('date-only private export contains local confirmed stays and manual blocks but excludes OTA and pending records',async()=>{
 const feed=await exportCalendar(db,front,today);assert.deepEqual(parseBlockedRanges(feed),[{start:'2027-01-02',end:'2027-01-05'},{start:'2027-01-17',end:'2027-01-18'}]);
 assert.deepEqual(parseBlockedRanges(await exportCalendar(db,back,today)),[{start:'2027-01-07',end:'2027-01-09'}]);
 for(const privateValue of [guest.id,one.id,one.reference,'Private Guest','private@example.invalid','555-0100'])assert.ok(!feed.includes(privateValue));
 assert.ok(feed.includes('DTSTART;VALUE=DATE:20270102\r\nDTEND;VALUE=DATE:20270105'));
 assert.equal(feed,await exportCalendar(db,front,today));
 await db.query("UPDATE defstar.reservations SET state='cancelled' WHERE id=$1",[one.id]);
 assert.deepEqual(parseBlockedRanges(await exportCalendar(db,front,today)),[{start:'2027-01-17',end:'2027-01-18'}]);
});
test('HTTP calendar endpoint accepts exact capability, responds as iCal, and fails closed while DB is unavailable',async()=>{
 let pool=db;const server=createServer({env,getExportPool:()=>pool,todayFn:()=>today});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 try{
  assert.equal((await fetch(base+path(front).replace(front,back))).status,404);
  assert.equal((await fetch(base+'/v1/ical/'+front+'.ics')).status,404);
  const response=await fetch(base+path(front));assert.equal(response.status,200);assert.match(response.headers.get('Content-Type'),/^text\/calendar/);assert.equal(response.headers.get('Cache-Control'),'no-store');assert.equal(parseBlockedRanges(await response.text()).length,1);
  const head=await fetch(base+path(front),{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
  pool=null;const down=await fetch(base+path(front));assert.equal(down.status,503);assert.ok(!(await down.text()).includes('BEGIN:VCALENDAR'));
 }finally{await new Promise(r=>server.close(r));}
});
test.after(()=>db.close());
