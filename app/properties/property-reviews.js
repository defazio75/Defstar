"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./stays.module.css";

export default function PropertyReviews({ review, sourceUrl }) {
  const rail = useRef(null);
  const [canScroll, setCanScroll] = useState({ previous: false, next: true });

  function updateArrows() {
    const element = rail.current;
    if (!element) return;
    setCanScroll({
      previous: element.scrollLeft > 2,
      next: element.scrollLeft + element.clientWidth < element.scrollWidth - 2,
    });
  }

  useEffect(() => {
    updateArrows();
    window.addEventListener("resize", updateArrows);
    return () => window.removeEventListener("resize", updateArrows);
  }, []);

  function move(direction) {
    const element = rail.current;
    const first = element?.children[0];
    const second = element?.children[1];
    if (!element || !first || !second) return;
    const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    element.scrollBy({
      left: direction * step,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }

  return (
    <section id="reviews" className={styles.reviewSection} aria-labelledby="reviews-heading">
      <div className={styles.reviewHeader}>
        <div>
          <h2 id="reviews-heading">See our reviews on Airbnb</h2>
          <div className={styles.reviewRating} aria-label={review.rating + " out of 5 stars from " + review.count + " Airbnb reviews"}>
            <span className={styles.reviewGoldStar} aria-hidden="true">★</span>
            <strong>{review.rating}</strong><span>out of 5 · {review.count} reviews</span>
          </div>
          <p className={styles.reviewIntro}>Selected five-star guest reviews</p>
        </div>
        <a className={styles.mapLink} href={sourceUrl} target="_blank" rel="noopener noreferrer">View listing &amp; all reviews on Airbnb <span aria-hidden="true">↗</span></a>
      </div>
      <div className={styles.reviewNav}>
        <p>Short guest excerpts with review summaries</p>
        <div className={styles.reviewButtons}>
          <button type="button" className={styles.reviewArrow} aria-label="Previous guest reviews" disabled={!canScroll.previous} onClick={() => move(-1)}>←</button>
          <button type="button" className={styles.reviewArrow} aria-label="Next guest reviews" disabled={!canScroll.next} onClick={() => move(1)}>→</button>
        </div>
      </div>
      <div className={styles.reviewRail} ref={rail} onScroll={updateArrows} tabIndex={0} role="region" aria-label="Scrollable Airbnb guest reviews">
        {review.examples.map((example) => (
          <article className={styles.reviewCard} key={example.guest + example.date}>
            <div className={styles.reviewStars} aria-label={example.stars + " out of 5 stars"}>{"★".repeat(example.stars)}</div>
            <blockquote>“{example.excerpt}”</blockquote>
            <p>{example.summary}</p>
            <div className={styles.reviewAuthor}>
              <strong>{example.guest}</strong>
              <span>{example.date} · Airbnb guest</span>
            </div>
          </article>
        ))}
      </div>
      <p className={styles.reviewDate}>Airbnb rating and review count checked {review.checked}. See the Airbnb listing for current ratings and full reviews.</p>
    </section>
  );
}
