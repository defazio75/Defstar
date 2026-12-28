"use client";

import { useEffect, useState } from "react";
import { contact } from "../contact-details";
import { localToday, nightsBetween, validStay } from "../../data/stay-dates.mjs";
import ReservationOptions from "./reservation-options";
import styles from "./stays.module.css";

export default function BookingRequest({ stay }) {
  const [trip, setTrip] = useState({});
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const arrival = params.get("arrival") || "";
    const departure = params.get("departure") || "";
    const guests = params.get("guests") || "";
    const party = Number(guests);
    const hasGuests = Number.isInteger(party) && party >= 1 && party <= stay.guests;
    const hasDates = validStay(arrival, departure, hasGuests ? guests : "1", stay.guests, localToday());
    setTrip({
      arrival: hasDates ? arrival : undefined,
      departure: hasDates ? departure : undefined,
      guests: hasGuests ? guests : undefined,
    });
  }, [stay.guests]);

  const nights = nightsBetween(trip.arrival, trip.departure);
  return (
    <aside className={styles.bookingCard} id="request-stay" aria-labelledby="request-heading">
      <span className={styles.kicker}>Reserve directly</span>
      <h2 id="request-heading">Plan your stay</h2>
      <p className={styles.muted}>Get in touch to confirm rates, availability and your reservation.</p>
      {(nights > 0 || trip.guests) && (
        <div className={styles.reservationTrip} aria-label="Your requested stay">
          {nights > 0 && <span>{trip.arrival} – {trip.departure} · {nights} {nights === 1 ? "night" : "nights"}</span>}
          {trip.guests && <span>{trip.guests} {trip.guests === "1" ? "guest" : "guests"}</span>}
        </div>
      )}
      <div className={styles.reservationCardActions}>
        <ReservationOptions stay={stay} {...trip} className={styles.primary} />
        <p className={styles.finePrint}>Online booking is coming soon. Reservations are currently made by phone.</p>
      </div>
      <div className={styles.callBlock}>Call us directly: <a href={contact.phoneHref}>{contact.phoneDisplay}</a></div>
    </aside>
  );
}
