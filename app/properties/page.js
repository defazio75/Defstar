import StayList from "./stay-list";
import styles from "./stays.module.css";
import Navbar from "../../components/Navbar";
import Footer from "../../components/Footer";

export const metadata = {
  title: "Our Properties | DefStar Management",
  description: "Browse our vacation homes near Nickel Plate Beach in Huron, Ohio and request a direct stay quote.",
  alternates: { canonical: "https://defstarmanagement.com/properties/" },
};
export default function PropertiesPage() {
  return (
    <>
    <Navbar section="stays" />
    <main className={styles.page}>
      <StayList />
    </main>
    <Footer />
    </>
  );
}

