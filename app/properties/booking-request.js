import { contact } from "../contact-details";
import ReservationOptions from "./reservation-options";
import styles from "./stays.module.css";

export default function BookingRequest({ stay }) {
  return (
    <aside className={styles.bookingCard} id="request-stay" aria-labelledby="request-heading">
      <span className={styles.kicker}>Reserve directly</span>
      <h2 id="request-heading">Plan your stay</h2>
      <p className={styles.muted}>Check availability and rates, then reserve your stay directly with us.</p>
      <div className={styles.reservationCardActions}>
        <ReservationOptions stay={stay} className={styles.primary} />
      </div>
      <div className={styles.callBlock}>Need help? Call us: <a href={contact.phoneHref}>{contact.phoneDisplay}</a></div>
    </aside>
  );
}

