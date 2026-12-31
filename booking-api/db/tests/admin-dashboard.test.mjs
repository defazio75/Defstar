import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {createAdminRoutes} from '../../admin-routes.mjs';
import {createServer} from '../../server.mjs';
import {localAvailability} from '../inventory.mjs';
import {propertyToday} from '../../../data/booking-dates.mjs';
import {nextDay} from '../../../data/stay-dates.mjs';
const db=new PGlite();
for(const name of ['001_reservations.sql','002_checkout_holds.sql','003_stripe_checkout.sql','004_live_stripe.sql','005_confirmation_email.sql','006_admin_dashboard.sql'])await db.exec(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
const pool={query:(...args)=>db.query(...args),connect:async()=>({query:(...args)=>db.query(...args),release(){}})};
const today=propertyToday(),tomorrow=nextDay(today),day2=nextDay(tomorrow),day3=nextDay(day2),day4=nextDay(day3),day5=nextDay(day4);
const slug='nickel-plate-beach-cottage';
const password='TenLetTers';
let unavailable=false;
const load=async property=>unavailable?null:{time:Date.now(),ranges:property.calendarEnv==='COTTAGE_ICAL_URL'?[{start:day4,end:day5}]:[]};
const admin=createAdminRoutes({pool,load,env:{DEFSTAR_ADMIN_PASSWORD:password,DEFSTAR_ICAL_EXPORT_SECRET:'b'.repeat(64)}});
const server=createServer({load,getAdminRoutes:()=>admin});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const api='http://127.0.0.1:'+server.address().port+'/v1/admin/';
const call=(path,{token,body,origin}={})=>fetch(api+path,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...(origin?{Origin:origin}:{})},body:body===undefined?undefined:JSON.stringify(body)});
const {rows:[guest]}=await db.query("INSERT INTO defstar.guests(full_name,email,phone) VALUES ('Fixture Guest','fixture@example.invalid','555-0100') RETURNING id");
const {rows:[res]}=await db.query(`INSERT INTO defstar.reservations(property_slug,guest_id,source,state,check_in,check_out,guests,lodging_cents,cleaning_cents,pet_fee_cents,tax_cents)
 VALUES($1,$2,'direct','confirmed',$3,$4,2,10000,13500,0,700) RETURNING id,reference`,[slug,guest.id,tomorrow,day2]);
