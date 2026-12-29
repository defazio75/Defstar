import {createHmac} from 'node:crypto';
import {createCheckoutEngine,CheckoutError} from './checkout.mjs';

const fail=(code,message)=>{throw new CheckoutError(code,message);};
const validSession=id=>typeof id==='string'&&/^cs_test_[A-Za-z0-9]+$/.test(id);
const validIntent=id=>typeof id==='string'&&/^pi_[A-Za-z0-9]+$/.test(id);
export function createStripeCheckout({pool,load,env,stripe,frontendOrigin}){
  const engine=createCheckoutEngine({pool,load,env,stripePreview:true});
  const tokenDigest=key=>createHmac('sha256',env.CHECKOUT_DIGEST_SECRET).update('attempt\0'+key).digest('hex');
  const select=`SELECT r.id,r.reference,r.property_slug,r.state AS reservation_state,
    r.check_in::text,r.check_out::text,r.lodging_cents,r.discount_cents,r.cleaning_cents,r.pet_fee_cents,
    r.security_required_cents,g.email,p.name,s.state,s.session_id,s.amount_cents,s.expires_at
    FROM defstar.stripe_checkouts s JOIN defstar.reservations r ON r.id=s.reservation_id
    JOIN defstar.guests g ON g.id=r.guest_id JOIN defstar.properties p ON p.slug=r.property_slug`;
  async function lookup(key){
    if(typeof key!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(key))fail('INVALID','Invalid checkout attempt.');
    const {rows:[row]}=await pool.query(select+' JOIN defstar.checkout_attempts a ON a.reservation_id=r.id WHERE a.attempt_digest=$1',[tokenDigest(key)]);
    if(!row)fail('NOT_FOUND','No matching test checkout.');
    return row;
  }
  function response(row){
    return {reference:row.reference,state:row.state,mode:'test',confirmed:row.state==='paid'&&row.reservation_state==='confirmed',
      amountCents:row.amount_cents,expiresAt:new Date(row.expires_at).toISOString()};
  }
  function params(row){
    const out={mode:'payment','payment_method_types[0]':'card',customer_email:row.email,
      client_reference_id:row.reference,'metadata[defstar_reference]':row.reference,'metadata[defstar_mode]':'test',
      'payment_intent_data[metadata][defstar_reference]':row.reference,expires_at:String(Math.floor(new Date(row.expires_at)/1000)),
      success_url:frontendOrigin+'/booking-result/?result=success',cancel_url:frontendOrigin+'/booking-result/?result=cancel',
      'automatic_tax[enabled]':'false','allow_promotion_codes':'false'};
    const items=[[row.name+' — lodging (after discounts)',row.lodging_cents-row.discount_cents],['Cleaning fee',row.cleaning_cents],['Pet fee',row.pet_fee_cents]].filter(x=>x[1]>0);
    items.forEach(([name,amount],i)=>Object.assign(out,{
      [`line_items[${i}][price_data][currency]`]:'usd',
      [`line_items[${i}][price_data][product_data][name]`]:'TEST ONLY — '+name,
      [`line_items[${i}][price_data][unit_amount]`]:String(amount),
      [`line_items[${i}][quantity]`]:'1'}));
    return out;
  }
  // Stripe is the source of payment truth; never use a browser redirect to confirm.
  function validate(session,row){
    if(!validSession(session?.id)||session.livemode!==false||session.mode!=='payment'||
      session.currency!=='usd'||session.amount_total!==row.amount_cents||
      session.client_reference_id!==row.reference||session.metadata?.defstar_reference!==row.reference||
      session.metadata?.defstar_mode!=='test'||(row.session_id&&row.session_id!==session.id))
      fail('PAYMENT_MISMATCH','Test payment could not be verified.');
  }
  async function apply(session){
    const ref=session?.metadata?.defstar_reference;
    if(session?.metadata?.defstar_mode!=='test'||typeof ref!=='string')return null;
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      const {rows:[initial]}=await client.query(select+' WHERE r.reference=$1',[ref]);
      if(!initial){await client.query('COMMIT');return null;}
      await client.query('SELECT slug FROM defstar.properties WHERE slug=$1 FOR UPDATE',[initial.property_slug]);
      const {rows:[row]}=await client.query(select+' WHERE r.reference=$1 FOR UPDATE OF s,r',[ref]);
      validate(session,row);
      let result=response(row);
      // Terminal states are monotonic; replay/out-of-order events cannot release paid nights.
      if(row.state==='paid'||row.state==='expired'){
        // An impossible paid-after-expired observation is an operator incident, not a second booking.
        if(row.state==='expired'&&session.payment_status==='paid')fail('PAYMENT_MISMATCH','An expired test payment requires review.');
        await client.query('COMMIT');return result;
      }
      if(row.reservation_state!=='held')fail('PAYMENT_MISMATCH','Reservation requires review.');
      if(session.status==='complete'&&session.payment_status==='paid'&&validIntent(session.payment_intent)){
        await client.query("UPDATE defstar.stripe_checkouts SET state='paid',session_id=$2,payment_intent_id=$3 WHERE reservation_id=$1",[row.id,session.id,session.payment_intent]);
        await client.query(`INSERT INTO defstar.payments(reservation_id,provider,kind,status,amount_cents,provider_reference,idempotency_key,resolved_at)
          VALUES($1,'stripe','full_payment','succeeded',$2,$3,$4,clock_timestamp())`,[row.id,row.amount_cents,session.payment_intent,'stripe-test:'+row.reference]);
        await client.query("UPDATE defstar.reservations SET state='confirmed',updated_at=clock_timestamp() WHERE id=$1",[row.id]);
        await client.query("INSERT INTO defstar.reservation_events(reservation_id,event_type,actor) VALUES($1,'stripe_test_payment_confirmed','stripe')",[row.id]);
        result={...result,state:'paid',confirmed:true};
      }else if(session.status==='expired'&&session.payment_status==='unpaid'){
        await client.query("UPDATE defstar.stripe_checkouts SET state='expired',session_id=$2 WHERE reservation_id=$1",[row.id,session.id]);
        await client.query("UPDATE defstar.reservations SET state='expired',updated_at=clock_timestamp() WHERE id=$1",[row.id]);
        await client.query("INSERT INTO defstar.reservation_events(reservation_id,event_type,actor) VALUES($1,'stripe_test_checkout_expired','stripe')",[row.id]);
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
    await engine.createHold(input);
    const row=await lookup(input.attemptKey);
    let session;
    if(row.session_id)session=await stripe.retrieve(row.session_id);
    else{
      // The request parameters and expiry are stable across retries. If Stripe's
      // response is lost, retry the same idempotency key, never create a new one.
      if(new Date(row.expires_at).getTime()-Date.now()<31*60000)fail('HOLD_EXPIRED','Test checkout requires reconciliation. Contact the tester.');
      session=await stripe.create(params(row),'defstar-test-'+row.reference);
    }
    validate(session,row);
    const result=await apply(session);
    if(result.state!=='open')return result;
    const url=new URL(session.url);
    if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.username||url.password)fail('PAYMENT_MISMATCH','Unexpected checkout destination.');
    return {...result,checkoutUrl:url.href};
  }
  async function status(key,{cancel=false}={}){
    const row=await lookup(key);
    if(!row.session_id||row.state==='paid'||row.state==='expired')return response(row);
    let session=await stripe.retrieve(row.session_id);validate(session,row);
    if(cancel&&session.status==='open'){
      try{await stripe.expire(row.session_id);}catch{/* Stripe may have completed concurrently; retrieve truth below. */}
      session=await stripe.retrieve(row.session_id);
    }
    return await apply(session);
  }
  async function webhook(event){
    if(!['checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed'].includes(event.type))return;
    const session=event.data?.object;
    if(!validSession(session?.id)||session.metadata?.defstar_mode!=='test')return;
    await apply(await stripe.retrieve(session.id));
  }
  async function reconcile(){
    const {rows}=await pool.query("SELECT session_id FROM defstar.stripe_checkouts WHERE state IN ('open','review') AND session_id IS NOT NULL ORDER BY expires_at LIMIT 100");
    for(const row of rows){try{await apply(await stripe.retrieve(row.session_id));}catch{console.error('Test Stripe session reconciliation failed');}}
  }
  return {start,status,webhook,reconcile};
}
