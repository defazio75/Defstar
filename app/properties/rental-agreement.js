"use client";

import { useEffect, useRef, useState } from 'react';
import { ACCEPTANCE_LABEL, createAgreementAcknowledgment, rentalAgreement } from '../../data/rental-agreement.mjs';
import { contact } from '../contact-details';
import styles from './stays.module.css';
import StripeTestCheckout,{testCheckoutEnabled} from './stripe-test-checkout';

export default function RentalAgreement({stay,trip,guestDetails,titleId,descriptionId,onBack,onAccept}) {
  const terms=rentalAgreement(stay);
  const [accepted,setAccepted]=useState(false);
  const [error,setError]=useState('');
  const [copyStatus,setCopyStatus]=useState('');
  const headingRef=useRef(null);
  const copyRef=useRef(null);
  useEffect(()=>{headingRef.current?.focus();},[]);
  const fullText=[`Rental agreement and house rules — ${stay.name}`,`Version: ${terms.version}`,...terms.sections.flatMap(section=>['',section.title,...section.items.map(x=>'• '+x)]),'',`Questions: ${contact.phoneDisplay} · ${contact.reservationEmail}`].join('\n');
  async function copyTerms(){
    try{
      if(!navigator.clipboard?.writeText)throw Error();
      await navigator.clipboard.writeText(fullText);setCopyStatus('Agreement copied.');
    }catch{
      setCopyStatus('Select and copy the agreement below.');
      requestAnimationFrame(()=>{copyRef.current?.focus();copyRef.current?.select();});
    }
  }
  function confirm(event){
    event.preventDefault();
    setError('');
    try{
      const agreementAcknowledgment=createAgreementAcknowledgment({stay,trip,guestDetails,accepted});
      if(!testCheckoutEnabled)onAccept(agreementAcknowledgment);
    }catch(err){setError(err.message);}
  }
  return <div className={styles.agreementScreen}>
    <nav className={styles.bookingSteps} aria-label="Reservation progress"><button type="button" className={styles.textButton} onClick={onBack}>Review</button><span aria-hidden="true">›</span><strong aria-current="step">Rental agreement</strong></nav>
    <h2 ref={headingRef} tabIndex={-1} id={titleId}>Rental agreement &amp; house rules</h2>
    <p id={descriptionId} className={styles.dialogIntro}>Please review the terms for {stay.name} before preparing your reservation request.</p>
    <div className={styles.agreementTimes}>
      <div><span>Check-in</span><strong>{terms.arrival}</strong></div>
      <div><span>Checkout</span><strong>{terms.departure}</strong></div>
      <div><span>Quiet hours</span><strong>{terms.quietHours}</strong></div>
    </div>
    <p className={styles.finePrint}>All times are Eastern Time. Maximum listed occupancy: {stay.guests} guests, subject to any lower applicable limit.</p>
    <div className={styles.agreementDocument} aria-label="Full rental agreement">
      {terms.sections.map(section=><section key={section.title} className={styles.agreementSection}><h3>{section.title}</h3><ul>{section.items.map(item=><li key={item}>{item}</li>)}</ul></section>)}
      <p className={styles.finePrint}>Questions about these terms? Call <a href={contact.phoneHref}>{contact.phoneDisplay}</a> or email {contact.reservationEmail}.</p>
    </div>
    <div className={styles.agreementMeta}><span>Agreement version: {terms.version}</span><button type="button" className={styles.textButton} onClick={copyTerms}>Copy full agreement</button></div>
    {copyStatus&&<p className={styles.status} role="status">{copyStatus}</p>}
    {copyStatus.startsWith('Select')&&<textarea ref={copyRef} className={styles.copyMessage} readOnly value={fullText} aria-label="Full rental agreement text"/>}
    <form onSubmit={confirm} className={styles.agreementAcceptForm}>
      <label className={styles.agreementCheckbox}>
        <input type="checkbox" required checked={accepted} onChange={e=>{setAccepted(e.target.checked);setError('');}}/>
        <span>{ACCEPTANCE_LABEL}</span>
      </label>
      {error&&<p role="alert" className={styles.error}>{error}</p>}
      {testCheckoutEnabled?<StripeTestCheckout stay={stay} trip={trip} guestDetails={guestDetails} accepted={accepted} version={terms.version}/>:<>
      <button type="submit" className={styles.primary} disabled={!accepted}>Agree &amp; prepare reservation request <span aria-hidden="true">→</span></button>
      <p className={styles.finePrint}>The acknowledgement will appear in your copyable email. Nothing is sent, charged or confirmed by accepting here.</p></>}
    </form>
    <button type="button" className={styles.textButton} onClick={onBack}>← Back to reservation review</button>
  </div>;
}
