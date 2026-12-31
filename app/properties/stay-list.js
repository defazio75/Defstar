"use client";

import { useEffect, useState } from "react";
import { stays } from "../../data/stays";
import { localToday, nextDay, nightsBetween } from "../../data/stay-dates.mjs";
import PropertyPhoto from "./property-photo";
import ReservationOptions from "./reservation-options";
import styles from "./stays.module.css";

export default function StayList({ homepage = false }) {
  const [today, setToday] = useState("");
  const [arrival, setArrival] = useState("");
  const [departure, setDeparture] = useState("");
  const [guests, setGuests] = useState("1");
  const [applied, setApplied] = useState(null);
  useEffect(() => setToday(localToday()), []);

  const shown = stays.filter(stay => stay.guests >= Number(applied?.guests || 1));
  const nights = applied ? nightsBetween(applied.arrival, applied.departure) : 0;

  function search(event) {
    event.preventDefault();
    setApplied({ arrival, departure, guests });
  }
  function reset() {
    setArrival(""); setDeparture(""); setGuests("1"); setApplied(null);
  }
  function detailUrl(stay) {
    const params = new URLSearchParams();
    if (applied) {
      if (applied.arrival) params.set("arrival", applied.arrival);
      if (applied.departure) params.set("departure", applied.departure);
      params.set("guests", applied.guests);
    }
    return "/properties/" + stay.slug + "/" + (params.size ? "?" + params.toString() : "");
  }

  return (
    <section id={homepage ? "properties" : undefined} className={styles.listSection} aria-labelledby={homepage ? "home-properties-heading" : "properties-heading"}>
      <div className={styles.sectionHeader}>
        <div>
          <span className={styles.kicker}>Stay with DefStar · Huron, Ohio</span>
          {homepage ? <h2 id="home-properties-heading">Choose your vacation home</h2> : <h1 id="properties-heading">Find your Lake Erie getaway.</h1>}
        </div>
        <p>Choose your dates and guest count, then select a home to check availability and rates. Reserve directly with our team.</p>
      </div>
      <form className={styles.searchBar} onSubmit={search}>
        <label>Check-in<input type="date" min={today || undefined} value={arrival} onChange={e => { setArrival(e.target.value); if (departure && departure <= e.target.value) setDeparture(""); }} required={!!departure} /></label>
        <label>Check-out<input type="date" min={nextDay(arrival) || today || undefined} value={departure} onChange={e => setDeparture(e.target.value)} required={!!arrival} /></label>
        <label>Guests<select value={guests} onChange={e => setGuests(e.target.value)}>{Array.from({ length: 10 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1} {i === 0 ? "guest" : "guests"}</option>)}</select></label>
        <button type="submit" className={styles.primary}>Find a stay <span aria-hidden="true">→</span></button>
      </form>
      <div className={styles.resultLine} aria-live="polite">
        <span>{applied ? shown.length + (shown.length === 1 ? " home" : " homes") + " for " + applied.guests + " guest" + (applied.guests === "1" ? "" : "s") + (nights ? " · " + nights + " night" + (nights === 1 ? "" : "s") : "") : "Two homes near Nickel Plate Beach"}. Select a home to check availability for your dates.</span>
        {applied && <button className={styles.textButton} onClick={reset} type="button">Reset search</button>}
      </div>
      <div className={styles.propertyGrid}>
        {shown.map(stay => (
          <article className={styles.propertyCard} key={stay.slug}>
            <a className={styles.cardPhotoLink} href={detailUrl(stay)} aria-label={"View " + stay.name}>
              <PropertyPhoto src={stay.photos[0]} alt={stay.photoAlts[0]} />
              <span className={styles.photoLabel}>Entire home</span>
            </a>
            <div className={styles.cardBody}>
              <span className={styles.location}>{stay.location}</span>
              <h3><a href={detailUrl(stay)}>{stay.name}</a></h3>
              <p className={styles.specs}>{stay.guests} guests · {stay.bedrooms} bedrooms · {stay.baths} baths</p>
              <p>{stay.summary}</p>
              <div className={styles.cardActions}>
                <a href={detailUrl(stay)} className={styles.viewProperty}>View property <span aria-hidden="true">→</span></a>
                <ReservationOptions stay={stay} arrival={applied?.arrival} departure={applied?.departure} guests={applied?.guests} className={styles.cardAction} />
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

