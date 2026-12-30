"use client";
import {useEffect,useState} from 'react';
import {testCheckoutEnabled,testCheckoutRequest,testAttemptStorage} from '../properties/stripe-test-checkout';
import {liveCheckoutRequest,liveAttemptStorage} from '../properties/stripe-live-checkout';
import styles from '../properties/stays.module.css';
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);

export default function BookingResult(){
  const [access,setAccess]=useState('');
  const [attempt,setAttempt]=useState(null);
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const test=testCheckoutEnabled;
  const storage=test?testAttemptStorage:liveAttemptStorage;
  useEffect(()=>{try{setAttempt(sessionStorage.getItem(storage));}catch{setError('Checkout attempt is unavailable in this browser.');}},[storage]);
  async function check(action){
    setBusy(true);setError('');
    try{
      const request=test?testCheckoutRequest:liveCheckoutRequest;
      const verified=await request(action,access.trim(),{attemptKey:attempt});
      setResult(verified);
      if(verified.confirmed||verified.state==='expired')sessionStorage.removeItem(storage);
    }catch(e){
      if(!test&&e.code==='NOT_FOUND'){sessionStorage.removeItem(storage);setAttempt(null);setError('No checkout exists for this attempt. You may return to the property and start again.');}
      else setError(e.message);
    }
    finally{setBusy(false);}
  }
  return <main style={{maxWidth:640,margin:'4rem auto',padding:'0 1.5rem',minHeight:'50vh'}}>
    <div className={styles.directDetailsScreen}>
      <p className={styles.kicker}>DefStar Management</p>
      <h1>{test?'Test payment status':'Reservation payment status'}</h1>
      <p className={styles.dialogIntro}>{test?'This is a sandbox. No real charge or reservation is made. Returning from Stripe does not itself verify payment.':'Returning from Stripe does not by itself confirm a reservation. Check the verified payment status below.'}</p>
      {!attempt?<p>{test?'No test attempt was found in this browser tab.':'No checkout attempt was found in this browser tab. Contact DefStar if you need booking assistance.'}</p>:<form className={styles.bookingForm} onSubmit={e=>{e.preventDefault();check('status');}}>
        <label>{test?'Test':'Operator / owner test'} access code<input type="password" autoComplete="off" required value={access} onChange={e=>setAccess(e.target.value)}/></label>
        <button className={styles.primary} disabled={busy||!access.trim()} type="submit">{busy?'Checking Stripe…':'Check payment status'}</button>
        <button className={styles.textButton} disabled={busy||!access.trim()||result?.confirmed||result?.state==='expired'} type="button" onClick={()=>check('cancel')}>Cancel unpaid {test?'test ':''}checkout</button>
      </form>}
      {error&&<p role="alert" className={styles.error}>{error}</p>}
      {result&&<section className={styles.reviewSection} aria-live="polite">
        <h2>{result.confirmed?(test?'Test payment verified':'Reservation confirmed'):result.state==='expired'?'Checkout expired':result.state==='open'?'Waiting for payment':'Payment needs verification'}</h2>
        <p>Reference: {result.reference}</p><p>{test?'Test reservation total':'Reservation total'}: {money(result.amountCents)}</p>
        <p>{result.confirmed?(test?'The sandbox reservation and payment record are confirmed. Your real dates have not been booked.':'Your payment and reservation are verified. Save your reference number.'):result.state==='expired'?'Inventory is released. No booking was confirmed.':'No booking is confirmed yet. Check again or contact DefStar if payment remains unresolved.'}</p>
      </section>}
      <a className={styles.textButton} href="/">Return to properties</a>
    </div>
  </main>;
}
