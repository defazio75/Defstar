import {createCipheriv,createDecipheriv,createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {arrivalMessage,managedArrivalConfig,checkoutMessage,checkoutSecurityMessage,resendSender} from '../confirmation-email.mjs';
import {readEmailTemplates} from '../email-template-copy.mjs';
const safeId=/^[a-f0-9]{64}$/;
const origin='https://defstar-booking-api.onrender.com';
const dateLocal="(clock_timestamp() AT TIME ZONE 'America/New_York')::date";
const arrivalDue="clock_timestamp()>=(r.check_in-1+time '10:00') AT TIME ZONE 'America/New_York' AND r.check_in>="+dateLocal;
const checkoutDue="clock_timestamp()>=(r.check_out+time '10:00') AT TIME ZONE 'America/New_York' AND r.check_out>="+dateLocal;
const paid="s.provider_mode='live' AND s.state='paid'";
export function marketingOptout({pool,secret}){
 const hash=(scope,value)=>createHmac('sha256',secret).update(scope+'\0'+value).digest('hex');
 const emailDigest=email=>hash('marketing-email',email.trim().toLowerCase());
 const token=email=>{const digest=emailDigest(email);return digest+'.'+hash('marketing-unsubscribe',digest);};
 const valid=value=>{if(typeof value!=='string'||value.length!==129)return false;const [digest,signature]=value.split('.');return safeId.test(digest)&&safeId.test(signature)&&timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(hash('marketing-unsubscribe',digest),'hex'));};
 return {emailDigest,link:email=>origin+'/v1/email/unsubscribe?token='+token(email),
  optedOut:async(client,email)=>Boolean((await client.query('SELECT email_digest FROM defstar.marketing_email_optouts WHERE email_digest=$1',[emailDigest(email)])).rows.length),
  valid,async unsubscribe(value){if(!valid(value))return false;await pool.query('INSERT INTO defstar.marketing_email_optouts(email_digest) VALUES($1) ON CONFLICT DO NOTHING',[value.split('.')[0]]);return true;}};
}
function sealKey(secret){return createHmac('sha256',secret).update('defstar-scheduled-email-v1').digest();}
function encrypt(secret,id,payload){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',sealKey(secret),iv);cipher.setAAD(Buffer.from(id));
 const contents=Buffer.concat([cipher.update(JSON.stringify(payload)),cipher.final()]);
 return [iv,cipher.getAuthTag(),contents].map(b=>b.toString('base64url')).join('.');
}
function decrypt(secret,id,value){
 const [iv,tag,body]=value.split('.').map(v=>Buffer.from(v,'base64url'));
 const cipher=createDecipheriv('aes-256-gcm',sealKey(secret),iv);cipher.setAAD(Buffer.from(id));cipher.setAuthTag(tag);
 return JSON.parse(Buffer.concat([cipher.update(body),cipher.final()]).toString('utf8'));
}
function transactionalCheckout(row,config){
 return {from:'DefStar Management <'+config.from+'>',to:[row.recipient],reply_to:config.replyTo,
 subject:'Thank you for staying with DefStar Management',
 text:'Thank you for staying at '+row.name+'! We hope you had a wonderful visit.\n\nReservation: '+row.reference+'\n\n'+checkoutSecurityMessage(row)+'\n\nQuestions? Reply to this email or call (312) 391-8202. Safe travels! — DefStar Management'};
}
// Due rows are discovered from the current reservation dates, not from a future
// in-memory timer or an email scheduled months ago. Cancelled stays are excluded.
export function createScheduledGuestEmailWorker({pool,env,config,send=config?resendSender(config):null}){
 const secret=env.CHECKOUT_DIGEST_SECRET;
 const enabled=Boolean(config&&send&&typeof secret==='string'&&secret.length>=32);
 const optout=enabled?marketingOptout({pool,secret}):null;
 async function enqueue(){
  await pool.query(`INSERT INTO defstar.email_outbox(reservation_id,notification_type,recipient,dedupe_key)
   SELECT r.id,'guest_arrival',g.email,'guest-arrival:'||r.reference FROM defstar.reservations r JOIN defstar.stripe_checkouts s ON s.reservation_id=r.id
    JOIN defstar.guests g ON g.id=r.guest_id WHERE ${paid} AND r.state='confirmed' AND ${arrivalDue}
   UNION ALL SELECT r.id,'guest_checkout',g.email,'guest-checkout:'||r.reference FROM defstar.reservations r JOIN defstar.stripe_checkouts s ON s.reservation_id=r.id
    JOIN defstar.guests g ON g.id=r.guest_id WHERE ${paid} AND r.state IN ('confirmed','checked_in','checked_out') AND ${checkoutDue}
   ON CONFLICT(dedupe_key) DO NOTHING`);
 }
 async function process(){
  const client=await pool.connect();let job;
  try{
   await client.query('BEGIN');
   const {rows:[row]}=await client.query(`SELECT o.*,g.email AS current_email,r.reference,r.property_slug,r.check_in::text,r.check_out::text,r.guests,r.bringing_pets,
    r.lodging_cents,r.discount_cents,r.cleaning_cents,r.pet_fee_cents,r.tax_cents,r.security_required_cents,p.name,s.amount_cents,s.tax_snapshot,a.terms,
    (SELECT status FROM defstar.security_authorizations sa WHERE sa.reservation_id=r.id ORDER BY created_at DESC LIMIT 1) AS security_status
    FROM defstar.email_outbox o JOIN defstar.reservations r ON r.id=o.reservation_id
    JOIN defstar.guests g ON g.id=r.guest_id JOIN defstar.properties p ON p.slug=r.property_slug
    JOIN defstar.stripe_checkouts s ON s.reservation_id=r.id JOIN defstar.reservation_agreements a ON a.reservation_id=r.id
    WHERE o.status IN ('pending','failed','sending') AND o.next_attempt_at<=now()
    AND (o.first_attempt_at IS NULL OR o.first_attempt_at>now()-interval '23 hours') AND ${paid}
    AND ((o.notification_type='guest_arrival' AND r.state='confirmed' AND ${arrivalDue}) OR
         (o.notification_type='guest_checkout' AND r.state IN ('confirmed','checked_in','checked_out') AND ${checkoutDue}))
    ORDER BY o.created_at LIMIT 1 FOR UPDATE OF o SKIP LOCKED`);
   if(!row){await client.query('COMMIT');return false;}
   // Never retry a frozen email to a superseded address.
   if(row.encrypted_payload&&row.recipient!==row.current_email){await client.query("UPDATE defstar.email_outbox SET status='failed',next_attempt_at=now()+interval '2 days' WHERE id=$1",[row.id]);await client.query('COMMIT');return true;}
   let payload;const recipient=row.current_email;
   const snapshot={property:row.property_slug,start:row.check_in,end:row.check_out,recipient};
   if(row.encrypted_payload){
    const previous=decrypt(secret,row.id,row.encrypted_payload);
    if(JSON.stringify(previous.snapshot)!==JSON.stringify(snapshot)||
       (row.notification_type==='guest_checkout'&&previous.promotional&&await optout.optedOut(client,recipient))){
      await client.query("UPDATE defstar.email_outbox SET status='failed',next_attempt_at=now()+interval '2 days' WHERE id=$1",[row.id]);await client.query('COMMIT');return true;
    }
    payload=previous.payload;
   }
   else if(row.notification_type==='guest_arrival'){
    const arrival=await managedArrivalConfig(client,env);if(!arrival)throw Error('Arrival instructions not configured');
    payload=arrivalMessage({...row,recipient},{...arrival,templates:await readEmailTemplates(client)});
   }else if(env.DEFSTAR_MARKETING_POSTAL_ADDRESS?.trim()&&!await optout.optedOut(client,recipient)){
    payload=checkoutMessage({...row,recipient},{...config,templates:await readEmailTemplates(client),
      marketingFooter:{postalAddress:env.DEFSTAR_MARKETING_POSTAL_ADDRESS,unsubscribeUrl:optout.link(recipient)}});
   }else payload=transactionalCheckout({...row,recipient},config);
   const lease=randomUUID();
   await client.query(`UPDATE defstar.email_outbox SET status='sending',recipient=$2,attempts=attempts+1,lease_token=$3,
    first_attempt_at=coalesce(first_attempt_at,now()),next_attempt_at=now()+interval '2 minutes',encrypted_payload=$4 WHERE id=$1`,
    [row.id,recipient,lease,row.encrypted_payload||encrypt(secret,row.id,{payload,snapshot,promotional:row.notification_type==='guest_checkout'&&Boolean(payload.html)})]);
   await client.query('COMMIT');job={id:row.id,key:row.dedupe_key,lease,payload,type:row.notification_type,recipient};
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
  try{
   // Recheck current dates, status and email just before transmission. In the
   // tiny interval between this check and provider acceptance a cancellation
   // may still race; door codes should be rotated after cancellations.
   const {rows:[eligible]}=await pool.query(`SELECT o.id FROM defstar.email_outbox o JOIN defstar.reservations r ON r.id=o.reservation_id
    JOIN defstar.guests g ON g.id=r.guest_id JOIN defstar.stripe_checkouts s ON s.reservation_id=r.id WHERE o.id=$1 AND o.lease_token=$2 AND g.email=$3 AND ${paid}
    AND ((o.notification_type='guest_arrival' AND r.state='confirmed' AND ${arrivalDue}) OR
         (o.notification_type='guest_checkout' AND r.state IN ('confirmed','checked_in','checked_out') AND ${checkoutDue}))`,[job.id,job.lease,job.recipient]);
   if(!eligible)throw Error('Reservation changed');
   const id=await send(job.payload,job.key);
   await pool.query("UPDATE defstar.email_outbox SET status='sent',sent_at=now(),provider_message_id=$3,lease_token=NULL,encrypted_payload=NULL WHERE id=$1 AND lease_token=$2",[job.id,job.lease,id]);
  }catch{await pool.query("UPDATE defstar.email_outbox SET status='failed',lease_token=NULL,next_attempt_at=now()+interval '5 minutes' WHERE id=$1 AND lease_token=$2",[job.id,job.lease]);console.error('Scheduled guest email awaits retry');}
  return true;
 }
 async function run(){if(!enabled)return;await enqueue();for(let i=0;i<5;i++)if(!await process())break;}
 return {run,configured:enabled,optout};
}
