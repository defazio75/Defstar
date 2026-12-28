"use client";

import { useState } from "react";
import styles from "./stays.module.css";

export default function PropertyPhoto({ src, alt, className, eager = false }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={className || styles.photoFrame}>
      {failed ? <div className={styles.photoUnavailable}>Photo temporarily unavailable</div> :
        <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setFailed(true)} />}
    </div>
  );
}
