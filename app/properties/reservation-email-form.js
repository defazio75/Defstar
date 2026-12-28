"use client";

import { useEffect, useRef, useState } from "react";
import { contact } from "../contact-details";
import { nextDay, nightsBetween, validStay } from "../../data/stay-dates.mjs";
import { propertyToday } from "../../data/booking-dates.mjs";
import { buildReservationRequest } from "../../data/reservation-email.mjs";
import styles from "./stays.module.css";

export default function ReservationEmailForm({ stay, arrival: selectedArrival, departure: selectedDeparture, guests: selectedGuests, calendarTrip, titleId, descriptionId, onBack }) {
  const today = propertyToday();
  const party = Number(selectedGuests);
  const hasGuests = Number.isInteger(party) && party >= 1 && party <= stay.guests;
  const hasDates = validStay(selectedArrival, selectedDeparture, hasGuests ? party : 1, stay.guests, today);
  const [arrival, setArrival] = useState(hasDates ? selectedArrival : "");
  const [departure, setDeparture] = useState(hasDates ? selectedDeparture : "");
  const [guests, setGuests] = useState(hasGuests ? String(party) : "");
  const [name, setName] = useState(calendarTrip?.guestDetails?.name || "");
  const [email, setEmail] = useState(calendarTrip?.guestDetails?.email || "");
  const [phone, setPhone] = useState(calendarTrip?.guestDetails?.phone || "");
  const [pets, setPets] = useState(calendarTrip?.pets === "yes" || calendarTrip?.pets === "no" ? calendarTrip.pets : "");
  const [petDetails, setPetDetails] = useState(calendarTrip?.guestDetails?.petDetails || "");
  const [notes, setNotes] = useState(calendarTrip?.guestDetails?.notes || "");
  const [request, setRequest] = useState(() => {
    // A reviewed direct stay already has all required guest details. Move
    // directly to the copyable email, with an edit option if needed.
    if (!calendarTrip?.guestDetails || !hasDates || !hasGuests) return null;
    try {
      return buildReservationRequest({
        recipient:contact.reservationEmail,stay,arrival:selectedArrival,
        departure:selectedDeparture,guests:party,...calendarTrip.guestDetails,
        pets:calendarTrip.pets,estimate:calendarTrip.estimate,discountCode:calendarTrip.code,agreementAcknowledgment:calendarTrip.agreementAcknowledgment,
      },today);
    } catch { return null; }
  });
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const headingRef = useRef(null);
  const recipientRef = useRef(null);
  const subjectRef = useRef(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [request]);

  const nights = nightsBetween(arrival, departure);
  const estimate = calendarTrip?.estimate && arrival === calendarTrip.arrival && departure === calendarTrip.departure && Number(guests) === Number(calendarTrip.guests) && pets === calendarTrip.pets ? calendarTrip.estimate : null;

  function generate(event) {
    event.preventDefault();
    setError("");
    setCopyStatus("");
    try {
      const result = buildReservationRequest({
        recipient: contact.reservationEmail,
        stay, arrival, departure, guests, name, email, phone, pets, petDetails, notes, estimate, discountCode:estimate&&calendarTrip?.code, agreementAcknowledgment:calendarTrip?.agreementAcknowledgment,
      }, today);
      setRequest(result);
    } catch (err) {
      setError(err.message);
    }
  }

  async function copyText(text, ref, label) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard not available");
      await navigator.clipboard.writeText(text);
      setCopyStatus(label + " copied to clipboard.");
    } catch {
      ref.current?.focus();
      ref.current?.select();
      setCopyStatus("Text selected. Use your device’s Copy command to copy it.");
    }
  }

  if (request) return (
    <div className={styles.emailFormScreen}>
      <h2 id={titleId} ref={headingRef} tabIndex={-1}>Your reservation request</h2>
      <p id={descriptionId} className={styles.dialogIntro}>Copy your request into a new email and send it to the address below. We’ll get back to you with pricing and availability.</p>
      <div className={styles.emailCopyGrid}>
        <div className={styles.copyLabel}><span>Send to</span>
          <div className={styles.copyField}>
            <input aria-label="Reservation email address" readOnly value={request.recipient} ref={recipientRef} />
            <button type="button" className={styles.copySecondary} aria-label="Copy email address" onClick={() => copyText(request.recipient, recipientRef, "Email address")}>Copy</button>
          </div>
        </div>
        <div className={styles.copyLabel}><span>Subject</span>
          <div className={styles.copyField}>
            <input aria-label="Email subject" readOnly value={request.subject} ref={subjectRef} />
            <button type="button" className={styles.copySecondary} aria-label="Copy subject" onClick={() => copyText(request.subject, subjectRef, "Subject")}>Copy</button>
          </div>
        </div>
        <label className={styles.copyLabel}>Message
          <textarea aria-label="Reservation request message" className={styles.copyMessage} readOnly ref={bodyRef} rows={12} value={request.body} />
        </label>
        <button className={styles.primary} type="button" onClick={() => copyText(request.body, bodyRef, "Reservation request")}>Copy reservation request <span aria-hidden="true">→</span></button>
        {copyStatus && <p className={styles.status} role="status">{copyStatus}</p>}
        <p className={styles.finePrint}>Nothing has been sent yet. Open your preferred email app or website, paste the details, and send your message. Your reservation is not confirmed until we reply.</p>
        <div className={styles.emailFormNav}>
          <button className={styles.textButton} type="button" onClick={() => { setRequest(null); setCopyStatus(""); }}>← Edit details</button>
          <button className={styles.textButton} type="button" onClick={onBack}>Reservation options</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className={styles.emailFormScreen}>
      <h2 id={titleId} ref={headingRef} tabIndex={-1}>Email reservation request</h2>
      <p id={descriptionId} className={styles.dialogIntro}>Fill in a few details and we’ll prepare a message you can copy and email to DefStar.</p>
      <form className={styles.bookingForm} onSubmit={generate} onChange={() => { if (error) setError(""); }}>
        <div className={styles.emailFormGrid}>
          <label>Full name<input autoComplete="name" required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Email address (optional)<input type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} /></label>
          <label>Phone number<input type="tel" autoComplete="tel" required maxLength={50} value={phone} onChange={e => setPhone(e.target.value)} /></label>
          <label>Check-in<input type="date" required min={today} value={arrival} onChange={e => {setArrival(e.target.value); if (departure && departure <= e.target.value) setDeparture("");}} /></label>
          <label>Check-out<input type="date" required min={nextDay(arrival) || today} value={departure} onChange={e => setDeparture(e.target.value)} /></label>
          <label>Number of guests<select required value={guests} onChange={e => setGuests(e.target.value)}><option value="">Select guests</option>{Array.from({length:stay.guests},(_,i)=><option key={i+1} value={i+1}>{i+1} {i===0?"guest":"guests"}</option>)}</select></label>
          <label>Bringing pets?<select required value={pets} onChange={e => { setPets(e.target.value); if(e.target.value !== "yes") setPetDetails(""); }}><option value="">Select an option</option><option value="no">No</option><option value="yes">Yes</option></select></label>
          {pets === "yes" && <label className={styles.emailFormWide}>Number and type of pets<input required maxLength={200} value={petDetails} onChange={e => setPetDetails(e.target.value)} placeholder="e.g. 1 small dog" /></label>}
          <label className={styles.emailFormWide}>Special requests or questions (optional)<textarea rows={3} maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Let us know anything else about your stay." /></label>
        </div>
        {estimate && <p className={styles.reservationTrip}>Calendar estimate before taxes: {new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(estimate.totalBeforeTaxes/100)}</p>}
        {nights > 0 && <p className={styles.reservationTrip}>{nights} {nights === 1 ? "night" : "nights"} · Rates and availability confirmed by DefStar</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button type="submit" className={styles.primary}>Prepare reservation request <span aria-hidden="true">→</span></button>
        <p className={styles.finePrint}>Your details stay on this page until you copy and send your own email.</p>
        <button type="button" className={styles.textButton} onClick={onBack}>← Back to reservation options</button>
      </form>
    </div>
  );
}

