"use client";

import {useEffect,useId,useRef,useState} from 'react';
import {acknowledgmentMatches} from '../../data/rental-agreement.mjs';
import {estimateLodgingTax} from '../../data/lodging-tax.mjs';
import {SECURITY_CONSENT_TEXT,SECURITY_CONSENT_VERSION} from '../../booking-api/security-consent.mjs';
import {contact} from '../contact-details';
import StripeTestCheckout,{testCheckoutEnabled} from './stripe-test-checkout';
import styles from './stays.module.css';

const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const dateTitle=date=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));

export default function PaymentReview({stay,trip,guestDetails,acknowledgment,titleId,descriptionId,onBack}){
  const headingRef=useRef(null);
  const availabilityId=useId();
  const [securityConsent,setSecurityConsent]=useState(false);
  useEffect(()=>{headingRef.current?.focus();},[]);
  const accepted=acknowledgmentMatches(acknowledgment,{stay,arrival:trip.arrival,departure:trip.departure,
    guests:trip.guests,pets:trip.bringingPets?'yes':'no',...guestDetails});
  const price=trip.estimate;
  let tax=null;
  if(!testCheckoutEnabled){
    try{tax=estimateLodgingTax({slug:stay.slug,start:trip.arrival,end:trip.departure,price});}catch{/* A long stay or invalid quote needs a manual review. */}
  }
  const total=testCheckoutEnabled?price.totalBeforeTaxes:tax?.totalCents;
  const securityRequired=price.securityAuthorizationCents===25000;
  return <div className={styles.paymentScreen}>
    <nav className={styles.bookingSteps} aria-label="Reservation progress">
      <button className={styles.textButton} type="button" onClick={onBack}>Rental agreement</button><span aria-hidden="true">›</span><strong aria-current="step">Payment</strong>
    </nav>
    <h2 id={titleId} tabIndex={-1} ref={headingRef}>Review &amp; pay</h2>
    <p id={descriptionId} className={styles.dialogIntro}>Review the cost of your stay before continuing to Stripe’s secure checkout.</p>
    <div className={styles.reviewStay}>
      <img src={stay.photos[0]} alt={stay.photoAlts[0]}/>
      <div><strong>{stay.name}</strong><span>{dateTitle(trip.arrival)} – {dateTitle(trip.departure)}</span><span>{price.lineItems.length} {price.lineItems.length===1?'night':'nights'} · {trip.guests} {trip.guests===1?'guest':'guests'} · {trip.bringingPets?'With pets':'No pets'}</span></div>
      {accepted&&<span className={styles.paymentAccepted}>✓ Agreement accepted</span>}
    </div>
    <section className={styles.reviewSection}>
      <h3>Reservation payment</h3>
      <div className={styles.priceBreakdown}>
        <div><span>Nightly rental</span><strong>{money(price.lodgingSubtotal)}</strong></div>
        <div><span>Cleaning fee</span><strong>{money(price.cleaningFeeCents)}</strong></div>
        <div><span>Pet fee</span><strong>{money(price.petFeeCents)}</strong></div>
        {price.discount>0&&<div><span>Discount applied</span><strong className={styles.priceSavings}>−{money(price.discount)}</strong></div>}
        <div className={styles.paymentSubtotal}><span>Subtotal before tax</span><strong>{money(price.totalBeforeTaxes)}</strong></div>
        {!testCheckoutEnabled&&(tax?tax.items.map(item=><div key={item.name}><span>{item.name} ({item.percentage}%)</span><strong>{money(item.cents)}</strong></div>):<div><span>Lodging taxes</span><strong>Review required</strong></div>)}
        <div className={styles.priceTotal}><span>{testCheckoutEnabled?'Test payment total':'Estimated booking payment'}</span><strong>{Number.isSafeInteger(total)?money(total):'—'}</strong></div>
      </div>
      {!testCheckoutEnabled&&<p className={styles.finePrint}>{tax?'Tax estimates are shown on discounted lodging only. Final taxes and total will be verified before payment.':'Tax treatment for this stay requires review by DefStar before a final total can be provided.'}</p>}
    </section>
    {!testCheckoutEnabled&&<section className={styles.reviewDeposit}>
      <h3>Separate security authorization</h3>
      {securityRequired?<><div className={styles.paymentHoldAmount}><strong>{money(price.securityAuthorizationCents)}</strong><span>Temporary card hold · not part of the booking payment</span></div>
      <p>The planned authorization occurs near check-in and is released 48 hours after checkout if no documented issue requires review. Your bank’s processing time may vary.</p>
      <label className={styles.agreementCheckbox}>
        <input type="checkbox" checked={securityConsent} onChange={e=>setSecurityConsent(e.target.checked)} data-consent-version={SECURITY_CONSENT_VERSION}/>
        <span>{SECURITY_CONSENT_TEXT}</span>
      </label>
      <p className={styles.finePrint}>Preview only. This selection is not submitted or recorded.</p></>:<><strong>Waived</strong><p>No security authorization is required for this reservation.</p></>}
    </section>}
    {!accepted?<div className={styles.reviewNotice} role="alert"><strong>Rental agreement required</strong><p>Return to the agreement and accept the current terms before continuing.</p></div>:testCheckoutEnabled?<StripeTestCheckout stay={stay} trip={trip} guestDetails={guestDetails} accepted={accepted} version={acknowledgment.version}/>:<section className={styles.securePayment} aria-label="Payment availability">
      <div className={styles.paymentProvider}>
        <span className={styles.paymentLock} aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg></span>
        <div><strong>Secure payment with Stripe</strong><p>Card details will be entered on Stripe, not on DefStar’s website.</p></div>
      </div>
      <button type="button" className={styles.primary} disabled aria-describedby={availabilityId}>Continue to secure payment <span aria-hidden="true">→</span></button>
      <p id={availabilityId} className={styles.finePrint}>Online payments are not active yet. No reservation, payment or security authorization has been made. For immediate booking assistance, call <a href={contact.phoneHref}>{contact.phoneDisplay}</a>.</p>
    </section>}
    <button type="button" className={styles.textButton} onClick={onBack}>← Back to rental agreement</button>
  </div>;
}
