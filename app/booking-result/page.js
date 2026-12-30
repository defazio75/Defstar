"use client";
import {useEffect,useState} from 'react';
import {testCheckoutEnabled,testCheckoutRequest,testAttemptStorage} from '../properties/stripe-test-checkout';
import {liveCheckoutRequest,liveAttemptStorage,liveConfirmationStorage} from '../properties/stripe-live-checkout';
import {secureCheckoutUrl} from '../../data/stripe-live-checkout.mjs';
import {stays} from '../../data/stays';
import {contact} from '../contact-details';
import styles from './result.module.css';

const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const dateTitle=date=>new Intl.DateTimeFormat('en-US',{weekday:'short',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const nights=(start,end)=>Math.round((new Date(end+'T00:00:00Z')-new Date(start+'T00:00:00Z'))/86400000);
const supportEmail=contact.reservationEmail||contact.email;

function ContactHelp({reference}){
  const email='mailto:'+supportEmail+(reference?'?subject='+encodeURIComponent('Reservation '+reference):'');
  return <section className={styles.help}>
    <h2>Questions about your stay?</h2>
    <p>Contact DefStar Management and include your reservation reference.</p>
    <div className={styles.contactLinks}><a href={contact.phoneHref}>{contact.phoneDisplay}</a><a href={email}>{supportEmail}</a></div>
  </section>;
}

function Confirmation({result}){
  const b=result.booking,stay=stays.find(s=>s.slug===b.propertySlug);
  const terms=b.terms||{}, count=nights(b.checkIn,b.checkOut);
  const [copied,setCopied]=useState(false);
  async function copyReference(){try{await navigator.clipboard.writeText(result.reference);setCopied(true);}catch{setCopied(false);}}
  return <>
    <div className={styles.hero}>
      <span className={styles.checkmark} aria-hidden="true">✓</span>
      <p className={styles.eyebrow}>Reservation confirmed</p>
      <h1>Thank you for your reservation!</h1>
      <p>Your payment has been received. We look forward to welcoming you to the shores of Lake Erie.</p>
      <div className={styles.reference}><span>Confirmation number</span><strong>{result.reference}</strong><button type="button" className={styles.textButton} onClick={copyReference}>{copied?'Copied':'Copy'}</button></div>
    </div>
    <div className={styles.grid}>
      <div className={styles.column}>
        <section className={styles.card}>
          <div className={styles.property}>
            {stay?.photos?.[0]&&<img src={stay.photos[0]} alt={stay.photoAlts[0]}/>}
            <div><h2>{b.propertyName}</h2><p>{stay?.location||'Huron, Ohio'}</p><p>{count} {count===1?'night':'nights'} · {b.guests} {b.guests===1?'guest':'guests'} · {b.bringingPets?'Pets included':'No pets'}</p></div>
          </div>
          <div className={styles.dates}>
            <div><span>Check-in</span><strong>{dateTitle(b.checkIn)}</strong><p>From {terms.arrival||'4:00 PM'}</p></div>
            <div><span>Check-out</span><strong>{dateTitle(b.checkOut)}</strong><p>By {terms.departure||'10:00 AM'}</p></div>
          </div>
          <p className={styles.muted}>All times are Eastern Time.</p>
        </section>
        <section className={styles.card}>
          <h2>Before you arrive</h2>
          {result.emailStatus==='sent'?<p role="status"><strong>Your reservation confirmation has been emailed to you.</strong> Check your inbox (and spam folder).</p>:<p role="status">Your reservation is confirmed. {result.emailStatus==='pending'?'Your confirmation email is being prepared.':'Your confirmation email is not yet available.'} Contact DefStar if you need a copy.</p>}
          <p><strong>Your complete arrival guide will be emailed the day before check-in.</strong> It includes directions, parking, your private door code, Wi-Fi and the house manual. If booking on the day of arrival or if you haven't received your guide, contact DefStar with your reservation number.</p>
          <ul className={styles.rules}>
            <li>Quiet hours: {terms.quietHours||'10:00 PM–8:00 AM'}.</li>
            <li>No parties, indoor smoking or vaping. Registered guests only.</li>
            <li>Shared driveway: please keep access clear for the other property and emergency vehicles.</li>
            {b.bringingPets&&<li>Supervise your pets and clean up after them.</li>}
          </ul>
        </section>
        {Array.isArray(terms.sections)&&<details className={styles.card}><summary>View your accepted rental agreement</summary><p className={styles.muted}>Version {b.agreementVersion}</p>{terms.sections.map((section,i)=><section key={i} className={styles.termSection}><h3>{section.title}</h3><ul>{section.items?.map((item,j)=><li key={j}>{item}</li>)}</ul></section>)}</details>}
      </div>
      <div className={styles.column}>
        <section className={styles.card}>
          <div className={styles.paymentHeader}><h2>Payment summary</h2><span className={styles.paid}>Paid in full</span></div>
          <dl className={styles.breakdown}>
            <div><dt>Nightly lodging</dt><dd>{money(b.lodgingCents)}</dd></div>
            {b.discountCents>0&&<div><dt>Discount</dt><dd className={styles.savings}>−{money(b.discountCents)}</dd></div>}
            <div><dt>Cleaning fee</dt><dd>{b.cleaningCents===0?'Waived':money(b.cleaningCents)}</dd></div>
            {b.petFeeCents>0&&<div><dt>Pet fee</dt><dd>{money(b.petFeeCents)}</dd></div>}
            {b.taxItems?.length?b.taxItems.map(item=><div key={item.name}><dt>{item.name}</dt><dd>{money(item.cents)}</dd></div>):<div><dt>Lodging taxes</dt><dd>{money(b.taxCents||0)}</dd></div>}
            <div className={styles.total}><dt>Total paid</dt><dd>{money(result.amountCents)}</dd></div>
          </dl>
          <div className={styles.hold}><strong>Security authorization</strong><p>{b.securityAuthorizationCents>0?money(b.securityAuthorizationCents)+' separate temporary authorization near check-in; not included in the payment above. Planned release is 48 hours after checkout, subject to the rental agreement.':'Waived — no separate authorization is required.'}</p></div>
        </section>
        <ContactHelp reference={result.reference}/>
        <div className={styles.actions}><button className={styles.primary} type="button" onClick={()=>window.print()}>Print confirmation</button><a className={styles.secondary} href="/properties/">Back to properties</a></div>
      </div>
    </div>
  </>;
}

function GuestResult(){
  // Only a secret random attempt capability kept in this browser tab is used.
  // A Stripe redirect or human-readable reservation reference is not proof.
  const [key,setKey]=useState(undefined),[result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [request,setRequest]=useState({action:'guest-result',sequence:0});
  useEffect(()=>{
    try{setKey(sessionStorage.getItem(liveAttemptStorage)||sessionStorage.getItem(liveConfirmationStorage)||null);}
    catch{setKey(null);}
  },[]);
  useEffect(()=>{
    if(!key)return;
    let stopped=false,timer;
    async function verify(iteration=0){
      setBusy(true);setError('');
      try{
        const next=await liveCheckoutRequest(iteration===0?request.action:'guest-result',null,{attemptKey:key});
        if(stopped)return;
        setResult(next);
        if(next.confirmed&&next.booking){
          try{sessionStorage.setItem(liveConfirmationStorage,key);if(sessionStorage.getItem(liveAttemptStorage)===key)sessionStorage.removeItem(liveAttemptStorage);}catch{}
          if(next.emailStatus==='pending'&&iteration<5)timer=setTimeout(()=>verify(iteration+1),5000);
        }else if(['expired','cancelled'].includes(next.state)){
          try{if(sessionStorage.getItem(liveAttemptStorage)===key)sessionStorage.removeItem(liveAttemptStorage);
            if(sessionStorage.getItem(liveConfirmationStorage)===key)sessionStorage.removeItem(liveConfirmationStorage);}catch{}
        }else if(['creating','review'].includes(next.state)&&iteration<4){timer=setTimeout(()=>verify(iteration+1),4000);}
      }catch(e){
        if(stopped)return;
        if(e.code==='NOT_FOUND'){
          try{if(sessionStorage.getItem(liveAttemptStorage)===key)sessionStorage.removeItem(liveAttemptStorage);
            if(sessionStorage.getItem(liveConfirmationStorage)===key)sessionStorage.removeItem(liveConfirmationStorage);}catch{}
          setKey(null);setResult(null);
        }else if(iteration<2&&request.action==='guest-result'){timer=setTimeout(()=>verify(iteration+1),4000);}
        else setError(e.message||'We could not confirm your payment yet.');
      }finally{if(!stopped)setBusy(false);}
    }
    verify();
    return ()=>{stopped=true;clearTimeout(timer);};
  },[key,request]);
  function again(action='guest-result'){setRequest(r=>({action,sequence:r.sequence+1}));}
  if(result?.confirmed&&result.booking)return <main className={styles.page}><Confirmation result={result}/></main>;
  const loading=key===undefined||(key&&!result&&!error);
  const expired=result?.state==='expired'||result?.state==='cancelled';
  return <main className={styles.page}>
    <section className={styles.pending} aria-live="polite">
      <p className={styles.eyebrow}>DefStar Management</p>
      <h1>{loading?'Confirming your reservation…':expired?'Reservation not completed':result?.state==='open'?'Payment not completed':!key?'Reservation lookup':'We’re verifying your payment'}</h1>
      <p>{loading?'Please wait while we verify your payment securely.':expired?'Your checkout is no longer active. Contact us if you need assistance.':result?.state==='open'?'Your payment has not been completed. You can resume checkout or cancel the unpaid checkout.':!key?'No reservation details are available in this browser tab. If you completed payment, contact us for assistance.':'Your booking is not confirmed yet. Please do not make another payment.'}</p>
      {error&&<p role="alert" className={styles.error}>{error}</p>}
      {result?.reference&&<p className={styles.muted}>Reference: {result.reference}</p>}
      {result?.state==='open'&&result.checkoutUrl&&<button className={styles.primary} disabled={busy} onClick={()=>{try{window.location.assign(secureCheckoutUrl(result.checkoutUrl));}catch{setError('Invalid checkout destination. Contact DefStar.');}}}>Resume secure checkout</button>}
      {result?.state==='open'&&<button type="button" className={styles.secondary} disabled={busy} onClick={()=>{if(window.confirm('Cancel this unpaid checkout and release the reserved dates?'))again('guest-cancel');}}>Cancel unpaid checkout</button>}
      {key&&!expired&&!loading&&<button className={styles.secondary} type="button" disabled={busy} onClick={()=>again()}>{busy?'Checking…':'Check again'}</button>}
      <a className={styles.textButton} href="/properties/">Return to properties</a>
    </section>
    <ContactHelp reference={result?.reference}/>
  </main>;
}

// Retain the password-protected, isolated sandbox as an internal testing tool.
function SandboxResult(){
  const [access,setAccess]=useState(''),[attempt,setAttempt]=useState(null),[result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{try{setAttempt(sessionStorage.getItem(testAttemptStorage));}catch{setError('Test attempt unavailable.');}},[]);
  async function check(action){setBusy(true);setError('');try{const next=await testCheckoutRequest(action,access.trim(),{attemptKey:attempt});setResult(next);if(next.confirmed||next.state==='expired')sessionStorage.removeItem(testAttemptStorage);}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <main className={styles.page}><section className={styles.pending}>
    <h1>Test payment status</h1><p>No real charge or reservation is made.</p>
    {attempt&&<form className={styles.actions} onSubmit={e=>{e.preventDefault();check('status');}}><label>Test access code<input type="password" required autoComplete="off" value={access} onChange={e=>setAccess(e.target.value)}/></label><button className={styles.primary} disabled={busy||!access.trim()} type="submit">Check test payment</button><button className={styles.secondary} disabled={busy||!access.trim()||result?.confirmed} type="button" onClick={()=>check('cancel')}>Cancel unpaid test checkout</button></form>}
    {!attempt&&<p>No test attempt found.</p>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    {result&&<p>{result.confirmed?'Test payment verified':result.state} · {result.reference} · {money(result.amountCents)}</p>}
    <a className={styles.textButton} href="/properties/">Return to properties</a>
  </section></main>;
}

export default function BookingResult(){return testCheckoutEnabled?<SandboxResult/>:<GuestResult/>;}
