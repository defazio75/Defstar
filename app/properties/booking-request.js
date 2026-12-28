"use client";

import { useEffect, useState } from "react";
import { contact } from "../contact-details";
import { localToday, nextDay, nightsBetween, validStay } from "../../data/stay-dates.mjs";
import styles from "./stays.module.css";

export default function BookingRequest({ stay }) {
  const [today, setToday] = useState("");
  const [arrival, setArrival] = useState("");
  const [departure, setDeparture] = useState("");
  const [guests, setGuests] = useState("1");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const now = localToday();
    setToday(now);
    const params = new URLSearchParams(window.location.search);
    const start = params.get("arrival") || "";
    const end = params.get("departure") || "";
    if (start >= now && nightsBetween(start, end)) {
      setArrival(start); setDeparture(end);
    }
    const count = Number(params.get("guests"));
    if (Number.isInteger(count) && count >= 1 && count <= stay.guests) setGuests(String(count));
  }, [stay.guests]);

  const nights = nightsBetween(arrival, departure);
  function handleRequest(event) {
    event.preventDefault();
    setDraft(""); setError("");
    if (!validStay(arrival, departure, guests, stay.guests)) {
      setError("Please select a future check-in, a later check-out, and a valid guest count.");
      return;
    }
    const data = new FormData(event.currentTarget);
    const body = [
      "Hello DefStar,",
      "",
      "I'd like to request a direct stay quote.",
      "Property: " + stay.name + " (" + stay.location + ")",
      "Check-in: " + arrival,
      "Check-out: " + departure,
      "Nights: " + nights,
      "Guests: " + guests,
      "Name: " + data.get("name"),
      "Email: " + data.get("email"),
      "Phone: " + (data.get("phone") || "Not provided"),
      "Notes: " + (data.get("notes") || "None"),
      "",
      "Please confirm availability and the total cost, including fees and taxes.",
    ].join("\n");
    const uri = "mailto:" + contact.email + "?subject=" + encodeURIComponent("Direct stay inquiry – " + stay.name) + "&body=" + encodeURIComponent(body);
    setDraft(uri);
    window.location.href = uri;
  }

  return (
    <aside className={styles.bookingCard} id="request-stay" aria-labelledby="request-heading">
      <span className={styles.kicker}>Reserve directly</span>
      <h2 id="request-heading">Request your stay</h2>
      <p className={styles.muted}>Get a personalized quote from our team for your selected dates.</p>
      <form className={styles.bookingForm} onSubmit={handleRequest} onChange={() => { if (draft) setDraft(""); if (error) setError(""); }}>
        <div className={styles.dateFields}>
          <label>Check-in<input required type="date" min={today || undefined} value={arrival} onChange={e => { setArrival(e.target.value); if (departure && departure <= e.target.value) setDeparture(""); }} /></label>
          <label>Check-out<input required type="date" min={nextDay(arrival) || today || undefined} value={departure} onChange={e => setDeparture(e.target.value)} /></label>
        </div>
        <label>Guests<select value={guests} onChange={e => setGuests(e.target.value)}>{Array.from({ length: stay.guests }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1} {i === 0 ? "guest" : "guests"}</option>)}</select></label>
        {nights > 0 && <div className={styles.staySummary} aria-live="polite">{nights} night{nights === 1 ? "" : "s"} · {guests} guest{guests === "1" ? "" : "s"}<span>Price on request</span></div>}
        <label>Full name<input required name="name" autoComplete="name" maxLength={100} /></label>
        <label>Email address<input required name="email" type="email" autoComplete="email" maxLength={150} /></label>
        <label>Phone (optional)<input name="phone" type="tel" autoComplete="tel" maxLength={50} /></label>
        <label>Questions or special requests<textarea name="notes" rows={3} maxLength={1000} placeholder="Pets, boat parking, or anything we should know…" /></label>
        <button className={styles.primary} type="submit">Prepare booking request <span aria-hidden="true">→</span></button>
        <p className={styles.finePrint}>This opens your email app. Send the prepared message to request a quote. No payment is collected and no dates are reserved until DefStar confirms your booking.</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {draft && <p className={styles.status} role="status">Your email draft is ready. <a href={draft}>Open it again</a> if needed, then send it to complete your request.</p>}
      </form>
      <div className={styles.callBlock}>Prefer to talk to us? <a href={contact.phoneHref}>{contact.phoneDisplay}</a></div>
    </aside>
  );
}
