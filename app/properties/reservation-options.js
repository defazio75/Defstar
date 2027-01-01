"use client";

import { useEffect, useId, useRef, useState } from "react";
import DirectReservationDetails from "./direct-reservation-details";
import DirectBookingCalendar from "./direct-booking-calendar";
import styles from "./stays.module.css";

const emptyGuestDetails = () => ({ name: "", email: "", phone: "", petDetails: "", notes: "" });

export default function ReservationOptions({ stay, arrival, departure, guests, className }) {
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const directHeadingRef = useRef(null);
  // Keep the calendar unmounted until a guest chooses to book this property.
  const [stage, setStage] = useState(null);
  const [directTrip, setDirectTrip] = useState(null);
  const [guestDetails, setGuestDetails] = useState(emptyGuestDetails);
  const titleId = useId();
  const descriptionId = useId();

  function openBooking() {
    setDirectTrip(null);
    setGuestDetails(emptyGuestDetails());
    setStage("direct");
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }

  function closeBooking() {
    dialogRef.current?.close();
  }

  function handleClose() {
    setStage(null);
    setDirectTrip(null);
    setGuestDetails(emptyGuestDetails());
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (stage === "direct" && dialogRef.current?.open) directHeadingRef.current?.focus();
  }, [stage]);

  return (
    <>
      <button
        ref={triggerRef}
        className={className || styles.primary}
        type="button"
        aria-haspopup="dialog"
        aria-label={"Book Online at " + stay.name}
        onClick={openBooking}
      >
        Book Online <span aria-hidden="true">→</span>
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
            if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeBooking();
          }
        }}
      >
        <div className={styles.reservationDialogInner}>
          <button className={styles.dialogClose} type="button" aria-label="Close booking" onClick={closeBooking}>×</button>
          <p className={styles.kicker}>{stay.name}</p>
          {stage === "details" ? (
            <DirectReservationDetails stay={stay} trip={directTrip} details={guestDetails} onDetailsChange={setGuestDetails} titleId={titleId} descriptionId={descriptionId} onBack={() => setStage("direct")} />
          ) : stage === "direct" ? (
            <DirectBookingCalendar stay={stay} arrival={arrival} departure={departure} guests={guests} titleId={titleId} descriptionId={descriptionId} headingRef={directHeadingRef} initialTrip={directTrip} onContinue={trip => { setDirectTrip(trip); setStage("details"); }} />
          ) : null}
        </div>
      </dialog>
    </>
  );
}
