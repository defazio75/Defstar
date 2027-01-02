"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./services-grid.module.css";

const services = [
  {
    title: "Direct Booking Site",
    symbol: "↗",
    summary: "Your own booking channel beyond the major rental platforms.",
    overview: "Give your property a professional direct booking presence with a guest experience designed around your home. We help build a channel that can reduce dependence on third-party platforms and their commissions.",
    details: [
      "A dedicated property listing with professional presentation, photos and amenities.",
      "Integrated availability, seasonal rates, secure online payments and electronic rental agreements.",
      "Direct reservation management, promotional codes and returning-guest offers.",
      "Independent marketing to help prospective and returning guests discover your property."
    ],
    link: { href: "/#properties", label: "Explore our live direct booking site" }
  },
  {
    title: "Cleaning Management",
    symbol: "✦",
    summary: "Reliable, coordinated turnovers between every reservation.",
    overview: "We manage the moving parts of cleaning and turnover so your property is ready for the next guest, without requiring you to coordinate the schedule yourself.",
    details: [
      "Schedule cleaners around reservations, arrivals and departures.",
      "Communicate property-specific cleaning standards and turnover requirements.",
      "Coordinate linen, amenity and supply replenishment needs.",
      "Follow up on reported cleaning issues and arrange corrective service when needed."
    ]
  },
  {
    title: "Maintenance Management",
    symbol: "⌂",
    summary: "Proactive property care and coordinated repairs.",
    overview: "We act as your point of contact for maintenance needs, from routine upkeep to unexpected issues during a guest stay.",
    details: [
      "Receive and assess maintenance reports from guests, cleaners and the property team.",
      "Coordinate qualified local vendors and schedule repairs around occupancy where practical.",
      "Communicate significant repairs, costs and approval needs to you.",
      "Respond to urgent property issues and coordinate appropriate follow-up."
    ]
  },
  {
    title: "Optimized Pricing & Revenue",
    symbol: "↗",
    summary: "A thoughtful pricing strategy built around your market.",
    overview: "We manage rates and availability with the goal of improving rental performance, balancing nightly revenue and occupancy rather than relying on a single static price.",
    details: [
      "Review the local market, comparable rentals, booking pace and seasonal demand.",
      "Adjust rates for weekdays, weekends, holidays, events and peak travel periods.",
      "Refine minimum stays, availability and promotional offers to suit your property.",
      "Monitor performance and update the strategy based on actual booking results."
    ]
  },
  {
    title: "Guest Communication",
    symbol: "✉",
    summary: "Responsive guest support from inquiry to checkout.",
    overview: "We manage the guest relationship throughout the reservation, helping create a smooth experience while keeping routine hosting tasks off your plate.",
    details: [
      "Respond to prospective guest questions and reservation inquiries.",
      "Send check-in details, property instructions, house rules and checkout information.",
      "Provide ongoing guest assistance and coordinate responses to reported issues.",
      "Follow up after departure and manage guest feedback and reviews."
    ]
  },
  {
    title: "Dispute Management",
    symbol: "✓",
    summary: "Professional resolution when a guest issue arises.",
    overview: "When a reservation, refund or property-damage issue arises, we help manage the communication and resolution process calmly, using the reservation terms and applicable platform policies.",
    details: [
      "Document guest concerns, house rule violations and reported damage.",
      "Communicate with guests and booking-platform support when appropriate.",
      "Coordinate evidence, estimates and eligible damage or reimbursement requests.",
      "Review refund and cancellation requests against the relevant reservation terms, working with you on significant decisions."
    ]
  },
  {
    title: "Tax & Financial Reporting",
    symbol: "$",
    summary: "Clear records of rental income, expenses and performance.",
    overview: "We organize the financial side of your rental so you can understand how your property is performing and have useful records ready for your accountant.",
    details: [
      "Prepare regular owner statements showing rental revenue, fees and recorded operating expenses.",
      "Track booking activity, payouts and relevant operating costs.",
      "Maintain lodging-tax collection and reporting records where applicable.",
      "Provide organized year-end financial information to support your accountant and tax preparation."
    ]
  }
];

export default function ServicesGrid() {
  const [active, setActive] = useState(null);
  const dialog = useRef(null);

  useEffect(() => {
    if (active && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
    }
  }, [active]);

  function close() {
    dialog.current?.close();
    setActive(null);
  }

  return (
    <>
      <div className={styles.grid}>
        {services.map(service => (
          <button
            type="button"
            className={styles.bubble}
            key={service.title}
            aria-haspopup="dialog"
            aria-label={"Learn more about " + service.title}
            onClick={() => setActive(service)}
          >
            <span className={styles.iconRow}>
              <span className={styles.icon} aria-hidden="true">{service.symbol}</span>
              <span className={styles.openIcon} aria-hidden="true">+</span>
            </span>
            <span className={styles.title}>{service.title}</span>
            <span className={styles.summary}>{service.summary}</span>
          </button>
        ))}
      </div>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="service-dialog-title"
        onClose={() => setActive(null)}
        onClick={event => { if (event.target === dialog.current) close(); }}
      >
        {active && (
          <div className={styles.dialogInner}>
            <button type="button" className={styles.close} onClick={close} aria-label="Close service details">×</button>
            <div className={styles.icon} aria-hidden="true">{active.symbol}</div>
            <h2 id="service-dialog-title" className={styles.dialogTitle}>{active.title}</h2>
            <p className={styles.overview}>{active.overview}</p>
            <h3 className={styles.detailsHeading}>What's included</h3>
            <ul className={styles.details}>
              {active.details.map(item => <li key={item}>{item}</li>)}
            </ul>
            {active.link && <a className={styles.sampleLink} href={active.link.href}>{active.link.label} <span aria-hidden="true">↗</span></a>}
            <div className={styles.dialogFooter}>
              <div><strong>Included in our 20% fee</strong><p>Short-term rental management</p></div>
              <a className={styles.contactButton} href="#contact" onClick={close}>Discuss your property <span aria-hidden="true">→</span></a>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
