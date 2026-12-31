import { contact } from "../app/contact-details";
import styles from "./public-shell.module.css";

export default function Navbar({ section = "stays", detail = false }) {
  return (
    <header className={styles.header}>
      <a href="/" className={styles.brand} aria-label="DefStar Management home">
        DefStar <span>Management</span>
      </a>
      <nav className={styles.nav} aria-label="Main navigation">
        <a href="/" className={section === "stays" ? styles.active : undefined} aria-current={section === "stays" && !detail ? "location" : undefined}>Book a stay</a>
        <a href="/owners/" className={section === "owners" ? styles.active : undefined} aria-current={section === "owners" ? "page" : undefined}>Property management</a>
      </nav>
      <a href={section === "owners" ? "/owners/#contact" : contact.phoneHref} className={styles.contactLink}>{section === "owners" ? "Free revenue estimate" : "Contact us"}</a>
    </header>
  );
}
