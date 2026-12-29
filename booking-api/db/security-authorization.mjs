/**
 * Separate, manual-capture incidental authorization. There is intentionally
 * no capture API in this worker. Provider IDs and consent are verified.
 * This requires a durable scheduler; leave disabled on a sleeping free service.
 */
const amount=25000;
const idOf=v=>typeof v==='string'?v:v?.id;
const eligible=new Set(['confirmed','checked_in']);
const terminal=new Set(['released','expired','failed','captured']);
const intentId=id=>typeof id==='string'&&/^pi_[A-Za-z0-9]+$/.test(id);
const date=v=>new Date(v).getTime();
const requiredFields=row=>row.amount_cents===amount&&row.consent_recorded_at&&
  /^cus_[A-Za-z0-9]+$/.test(row.stripe_customer_id||'')&&/^pm_[A-Za-z0-9]+$/.test(row.stripe_payment_method_id||'');
function validate(pi,row,mode){
  if(!intentId(pi?.id)||pi.livemode!==(mode==='live')||pi.amount!==amount||pi.currency!=='usd'||
    pi.capture_method!=='manual'||idOf(pi.customer)!==row.stripe_customer_id||
    (idOf(pi.payment_method)!==row.stripe_payment_method_id&&(!row.stripe_payment_intent_id||!['canceled','requires_payment_method'].includes(pi.status)||idOf(pi.payment_method)!=null))||
    pi.metadata?.defstar_security_id!==row.id||pi.metadata?.defstar_mode!==mode||
    (row.stripe_payment_intent_id&&pi.id!==row.stripe_payment_intent_id)){
    throw Error('Security authorization verification failed');
  }
}
export function createSecurityWorker({pool,stripe,mode='live',clock=()=>Date.now(),extendedAuthorization=false}){
  if(!['test','live'].includes(mode))throw Error('Invalid authorization mode');
  const select=`SELECT a.*,r.state AS reservation_state,r.security_required_cents,r.checkout_completed_at AS actual_checkout,
     r.reference,((r.check_out+time '10:00') AT TIME ZONE 'America/New_York') AS scheduled_checkout
     FROM defstar.security_authorizations a JOIN defstar.reservations r ON r.id=a.reservation_id`;
  async function lock(id,fn){
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      const {rows:[row]}=await client.query(select+' WHERE a.id=$1 AND a.provider_mode=$2 FOR UPDATE OF a,r',[id,mode]);
      if(row)await fn(client,row);
      await client.query('COMMIT');
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
  }
  async function change(client,row,status,reason=null){
    await client.query('UPDATE defstar.security_authorizations SET status=$2,review_reason=$3 WHERE id=$1',[row.id,status,reason]);
  }
  async function apply(client,row,pi){
    validate(pi,row,mode);
    const now=clock();
    if(pi.status==='requires_capture'){
      const captureBefore=Number(pi.latest_charge?.payment_method_details?.card?.capture_before)*1000;
      if(pi.amount_capturable!==amount||pi.amount_received!==0||!Number.isFinite(captureBefore)||captureBefore<=now){
        // Keep tracking the known intent; no capture or second authorization.
        await change(client,row,'authorizing','Provider authorization details need verification.');
        return;
      }
      const target=Math.max(date(row.scheduled_release_at),row.actual_checkout?date(row.actual_checkout)+48*3600000:0);
      const shortfall=captureBefore<target;
      await client.query(`UPDATE defstar.security_authorizations SET status=$2,authorized_at=COALESCE(authorized_at,$6::timestamptz),
        capture_before=$3,coverage_shortfall=$4,review_reason=$5 WHERE id=$1`,
        [row.id,row.status==='release_pending'?'release_pending':row.status==='review'?'review':'authorized',new Date(captureBefore),shortfall,
          shortfall?'Authorization expires before planned release; operator review required.':row.status==='review'?row.review_reason:null,new Date(now)]);
    }else if(pi.status==='canceled'){
      // Expiry, operator cancellation or a completed release request. Never
      // report a deliberately released hold before policy release time.
      const due=Math.max(date(row.scheduled_release_at),row.actual_checkout?date(row.actual_checkout)+48*3600000:0);
      const normalRelease=row.authorized_at&&row.status==='release_pending'&&(now>=due||row.reservation_state==='cancelled');
      if(normalRelease){
        await client.query("UPDATE defstar.security_authorizations SET status='released',released_at=$2,review_reason=NULL WHERE id=$1",[row.id,new Date(now)]);
      }else await change(client,row,'expired','Stripe cancelled or expired the authorization.');
    }else if(pi.status==='requires_payment_method'||pi.status==='requires_action'){
      // A guest must provide/reauthenticate a card rather than automatic retries.
      await change(client,row,'failed','Authorization unsuccessful; contact guest for a new card or authentication.');
    }else if(pi.status==='succeeded'||pi.amount_received>0){
      // Capture must never be triggered here; externally captured money is an
      // incident, not a successful incidental hold. Keep for operator review.
      await client.query("UPDATE defstar.security_authorizations SET review_reason='Unexpected captured funds; immediate operator review required.' WHERE id=$1",[row.id]);
    }
  }
  async function process(id){
    // Persist the first-attempt time BEFORE any network mutation. Same key
    // within Stripe's idempotency window; never recreate after an ambiguous day.
    await lock(id,async(client,row)=>{
      if(row.status==='scheduled'&&date(row.planned_authorization_at)<=clock()){
        if(!eligible.has(row.reservation_state)||row.security_required_cents!==amount||!requiredFields(row)||clock()>=date(row.scheduled_checkout)){
          await change(client,row,'failed','Authorization is not eligible or its window has passed.');return;
        }
        await client.query("UPDATE defstar.security_authorizations SET status='authorizing',authorization_started_at=$2 WHERE id=$1",[id,new Date(clock())]);
      }
    });
    await lock(id,async(client,row)=>{
      if(terminal.has(row.status)||row.status==='scheduled')return;
      let pi;
      if(row.status==='authorizing'){
        if(!requiredFields(row)||!eligible.has(row.reservation_state)||clock()>=date(row.scheduled_checkout)){
          if(!row.stripe_payment_intent_id){await change(client,row,'failed','Authorization no longer eligible; reconcile any unknown provider creation.');return;}
          pi=await stripe.retrieveIntent(row.stripe_payment_intent_id);validate(pi,row,mode);
          // A canceled reservation must not be newly authorized.
          if(pi.status==='requires_confirmation')await stripe.cancelIntent(pi.id,row.idempotency_key+':cancel');
          else await apply(client,row,pi);
          return;
        }
        if(!row.stripe_payment_intent_id){
          if(!row.authorization_started_at||clock()-date(row.authorization_started_at)>20*3600000){
            await change(client,row,'failed','Unknown authorization creation; manual Stripe reconciliation required.');return;
          }
          const params={amount:String(amount),currency:'usd',capture_method:'manual',customer:row.stripe_customer_id,
            payment_method:row.stripe_payment_method_id,confirm:'false','allowed_payment_method_types[0]':'card',
            'metadata[defstar_security_id]':row.id,'metadata[defstar_mode]':mode};
          if(extendedAuthorization)params['payment_method_options[card][request_extended_authorization]']='if_available';
          pi=await stripe.createIntent(params,row.idempotency_key+':create');
          validate(pi,row,mode);
          await client.query('UPDATE defstar.security_authorizations SET stripe_payment_intent_id=$2 WHERE id=$1',[id,pi.id]);
          // Commit the provider ID before any confirmation on a later pass.
          return;
        }
        pi=await stripe.retrieveIntent(row.stripe_payment_intent_id);validate(pi,row,mode);
        if(pi.status==='requires_confirmation'){
          try{await stripe.confirmIntent(pi.id,{off_session:'true'},row.idempotency_key+':confirm');}
          catch{/* Retrieve provider truth; never create a replacement. */}
          pi=await stripe.retrieveIntent(pi.id);
        }
        await apply(client,row,pi);
      }else if(row.stripe_payment_intent_id){
        pi=await stripe.retrieveIntent(row.stripe_payment_intent_id);validate(pi,row,mode);
        if(row.status==='authorized'&&pi.status==='requires_capture'){
          const due=Math.max(date(row.scheduled_release_at),row.actual_checkout?date(row.actual_checkout)+48*3600000:0);
          if(clock()>=due||row.reservation_state==='cancelled'){
            // Persist release_pending first; network cancellation next pass.
            await change(client,row,'release_pending');return;
          }
        }
        if(row.status==='release_pending'&&pi.status==='requires_capture'){
          const due=Math.max(date(row.scheduled_release_at),row.actual_checkout?date(row.actual_checkout)+48*3600000:0);
          if(clock()<due&&row.reservation_state!=='cancelled')return;
          await stripe.cancelIntent(pi.id,row.idempotency_key+':cancel');
          pi=await stripe.retrieveIntent(pi.id);
        }
        await apply(client,row,pi);
      }
    });
  }
  async function run(){
    const {rows}=await pool.query(`SELECT id FROM defstar.security_authorizations WHERE provider_mode=$1 AND
      ((status='scheduled' AND planned_authorization_at<=clock_timestamp()) OR status IN ('authorizing','authorized','review','release_pending'))
      ORDER BY CASE WHEN status='release_pending' THEN 0 WHEN status='authorizing' THEN 1 ELSE 2 END,
      planned_authorization_at LIMIT 100`,[mode]);
    for(const {id} of rows){try{await process(id);}catch{console.error('Security authorization requires reconciliation');}}
  }
  async function webhook(event){
    if(!['payment_intent.amount_capturable_updated','payment_intent.canceled','payment_intent.payment_failed','payment_intent.succeeded'].includes(event.type))return;
    const obj=event.data?.object,id=obj?.metadata?.defstar_security_id;
    if(obj?.metadata?.defstar_mode!==mode||typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id)||!intentId(obj?.id))return;
    // Never let a webhook trigger a new hold. Only reconcile an existing ID.
    await lock(id,async(client,row)=>{
      if(terminal.has(row.status)||row.stripe_payment_intent_id!==obj.id)return;
      await apply(client,row,await stripe.retrieveIntent(obj.id));
    });
  }
  return {run,process,webhook};
}
