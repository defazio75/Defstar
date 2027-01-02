"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
      "Independent marketing to help prospective and returning guests discover your property.",
      "$250 security deposit authorization on eligible direct bookings — a temporary card hold to help protect against documented damage, with planned release 48 hours after checkout if no issue requires review."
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
  const [position, setPosition] = useState(null);
  const wrappers = useRef([]);
  const buttons = useRef([]);
  const panel = useRef(null);
  const closeTimer = useRef(null);
  const openTimer = useRef(null);
  const pointerType = useRef("");
  const suppressFocus = useRef(false);

  function cancelClose() {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }

  function cancelOpen(index) {
    if (openTimer.current && (index === undefined || openTimer.current.index === index)) {
      window.clearTimeout(openTimer.current.id);
      openTimer.current = null;
    }
  }

  function openAfterHover(index) {
    cancelOpen();
    if (active?.index === index) {
      cancelClose();
      return;
    }
    openTimer.current = {
      index,
      id: window.setTimeout(() => {
        openTimer.current = null;
        open(index, "hover");
      }, 1000),
    };
  }

  function open(index, mode) {
    cancelOpen();
    cancelClose();
    setActive(current => current?.index === index && current.mode === mode ? current : { index, mode });
  }

  function close(restoreFocus = false) {
    cancelOpen();
    cancelClose();
    const index = active?.index;
    if (restoreFocus && index !== undefined && panel.current?.contains(document.activeElement)) {
      suppressFocus.current = true;
      buttons.current[index]?.focus();
      suppressFocus.current = false;
    }
    setActive(null);
  }

  function closeAfterHover(index) {
    cancelClose();
    closeTimer.current = window.setTimeout(() => {
      setActive(current => current?.index === index && current.mode === "hover" &&
        !panel.current?.contains(document.activeElement) ? null : current);
    }, 220);
  }

  useLayoutEffect(() => {
    if (!active || !panel.current) return;
    function place() {
      const anchor = buttons.current[active.index];
      if (!anchor || !panel.current) return;
      const rect = anchor.getBoundingClientRect();
      const box = panel.current.getBoundingClientRect();
      const edge = 12;
      const gap = 10;
      const width = window.innerWidth;
      const height = window.innerHeight;
      const clamp = (n, min, max) => Math.max(min, Math.min(n, Math.max(min, max)));
      let left, top;
      if (active.mode === "touch") {
        left = (width - box.width) / 2;
        top = (height - box.height) / 2;
      } else if (width - rect.right >= box.width + edge + gap) {
        left = rect.right + gap;
        top = rect.top;
      } else if (rect.left >= box.width + edge + gap) {
        left = rect.left - box.width - gap;
        top = rect.top;
      } else {
        left = rect.left + (rect.width - box.width) / 2;
        if (height - rect.bottom >= box.height + edge + gap) {
          top = rect.bottom + gap;
        } else if (rect.top >= box.height + edge + gap) {
          top = rect.top - box.height - gap;
        } else {
          top = rect.top;
        }
      }
      setPosition({
        left: clamp(left, edge, width - box.width - edge),
        top: clamp(top, edge, height - box.height - edge),
      });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    function outside(event) {
      if (!wrappers.current[active.index]?.contains(event.target)) close(false);
    }
    function escape(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [active]);

  useEffect(() => () => {
    cancelOpen();
    cancelClose();
  }, []);

  return (
    <div className={styles.grid}>
      {services.map((service, index) => {
        const expanded = active?.index === index;
        return (
          <div
            className={styles.bubbleWrap}
            key={service.title}
            ref={element => { wrappers.current[index] = element; }}
            onPointerEnter={event => {
              if (event.pointerType !== "touch") openAfterHover(index);
            }}
            onPointerLeave={event => {
              if (event.pointerType !== "touch") {
                cancelOpen(index);
                if (expanded && active.mode === "hover") closeAfterHover(index);
              }
            }}
            onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setActive(current => current?.index === index && current.mode === "keyboard" ? null : current);
              }
            }}
          >
            <button
              ref={element => { buttons.current[index] = element; }}
              type="button"
              className={styles.bubble}
              aria-haspopup="dialog"
              aria-expanded={expanded}
              aria-controls={expanded ? "service-details-" + index : undefined}
              aria-label={"Learn more about " + service.title}
              onFocus={event => {
                if (!suppressFocus.current && event.currentTarget.matches(":focus-visible")) open(index, "keyboard");
              }}
              onPointerDown={event => { pointerType.current = event.pointerType; }}
              onClick={event => {
                // Pointer hover opens details on desktop; touch and keyboard can still access them.
                if (pointerType.current === "touch" || window.matchMedia("(hover: none)").matches) {
                  if (expanded) close(false);
                  else open(index, "touch");
                } else if (event.detail === 0) open(index, "keyboard");
              }}
            >
              <span className={styles.icon} aria-hidden="true">{service.symbol}</span>
              <span className={styles.title}>{service.title}</span>
              <span className={styles.summary}>{service.summary}</span>
            </button>

            {expanded && (
              <>
                {active.mode === "touch" && <div className={styles.touchBackdrop} aria-hidden="true" onPointerDown={() => close(false)} />}
                <section
                  ref={panel}
                  id={"service-details-" + index}
                  role="dialog"
                  aria-modal="false"
                  aria-labelledby={"service-dialog-title-" + index}
                  className={styles.dialog}
                  style={{ left: position?.left ?? 12, top: position?.top ?? 12, visibility: position ? "visible" : "hidden" }}
                  onPointerEnter={cancelClose}
                >
                  <div className={styles.dialogInner}>
                    <button type="button" className={styles.close} onClick={() => close(true)} aria-label="Close service details">×</button>
                    <div className={styles.icon} aria-hidden="true">{service.symbol}</div>
                    <h2 id={"service-dialog-title-" + index} className={styles.dialogTitle}>{service.title}</h2>
                    <p className={styles.overview}>{service.overview}</p>
                    <h3 className={styles.detailsHeading}>What's included</h3>
                    <ul className={styles.details}>
                      {service.details.map(item => <li key={item}>{item}</li>)}
                    </ul>
                    {service.link && <a className={styles.sampleLink} href={service.link.href}>{service.link.label} <span aria-hidden="true">↗</span></a>}
                    <div className={styles.dialogFooter}>
                      <div><strong>Included in our 20% fee</strong><p>Short-term rental management</p></div>
                      <a className={styles.contactButton} href="#contact" onClick={() => close(false)}>Discuss your property <span aria-hidden="true">→</span></a>
                    </div>
                  </div>
                </section>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
