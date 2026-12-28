import StayList from "./stay-list";
import styles from "./stays.module.css";
import { contact } from "../contact-details";

export const metadata = {
  title: "Our Properties | DefStar Management",
  description: "Browse our vacation homes near Nickel Plate Beach in Huron, Ohio and request a direct stay quote.",
  alternates: { canonical: "https://defstarmanagement.com/properties/" },
};
export default function PropertiesPage() {
  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}><a className={styles.wordmark} href="/">DefStar <span>Management</span></a><a href="/" className={styles.backLink}>← Home</a></header>
      <StayList />
      <footer className={styles.footer}>Questions? <a href={contact.phoneHref}>{contact.phoneDisplay}</a> · <a href={"mailto:" + contact.email}>{contact.email}</a></footer>
    </main>
  );
}
