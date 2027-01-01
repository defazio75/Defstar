import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {defaultEmailTemplates} from '../../email-template-copy.mjs';
import {createGuestVerification} from '../../guest-checkout-verification.mjs';
import {createScheduledGuestEmailWorker,marketingOptout} from '../scheduled-guest-email.mjs';
import {createConfirmationWorker,confirmationStatus} from '../confirmation-outbox.mjs';
import {createStripeCheckout} from '../stripe-checkout.mjs';
import {createSecurityWorker} from '../security-authorization.mjs';
import {properties} from '../../rates.mjs';
import {buildQuote} from '../../quote.mjs';
import {reviewQuote} from '../../../data/reservation-review.mjs';
import {propertyToday} from '../../../data/booking-dates.mjs';
import {nextDay} from '../../../data/stay-dates.mjs';
import {AGREEMENT_VERSION} from '../../../data/rental-agreement.mjs';
import {SECURITY_CONSENT_VERSION} from '../../security-consent.mjs';
import {manualLodgingTaxQuote,MANUAL_LODGING_TAX_MODE} from '../../live-lodging-tax.mjs';
const db=new PGlite();
for(const name of ['001_reservations.sql','002_checkout_holds.sql','003_stripe_checkout.sql','004_live_stripe.sql','005_confirmation_email.sql','008_email_templates.sql','009_checkout_email_template.sql','010_property_details.sql','011_public_checkout.sql','012_scheduled_guest_email.sql'])await db.exec(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
let last=Promise.resolve();
const pool={query:(sql,args)=>db.query(sql,args),connect:async()=>{let release;const previous=last;last=new Promise(r=>release=r);await previous;return {query:(sql,args)=>db.query(sql,args),release};}};
const slug='nickel-plate-beach-house',today=propertyToday();
const day=n=>{let d=today;while(n-->0)d=nextDay(d);return d;};
const env={CHECKOUT_DIGEST_SECRET:'fixture-not-a-real-secret-000000000',PROMO_CODES_JSON:JSON.stringify({TEST10:{active:true,type:'percent',value:10}})};
const sessions=new Map(),intents=new Map(),keys=new Map();let count=0,authCreates=0,authConfirms=0,authCancels=0;
let fakeNow=Date.now(),shortfall=false;
const stripe={
 create:async(params,key)=>{
   if(keys.has(key))return {...sessions.get(keys.get(key))};
   const id='cs_live_Fixture'+(++count);
   const subtotal=Object.keys(params).filter(k=>k.endsWith('[unit_amount]')).reduce((a,k)=>a+Number(params[k]),0);
   if(subtotal===100){assert.equal(params.payment_method_configuration,undefined);assert.equal(params['adaptive_pricing[enabled]'],'false');}
   else {assert.equal(params.payment_method_configuration,undefined);assert.equal(params['allowed_payment_method_types[0]'],'card');}assert.equal(params['allow_promotion_codes'],'false');
   assert.equal(params['automatic_tax[enabled]'],'false');
   assert.ok(!Object.keys(params).some(k=>k.includes('[tax_rates]')));
   const values=Object.fromEntries(Object.keys(params).filter(k=>k.endsWith('[product_data][name]')).map(k=>[params[k],Number(params[k.replace('[product_data][name]','[unit_amount]')])]));
   assert.equal(values['Erie County Lodging Tax (4%)'],Number(params['metadata[erie_lodging_tax_cents]']));
   assert.equal(values['Huron Lodging Tax (3%)'],Number(params['metadata[huron_lodging_tax_cents]']));
   assert.equal(params['metadata[defstar_tax_mode]'],MANUAL_LODGING_TAX_MODE);
   assert.equal(params['payment_intent_data[metadata][erie_lodging_tax_cents]'],params['metadata[erie_lodging_tax_cents]']);
   assert.equal(params['payment_method_types[0]'],undefined);
   const security=params['payment_intent_data[setup_future_usage]']==='off_session';
   const session={id,livemode:true,mode:'payment',status:'open',payment_status:'unpaid',currency:'usd',
     amount_subtotal:subtotal,amount_total:subtotal,total_details:{amount_tax:0},client_reference_id:params.client_reference_id,payment_method_types:['card'],
     metadata:{defstar_reference:params.client_reference_id,defstar_mode:'live',defstar_tax_mode:params['metadata[defstar_tax_mode]'],erie_lodging_tax_cents:params['metadata[erie_lodging_tax_cents]'],huron_lodging_tax_cents:params['metadata[huron_lodging_tax_cents]']},url:'https://checkout.stripe.com/c/pay/'+id,security};
   sessions.set(id,session);keys.set(key,id);return {...session};
 },
 retrieve:async id=>({...sessions.get(id)}),
 retrieveIntent:async id=>structuredClone(intents.get(id)),
 expire:async id=>{sessions.get(id).status='expired';return {...sessions.get(id)};},
 createIntent:async(params,key)=>{
   assert.equal(params.capture_method,'manual');assert.equal(params.confirm,'false');assert.equal(params.amount,'25000');
   assert.equal(params['allowed_payment_method_types[0]'],'card');assert.ok(!('payment_method_types[0]' in params));
   const id='pi_Security'+(++authCreates);
   const pi={id,livemode:true,amount:25000,amount_received:0,currency:'usd',capture_method:'manual',
      customer:params.customer,payment_method:params.payment_method,status:'requires_confirmation',
      metadata:{defstar_security_id:params['metadata[defstar_security_id]'],defstar_mode:'live'}};
   intents.set(id,pi);return {...pi};
 },
 confirmIntent:async(id,params)=>{assert.equal(params.off_session,'true');authConfirms++;
   const pi=intents.get(id);Object.assign(pi,{status:'requires_capture',amount_capturable:25000,
     latest_charge:{payment_method_details:{card:{capture_before:Math.floor((fakeNow+(shortfall?1:10)*86400000)/1000)}}}});return {...pi};},
 cancelIntent:async id=>{authCancels++;intents.get(id).status='canceled';return {...intents.get(id)};}
};
const taxQuote=manualLodgingTaxQuote;
const checkout=createStripeCheckout({pool,load:async()=>({ranges:[],time:Date.now()}),env,stripe,mode:'live',taxQuote,paymentConfiguration:'pmc_Fixture',frontendOrigin:'https://example.invalid'});
const worker=createSecurityWorker({pool,stripe,clock:()=>fakeNow});
const request=(offset,code='')=>{
 const start=day(offset),end=day(offset+2),guests=2,bringingPets=false;
 const expectedPrice=reviewQuote({trip:{arrival:start,departure:end,guests,bringingPets,code},
 quote:buildQuote({slug,property:properties[slug],start,end,guests,bringingPets,code,today,calendar:{ranges:[]},env}),today,capacity:10});
 return {slug,start,end,guests,bringingPets,code,expectedPrice,expectedTaxCents:manualLodgingTaxQuote({slug,start,end,price:expectedPrice}).taxCents,attemptKey:randomBytes(32).toString('hex'),guestDetails:{name:'Fixture Guest',email:'test@example.invalid',phone:'555-555-0100'},
 agreement:{accepted:true,version:AGREEMENT_VERSION},securityConsent:{accepted:true,version:SECURITY_CONSENT_VERSION}};
};
const row=async ref=>(await db.query('SELECT r.*,s.session_id,s.tax_snapshot FROM defstar.reservations r JOIN defstar.stripe_checkouts s ON s.reservation_id=r.id WHERE reference=$1',[ref])).rows[0];
const auth=async rid=>(await db.query('SELECT * FROM defstar.security_authorizations WHERE reservation_id=$1',[rid])).rows[0];
const complete=async ref=>{
 const record=await row(ref),session=sessions.get(record.session_id),id='pi_Rental'+record.session_id.slice(-1);
 Object.assign(session,{status:'complete',payment_status:'paid',payment_intent:id,customer:'cus_Fixture'});
 intents.set(id,{id,livemode:true,status:'succeeded',amount:session.amount_total,amount_received:session.amount_total,currency:'usd',
  metadata:session.metadata,customer:'cus_Fixture',payment_method:{id:'pm_Fixture',type:'card',customer:'cus_Fixture'},setup_future_usage:'off_session'});
 const event={type:'checkout.session.completed',data:{object:{id:session.id,metadata:session.metadata}}};
 await checkout.webhook(event);await checkout.webhook(event);
 return record;
};
test('live charge validates full taxes and consent, confirms only verified payment, schedules but never charges $250',async()=>{
 const invalid=request(2);invalid.securityConsent.accepted=false;await assert.rejects(checkout.start(invalid),/security/);
 const wrong=request(4);wrong.expectedTaxCents+=1;await assert.rejects(checkout.start(wrong),/Taxes have changed/);
 const req=request(6),res=await checkout.start(req);assert.equal(res.amountCents,req.expectedPrice.totalBeforeTaxes+req.expectedTaxCents);
 const record=await complete(res.reference),a=await auth(record.id);
 assert.deepEqual(record.tax_snapshot,manualLodgingTaxQuote({slug,start:req.start,end:req.end,price:req.expectedPrice}));assert.equal(record.tax_cents,req.expectedTaxCents);
 assert.equal((await row(res.reference)).state,'confirmed');assert.equal(a.status,'scheduled');assert.equal(a.amount_cents,25000);assert.equal(a.stripe_payment_intent_id,null);assert.equal(a.stripe_payment_method_id,'pm_Fixture');
 const payment=(await db.query('SELECT amount_cents FROM defstar.payments WHERE reservation_id=$1',[record.id])).rows[0];
 assert.equal(payment.amount_cents,res.amountCents);assert.equal(authCreates,0);
 await worker.process(a.id);assert.equal(authCreates,0);
 fakeNow=new Date(a.planned_authorization_at).getTime()+1000;
 await worker.process(a.id);await worker.process(a.id);assert.equal(authCreates,1);assert.equal(authConfirms,1);
 let held=await auth(record.id);assert.equal(held.status,'authorized');assert.equal(held.captured_cents,0);
 fakeNow=new Date(a.scheduled_release_at).getTime()-1000;await worker.process(a.id);assert.equal(authCancels,0);
 fakeNow=new Date(a.scheduled_release_at).getTime()+1000;await worker.process(a.id);await worker.process(a.id);await worker.process(a.id);
 held=await auth(record.id);assert.equal(held.status,'released');assert.equal(held.captured_cents,0);assert.equal(authCancels,1);assert.equal(authCreates,1);
});
test('discount stays waive security and bypass saved-card requirement',async()=>{
 const req=request(10,'TEST10');req.securityConsent=null;
 const res=await checkout.start(req),record=await complete(res.reference);
 assert.equal(record.security_required_cents,0);assert.equal(await auth(record.id),undefined);
});
test('short issuer window is flagged, no duplicate authorization or automatic capture',async()=>{
 const res=await checkout.start(request(14)),record=await complete(res.reference),a=await auth(record.id);shortfall=true;
 fakeNow=new Date(a.planned_authorization_at).getTime()+1000;
 await worker.process(a.id);await worker.process(a.id);await worker.process(a.id);
 const held=await auth(record.id);assert.equal(held.status,'authorized');assert.equal(held.coverage_shortfall,true);assert.equal(held.captured_cents,0);assert.equal(authCreates,2);assert.equal(authConfirms,2);
});
test('live webhook cannot confirm an amount or tax mismatch',async()=>{
 const req=request(18),res=await checkout.start(req),record=await row(res.reference);
 const session=sessions.get(record.session_id);session.total_details.amount_tax=1;
 await assert.rejects(checkout.status(req.attemptKey),/could not be verified/);session.total_details.amount_tax=0;
 session.metadata.erie_lodging_tax_cents='0';await assert.rejects(checkout.status(req.attemptKey),/could not be verified/);session.metadata.erie_lodging_tax_cents=String(record.tax_snapshot.items[0].cents);
 session.amount_total++;
 assert.equal((await row(res.reference)).state,'held');
 await assert.rejects(checkout.status(req.attemptKey),/could not be verified/);
 assert.equal((await row(res.reference)).state,'held');
 assert.equal((await db.query('SELECT count(*)::int n FROM defstar.payments WHERE reservation_id=$1',[record.id])).rows[0].n,0);
});
test('owner-only live test uses a single $1 payment, no authorization, and cannot be reused on another night',async()=>{
 const code='OWNERTEST-'+'A'.repeat(32),ownerEnv={...env,STRIPE_LIVE_OWNER_TEST_ENABLED:'true',STRIPE_LIVE_OWNER_TEST_CODE:code,
  STRIPE_LIVE_OWNER_TEST_EMAIL:'test@example.invalid',STRIPE_LIVE_OWNER_TEST_EXPIRES_AT:new Date(Date.now()+3600000).toISOString()};
 const ownerCheckout=createStripeCheckout({pool,load:async()=>({ranges:[],time:Date.now()}),env:ownerEnv,stripe,mode:'live',taxQuote,
   paymentConfiguration:'default_owner_test',ownerTestOnly:true,frontendOrigin:'https://example.invalid'});
 const ownerReq=offset=>{
  const cottage='nickel-plate-beach-cottage',start=day(offset),end=day(offset+1),guests=1,bringingPets=false;
  const expectedPrice=reviewQuote({trip:{arrival:start,departure:end,guests,bringingPets,code},
    quote:buildQuote({slug:cottage,property:properties[cottage],start,end,guests,bringingPets,code,today,calendar:{ranges:[]},env:ownerEnv}),today,capacity:6});
  return {...request(22),slug:cottage,start,end,guests,bringingPets,code,expectedPrice,expectedTaxCents:7,securityConsent:null};
 };
 const req=ownerReq(30);await assert.rejects(ownerCheckout.start({...req,guestDetails:{...req.guestDetails,email:'other@example.invalid'}}),/owner email/);
 await assert.rejects(ownerCheckout.start(request(32)),/Owner test code/);
 const other=ownerReq(31);
 const [a,b]=await Promise.allSettled([ownerCheckout.start(req),ownerCheckout.start(other)]);
 assert.equal([a,b].filter(x=>x.status==='fulfilled').length,1);
 const winner=a.status==='fulfilled'?a:b, result=winner.value,key=a.status==='fulfilled'?req.attemptKey:other.attemptKey;
 const pending=await ownerCheckout.guestResult(key);assert.equal(pending.confirmed,false);assert.equal(pending.booking,undefined);assert.ok(pending.checkoutUrl.startsWith('https://checkout.stripe.com/'));
 assert.equal(result.amountCents,100);
 const record=await complete(result.reference);
 assert.equal(record.security_required_cents,0);assert.equal(record.cleaning_cents,0);
 assert.equal(await auth(record.id),undefined);
 assert.equal((await row(result.reference)).state,'confirmed');
 const guest=await ownerCheckout.guestResult(key);assert.equal(guest.confirmed,true);
 assert.equal(guest.booking.propertySlug,'nickel-plate-beach-cottage');assert.equal(guest.booking.checkIn,(a.status==='fulfilled'?req.start:other.start));
 assert.equal(guest.booking.securityAuthorizationCents,0);assert.equal(guest.booking.cleaningCents,0);assert.equal(guest.booking.taxCents,7);
 assert.equal(guest.booking.terms.arrival,'4:00 PM');assert.equal(guest.booking.terms.departure,'10:00 AM');
 assert.equal(guest.booking.email,undefined);assert.equal(guest.checkoutUrl,undefined);assert.equal(guest.emailStatus,'not_configured');
 const queued=(await db.query("SELECT * FROM defstar.email_outbox WHERE reservation_id=$1",[record.id])).rows;
 assert.equal(queued.length,1);assert.equal(queued[0].status,'pending');
 const config={from:'info@example.invalid',replyTo:'info@example.invalid',arrival:{'nickel-plate-beach-cottage':{address:'Synthetic address',parking:'Synthetic parking',entry:'Synthetic entry <parking>'}}};
 await db.query("INSERT INTO defstar.email_templates(kind,copy) VALUES('confirmation',$1::jsonb)",[JSON.stringify({...defaultEmailTemplates.confirmation,subject:'Custom confirmation — {{property}}'})]);
 let attempts=0,firstPayload;
 const worker=createConfirmationWorker({pool,config,send:async(payload,key)=>{
   attempts++;assert.match(payload.subject,/^Custom confirmation — /);assert.equal(key,'guest-confirmation:'+result.reference);assert.equal(payload.to[0],'test@example.invalid');
   assert.ok(payload.text.includes('day before check-in'));assert.ok(!payload.text.includes('Synthetic address'));assert.ok(!payload.html.includes('Synthetic entry'));
   assert.ok(payload.text.includes('Total paid: $1.00'));assert.ok(payload.text.includes('Waived'));
   if(attempts===1){firstPayload=payload;throw Error('lost response');}
   assert.deepEqual(payload,firstPayload);return 'fixture-message-id';
 }});
 await worker.process(record.id);assert.equal(await confirmationStatus(pool,record.id),'pending');
 await db.query("UPDATE defstar.email_templates SET copy=$1::jsonb WHERE kind='confirmation'",[JSON.stringify({...defaultEmailTemplates.confirmation,subject:'Changed after first send attempt'})]);
 assert.equal(await worker.process(record.id),false);
 await db.query("UPDATE defstar.email_outbox SET next_attempt_at=now()-interval '1 second' WHERE id=$1",[queued[0].id]);
 await worker.process(record.id);assert.equal(await confirmationStatus(pool,record.id),'sent');
 assert.equal(await worker.process(record.id),false);assert.equal(attempts,2);
 const sent=await ownerCheckout.guestResult(key);assert.equal(sent.emailStatus,'sent');assert.equal(sent.booking.address,undefined);
 
 assert.equal((await ownerCheckout.guestResult(key,{cancel:true})).confirmed,true);
 await assert.rejects(ownerCheckout.guestResult('a'.repeat(64)),/No matching checkout/);
 await assert.rejects(ownerCheckout.guestResult(result.reference),/No matching checkout/);
 await assert.rejects(ownerCheckout.start(ownerReq(33)),/already been used/);
});

test('scheduled arrival guide uses current private instructions only for a due paid booking, and sends once',async()=>{
 const req=request(0),res=await checkout.start(req),record=await complete(res.reference);
 const arrival={};
 for(const property of Object.keys(properties))arrival[property]={address:'Synthetic address',parking:'Synthetic parking',entry:'Synthetic entry'};
 const scheduledEnv={...env,DEFSTAR_CONFIRMATION_EMAIL_ENABLED:'true',RESEND_API_KEY:'synthetic-fixture',DEFSTAR_CONFIRMATION_FROM:'info@example.invalid',DEFSTAR_CONFIRMATION_REPLY_TO:'info@example.invalid',
  DEFSTAR_ARRIVAL_INSTRUCTIONS_JSON:JSON.stringify(arrival),DEFSTAR_COTTAGE_DOOR_CODE:'0123',DEFSTAR_BACK_HOUSE_DOOR_CODE:'9876'};
 let sent=0;
 const scheduled=createScheduledGuestEmailWorker({pool,env:scheduledEnv,config:{from:'info@example.invalid',replyTo:'info@example.invalid'},
  send:async(payload,key)=>{sent++;assert.equal(key,'guest-arrival:'+res.reference);assert.ok(payload.text.includes('9876'));assert.ok(payload.text.includes('Synthetic parking'));return 'fixture-arrival-id';}});
 await scheduled.run();await scheduled.run();assert.equal(sent,1);
 const {rows:[outbox]}=await db.query("SELECT * FROM defstar.email_outbox WHERE reservation_id=$1 AND notification_type='guest_arrival'",[record.id]);
 assert.equal(outbox.status,'sent');assert.equal(outbox.encrypted_payload,null);assert.equal(outbox.send_payload,null);
 const optout=marketingOptout({pool,secret:scheduledEnv.CHECKOUT_DIGEST_SECRET});
 const token=new URL(optout.link('test@example.invalid')).searchParams.get('token');
 assert.equal(optout.valid(token),true);assert.equal(optout.valid(token.slice(0,-1)+'!'),false);
 assert.equal(await optout.unsubscribe(token),true);assert.equal(await optout.optedOut(pool,'test@example.invalid'),true);
});


test('public checkout accepts ordinary guests without a discount after verification and protects inventory',async()=>{
 let otp;const req=request(40);
 const verification=createGuestVerification({pool,secret:env.CHECKOUT_DIGEST_SECRET,emailConfig:{from:'info@example.invalid',replyTo:'info@example.invalid'},
  send:async payload=>{otp=payload.text.match(/\b\d{8}\b/)[0];return 'fixture';}});
 const publicCheckout=createStripeCheckout({pool,load:async()=>({ranges:[],time:Date.now()}),env,stripe,mode:'live',taxQuote,paymentConfiguration:'pmc_Fixture',publicCheckout:true,frontendOrigin:'https://example.invalid'});
 await assert.rejects(publicCheckout.start(req),/Verify the guest email/);
 await verification.issue(req,'public-fixture-network');await verification.authorize({...req,verificationCode:otp},'public-fixture-network');
 const result=await publicCheckout.start(req);assert.equal(result.amountCents,req.expectedPrice.totalBeforeTaxes+req.expectedTaxCents);
 const req2=request(42);await verification.issue(req2,'public-fixture-network');await verification.authorize({...req2,verificationCode:otp},'public-fixture-network');
 await assert.rejects(publicCheckout.start(req2),/Another checkout is still pending/);
 await publicCheckout.guestResult(req.attemptKey,{cancel:true});
 const next=await publicCheckout.start(req2);assert.equal(next.amountCents,req2.expectedPrice.totalBeforeTaxes+req2.expectedTaxCents);
 await publicCheckout.guestResult(req2.attemptKey,{cancel:true});
});

test.after(async()=>db.close());
