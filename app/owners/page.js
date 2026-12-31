import styles from "../home.module.css";
import InquiryForm from "../inquiry-form";
import { contact } from "../contact-details";
import Navbar from "../../components/Navbar";
import Footer from "../../components/Footer";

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
export const metadata = {
  title: "Property Management | DefStar Management",
  description: "Professional short-term and mid-term rental management. Explore our services, pricing and complimentary property revenue review.",
  alternates: { canonical: "https://defstarmanagement.com/owners/" },
};

export default function OwnersPage() {
  return (
    <>
      <Navbar section="owners" />
      <main className={styles.home}>
        <section className={styles.ownerHero} aria-labelledby="home-headline">
          <div className={styles.heroContent}>
            <p className={styles.eyebrow}>Short-term &amp; mid-term rental management</p>
            <h1 id="home-headline">More from your rental.<br /><em>Less on your plate.</em></h1>
            <p className={styles.heroDescription}>Turn your property into a professionally managed vacation rental. We handle pricing, guests and day-to-day operations so you can enjoy being an owner again.</p>
            <div className={styles.actions}>
              <a href="#contact" className={styles.goldButton}>Get a free revenue estimate <span aria-hidden="true">↓</span></a>
              <a href="#services" className={styles.lightLink}>Discover our services <span aria-hidden="true">↓</span></a>

            </div>
          </div>
          <div className={styles.heroNote}>Nickel Plate Beach House · Huron, Ohio</div>
        </section>

        <section aria-label="Why choose DefStar" className={styles.proof}>
          <div><strong>Since 2018</strong><span>Vacation rental experience</span></div>
          <div><strong>24/7</strong><span>Guest communication</span></div>
          <div><strong>Locally managed</strong><span>Hands-on property oversight</span></div>
          <div><strong>STR &amp; MTR</strong><span>Flexible rental strategies</span></div>
        </section>

        <section id="services" className={styles.services} aria-labelledby="service-heading">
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
        </section>

        <section id="pricing" className={styles.feature} aria-labelledby="strategy-heading">
          <div className={styles.featurePhoto}>
            <img src="/images/properties/beach-cottage-5.webp" alt="Living room at Nickel Plate Beach Cottage" loading="lazy" />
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
            <a href="#contact" className={styles.textLink}>Discuss your property <span aria-hidden="true">↓</span></a>
          </div>
        </section>

        <section className={styles.process} aria-labelledby="process-heading">
          <p className={styles.eyebrow}>Getting started</p>
          <h2 id="process-heading">From your first conversation to your first booking.</h2>
          <div className={styles.steps}>
            {steps.map(([title, description], i) => (
              <article key={title}><span className={styles.stepNumber}>{i + 1}</span><h3>{title}</h3><p>{description}</p></article>
            ))}
          </div>
        </section>

        <section id="about" className={styles.local} aria-labelledby="local-heading">
          <div><p className={styles.eyebrow}>Experience since 2018</p><h2 id="local-heading">Every property deserves its own strategy.</h2><p>DefStar brings a hands-on approach to rental management, informed by years of hosting and operating vacation homes. We evaluate each property and its individual market before recommending a strategy.</p></div>
          <div><h3>See our work in Huron, Ohio</h3><p>Explore the homes we manage near Nickel Plate Beach to see the kind of guest experience we help create.</p><a href="/#properties" className={styles.textLink}>Explore our managed properties <span aria-hidden="true">→</span></a></div>
        </section>

        <section id="contact" className={styles.contactSection} aria-labelledby="contact-heading">
          <div className={styles.contactIntro}>
            <p className={styles.eyebrow}>Let's talk about your property</p>
            <h2 id="contact-heading">What could your home earn?</h2>
            <p>Get a complimentary property review and rental revenue estimate, or contact us directly to learn more about our management services.</p>
            <div className={styles.contactMethods}>
              <div><span>Call us</span><a href={contact.phoneHref}>{contact.phoneDisplay}</a></div>
              <div><span>Email us</span><a href={"mailto:" + contact.email}>{contact.email}</a></div>
            </div>
          </div>
          <InquiryForm />
        </section>
      </main>
      <footer className={styles.simpleFooter}><div><strong>DefStar Management</strong><span>Short-term &amp; mid-term rental management, FL</span></div><div>© {new Date().getFullYear()} DefStar Management</div></footer>
    </>
  );
}

