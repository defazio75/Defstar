"use client";
import {useEffect,useState} from 'react';
import {testCheckoutEnabled,testCheckoutRequest,testAttemptStorage} from '../properties/stripe-test-checkout';
import styles from '../properties/stays.module.css';
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);

export default function BookingResult(){
  const [access,setAccess]=useState('');
  const [attempt,setAttempt]=useState(null);
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{if(testCheckoutEnabled){try{setAttempt(sessionStorage.getItem(testAttemptStorage));}catch{setError('Test attempt is unavailable in this browser.');}}},[]);
  async function check(action){
    setBusy(true);setError('');
    try{setResult(await testCheckoutRequest(action,access.trim(),{attemptKey:attempt}));}
    catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <main style={{maxWidth:640,margin:'4rem auto',padding:'0 1.5rem',minHeight:'50vh'}}>
    <div className={styles.directDetailsScreen}>
      <p className={styles.kicker}>DefStar Management</p>
      <h1>{testCheckoutEnabled?'Test payment status':'Reservation inquiries'}</h1>
      {!testCheckoutEnabled?<p>Online payment is not available yet. Please contact DefStar to arrange your stay.</p>:<>
      <p className={styles.dialogIntro}>This is a sandbox. No real charge or reservation is made. Returning from Stripe does not itself verify payment.</p>
      {!attempt?<p>No test attempt was found in this browser tab.</p>:<form className={styles.bookingForm} onSubmit={e=>{e.preventDefault();check('status');}}>
        <label>Test access code<input type="password" autoComplete="off" required value={access} onChange={e=>setAccess(e.target.value)}/></label>
        <button className={styles.primary} disabled={busy||!access.trim()} type="submit">{busy?'Checking Stripe…':'Check payment status'}</button>
        <button className={styles.textButton} disabled={busy||!access.trim()||result?.confirmed||result?.state==='expired'} type="button" onClick={()=>check('cancel')}>Cancel unpaid test checkout</button>
      </form>}
      {error&&<p role="alert" className={styles.error}>{error}</p>}
      {result&&<section className={styles.reviewSection} aria-live="polite">
        <h2>{result.confirmed?'Test payment verified':result.state==='expired'?'Test checkout expired':result.state==='open'?'Waiting for test payment':'Test payment needs verification'}</h2>
        <p>Reference: {result.reference}</p><p>Test reservation total: {money(result.amountCents)}</p>
        <p>{result.confirmed?'The sandbox reservation and payment record are confirmed. Your real dates have not been booked.':result.state==='expired'?'The test inventory is released. No booking was confirmed.':'No real booking is confirmed. Check again; if the payment remains unresolved, contact the tester.'}</p>
      </section>}
      </>}
      <a className={styles.textButton} href="/">Return to properties</a>
    </div>
  </main>;
}
