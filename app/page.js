import styles from "./home.module.css";
import StayList from "./properties/stay-list";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { contact } from "./contact-details";

export const metadata = {
  title: "Book a Lake Erie Vacation Rental | DefStar Management",
  description: "Find your direct vacation rental near Nickel Plate Beach in Huron, Ohio. Explore our two-bedroom cottage and four-bedroom beach house, check dates and plan your stay.",
  alternates: { canonical: "https://defstarmanagement.com/" },
};

export default function HomePage() {
  return (
    <>
      <Navbar section="stays" />
      <main className={styles.home}>
        <section className={styles.stayHero} aria-labelledby="home-headline">
          <div className={styles.stayHeroContent}>
            <p className={styles.eyebrow}>Huron, Ohio · Lake Erie</p>
            <h1 id="home-headline">Your Lake Erie<br className={styles.desktopBreak} /> getaway awaits.</h1>
            <p className={styles.stayHeroDescription}>Find your home away from home, just a short walk from Nickel Plate Beach. Choose from two private vacation rentals and plan your stay directly with DefStar.</p>
            <a href="#properties" className={styles.goldButton}>Find your stay <span aria-hidden="true">↓</span></a>
            <div className={styles.stayHeroDetails}>2 &amp; 4 bedroom homes <span aria-hidden="true">·</span> Accommodates up to 10 guests</div>
          </div>
          <div className={styles.stayHeroImage}>
            <img src="/images/properties/enhanced/front/00-cottage-exterior.webp" alt="Nickel Plate Beach Cottage exterior and enclosed porch in Huron, Ohio" width="1200" height="900" fetchPriority="high" />
            <a href="/properties/nickel-plate-beach-cottage/" className={styles.photoCaption}>Nickel Plate Beach Cottage <span aria-hidden="true">↗</span></a>
          </div>
        </section>

        <StayList homepage />

        <section className={styles.guestHelp} id="contact" aria-labelledby="guest-help">
          <div>
            <h2 id="guest-help">Need help planning your stay?</h2>
            <p>Reach out to our team with questions about dates, the homes or your reservation.</p>
          </div>
          <div className={styles.guestHelpActions}>
            <a className={styles.goldButton} href={contact.phoneHref}>{contact.phoneDisplay}</a>
            <a className={styles.lightLink} href={"mailto:" + contact.email}>Email us <span aria-hidden="true">↗</span></a>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
