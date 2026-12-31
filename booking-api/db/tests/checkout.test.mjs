import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createCheckoutEngine,CheckoutError,CHECKOUT_HOLD_MINUTES} from '../checkout.mjs';
import {localAvailability} from '../inventory.mjs';
import {properties} from '../../rates.mjs';
import {buildQuote} from '../../quote.mjs';
import {reviewQuote} from '../../../data/reservation-review.mjs';
import {propertyToday} from '../../../data/booking-dates.mjs';
import {nextDay} from '../../../data/stay-dates.mjs';
import {AGREEMENT_VERSION} from '../../../data/rental-agreement.mjs';

const house='nickel-plate-beach-house',cottage='nickel-plate-beach-cottage';
const today=propertyToday(),day=(n)=>{let d=today;for(let i=0;i<n;i++)d=nextDay(d);return d;};
const env={CHECKOUT_DIGEST_SECRET:'synthetic-test-only-key-not-production-123456',OWNER_STAY_CODE:'OWNERSTAY',PROMO_CODES_JSON:JSON.stringify({TEST10:{active:true,type:'percent',value:10}})};
const token=()=>randomBytes(32).toString('base64url');
const guestDetails={name:'Synthetic Guest',email:'guest@example.invalid',phone:'555-555-0101',petDetails:'one dog',notes:'synthetic test'};
const db=new PGlite();
await db.exec(await readFile(new URL('../migrations/001_reservations.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../migrations/002_checkout_holds.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../migrations/003_stripe_checkout.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../migrations/004_live_stripe.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../migrations/010_property_details.sql',import.meta.url),'utf8'));
const query=(sql,...args)=>db.query(sql,args);
const one=async(sql,...args)=>(await query(sql,...args)).rows[0];
// PGlite has one underlying connection. Serialize test transactions to model
// separate connections' lock ordering. PostgreSQL's actual unique night keys
// and SELECT FOR UPDATE are in the migration/engine; production concurrency
// still needs a two-connection Stripe sandbox integration test.
let last=Promise.resolve();
const pool={connect:async()=>{
 let release;const previous=last;last=new Promise(r=>release=r);await previous;
 return {query:(sql,args)=>db.query(sql,args),release};
}};
let ranges=[],unavailable=false,stale=false,freshRequests=0;
const load=async(_property,{fresh}={})=>{assert.equal(fresh,true);freshRequests++;return unavailable?null:{ranges,time:Date.now()-(stale?60000:0)};};
const engine=createCheckoutEngine({pool,load,env});
function request({slug=house,start=day(2),end=day(4),guests=2,bringingPets=false,code='',details=guestDetails,attemptKey=token(),agreement={version:AGREEMENT_VERSION,accepted:true},expectedPrice}={}){
 const property=properties[slug],quote=buildQuote({slug,property,start,end,guests,bringingPets,code,today,calendar:{ranges:[]},env});
 expectedPrice??=(quote.error|| (code && quote.promotionStatus!=='applied'))?{lineItems:[]}:reviewQuote({trip:{arrival:start,departure:end,guests,bringingPets,code},quote,today,capacity:property.capacity});
 return {slug,start,end,guests,bringingPets,code,guestDetails:details,attemptKey,agreement,expectedPrice};
}
const rejects=(p,code)=>assert.rejects(p,e=>e instanceof CheckoutError&&e.code===code);

