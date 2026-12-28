import { notFound } from "next/navigation";
import { stays } from "../../../data/stays";
import Gallery from "../gallery";
import BookingRequest from "../booking-request";
import styles from "../stays.module.css";
import { contact } from "../../contact-details";

export function generateStaticParams() {
  return stays.map(stay => ({ slug: stay.slug }));
}
export const dynamicParams = false;

export function generateMetadata({ params }) {
  const stay = stays.find(p => p.slug === params.slug);
  if (!stay) return {};
  return {
    title: stay.name + " | DefStar Management",
    description: stay.summary,
    alternates: { canonical: "https://defstarmanagement.com/properties/" + stay.slug + "/" },
  };
}
export default function StayPage({ params }) {
  const stay = stays.find(p => p.slug === params.slug);
  if (!stay) notFound();

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}><a className={styles.wordmark} href="/">DefStar <span>Management</span></a><a href="/properties/" className={styles.backLink}>← All properties</a></header>
      <div className={styles.detailHeading}>
        <span className={styles.kicker}>{stay.location} · Entire home</span>
        <h1>{stay.name}</h1>
        <div className={styles.specs}>{stay.guests} guests · {stay.bedrooms} bedrooms · {stay.beds} beds · {stay.baths} baths · {stay.area}</div>
      </div>
      <Gallery stay={stay} />
      <div className={styles.detailColumns}>
        <div className={styles.detailCopy}>
          <section><h2>Your home near the lake</h2><p>{stay.description}</p></section>
          <section><h2>What you’ll enjoy</h2><ul className={styles.amenities}>{stay.amenities.map(amenity => <li key={amenity}>{amenity}</li>)}</ul></section>
          <section><h2>Explore Huron</h2><p>Walk to Nickel Plate Beach. Make time for the Huron Boat Basin, Lake Erie fishing, Cedar Point and the area's restaurants and wineries.</p></section>
          <section><h2>Good to know</h2><p>{stay.notes}</p><p>We’ll confirm rates, availability and the applicable rental terms with you before booking.</p><a className={styles.backLink} href={stay.sourceUrl} target="_blank" rel="noopener noreferrer">View original listing & guest reviews <span aria-hidden="true">↗</span></a></section>
        </div>
        <BookingRequest stay={stay} />
      </div>
      <footer className={styles.footer}><a href="/">DefStar Management</a><a href={contact.phoneHref}>{contact.phoneDisplay}</a></footer>
    </main>
  );
}
