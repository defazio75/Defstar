"use client";
import {useRef,useState} from 'react';
import styles from './stays.module.css';

export const testCheckoutEnabled=process.env.NEXT_PUBLIC_STRIPE_TEST_CHECKOUT==='true' &&
  Boolean(process.env.NEXT_PUBLIC_BOOKING_API_URL) &&
  !['https://defstar-booking-api.onrender.com','https://defstarmanagement.com','https://www.defstarmanagement.com'].includes(process.env.NEXT_PUBLIC_BOOKING_API_URL.replace(/\/$/,''));
const api=process.env.NEXT_PUBLIC_BOOKING_API_URL;
export const testAttemptStorage='defstar-stripe-test-attempt';
export async function testCheckoutRequest(action,token,input){
  if(!testCheckoutEnabled)throw Error('Test checkout is not enabled.');
  const res=await fetch(api.replace(/\/$/,'')+'/v1/stripe-test/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(input),cache:'no-store',signal:AbortSignal.timeout(25000)});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Test checkout is temporarily unavailable.');
  return data;
}
export default function StripeTestCheckout({stay,trip,guestDetails,accepted,version}){
  const [access,setAccess]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const attempt=useRef(null);
  const inFlight=useRef(false);
  async function pay(){
    if(!accepted||inFlight.current)return;
    inFlight.current=true;setBusy(true);setError('');
    try{
      if(!attempt.current)attempt.current=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
      sessionStorage.setItem(testAttemptStorage,attempt.current);
      const result=await testCheckoutRequest('start',access.trim(),{slug:stay.slug,start:trip.arrival,end:trip.departure,
        guests:trip.guests,bringingPets:trip.bringingPets,code:trip.code,expectedPrice:trip.estimate,
        guestDetails,agreement:{accepted:true,version},attemptKey:attempt.current});
      if(result.checkoutUrl){
        const url=new URL(result.checkoutUrl);
        if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com')throw Error('Invalid test checkout link.');
        window.location.assign(url.href);
      }else window.location.assign('/booking-result/');
    }catch(e){setError(e.message||'Unable to open test checkout. Retry the same attempt.');}
    finally{inFlight.current=false;setBusy(false);}
  }
  return <div className={styles.bookingForm}>
    <div className={styles.reviewNotice}><strong>Stripe test checkout</strong><p>For authorized testers only. Use synthetic guest information and a fictional email ending in @example.invalid. No real charge, reservation, security authorization, or email will be sent. Taxes are not included.</p></div>
    <label>Test access code<input type="password" autoComplete="off" value={access} onChange={e=>setAccess(e.target.value)} disabled={busy}/></label>
    {error&&<p className={styles.error} role="alert">{error}</p>}
    <button type="button" className={styles.primary} disabled={!accepted||!access.trim()||busy} onClick={pay}>{busy?'Opening secure test checkout…':'Agree & pay in Stripe test mode'} <span aria-hidden="true">→</span></button>
  </div>;
}