test('creates a pending hold, snapshots all terms and prices, and returns only safe metadata',async()=>{
 const req=request();const before=Date.now();const hold=await engine.createHold(req);
 assert.match(hold.reference,/^DS-[0-9A-F]{32}$/);
 assert.equal(hold.state,'held');assert.equal(hold.confirmed,false);assert.equal(hold.canPay,false);
 assert.equal(hold.securityAuthorizationCents,25000);assert.equal(hold.totalBeforeTaxes,req.expectedPrice.totalBeforeTaxes);
 const delta=Date.parse(hold.expiresAt)-before;assert.ok(delta>=CHECKOUT_HOLD_MINUTES*60000-5000&&delta<CHECKOUT_HOLD_MINUTES*60000+10000);
 const row=await one(`SELECT r.id,r.state,r.tax_cents,r.total_due_cents,r.pre_tax_total_cents,r.security_required_cents,
   a.version,a.terms,a.acceptance_text,a.accepted_at,a.guest_snapshot,g.full_name,g.email
   FROM defstar.reservations r JOIN defstar.reservation_agreements a ON a.reservation_id=r.id
   JOIN defstar.guests g ON g.id=r.guest_id WHERE r.reference=$1`,hold.reference);
 assert.equal(row.state,'held');assert.equal(row.tax_cents,null);assert.equal(row.total_due_cents,null);
 assert.equal(row.version,AGREEMENT_VERSION);assert.equal(row.terms.version,AGREEMENT_VERSION);
 assert.match(row.acceptance_text,/I have read and agree/);assert.ok(Math.abs(new Date(row.accepted_at)-before)<10000);
 assert.equal(row.full_name,guestDetails.name);assert.equal(row.email,guestDetails.email);assert.equal(row.guest_snapshot.start,req.start);
 assert.equal((await one('SELECT count(*)::int n FROM defstar.reservation_rates WHERE reservation_id=$1',row.id)).n,2);
 assert.equal((await one('SELECT count(*)::int n FROM defstar.reservation_nights WHERE reservation_id=$1',row.id)).n,2);
 assert.equal((await one('SELECT count(*)::int n FROM defstar.payments WHERE reservation_id=$1',row.id)).n,0);
 assert.equal((await one('SELECT count(*)::int n FROM defstar.email_outbox WHERE reservation_id=$1',row.id)).n,0);
 await assert.rejects(query("UPDATE defstar.reservation_agreements SET version='changed' WHERE reservation_id=$1",row.id),/immutable/);
 assert.doesNotMatch(JSON.stringify(hold),/Synthetic Guest|guest@example.invalid|attemptKey|request_digest/);
 assert.equal((await localAvailability(db,house,day(1),day(5))).length,2);
 const again=await engine.createHold(req);assert.deepEqual(again,hold);
 assert.equal((await one('SELECT count(*)::int n FROM defstar.reservations')).n,1);
 await rejects(engine.createHold({...req,guestDetails:{...guestDetails,name:'Changed Guest'}}),'ATTEMPT_CONFLICT');
 await rejects(engine.createHold(request()),'UNAVAILABLE');
 // The night of checkout is not locked.
 const adjacent=await engine.createHold(request({start:day(4),end:day(5)}));assert.notEqual(adjacent.reference,hold.reference);
 const other=await engine.createHold(request({slug:cottage}));assert.notEqual(other.reference,hold.reference);
});
test('expired holds stop blocking the calendar and new attempts reclaim their inventory',async()=>{
 const req=request({start:day(6),end:day(8)});
 const hold=await engine.createHold(req);
 await query("UPDATE defstar.reservations SET hold_expires_at=clock_timestamp()-interval '1 minute' WHERE reference=$1",hold.reference);
 assert.equal((await localAvailability(db,house,day(6),day(8))).length,0);
 const replacement=await engine.createHold(request({start:day(6),end:day(8)}));
 assert.notEqual(replacement.reference,hold.reference);
 assert.equal((await one('SELECT state FROM defstar.reservations WHERE reference=$1',hold.reference)).state,'expired');
 assert.equal((await one("SELECT count(*)::int n FROM defstar.reservation_events e JOIN defstar.reservations r ON r.id=e.reservation_id WHERE r.reference=$1 AND event_type='checkout_hold_expired'",hold.reference)).n,1);
 await rejects(engine.createHold(req),'HOLD_EXPIRED');
});
test('invalid, stale or unavailable inputs fail closed with no guest or checkout writes',async()=>{
 const before=(await one('SELECT count(*)::int n FROM defstar.guests')).n;
 const req=request({start:day(10),end:day(12)});
 await rejects(engine.createHold({...req,agreement:{version:'obsolete',accepted:true}}),'AGREEMENT_REQUIRED');
 await rejects(engine.createHold({...req,agreement:{version:AGREEMENT_VERSION,accepted:false}}),'AGREEMENT_REQUIRED');
 await rejects(engine.createHold({...req,expectedPrice:{...req.expectedPrice,totalBeforeTaxes:1}}),'PRICE_CHANGED');
 await rejects(engine.createHold({...req,expectedPrice:{...req.expectedPrice,lineItems:req.expectedPrice.lineItems.map((item,i)=>i===0?{...item,cents:item.cents-1}:item)}}),'PRICE_CHANGED');
 await rejects(engine.createHold({...req,code:'OWNERSTAY'}),'DISCOUNT_UNAVAILABLE');
 await rejects(engine.createHold({...req,code:'INVALID'}),'DISCOUNT_UNAVAILABLE');
 await rejects(engine.createHold({...req,guests:11}),'INVALID');
 stale=true;await rejects(engine.createHold(req),'AVAILABILITY_UNKNOWN');stale=false;
 unavailable=true;await rejects(engine.createHold(req),'AVAILABILITY_UNKNOWN');unavailable=false;
 ranges=[{start:day(10),end:day(11)}];await rejects(engine.createHold(req),'UNAVAILABLE');ranges=[];
 await query("INSERT INTO defstar.external_calendar_blocks(property_slug,source,fingerprint,start_date,end_date) VALUES($1,'maintenance','synthetic',$2,$3)",house,day(10),day(11));
 await rejects(engine.createHold(req),'UNAVAILABLE');
 assert.equal((await one('SELECT count(*)::int n FROM defstar.guests')).n,before);
});
test('a validated discount retains the correct fee and authorization policy',async()=>{
 const req=request({start:day(12),end:day(15),bringingPets:true,code:'TEST10'});
 const hold=await engine.createHold(req);assert.equal(hold.securityAuthorizationCents,0);
 assert.equal(hold.totalBeforeTaxes,req.expectedPrice.totalBeforeTaxes);
 const row=await one(`SELECT r.discount_cents,r.pet_fee_cents,r.security_required_cents,p.code_digest,p.kind
 FROM defstar.reservations r JOIN defstar.promotions p ON r.promotion_id=p.id WHERE r.reference=$1`,hold.reference);
 assert.equal(row.discount_cents,req.expectedPrice.discount);assert.equal(row.pet_fee_cents,10000);assert.equal(row.security_required_cents,0);
 assert.match(row.code_digest,/^[0-9a-f]{64}$/);assert.equal(row.kind,'percent');
 assert.doesNotMatch(JSON.stringify(row),/TEST10/);assert.ok(freshRequests>5);
});
test('a confirmed manual stay blocks direct availability and competing hold attempts allow only one winner',async()=>{
 await query("INSERT INTO defstar.reservations(property_slug,source,state,check_in,check_out,guests) VALUES($1,'airbnb','confirmed',$2,$3,2)",house,day(16),day(18));
 assert.equal((await localAvailability(db,house,day(16),day(18))).length,2);
 await rejects(engine.createHold(request({start:day(17),end:day(19)})),'UNAVAILABLE');
 const req1=request({start:day(20),end:day(22)}),req2=request({start:day(20),end:day(22)});
 const results=await Promise.allSettled([engine.createHold(req1),engine.createHold(req2)]);
 assert.equal(results.filter(v=>v.status==='fulfilled').length,1);
 assert.equal(results.filter(v=>v.status==='rejected'&&v.reason.code==='UNAVAILABLE').length,1);
});
test.after(async()=>db.close());
