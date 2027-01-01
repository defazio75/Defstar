import { notFound } from "next/navigation";
import { stays } from "../../../data/stays";
import Gallery from "../gallery";
import PropertyReviews from "../property-reviews";
import { guestReviews } from "../../../data/guest-reviews";
import BookingRequest from "../booking-request";
import styles from "../stays.module.css";
import Navbar from "../../../components/Navbar";
import Footer from "../../../components/Footer";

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
  const review = guestReviews[stay.slug];

  return (
    <>
    <Navbar section="stays" detail />
    <main className={styles.page}>
      <div className={styles.pageHeader}><a href="/properties/" className={styles.backLink}>← All properties</a></div>
      <div className={styles.detailHeading}>
        <span className={styles.kicker}>{stay.location} · Entire home</span>
        <h1>{stay.name}</h1>
        {review && <a href="#reviews" className={styles.detailRating} aria-label={review.rating + " out of 5 stars from " + review.count + " Airbnb reviews. See guest reviews."}><span aria-hidden="true">★</span> <strong>{review.rating}</strong> · {review.count} Airbnb reviews</a>}
        <div className={styles.specs}>{stay.guests} guests · {stay.bedrooms} bedrooms · {stay.beds} beds · {stay.baths} baths · {stay.area}</div>
      </div>
      <Gallery stay={stay} />
      <div className={styles.detailColumns}>
        <div className={styles.detailCopy}>
          <section><h2>Your home near the lake</h2><p>{stay.description}</p></section>
          <section><h2>What you’ll enjoy</h2><ul className={styles.amenities}>{stay.amenities.map(amenity => <li key={amenity}>{amenity}</li>)}</ul></section>
          <section><h2>Good to know</h2><p>{stay.notes}</p><p>We’ll confirm rates, availability and the applicable rental terms with you before booking.</p></section>
        </div>
        <BookingRequest stay={stay} />
      </div>
      {review && <PropertyReviews review={review} sourceUrl={stay.sourceUrl} />}
      <section id="location" className={styles.locationSection} aria-labelledby="location-heading">
        <div className={styles.locationHeader}>
          <div>
            <h2 id="location-heading">Where you’ll stay</h2>
            <p className={styles.mapAddress}>{stay.address} · {stay.housePosition}</p>
          </div>
          <a className={styles.mapLink} href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(stay.address)} target="_blank" rel="noopener noreferrer">Open in Google Maps <span aria-hidden="true">↗</span></a>
        </div>
        <p className={styles.locationDescription}>Walk to Nickel Plate Beach. Make time for the Huron Boat Basin, Lake Erie fishing, Cedar Point and the area's restaurants and wineries.</p>
        <iframe
          className={styles.propertyMap}
          title={"Google Maps location of " + stay.name}
          src={stay.mapEmbedUrl}
          width="600"
          height="450"
          loading="lazy"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </section>
    </main>
    <Footer />
    </>
  );
}

