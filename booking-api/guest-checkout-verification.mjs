// Guest verification is separate from owner coupons. No inventory is held until
// the guest has proved access to the email on the exact reviewed reservation.
import {createHmac,randomInt,timingSafeEqual} from 'node:crypto';
import {validateGuestDetails} from '../data/reservation-review.mjs';
import {CheckoutError} from './db/checkout.mjs';
import {resendSender} from './confirmation-email.mjs';
const fail=(message,code='VERIFICATION_REQUIRED')=>{throw new CheckoutError(code,message);};
const validKey=key=>typeof key==='string'&&/^[a-f0-9]{64}$/.test(key);
export function createGuestVerification({pool,secret,emailConfig,send=emailConfig?resendSender(emailConfig):null}){
 if(typeof secret!=='string'||secret.length<32||!emailConfig||!send)throw Error('Public guest verification is unavailable');
 const digest=(scope,value)=>createHmac('sha256',secret).update(scope+'\0'+value).digest('hex');
 function fields(input,network){
  if(!input||!validKey(input.attemptKey))fail('Please restart your checkout.');
  let guest;try{guest=validateGuestDetails(input.guestDetails,input.bringingPets);}catch{fail('Please review your guest details.');}
  const copy={...input};delete copy.verificationCode;
  return {attempt:digest('attempt',input.attemptKey),request:digest('guest-verified-request',JSON.stringify(copy)),email:digest('guest-email',guest.email.toLowerCase()),network:digest('guest-network',network||'unknown'),recipient:guest.email};
 }
 async function issue(input,network){
  const {attempt,request,email,network:ip,recipient}=fields(input,network);
  const code=String(randomInt(0,100000000)).padStart(8,'0');
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   // Serialize count/check/insert. Even a service restart cannot reset limits.
   await client.query('SELECT pg_advisory_xact_lock(78611404)');
   await client.query("DELETE FROM defstar.guest_checkout_verifications WHERE created_at<now()-interval '2 days' AND NOT EXISTS (SELECT 1 FROM defstar.checkout_attempts a WHERE a.attempt_digest=guest_checkout_verifications.attempt_digest)");
   const {rows:[counts]}=await client.query(`SELECT count(*) FILTER (WHERE email_digest=$1)::int AS emails,count(*) FILTER (WHERE network_digest=$2)::int AS networks,count(*)::int AS total FROM defstar.guest_checkout_verifications WHERE created_at>now()-interval '1 hour'`,[email,ip]);
   if(counts.emails>=3||counts.networks>=15||counts.total>=120)fail('Too many verification requests. Please try again later.','RATE_LIMITED');
   const {rows:[existing]}=await client.query('SELECT attempt_digest FROM defstar.guest_checkout_verifications WHERE attempt_digest=$1',[attempt]);
   if(existing)fail('A verification code was already requested for this checkout. Check your email or restart checkout.','RATE_LIMITED');
   await client.query("INSERT INTO defstar.guest_checkout_verifications(attempt_digest,request_digest,email_digest,network_digest,code_digest,expires_at) VALUES($1,$2,$3,$4,$5,clock_timestamp()+interval '15 minutes')",[attempt,request,email,ip,digest('guest-code',attempt+'\0'+code)]);
   await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
  try{await send({from:'DefStar Management <'+emailConfig.from+'>',to:[recipient],reply_to:emailConfig.replyTo,subject:'Your DefStar booking verification code',text:'Your DefStar booking verification code is '+code+'. It expires in 15 minutes. No reservation or payment has been made. If you did not request this code, ignore this message.'},'guest-verification:'+attempt);}
  catch{fail('We could not send the verification email. Please restart checkout or contact DefStar.','EMAIL_UNAVAILABLE');}
  return {mode:'live',verificationSent:true};
 }
 async function authorize(input,network){
  const {attempt,request,email,network:ip}=fields(input,network);
  if(typeof input.verificationCode!=='string'||!/^\d{8}$/.test(input.verificationCode))fail('Enter the eight-digit code from your email.');
  const client=await pool.connect();let success=false;
  try{
   await client.query('BEGIN');
   const {rows:[row]}=await client.query('SELECT *,expires_at>clock_timestamp() AS valid FROM defstar.guest_checkout_verifications WHERE attempt_digest=$1 FOR UPDATE',[attempt]);
   if(row?.valid&&row.request_digest===request&&row.email_digest===email&&row.network_digest===ip&&row.failed_attempts<5){
    success=timingSafeEqual(Buffer.from(row.code_digest,'hex'),Buffer.from(digest('guest-code',attempt+'\0'+input.verificationCode),'hex'));
    if(success)await client.query('UPDATE defstar.guest_checkout_verifications SET verified_at=COALESCE(verified_at,clock_timestamp()) WHERE attempt_digest=$1',[attempt]);
    else await client.query('UPDATE defstar.guest_checkout_verifications SET failed_attempts=failed_attempts+1 WHERE attempt_digest=$1',[attempt]);
   }
   await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
  if(!success)fail('Verification code is incorrect, expired, or no longer valid for these details. Please try again or restart checkout.');
 }
 return {issue,authorize};
}
