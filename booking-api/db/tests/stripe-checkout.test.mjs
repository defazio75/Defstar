import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createStripeCheckout} from '../stripe-checkout.mjs';
import {localAvailability,expireHolds} from '../inventory.mjs';
import {properties} from '../../rates.mjs';
import {buildQuote} from '../../quote.mjs';
import {reviewQuote} from '../../../data/reservation-review.mjs';
import {propertyToday} from '../../../data/booking-dates.mjs';
import {nextDay} from '../../../data/stay-dates.mjs';
import {AGREEMENT_VERSION} from '../../../data/rental-agreement.mjs';
const db=new PGlite();
for(const name of ['001_reservations.sql','002_checkout_holds.sql','003_stripe_checkout.sql','004_live_stripe.sql','010_property_details.sql'])await db.exec(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
let last=Promise.resolve();
const pool={query:(sql,args)=>db.query(sql,args),connect:async()=>{let release;const previous=last;last=new Promise(r=>release=r);await previous;return {query:(sql,args)=>db.query(sql,args),release};}};
const slug='nickel-plate-beach-house',today=propertyToday();
const day=n=>{let d=today;while(n-->0)d=nextDay(d);return d;};
const env={CHECKOUT_DIGEST_SECRET:'sandbox-fixture-not-a-real-secret-00000',PROMO_CODES_JSON:JSON.stringify({TEST10:{active:true,type:'percent',value:10}})};
const sessions=new Map(),keys=new Map();let count=0,lostResponse=false;
const stripe={
  create:async(params,key)=>{
    if(keys.has(key)){assert.deepEqual(keys.get(key).params,params);return {...sessions.get(keys.get(key).id)};}
    const id='cs_test_Fixture'+(++count);
    const amounts=Object.keys(params).filter(k=>k.endsWith('[unit_amount]')).map(k=>Number(params[k]));
    assert.equal(params['automatic_tax[enabled]'],'false');
    assert.equal(params['payment_method_types[0]'],undefined);
    assert.ok(Number(params.expires_at)-Date.now()/1000>=30*60);
    assert.equal(params.success_url,'https://preview.example.invalid/booking-result/?result=success');
    const session={id,livemode:false,mode:'payment',status:'open',payment_status:'unpaid',currency:'usd',amount_total:amounts.reduce((a,b)=>a+b,0),
      client_reference_id:params.client_reference_id,metadata:{defstar_reference:params['metadata[defstar_reference]'],defstar_mode:'test'},
      url:'https://checkout.stripe.com/c/pay/'+id};
    keys.set(key,{id,params});sessions.set(id,session);
    if(lostResponse){lostResponse=false;throw Error('Fixture response lost');}
    return {...session};
  },
  retrieve:async id=>({...sessions.get(id)}),
  expire:async id=>{const session=sessions.get(id);if(session.status!=='open')throw Error('not open');session.status='expired';return {...session};}
};
const checkout=createStripeCheckout({pool,load:async()=>({ranges:[],time:Date.now()}),env,stripe,frontendOrigin:'https://preview.example.invalid'});
const request=(startN,endN,code='')=>{
  const start=day(startN),end=day(endN),guests=2,bringingPets=true;
  const quote=buildQuote({slug,property:properties[slug],start,end,guests,bringingPets,code,today,calendar:{ranges:[]},env});
  const expectedPrice=reviewQuote({trip:{arrival:start,departure:end,guests,bringingPets,code},quote,today,capacity:10});
  return {slug,start,end,guests,bringingPets,code,expectedPrice,attemptKey:randomBytes(32).toString('hex'),
    guestDetails:{name:'Synthetic Guest',email:'test@example.invalid',phone:'555-555-0100',petDetails:'one dog'},agreement:{version:AGREEMENT_VERSION,accepted:true}};
};
const row=async ref=>(await db.query('SELECT r.*,s.session_id,s.state AS stripe_state FROM defstar.reservations r JOIN defstar.stripe_checkouts s ON s.reservation_id=r.id WHERE reference=$1',[ref])).rows[0];
const complete=id=>Object.assign(sessions.get(id),{status:'complete',payment_status:'paid',payment_intent:'pi_Fixture'+id.slice(-1)});
const event=id=>({type:'checkout.session.completed',data:{object:{id,metadata:{defstar_mode:'test'}}}});

test('creates a single full-price sandbox checkout and retains security authorization separately',async()=>{
  const req=request(2,4,'TEST10'),res=await checkout.start(req);
  assert.equal(res.state,'open');assert.equal(res.amountCents,req.expectedPrice.totalBeforeTaxes);assert.equal(res.confirmed,false);
  assert.match(res.checkoutUrl,/^https:\/\/checkout\.stripe\.com/);
  const record=await row(res.reference);
  assert.equal(record.security_required_cents,0);assert.equal(record.tax_cents,null);
  assert.equal(record.state,'held');assert.equal(count,1);
  const duplicate=await checkout.start(req);assert.deepEqual(duplicate,res);assert.equal(count,1);
  await assert.rejects(checkout.start(request(2,4)),/already|not available|unavailable/i);
  assert.equal((await localAvailability(db,slug,day(2),day(4))).length,2);
  complete(record.session_id);
  await checkout.webhook(event(record.session_id));await checkout.webhook(event(record.session_id));
  const status=await checkout.status(req.attemptKey);assert.equal(status.confirmed,true);assert.equal(status.state,'paid');
  const paid=await row(res.reference);assert.equal(paid.state,'confirmed');
  const {rows}=await db.query('SELECT amount_cents,status FROM defstar.payments WHERE reservation_id=$1',[paid.id]);
  assert.deepEqual(rows,[{amount_cents:req.expectedPrice.totalBeforeTaxes,status:'succeeded'}]);
  assert.equal((await db.query('SELECT count(*)::int n FROM defstar.email_outbox')).rows[0].n,0);
  assert.equal((await checkout.status(req.attemptKey,{cancel:true})).confirmed,true);
});
test('time expiry cannot unlock payment-bearing nights until confirmed Stripe expiry',async()=>{
  const req=request(5,7),res=await checkout.start(req),record=await row(res.reference);
  assert.equal(record.security_required_cents,25000);
  await db.query("UPDATE defstar.reservations SET hold_expires_at=clock_timestamp()-interval '1 minute' WHERE id=$1",[record.id]);
  assert.equal(await expireHolds(db,slug),0);
  assert.equal((await localAvailability(db,slug,day(5),day(7))).length,2);
  await assert.rejects(checkout.start(request(5,7)),/already|not available|unavailable/i);
  const cancelled=await checkout.status(req.attemptKey,{cancel:true});assert.equal(cancelled.state,'expired');
  assert.equal((await localAvailability(db,slug,day(5),day(7))).length,0);
  const next=await checkout.start(request(5,7));assert.notEqual(next.reference,res.reference);
});
test('lost create response remains blocked and the same idempotency key recovers it',async()=>{
  const req=request(9,11);lostResponse=true;const previous=count;
  await assert.rejects(checkout.start(req),/response lost/);
  assert.equal((await localAvailability(db,slug,day(9),day(11))).length,2);
  const recovered=await checkout.start(req);assert.equal(recovered.state,'open');assert.equal(count,previous+1);
  const record=await row(recovered.reference);
  // Mismatched amount is never confirmed, even when Stripe marks paid.
  complete(record.session_id);sessions.get(record.session_id).amount_total++;
  await assert.rejects(checkout.webhook(event(record.session_id)),/could not be verified/);
  assert.equal((await row(recovered.reference)).state,'held');
  sessions.get(record.session_id).amount_total--;
  await checkout.reconcile();assert.equal((await row(recovered.reference)).state,'confirmed');
});
test('signed events use authoritative retrieval; delayed payment still holds nights',async()=>{
  const req=request(12,14),res=await checkout.start(req),record=await row(res.reference);
  Object.assign(sessions.get(record.session_id),{status:'complete',payment_status:'unpaid'});
  await checkout.webhook(event(record.session_id));
  assert.equal((await row(res.reference)).stripe_state,'review');
  assert.equal((await localAvailability(db,slug,day(12),day(14))).length,2);
  assert.equal((await checkout.status(req.attemptKey,{cancel:true})).confirmed,false);
});
test.after(async()=>db.close());
