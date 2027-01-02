import { stays } from "../../data/stays";
import PropertyPhoto from "./property-photo";
import ReservationOptions from "./reservation-options";
import styles from "./stays.module.css";

export default function StayList({ homepage = false }) {
  function detailUrl(stay) {
    return "/properties/" + stay.slug + "/";
  }

  return (
    <section id={homepage ? "properties" : undefined} className={styles.listSection} aria-labelledby={homepage ? "home-properties-heading" : "properties-heading"}>
      <div className={styles.sectionHeader}>
        <div>
          <span className={styles.kicker}>Stay with DefStar · Huron, Ohio</span>
          {homepage ? <h2 id="home-properties-heading">Choose your vacation home</h2> : <h1 id="properties-heading">Find your Lake Erie getaway.</h1>}
        </div>
        <p>Explore our two vacation homes near Nickel Plate Beach. When you’re ready, book online to check dates, availability and rates.</p>
      </div>
      <div className={styles.propertyGrid}>
        {stays.map(stay => (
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
                <ReservationOptions stay={stay} className={styles.cardAction} />
              </div>
            </div>
            {!homepage && (
              <div className={styles.cardMapSection}>
                <div className={styles.cardMapHeader}>
                  <h4>Location</h4>
                  <a
                    className={styles.cardMapLink}
                    href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(stay.address)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={"Open " + stay.name + " in Google Maps"}
                  >Open in Google Maps <span aria-hidden="true">↗</span></a>
                </div>
                <iframe
                  className={styles.cardMap}
                  title={"Google Maps location of " + stay.name}
                  src={stay.mapEmbedUrl}
                  width="600"
                  height="300"
                  loading="lazy"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

