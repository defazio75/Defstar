import { contact } from "../app/contact-details";
import styles from "./public-shell.module.css";

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerIdentity}>
        <a href="/" className={styles.brand}>DefStar <span>Management</span></a>
        <span>Vacation rentals &amp; property management</span>
      </div>
      <div className={styles.footerLinks}>
        <a href="/#properties">Book a stay</a>
        <a href="/owners/">Property management</a>
      </div>
      <div className={styles.footerLinks}>
        <a href={contact.phoneHref}>{contact.phoneDisplay}</a>
        <a href={"mailto:" + contact.email}>{contact.email}</a>
      </div>
      <div className={styles.copyright}>© {new Date().getFullYear()} DefStar Management</div>
    </footer>
  );
}
