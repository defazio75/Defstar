"use client";
import {useEffect,useRef,useState} from 'react';
import {liveAttemptStorage,liveConfirmationStorage,liveCheckoutInput,newAttempt,secureCheckoutUrl} from '../../data/stripe-live-checkout.mjs';
import {SECURITY_CONSENT_VERSION} from '../../booking-api/security-consent.mjs';
import {contact} from '../contact-details';
import styles from './stays.module.css';

const api=(process.env.NEXT_PUBLIC_BOOKING_API_URL||'https://defstar-booking-api.onrender.com').replace(/\/$/,'');
export {liveAttemptStorage,liveConfirmationStorage};
export async function liveCheckoutRequest(action,token,input){
  const response=await fetch(api+'/v1/stripe-live/'+action,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(input),cache:'no-store',signal:AbortSignal.timeout(35000)});
  const result=await response.json();
  if(!response.ok){const error=Error(result.error||'Payment is currently unavailable.');error.code=result.code;throw error;}
  if(result.mode!=='live')throw Error('Unexpected checkout mode.');
  return result;
}
export default function StripeLiveCheckout({stay,trip,guestDetails,version,tax,securityConsent,securityRequired,availabilityId}){
  const [mode,setMode]=useState('loading');
  const ownerTest=mode==='owner_test'&&tax?.totalCents===100&&!securityRequired&&/^OWNERTEST-[A-F0-9]{32,48}$/i.test(trip.code||'');
  const publicCheckout=mode==='public';
  const ready=publicCheckout||mode==='private'||ownerTest;
  const [token,setToken]=useState('');
  const [verificationSent,setVerificationSent]=useState(false);
  const [verificationCode,setVerificationCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const attempt=useRef(null),inFlight=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    fetch(api+'/v1/stripe-live/availability',{cache:'no-store',signal:controller.signal})
      .then(r=>r.ok?r.json():null).then(r=>{if(!controller.signal.aborted)setMode(r?.mode||'disabled');}).catch(()=>{if(!controller.signal.aborted)setMode('disabled');});
    return ()=>controller.abort();
  },[]);
  async function pay(){
    if(!ready||!tax||!(publicCheckout||ownerTest||token.trim())||securityRequired&&!securityConsent||inFlight.current)return;
    setError('');inFlight.current=true;setBusy(true);
    try{
      if(!attempt.current){
        // Do not overwrite an unresolved attempt after closing/reopening the dialog.
        if(sessionStorage.getItem(liveAttemptStorage))throw Error('A previous checkout may still be open. Check its status before starting another.');
        attempt.current=newAttempt();
      }
      const input=liveCheckoutInput({stay,trip,guestDetails,version,tax,attemptKey:attempt.current,
        securityConsent:{accepted:securityConsent,version:SECURITY_CONSENT_VERSION}});
      if(publicCheckout&&!verificationSent){
        await liveCheckoutRequest('verify-email',null,input);setVerificationSent(true);return;
      }
      if(publicCheckout&&!/^\d{8}$/.test(verificationCode))throw Error('Enter the eight-digit code from your email.');
      sessionStorage.setItem(liveAttemptStorage,attempt.current);sessionStorage.removeItem(liveConfirmationStorage);
      const result=await liveCheckoutRequest('start',publicCheckout?null:ownerTest?trip.code.trim().toUpperCase():token.trim(),publicCheckout?{...input,verificationCode}:input);
      if(result.amountCents!==tax.totalCents)throw Error('The payment total could not be verified. Check checkout status.');
      window.location.assign(result.checkoutUrl?secureCheckoutUrl(result.checkoutUrl):'/booking-result/');
    }catch(e){if(publicCheckout&&!verificationSent)attempt.current=null;setError(e.message||'Unable to open secure checkout. Retry the same attempt.');}
    finally{setBusy(false);inFlight.current=false;}
  }
  return <>
    {ownerTest&&<div className={styles.reviewNotice}><strong>Owner live payment test</strong><p>Stripe will collect exactly $1.00 and create a real reservation for your selected night. No security authorization is placed. Use your own card only.</p></div>}
    {mode==='private'&&<div className={styles.bookingForm}>
      <div className={styles.reviewNotice}><strong>Private operator checkout</strong><p>This is the live Stripe account. Continue only with an authorized real reservation; submitting payment on Stripe will charge the booking total.</p></div>
      <label>Operator access code<input type="password" autoComplete="off" value={token} onChange={e=>setToken(e.target.value)} disabled={busy}/></label>
    </div>}
    {publicCheckout&&verificationSent&&<div className={styles.bookingForm}>
      <label>Email verification code<input inputMode="numeric" autoComplete="one-time-code" value={verificationCode} maxLength={8} onChange={e=>setVerificationCode(e.target.value.replace(/\D/g,''))} disabled={busy}/></label>
      <p className={styles.finePrint}>We sent a code to {guestDetails.email}. Enter it to verify your email and continue to Stripe.</p>
      <button type="button" className={styles.secondary} disabled={busy||Boolean(typeof window!=='undefined'&&sessionStorage.getItem(liveAttemptStorage))} onClick={()=>{attempt.current=null;setVerificationSent(false);setVerificationCode('');setError('');}}>Start verification again</button>
    </div>}
    {error&&<p className={styles.error} role="alert">{error} <a href="/booking-result/">Check checkout status</a></p>}
    <button type="button" className={styles.primary} disabled={!ready||!tax||!(publicCheckout||ownerTest||token.trim())||securityRequired&&!securityConsent||busy||(publicCheckout&&verificationSent&&!/^\d{8}$/.test(verificationCode))} onClick={pay} aria-describedby={availabilityId}>{busy?'Please wait…':publicCheckout&&!verificationSent?'Verify email to continue':'Continue to secure payment'} <span aria-hidden="true">→</span></button>
    <p id={availabilityId} className={styles.finePrint}>{mode==='loading'?'Checking secure checkout availability…':ready?'Stripe handles card details. Payment and availability are verified on the server before a reservation is confirmed.':<>Secure checkout is unavailable for this reservation. No reservation, payment or security authorization has been made. For booking assistance, call <a href={contact.phoneHref}>{contact.phoneDisplay}</a>.</>}</p>
  </>;
}
