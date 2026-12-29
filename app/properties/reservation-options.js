"use client";

import { useEffect, useId, useRef, useState } from "react";
import { contact } from "../contact-details";
import { nightsBetween } from "../../data/stay-dates.mjs";
import ReservationEmailForm from "./reservation-email-form";
import DirectReservationDetails from "./direct-reservation-details";
import DirectBookingCalendar from "./direct-booking-calendar";
import styles from "./stays.module.css";
import {testCheckoutEnabled} from "./stripe-test-checkout";

export default function ReservationOptions({ stay, arrival, departure, guests, className }) {
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const directHeadingRef = useRef(null);
  const directButtonRef = useRef(null);
  const emailButtonRef = useRef(null);
  const [stage, setStage] = useState("options");
  const [calendarTrip, setCalendarTrip] = useState(null);
  const [directTrip, setDirectTrip] = useState(null);
  const [guestDetails, setGuestDetails] = useState({name:"",email:"",phone:"",petDetails:"",notes:""});
  const titleId = useId();
  const descriptionId = useId();
  const nights = nightsBetween(arrival, departure);
  const party = Number(guests);
  const hasGuestCount = Number.isInteger(party) && party >= 1 && party <= stay.guests;

  function openOptions() {
    setStage("options");
    setCalendarTrip(null);
    setDirectTrip(null);
    setGuestDetails({name:"",email:"",phone:"",petDetails:"",notes:""});
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }

  function closeOptions() {
    dialogRef.current?.close();
  }

  function handleClose() {
    setStage("options");
    setCalendarTrip(null);setDirectTrip(null);setGuestDetails({name:"",email:"",phone:"",petDetails:"",notes:""});
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (stage === "direct" && dialogRef.current?.open) directHeadingRef.current?.focus();
  }, [stage]);

  function goBack() {
    const target = stage === "email" ? emailButtonRef : directButtonRef;
    setStage("options");
    requestAnimationFrame(() => target.current?.focus());
  }

  return (
    <>
      <button
        ref={triggerRef}
        className={className || styles.primary}
        type="button"
        aria-haspopup="dialog"
        aria-label={"Make a reservation at " + stay.name}
        onClick={openOptions}
      >
        Make a reservation <span aria-hidden="true">→</span>
      </button>
      <dialog
        ref={dialogRef}
        className={styles.reservationDialog}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onClose={handleClose}
        onClick={event => {
          if (event.target === event.currentTarget) {
            const bounds = event.currentTarget.getBoundingClientRect();
            if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeOptions();
          }
        }}
      >
        <div className={styles.reservationDialogInner}>
          <button className={styles.dialogClose} type="button" aria-label="Close reservation options" onClick={closeOptions}>×</button>
          <p className={styles.kicker}>{stay.name}</p>
          {stage === "options" ? (
            <>
              <h2 id={titleId}>Make a reservation</h2>
              <p id={descriptionId} className={styles.dialogIntro}>Reserve by phone or email, or explore the direct booking calendar.</p>
              {(nights > 0 || hasGuestCount) && (
                <div className={styles.reservationTrip} aria-label="Your requested stay">
                  {nights > 0 && <span>{arrival} – {departure} · {nights} {nights === 1 ? "night" : "nights"}</span>}
                  {hasGuestCount && <span>{party} {party === 1 ? "guest" : "guests"}</span>}
                </div>
              )}
              <div className={styles.reservationChoices}>
                <div className={styles.reservationChoice}>
                  <h3>Call to reserve</h3>
                  <p>Call us or email your requested dates and guest details. We’ll get back to you to confirm rates and availability.</p>
                  <a className={styles.callAction} href={contact.phoneHref}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.2 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" /></svg>
                    {contact.phoneDisplay}
                  </a>
                  <button ref={emailButtonRef} type="button" className={styles.emailReserveAction} onClick={() => setStage("email")}>Email reservation request</button>
                  <p className={styles.emailActionNote}>Fill in your details and copy a message to email us.</p>
                </div>
                <div className={styles.reservationChoice}>
                  <h3>Online booking</h3>
                  <p>{testCheckoutEnabled?"Private Stripe sandbox — use synthetic dates and guest information only.":"View the calendar, choose your dates and check availability. Online checkout is coming soon."}</p>
                  <button ref={directButtonRef} className={styles.directAction} type="button" onClick={() => setStage("direct")}>{testCheckoutEnabled?"Test online booking":"Book Directly"} <span aria-hidden="true">→</span></button>
                </div>
              </div>
              <p className={styles.reservationNote}>{testCheckoutEnabled?"Test calendar and payments do not affect real inventory.":"Rates and availability are confirmed by DefStar. No reservation is made or payment collected here."}</p>
            </>
          ) : stage === "email" ? (
            <ReservationEmailForm stay={stay} arrival={calendarTrip?.arrival || arrival} departure={calendarTrip?.departure || departure} guests={calendarTrip?.guests || guests} calendarTrip={calendarTrip} titleId={titleId} descriptionId={descriptionId} onBack={goBack} />
          ) : stage === "details" ? (
            <DirectReservationDetails stay={stay} trip={directTrip} details={guestDetails} onDetailsChange={setGuestDetails} titleId={titleId} descriptionId={descriptionId} onBack={()=>setStage("direct")} onEmail={trip=>{setCalendarTrip(trip);setStage("email");}} />
          ) : (
            <DirectBookingCalendar stay={stay} arrival={arrival} departure={departure} guests={guests} titleId={titleId} descriptionId={descriptionId} headingRef={directHeadingRef} onBack={goBack} initialTrip={directTrip} onContinue={trip=>{setDirectTrip(trip);setStage("details");}} onEmail={trip => {setCalendarTrip(trip);setStage("email");}} />
          )}
        </div>
      </dialog>
    </>
  );
}