await db.query("INSERT INTO defstar.payments(reservation_id,provider,kind,status,amount_cents,idempotency_key) VALUES($1,'stripe','full_payment','succeeded',24200,'fixture')",[res.id]);
const range='dashboard?start='+today+'&end='+day5;
let token,blockId;
test('dashboard requires at least ten characters and denies anonymous or cross-origin access',async()=>{
  assert.equal(createAdminRoutes({pool,load,env:{DEFSTAR_ADMIN_PASSWORD:'short'}}),null);
  assert.equal(createAdminRoutes({pool,load,env:{DEFSTAR_ADMIN_PASSWORD:'nineChars'}}),null);
  assert.equal((await call(range)).status,401);
  assert.equal((await call('block',{body:{slug,start:day2,end:day3}})).status,401);
  assert.equal((await call('login',{body:{password},origin:'https://untrusted.example.invalid'})).status,403);
  assert.equal((await call('login',{body:{password:'wrong'}})).status,401);
});
test('valid password opens session; dashboard shows authoritative payment, guest, and date-only Airbnb block',async()=>{
  const login=await call('login',{body:{password}});assert.equal(login.status,200);token=(await login.json()).token;assert.match(token,/^[a-f0-9]{64}$/);
  const r=await call(range,{token});assert.equal(r.status,200);const data=await r.json();
  assert.equal(data.reservations.length,1);assert.equal(data.reservations[0].reference,res.reference);assert.equal(data.reservations[0].guest_email,'fixture@example.invalid');assert.equal(data.reservations[0].paid_cents,24200);
  assert.equal(data.reservations[0].security_required_cents,25000);
  assert.equal(data.reservations[0].provider_reference,undefined);assert.equal(data.reservations[0].id,undefined);
  assert.equal(Object.keys(data.calendarExportLinks).length,2);
  assert.deepEqual(data.properties.find(p=>p.slug===slug).externalRanges,[{start:day4,end:day5}]);
  assert.equal((await call('dashboard?start=invalid&end='+day5,{token})).status,400);
});
test('dashboard blocks cannot overlap confirmed stays, external blocks or unverified calendars',async()=>{
  assert.equal((await call('block',{token,body:{slug,start:tomorrow,end:day2}})).status,409);
  assert.equal((await call('block',{token,body:{slug,start:day4,end:day5}})).status,409);
  unavailable=true;
  const snapshot=await (await call(range,{token})).json();assert.equal(snapshot.properties.find(p=>p.slug===slug).feedVerified,false);
  assert.equal((await call('block',{token,body:{slug,start:day2,end:day3}})).status,409);
  unavailable=false;
  const r=await call('block',{token,body:{slug,start:day2,end:day3}});assert.equal(r.status,200);blockId=(await r.json()).id;
  assert.ok((await localAvailability(pool,slug,day2,day3)).some(x=>x.start===day2&&x.end===day3));
  assert.equal((await call('block',{token,body:{slug,start:day2,end:day3}})).status,409);
  const data=await (await call(range,{token})).json();assert.ok(data.properties.find(p=>p.slug===slug).localBlocks.some(b=>b.id===blockId&&b.manageable));
});
test('only dashboard blocks can be removed and each block mutation has an audit entry',async()=>{
  const {rows:[other]}=await db.query("INSERT INTO defstar.external_calendar_blocks(property_slug,source,fingerprint,start_date,end_date) VALUES($1,'maintenance','other-private-block',$2,$3) RETURNING id",[slug,day3,day4]);
  assert.equal((await call('release-block',{token,body:{id:other.id}})).status,404);
  assert.equal((await call('release-block',{token,body:{id:blockId}})).status,200);
  assert.equal((await localAvailability(pool,slug,day2,day3)).length,0);
  assert.deepEqual((await db.query('SELECT action FROM defstar.admin_calendar_events ORDER BY id')).rows.map(x=>x.action),['blocked','released']);
  assert.equal((await call('release-block',{token,body:{id:blockId}})).status,404);
  assert.equal((await call('logout',{token,body:{}})).status,200);
  assert.equal((await call(range,{token})).status,401);
});
test('admin edits stay details with permission, audit, conflict guard and preserved payment snapshots',async()=>{
  const login=await call('login',{body:{password}});token=(await login.json()).token;
  const read=async()=> (await (await call(range,{token})).json()).reservations.find(r=>r.reference===res.reference);
  const before=await read();assert.ok(before.version);
  const input={reference:res.reference,version:before.version,name:'Updated Fixture',email:'updated@example.invalid',phone:'555-0102',notes:'Refund handled separately if required.',guests:3,start:tomorrow,end:day2,reason:'Guest approved count and corrected email',agreed:true};
  assert.equal((await call('edit-reservation',{body:input})).status,401);
  assert.equal((await call('edit-reservation',{token,body:{...input,version:'stale'}})).status,409);
  assert.equal((await call('edit-reservation',{token,body:{...input,guests:99}})).status,400);
  assert.equal((await call('edit-reservation',{token,body:input})).status,200);
  const changed=await read();assert.equal(changed.guest_name,'Updated Fixture');assert.equal(changed.guest_email,'updated@example.invalid');assert.equal(changed.guests,3);assert.equal(changed.paid_cents,24200);assert.equal(changed.internal_notes,input.notes);
  // Move to a different available date of equal duration. A known Airbnb
  // block rejects the request, and an unrelated local block is not overwritten.
  assert.equal((await call('edit-reservation',{token,body:{...input,version:changed.version,start:day4,end:day5}})).status,409);
  assert.equal((await call('edit-reservation',{token,body:{...input,version:changed.version,start:day3,end:day4}})).status,409);
  assert.equal((await call('edit-reservation',{token,body:{...input,version:changed.version,start:day2,end:day3}})).status,200);
  const moved=await read();assert.equal(moved.check_in,day2);assert.equal(moved.paid_cents,24200);
  assert.equal((await localAvailability(pool,slug,tomorrow,day2)).length,0);
  assert.equal((await localAvailability(pool,slug,day2,day3)).length,1);
});
test('cancel with explicit manual refund acknowledgement, release dates, never alter payment history',async()=>{
  const read=async()=> (await (await call(range,{token})).json()).reservations.find(r=>r.reference===res.reference);
  const before=await read(),input={reference:res.reference,version:before.version,reason:'Guest cancelled',manualRefundAcknowledged:true};
  assert.equal((await call('cancel-reservation',{token,body:{...input,manualRefundAcknowledged:false}})).status,400);
  assert.equal((await call('cancel-reservation',{token,body:input})).status,200);
  const after=await read();assert.equal(after.state,'cancelled');assert.equal(after.paid_cents,24200);assert.equal(after.refunded_cents,0);
  assert.equal((await localAvailability(pool,slug,day2,day3)).length,0);
  const audit=(await db.query("SELECT event_type FROM defstar.reservation_events WHERE reservation_id=$1 AND actor='shared-dashboard' ORDER BY id",[res.id])).rows.map(x=>x.event_type);
  assert.deepEqual(audit,['admin_reservation_amended','admin_reservation_amended','admin_reservation_cancelled']);
});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));await db.close();});
