import Link from "next/link";
import styles from "./home.module.css";

const services = [
  { title: "Earn smarter.", label: "Revenue management", description: "Dynamic pricing, listing optimization and a stay-length strategy built around your property and its market." },
  { title: "Host better.", label: "Guest experience", description: "From the first inquiry to checkout, we handle guest communication, reservations and the details that make a stay memorable." },
  { title: "Worry less.", label: "Property care", description: "Local cleaning and maintenance coordination, property oversight and clear reporting keep you informed without the daily workload." },
];

const steps = [
  ["Review", "We evaluate your property, local market and rental potential."],
  ["Plan", "We recommend a pricing and rental strategy tailored to your home."],
  ["Launch", "We set up or transition your listing and daily operations."],
  ["Optimize", "We manage, monitor performance and refine the strategy over time."],
];

const locations = ["Tampa", "St. Petersburg", "Clearwater", "St. Pete Beach", "Treasure Island", "Madeira Beach", "Gulfport"];

export default function HomePage() {
  return (
    <div className={styles.home}>
      <section className={styles.hero} aria-labelledby="home-headline">
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}>Vacation rental management · Tampa Bay</p>
          <h1 id="home-headline">More from your rental.<br /><em>Less on your plate.</em></h1>
          <p className={styles.heroDescription}>Turn your property into a professionally managed vacation rental. We handle pricing, guests and day-to-day operations so you can enjoy being an owner again.</p>
          <div className={styles.actions}>
            <Link href="/revenue-estimate" className={styles.goldButton}>Get a free revenue estimate <span aria-hidden="true">↗</span></Link>
            <Link href="/owners" className={styles.lightLink}>Discover our services <span aria-hidden="true">→</span></Link>
          </div>
        </div>
        <div className={styles.heroNote}>
          <span className={styles.noteDot} aria-hidden="true" />
          <span>Illustrative coastal imagery</span>
        </div>
      </section>

      <section aria-label="Why choose DefStar" className={styles.proof}>
        <div><strong>Since 2018</strong><span>Vacation rental experience</span></div>
        <div><strong>24/7</strong><span>Guest communication</span></div>
        <div><strong>Locally managed</strong><span>Hands-on property oversight</span></div>
        <div><strong>STR &amp; MTR</strong><span>Flexible rental strategies</span></div>
      </section>

      <section className={styles.services} aria-labelledby="service-heading">
        <div className={styles.sectionHeading}>
          <div><p className={styles.eyebrow}>Full-service management</p><h2 id="service-heading">Your home, in good hands.</h2></div>
          <p>Everything it takes to run a successful rental, handled by one dedicated management partner.</p>
        </div>
        <div className={styles.serviceGrid}>
          {services.map((service, index) => (
            <article className={styles.service} key={service.title}>
              <div className={styles.serviceIcon} aria-hidden="true">{["↗", "✺", "⌂"][index]}</div>
              <p className={styles.serviceLabel}>{service.label}</p>
              <h3>{service.title}</h3>
              <p>{service.description}</p>
            </article>
          ))}
        </div>
        <Link href="/owners" className={styles.textLink}>Explore all owner services <span aria-hidden="true">→</span></Link>
      </section>

      <section className={styles.feature} aria-labelledby="strategy-heading">
        <div className={styles.featurePhoto}>
          <img src="/images/defstar-coastal-interior.webp" alt="Illustrative coastal living room overlooking palm trees and blue water" loading="lazy" />
        </div>
        <div className={styles.featureContent}>
          <p className={styles.eyebrow}>A better way to own a rental</p>
          <h2 id="strategy-heading">A hospitality mindset.<br />An owner's perspective.</h2>
          <p>Every property is different. We bring a personalized approach to pricing, presentation and operations, with clear communication and a strategy that fits your goals.</p>
          <div className={styles.rentalOptions}>
            <div><span>Short-term rentals</span><strong>20% <small>of revenue</small></strong><p>Vacation stays &amp; flexible nightly rates.</p></div>
            <div><span>Mid-term rentals</span><strong>10% <small>of revenue</small></strong><p>Extended stays of 30 days or more.</p></div>
          </div>
          <p className={styles.feeNote}>Cleaning and maintenance billed separately.</p>
          <Link href="/owners" className={styles.textLink}>Compare management options <span aria-hidden="true">→</span></Link>
        </div>
      </section>

      <section className={styles.process} aria-labelledby="process-heading">
        <p className={styles.eyebrow}>Getting started</p>
        <h2 id="process-heading">From your first conversation to your first booking.</h2>
        <div className={styles.steps}>
          {steps.map(([title, description], i) => (
            <article key={title}>
              <span className={styles.stepNumber}>{i + 1}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.local} aria-labelledby="local-heading">
        <div><p className={styles.eyebrow}>Local expertise</p><h2 id="local-heading">Right here in Tampa Bay.</h2><p>From vibrant downtown neighborhoods to laid-back beach communities, we understand that each local rental market requires a different approach.</p></div>
        <div className={styles.locations} aria-label="Service areas">
          {locations.map((location) => <span key={location}>{location}</span>)}
        </div>
      </section>

      <section className={styles.cta} aria-labelledby="cta-heading">
        <div><p className={styles.eyebrow}>Let's talk about your property</p><h2 id="cta-heading">What could your home earn?</h2><p>Get a complimentary property review and rental revenue estimate.</p></div>
        <Link href="/revenue-estimate" className={styles.goldButton}>Get my free estimate <span aria-hidden="true">↗</span></Link>
      </section>
    </div>
  );
}
