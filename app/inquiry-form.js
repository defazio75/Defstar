"use client";

import { useState } from "react";
import { contact } from "./contact-details";
import styles from "./home.module.css";

export default function InquiryForm() {
  const [draftReady, setDraftReady] = useState(false);

  function handleSubmit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const subject = data.get("interest") === "Revenue estimate" ? "Free revenue estimate request" : "DefStar management inquiry";
    const body = [
      "Hello DefStar,",
      "",
      "I'd like to discuss: " + data.get("interest"),
      "Name: " + data.get("name"),
      "Email: " + data.get("email"),
      "Phone: " + (data.get("phone") || "Not provided"),
      "Property address / city: " + (data.get("property") || "Not provided"),
      "",
      "Property details / message:",
      data.get("message") || "I'd like to learn more.",
    ].join("\n");
    setDraftReady(true);
    window.location.href = "mailto:" + contact.email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  }

  return (
    <form className={styles.inquiryForm} onSubmit={handleSubmit}>
      <h3>Tell us about your property.</h3>
      <div className={styles.fields}>
        <label>Full name (required)<input name="name" autoComplete="name" required /></label>
        <label>Email address (required)<input name="email" type="email" autoComplete="email" required /></label>
        <label>Phone number<input name="phone" type="tel" autoComplete="tel" /></label>
        <label>I'm interested in<select name="interest" defaultValue="Revenue estimate"><option>Revenue estimate</option><option>Short-term rental management</option><option>Mid-term rental management</option><option>General inquiry</option></select></label>
        <label className={styles.wideField}>Property address or city<input name="property" placeholder="City, state or property address" /></label>
        <label className={styles.wideField}>Property details or message<textarea name="message" rows={4} placeholder="Bedrooms, bathrooms, current rental status or any questions..." /></label>
      </div>
      <button type="submit" className={styles.goldButton}>Prepare email request <span aria-hidden="true">↗</span></button>
      <p className={styles.formNote}>This opens your email app with your request filled in. Send the email to complete your inquiry.</p>
      {draftReady && <p className={styles.formStatus} role="status">Your draft is ready. If your email app did not open, email us directly at <a href={"mailto:" + contact.email}>{contact.email}</a>.</p>}
    </form>
  );
}

