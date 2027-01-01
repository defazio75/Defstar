import {createHmac} from 'node:crypto';
import {createCheckoutEngine,CheckoutError} from './checkout.mjs';
import {isManualTaxSnapshot,validateLiveTax} from '../live-tax-contract.mjs';
import {enqueueConfirmation,confirmationStatus} from './confirmation-outbox.mjs';
import {OWNER_TEST_CONFIGURATION} from '../owner-live-test.mjs';

const fail=(code,message)=>{throw new CheckoutError(code,message);};
const idOf=x=>typeof x==='string'?x:x?.id;
const validIntent=id=>typeof id==='string'&&/^pi_[A-Za-z0-9]+$/.test(id);
export function createStripeCheckout({pool,load,env,stripe,frontendOrigin,mode='test',taxQuote=null,paymentConfiguration=null,ownerTestOnly=false,ownerTestAllowed=false,publicCheckout=false,confirmationWorker=null}){
  if(!['test','live'].includes(mode))throw Error('Invalid payment mode');
  const live=mode==='live';
  const validSession=id=>typeof id==='string'&&new RegExp('^cs_'+mode+'_[A-Za-z0-9]+$').test(id);
  // Reconciliation can run with starts disabled (for existing live payments).
  const engine=live&&!taxQuote?null:createCheckoutEngine({pool,load,env,stripeMode:mode,taxQuote,paymentConfiguration,ownerTestOnly,ownerTestAllowed,publicCheckout});
  const tokenDigest=key=>createHmac('sha256',env.CHECKOUT_DIGEST_SECRET).update('attempt\0'+key).digest('hex');
  const select=`SELECT r.id,r.reference,r.property_slug,r.state AS reservation_state,
    r.check_in::text,r.check_out::text,r.guests,r.bringing_pets,r.lodging_cents,r.discount_cents,r.cleaning_cents,r.pet_fee_cents,
    r.security_required_cents,r.tax_cents,r.pre_tax_total_cents,g.email,p.name,s.state,s.session_id,s.amount_cents,s.expires_at,s.provider_mode,s.tax_snapshot,s.security_consent_at,s.payment_configuration
    FROM defstar.stripe_checkouts s JOIN defstar.reservations r ON r.id=s.reservation_id
    JOIN defstar.guests g ON g.id=r.guest_id JOIN defstar.properties p ON p.slug=r.property_slug`;
  async function lookup(key){
    if(typeof key!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(key))fail('INVALID','Invalid checkout attempt.');
    const {rows:[row]}=await pool.query(select+' JOIN defstar.checkout_attempts a ON a.reservation_id=r.id WHERE a.attempt_digest=$1 AND s.provider_mode=$2',[tokenDigest(key),mode]);
    if(!row)fail('NOT_FOUND','No matching checkout.');
    return row;
  }
  function response(row){
    return {reference:row.reference,state:row.state,mode,confirmed:row.state==='paid'&&['confirmed','checked_in','checked_out'].includes(row.reservation_state),
      amountCents:row.amount_cents,expiresAt:new Date(row.expires_at).toISOString()};
  }
  function params(row){
    const out={mode:'payment',customer_email:row.email,integration_identifier:'defstar-booking-kfmpzvha',
      client_reference_id:row.reference,'metadata[defstar_reference]':row.reference,'metadata[defstar_mode]':mode,
      'payment_intent_data[metadata][defstar_reference]':row.reference,'payment_intent_data[metadata][defstar_mode]':mode,expires_at:String(Math.floor(new Date(row.expires_at)/1000)),
      success_url:frontendOrigin+'/booking-result/?result=success',cancel_url:frontendOrigin+'/booking-result/?result=cancel',
      'automatic_tax[enabled]':'false','allow_promotion_codes':'false',...(live?{'adaptive_pricing[enabled]':'false'}:{})};
    if(live){
      // The owner-only $1 test uses account-default dynamic methods, with
      // no saved card and no authorization. Ordinary live bookings use a
      // card-only filter on Stripe's reviewed default dynamic methods. This
      // preserves card eligibility for the later manual authorization.
      if(row.payment_configuration===OWNER_TEST_CONFIGURATION){
        if(row.amount_cents!==100||row.security_required_cents!==0||row.cleaning_cents!==0||row.pet_fee_cents!==0)fail('PAYMENT_MISMATCH','Invalid owner test reservation.');
        out['adaptive_pricing[enabled]']='false';
      }else out['allowed_payment_method_types[0]']='card';
      if(row.security_required_cents===25000){
        if(!row.security_consent_at)fail('AGREEMENT_REQUIRED','Security authorization consent is missing.');
        out.customer_creation='always';out['payment_intent_data[setup_future_usage]']='off_session';
      }
    }
    const items=[[row.name+' — lodging (after discounts)',row.lodging_cents-row.discount_cents],['Cleaning fee',row.cleaning_cents],['Pet fee',row.pet_fee_cents]];
    if(live){
      // Only the new persisted manual tax snapshot may create a new live session.
      const snapshot=validateLiveTax(row.tax_snapshot,{slug:row.property_slug,start:row.check_in,end:row.check_out,price:{lodgingSubtotal:row.lodging_cents,discount:row.discount_cents,cleaningFeeCents:row.cleaning_cents,petFeeCents:row.pet_fee_cents,totalBeforeTaxes:row.pre_tax_total_cents}});
      if(snapshot.taxCents!==row.tax_cents||row.pre_tax_total_cents+snapshot.taxCents!==row.amount_cents)fail('PAYMENT_MISMATCH','Tax or payment amount could not be verified.');
      for(const [i,item] of snapshot.items.entries()){
        items.push([item.name+' ('+item.percentage+'%)',item.cents]);
        const key=i===0?'erie_lodging_tax_cents':'huron_lodging_tax_cents';
        out[`metadata[${key}]`]=String(item.cents);
        out[`payment_intent_data[metadata][${key}]`]=String(item.cents);
      }
      out['metadata[defstar_tax_mode]']=snapshot.mode;
      out['payment_intent_data[metadata][defstar_tax_mode]']=snapshot.mode;
    }
    const payableItems=items.filter(x=>x[1]>0);
    payableItems.forEach(([name,amount],i)=>{Object.assign(out,{
      [`line_items[${i}][price_data][currency]`]:'usd',
      [`line_items[${i}][price_data][product_data][name]`]:live?name:'TEST ONLY — '+name,
      [`line_items[${i}][price_data][unit_amount]`]:String(amount),
      [`line_items[${i}][quantity]`]:'1'});});
    return out;
  }
  function verifyOpenMethods(session,row){
    if(live&&row.payment_configuration!==OWNER_TEST_CONFIGURATION&&session.status==='open'&&
      (!Array.isArray(session.payment_method_types)||session.payment_method_types.length!==1||session.payment_method_types[0]!=='card'))
      fail('PAYMENT_MISMATCH','Card-only checkout could not be verified. Please contact DefStar.');
  }
  // Stripe is the source of payment truth; never use a browser redirect to confirm.
  function validate(session,row){
    if(!validSession(session?.id)||session.livemode!==live||session.mode!=='payment'||
      session.currency!=='usd'||session.amount_total!==row.amount_cents||
      session.client_reference_id!==row.reference||session.metadata?.defstar_reference!==row.reference||
      session.metadata?.defstar_mode!==mode||(row.session_id&&row.session_id!==session.id))
      fail('PAYMENT_MISMATCH',mode==='test'?'Test payment could not be verified.':'Payment could not be verified.');
    if(live){
      // DefStar's manual taxes are ordinary line items, so Stripe's own tax
      // amount must be zero and its subtotal includes both local taxes. Legacy
      // sessions (if any) keep their original verification contract.
      const manual=isManualTaxSnapshot(row.tax_snapshot);
      const legacy=!row.tax_snapshot?.mode&&row.tax_snapshot?.rates&&row.tax_snapshot.taxCents===row.tax_cents;
      if(!manual&&!legacy)fail('PAYMENT_MISMATCH','Unknown tax snapshot.');
      if(manual&&(row.tax_snapshot.taxCents!==row.tax_cents||row.pre_tax_total_cents+row.tax_cents!==row.amount_cents||
        session.metadata?.defstar_tax_mode!==row.tax_snapshot.mode||
        session.metadata?.erie_lodging_tax_cents!==String(row.tax_snapshot.items?.[0]?.cents)||
        session.metadata?.huron_lodging_tax_cents!==String(row.tax_snapshot.items?.[1]?.cents)))fail('PAYMENT_MISMATCH','Tax or payment amount could not be verified.');
      if(row.provider_mode!==mode||session.amount_subtotal!==(manual?row.amount_cents:row.pre_tax_total_cents)||session.total_details?.amount_tax!==(manual?0:row.tax_cents))fail('PAYMENT_MISMATCH','Tax or payment amount could not be verified.');
    }
  }
  async function apply(session){
    const ref=session?.metadata?.defstar_reference;
    if(session?.metadata?.defstar_mode!==mode||typeof ref!=='string')return null;
    const paid=live&&session.status==='complete'&&session.payment_status==='paid'&&validIntent(idOf(session.payment_intent));
    const intent=paid?await stripe.retrieveIntent(idOf(session.payment_intent)):null;
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      const {rows:[initial]}=await client.query(select+' WHERE r.reference=$1 AND s.provider_mode=$2',[ref,mode]);
      if(!initial){await client.query('COMMIT');return null;}
      await client.query('SELECT slug FROM defstar.properties WHERE slug=$1 FOR UPDATE',[initial.property_slug]);
      const {rows:[row]}=await client.query(select+' WHERE r.reference=$1 AND s.provider_mode=$2 FOR UPDATE OF s,r',[ref,mode]);
      validate(session,row);
      let result=response(row);
      // Terminal states are monotonic; replay/out-of-order events cannot release paid nights.
      if(row.state==='paid'||row.state==='expired'){
        // An impossible paid-after-expired observation is an operator incident, not a second booking.
        if(row.state==='expired'&&session.payment_status==='paid')fail('PAYMENT_MISMATCH','An expired test payment requires review.');
        await client.query('COMMIT');return result;
      }
      if(row.reservation_state!=='held')fail('PAYMENT_MISMATCH','Reservation requires review.');
      if(session.status==='complete'&&session.payment_status==='paid'&&validIntent(idOf(session.payment_intent))){
        if(live&&(intent.id!==idOf(session.payment_intent)||intent.livemode!==true||intent.status!=='succeeded'||intent.currency!=='usd'||intent.amount!==row.amount_cents||intent.amount_received!==row.amount_cents||intent.metadata?.defstar_reference!==row.reference||intent.metadata?.defstar_mode!==mode))fail('PAYMENT_MISMATCH','Stripe PaymentIntent could not be verified.');
        await client.query("UPDATE defstar.stripe_checkouts SET state='paid',session_id=$2,payment_intent_id=$3 WHERE reservation_id=$1",[row.id,session.id,idOf(session.payment_intent)]);
        await client.query(`INSERT INTO defstar.payments(reservation_id,provider,kind,status,amount_cents,provider_reference,idempotency_key,resolved_at)
          VALUES($1,'stripe','full_payment','succeeded',$2,$3,$4,clock_timestamp())`,[row.id,row.amount_cents,idOf(session.payment_intent),'stripe-'+mode+':'+row.reference]);
        await client.query("UPDATE defstar.reservations SET state='confirmed',updated_at=clock_timestamp() WHERE id=$1",[row.id]);
        if(live&&row.security_required_cents===25000){
          const customer=idOf(session.customer),method=intent.payment_method;
          const saved=Boolean(row.security_consent_at&&/^cus_[A-Za-z0-9]+$/.test(customer||'')&&idOf(intent.customer)===customer&&method?.type==='card'&&idOf(method.customer)===customer&&/^pm_[A-Za-z0-9]+$/.test(idOf(method)||'')&&intent.setup_future_usage==='off_session');
          await client.query(`INSERT INTO defstar.security_authorizations(reservation_id,status,stripe_customer_id,stripe_payment_method_id,consent_recorded_at,planned_authorization_at,scheduled_release_at,idempotency_key,provider_mode,review_reason)
            VALUES($1,$2,$3,$4,$5,($6::date+time '15:00') AT TIME ZONE 'America/New_York',(($7::date+time '10:00') AT TIME ZONE 'America/New_York')+interval '48 hours',$8,'live',$9)`,
            [row.id,saved?'scheduled':'failed',saved?customer:null,saved?idOf(method):null,row.security_consent_at,row.check_in,row.check_out,'security-live:'+row.reference,saved?null:'Saved card or consent could not be verified; contact guest.']);
        }
        await client.query("INSERT INTO defstar.reservation_events(reservation_id,event_type,actor) VALUES($1,$2,'stripe')",[row.id,'stripe_'+mode+'_payment_confirmed']);
        if(live)await enqueueConfirmation(client,row);
        result={...result,state:'paid',confirmed:true};
      }else if(session.status==='expired'&&session.payment_status==='unpaid'){
        await client.query("UPDATE defstar.stripe_checkouts SET state='expired',session_id=$2 WHERE reservation_id=$1",[row.id,session.id]);
        await client.query("UPDATE defstar.reservations SET state='expired',updated_at=clock_timestamp() WHERE id=$1",[row.id]);
        await client.query("INSERT INTO defstar.reservation_events(reservation_id,event_type,actor) VALUES($1,$2,'stripe')",[row.id,'stripe_'+mode+'_checkout_expired']);
        result={...result,state:'expired'};
      }else{
        // An unrecognized or payment-pending response stays blocked, never released.
        const state=session.status==='open'&&session.payment_status==='unpaid'?'open':'review';
        await client.query('UPDATE defstar.stripe_checkouts SET state=$2,session_id=$3 WHERE reservation_id=$1',[row.id,state,session.id]);
        result={...result,state};
      }
      await client.query('COMMIT');return result;
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
  }
  async function start(input){
    // Idempotency check and server price/availability validation precede any Stripe creation.
    if(!engine)fail('NOT_CONFIGURED','Live checkout is awaiting verified taxes.');
    await engine.createHold(input);
    const row=await lookup(input.attemptKey);
    if(ownerTestOnly&&(row.payment_configuration!==OWNER_TEST_CONFIGURATION||row.amount_cents!==100||row.security_required_cents!==0))fail('PAYMENT_MISMATCH','Invalid owner test checkout.');
    let session;
    if(row.session_id)session=await stripe.retrieve(row.session_id);
    else{
      // The request parameters and expiry are stable across retries. If Stripe's
      // response is lost, retry the same idempotency key, never create a new one.
      if(new Date(row.expires_at).getTime()-Date.now()<31*60000)fail('HOLD_EXPIRED','Checkout requires reconciliation. Please contact DefStar.');
      session=await stripe.create(params(row),'defstar-'+mode+'-'+row.reference);
    }
    validate(session,row);
    const result=await apply(session);
    if(result.state!=='open')return result;
    verifyOpenMethods(session,row);
    const url=new URL(session.url);
    if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.username||url.password)fail('PAYMENT_MISMATCH','Unexpected checkout destination.');
    return {...result,checkoutUrl:url.href};
  }
  async function status(key,{cancel=false,includeCheckoutUrl=false}={}){
    const row=await lookup(key);
    if(!row.session_id||row.state==='paid'||row.state==='expired')return response(row);
    let session=await stripe.retrieve(row.session_id);validate(session,row);
    if(cancel&&session.status==='open'){
      try{await stripe.expire(row.session_id);}catch{/* Stripe may have completed concurrently; retrieve truth below. */}
      session=await stripe.retrieve(row.session_id);
    }
    const result=await apply(session);
    if(includeCheckoutUrl&&result?.state==='open'&&session.url){
      verifyOpenMethods(session,row);
      const url=new URL(session.url);
      if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.username||url.password||url.port)fail('PAYMENT_MISMATCH','Unexpected checkout destination.');
      return {...result,checkoutUrl:url.href};
    }
    return result;
  }
  // The browser's random checkout-attempt capability identifies exactly one
  // record. Never use a reservation reference or success query string as auth.
  async function guestResult(key,{cancel=false}={}){
    if(!live||typeof key!=='string'||! /^[a-f0-9]{64}$/.test(key))fail('NOT_FOUND','No matching checkout.');
    const verified=await status(key,{cancel,includeCheckoutUrl:true});
    const row=await lookup(key);
    const result=response(row);
    if(row.reservation_state==='cancelled')return {...result,state:'cancelled'};
    if(!result.confirmed)return {...result,...(verified?.checkoutUrl&&result.state==='open'?{checkoutUrl:verified.checkoutUrl}:{})};
    const {rows:[agreement]}=await pool.query('SELECT version,terms FROM defstar.reservation_agreements WHERE reservation_id=$1',[row.id]);
    if(!agreement?.terms)fail('PAYMENT_MISMATCH','Reservation details could not be verified.');
    let emailStatus='pending';
    try{
      if(confirmationWorker)await confirmationWorker.process(row.id);
      emailStatus=await confirmationStatus(pool,row.id);
      if(emailStatus==='pending'&&!confirmationWorker?.configured)emailStatus='not_configured';
    }catch{console.error('Guest confirmation status unavailable');}
    return {...result,emailStatus,booking:{
      propertySlug:row.property_slug,propertyName:row.name,checkIn:row.check_in,checkOut:row.check_out,
      guests:row.guests,bringingPets:row.bringing_pets,
      lodgingCents:row.lodging_cents,discountCents:row.discount_cents,cleaningCents:row.cleaning_cents,petFeeCents:row.pet_fee_cents,
      taxCents:row.tax_cents,taxItems:isManualTaxSnapshot(row.tax_snapshot)?row.tax_snapshot.items:[],
      securityAuthorizationCents:row.security_required_cents,agreementVersion:agreement.version,terms:agreement.terms
    }};
  }
  async function webhook(event){
    if(!['checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed'].includes(event.type))return;
    const session=event.data?.object;
    if(!validSession(session?.id)||session.metadata?.defstar_mode!==mode)return;
    const result=await apply(await stripe.retrieve(session.id));
    // Payment is committed before email delivery. A failed notification must
    // not undo or fail the verified reservation. Reconciliation retries it.
    if(live&&result?.confirmed&&confirmationWorker?.configured)try{
      const {rows:[reservation]}=await pool.query('SELECT id FROM defstar.reservations WHERE reference=$1',[result.reference]);
      if(reservation)await confirmationWorker.process(reservation.id);
    }catch{console.error('Guest confirmation queue unavailable');}
  }
  async function reconcile(){
    const {rows}=await pool.query("SELECT session_id FROM defstar.stripe_checkouts WHERE state IN ('open','review') AND session_id IS NOT NULL AND provider_mode=$1 ORDER BY expires_at LIMIT 100",[mode]);
    for(const row of rows){try{await apply(await stripe.retrieve(row.session_id));}catch{console.error('Stripe session reconciliation failed');}}
  }
  return {start,status,guestResult,webhook,reconcile};
}
