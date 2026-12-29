"use client";

import { useEffect, useRef, useState } from 'react';
import { validateGuestDetails } from '../../data/reservation-review.mjs';
import styles from './stays.module.css';
import RentalAgreement from './rental-agreement';
import PaymentReview from './payment-review';
import {testCheckoutEnabled} from './stripe-test-checkout';

const dateTitle=date=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);

export default function DirectReservationDetails({stay,trip,details,onDetailsChange,titleId,descriptionId,onBack}) {
  const [review,setReview]=useState(false);
  const [agreement,setAgreement]=useState(false);
  const [payment,setPayment]=useState(null);
  const [error,setError]=useState('');
  const headingRef=useRef(null);
  useEffect(()=>{if(!agreement)headingRef.current?.focus();},[review,agreement]);
  const pricing=trip.estimate;
  const nights=pricing.lineItems.length;
  function field(key,value){onDetailsChange({...details,[key]:value});setError('');}
  function next(event){
    event.preventDefault();
    try{
      const normalized=validateGuestDetails(details,trip.bringingPets);
      onDetailsChange(normalized);setError('');setReview(true);
    }catch(err){setError(err.message);}
  }
  if(payment)return <PaymentReview stay={stay} trip={trip} guestDetails={details} acknowledgment={payment} titleId={titleId} descriptionId={descriptionId} onBack={()=>setPayment(null)}/>;
  if(agreement)return <RentalAgreement stay={stay} trip={trip} guestDetails={details} titleId={titleId} descriptionId={descriptionId} onBack={()=>setAgreement(false)} onAccept={setPayment}/>;
  return <div className={styles.directDetailsScreen}>
    <nav className={styles.bookingSteps} aria-label="Reservation progress">
      <button type="button" className={styles.textButton} onClick={onBack}>Dates</button><span aria-hidden="true">›</span>
      {review?<button type="button" className={styles.textButton} onClick={()=>setReview(false)}>Guest details</button>:<strong aria-current="step">Guest details</strong>}
      <span aria-hidden="true">›</span>
      {review?<strong aria-current="step">Review</strong>:<span>Review</span>}<span aria-hidden="true">›</span><span>Rental agreement</span><span aria-hidden="true">›</span><span>Payment</span>
    </nav>
    <h2 ref={headingRef} tabIndex={-1} id={titleId}>{review?'Review your stay':'Guest details'}</h2>
    <p id={descriptionId} className={styles.dialogIntro}>{review?'Check your dates, contact details and estimated price before accepting the rental agreement.':'Enter the contact details for the person responsible for the reservation.'}</p>
    <div className={styles.reviewStay}>
      <img src={stay.photos[0]} alt={stay.photoAlts[0]}/>
      <div><strong>{stay.name}</strong><span>{stay.location}</span><span>{dateTitle(trip.arrival)} – {dateTitle(trip.departure)}</span><span>{nights} {nights===1?'night':'nights'} · {trip.guests} {trip.guests===1?'guest':'guests'} · {trip.bringingPets?'With pets':'No pets'}</span></div>
      <button type="button" className={styles.textButton} onClick={onBack}>Edit dates</button>
    </div>
    {!review ? <form onSubmit={next} className={styles.bookingForm}>
      <div className={styles.emailFormGrid}>
        <label className={styles.emailFormWide}>Full name<input autoComplete="name" required maxLength={100} value={details.name} onChange={e=>field('name',e.target.value)}/></label>
        <label>Email address<input type="email" autoComplete="email" required maxLength={254} value={details.email} onChange={e=>field('email',e.target.value)}/></label>
        <label>Phone number<input type="tel" autoComplete="tel" required maxLength={50} value={details.phone} onChange={e=>field('phone',e.target.value)}/></label>
        {trip.bringingPets&&<label className={styles.emailFormWide}>Number and type of pets<input required maxLength={200} value={details.petDetails} onChange={e=>field('petDetails',e.target.value)} placeholder="e.g. 1 small dog"/></label>}
        <label className={styles.emailFormWide}>Special requests (optional)<textarea rows={3} maxLength={1000} value={details.notes} onChange={e=>field('notes',e.target.value)} placeholder="Anything we should know about your stay?"/></label>
      </div>
      {error&&<p className={styles.error} role="alert">{error}</p>}
      <button type="submit" className={styles.primary}>Review reservation <span aria-hidden="true">→</span></button>
      <p className={styles.finePrint}>No information is submitted yet. Your details stay in this window.</p>
    </form> : <>
      <section className={styles.reviewSection}>
        <div className={styles.reviewSectionHeading}><h3>Guest information</h3><button className={styles.textButton} type="button" onClick={()=>setReview(false)}>Edit</button></div>
        <p><strong>{details.name}</strong><br/>{details.email}<br/>{details.phone}</p>
        {trip.bringingPets&&<p>Pets: {details.petDetails}</p>}
        {details.notes&&<p>Special requests: {details.notes}</p>}
      </section>
      <section className={styles.reviewSection}>
        <h3>Price breakdown</h3>
        <div className={styles.priceBreakdown}>
          <div><span>{nights} {nights===1?'night':'nights'}</span><strong>{money(pricing.lodgingSubtotal)}</strong></div>
          <div><span>Cleaning fee</span><strong>{money(pricing.cleaningFeeCents)}</strong></div>
          <div><span>Pet fee (per stay)</span><strong>{money(pricing.petFeeCents)}</strong></div>
          {pricing.discount>0&&<div><span>Discount applied</span><strong className={styles.priceSavings}>−{money(pricing.discount)}</strong></div>}
          <div className={styles.priceTotal}><span>Estimated total before taxes</span><strong>{money(pricing.totalBeforeTaxes)}</strong></div>
        </div>
        <details className={styles.nightlyDetails}><summary>View nightly rates</summary><div>{pricing.lineItems.map(item=><div key={item.date}><span>{dateTitle(item.date)}</span><strong>{money(item.cents)}</strong></div>)}</div></details>
        <p className={styles.finePrint}>{testCheckoutEnabled?'The sandbox excludes taxes.':'Lodging-tax estimates appear on the payment review.'} Availability and price are not locked.</p>
      </section>
      <section className={styles.reviewDeposit}>
        <h3>Security deposit</h3>
        {pricing.securityAuthorizationCents>0?<><strong>{money(pricing.securityAuthorizationCents)} separate card authorization</strong><p>For future direct bookings, this is a temporary hold, not part of the rental payment. Our planned release is 48 hours after checkout, subject to card authorization limits and any damage review. No hold is placed here.</p></>:<><strong>Waived</strong><p>No security authorization is required for this reservation. No hold is placed here.</p></>}
      </section>
      <div className={styles.reviewNotice}><strong>{testCheckoutEnabled?'Stripe payment preview (test only)':'Next: Rental agreement and payment review'}</strong><p>{testCheckoutEnabled?'Review the agreement and then continue to the payment screen. No actual booking or charge will occur.':'After accepting the rental agreement, you can review your full payment details. Online payments are not active yet.'}</p></div>
      <button type="button" className={styles.primary} onClick={()=>setAgreement(true)}>Review rental agreement <span aria-hidden="true">→</span></button>
    </>}
    <button type="button" className={styles.textButton} onClick={review?()=>setReview(false):onBack}>{review?'← Back to guest details':'← Back to dates'}</button>
  </div>;
}
