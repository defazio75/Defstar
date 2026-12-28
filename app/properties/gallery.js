"use client";
import { useState } from "react";
import PropertyPhoto from "./property-photo";
import styles from "./stays.module.css";

export default function Gallery({ stay }) {
  const [active, setActive] = useState(0);
  return (
    <div className={styles.gallery} aria-label={stay.name + " gallery"}>
      <div className={styles.galleryMain}>
        <PropertyPhoto key={active} src={stay.photos[active]} alt={stay.photoAlts[active]} className={styles.largePhoto} eager />
        <span className={styles.galleryCount}>{active + 1} / {stay.photos.length}</span>
      </div>
      <div className={styles.thumbnails}>
        {stay.photos.map((src, n) => n === active ? null : <button type="button" className={styles.thumb} key={src} aria-label={"View photo " + (n+1)} onClick={() => setActive(n)}><PropertyPhoto src={src} alt="" className={styles.thumbImage} /></button>)}
      </div>
    </div>
  );
}
