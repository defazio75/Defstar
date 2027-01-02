"use client";

import { useEffect, useRef, useState } from "react";
import PropertyPhoto from "./property-photo";
import styles from "./gallery.module.css";

const INTERVAL = 6000;

export default function Gallery({ stay, compact = false, href }) {
  const [slide, setSlide] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [opened, setOpened] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const gallery = useRef(null);
  const dialog = useRef(null);
  const count = stay.photos.length;
  const tiles = compact ? 3 : 5;
  const total = Math.ceil(count / tiles);
  const indexes = Array.from({ length: Math.min(tiles, count) }, (_, i) => (slide * tiles + i) % count);
  const move = (delta) => setSlide(s => (s + delta + total) % total);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setPlaying(!motion.matches);
    change();
    motion.addEventListener("change", change);
    return () => motion.removeEventListener("change", change);
  }, []);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.2 });
    if (gallery.current) observer.observe(gallery.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || hovered || focused || !visible || opened !== null || total < 2) return;
    const timer = window.setTimeout(() => setSlide(s => (s + 1) % total), INTERVAL);
    return () => window.clearTimeout(timer);
  }, [slide, playing, hovered, focused, visible, opened, total]);

  // Load the next collage while the current one is on screen.
  useEffect(() => {
    if (!visible || total < 2) return;
    const next = ((slide + 1) % total) * tiles;
    const images = Array.from({ length: Math.min(tiles, count) }, (_, i) => {
      const img = new Image();
      img.src = stay.photos[(next + i) % count];
      return img;
    });
    return () => { images.length = 0; };
  }, [slide, visible, tiles, count, total, stay.photos]);

  useEffect(() => {
    if (opened !== null && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [opened]);

  const close = () => {
    dialog.current?.close();
    setOpened(null);
  };
  const stepPhoto = (delta) => setOpened(n => (n + delta + count) % count);
  const view = (n) => { setPlaying(false); setOpened(n); };
  const nearby = n => stay.photos[n].includes("/nearby/");

  return (
    <section ref={gallery}
      className={compact ? styles.compact : styles.detail}
      aria-label={stay.name + " photo gallery"}
      onPointerEnter={e => e.pointerType !== "touch" && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}
    >
      <div className={styles.frame}>
        <div className={styles.collage} key={slide}>
          {indexes.map((n, i) => {
            const content = <>
              <PropertyPhoto src={stay.photos[n]} alt={stay.photoAlts[n]} className={styles.image} eager={i === 0} />
              {nearby(n) && <span className={styles.nearby}>Nearby</span>}
              {!compact && <span className={styles.zoom} aria-hidden="true">⤢</span>}
            </>;
            const className = i === 0 ? styles.mainTile : styles.smallTile;
            return compact
              ? <a href={href} aria-label={"View " + stay.name + ": " + stay.photoAlts[n]} className={className} key={n}>{content}</a>
              : <button type="button" className={className} key={n} aria-label={"Enlarge photo: " + stay.photoAlts[n]} onClick={() => view(n)}>{content}</button>;
          })}
        </div>
        {compact && <span className={styles.homeLabel}>Entire home</span>}
        {total > 1 && <div className={styles.controls}>
          <button type="button" aria-label="Previous photo collage" onClick={() => move(-1)}><span aria-hidden="true">‹</span></button>
          <span className={styles.indicator} aria-live={playing ? "off" : "polite"}>{slide + 1} / {total}</span>
          <button type="button" aria-label="Next photo collage" onClick={() => move(1)}><span aria-hidden="true">›</span></button>
          <button type="button" className={styles.toggle} aria-label={playing ? "Pause slideshow" : "Play slideshow"} onClick={() => setPlaying(p => !p)}><span aria-hidden="true">{playing ? "Ⅱ" : "▶"}</span></button>
        </div>}
      </div>
      {!compact && <>
        <div className={styles.galleryNote}>
          <button type="button" className={styles.allPhotosButton} aria-expanded={showAll} onClick={() => { setShowAll(v => !v); setPlaying(false); }}>{showAll ? "Hide all photos" : "View all " + count + " photos"}</button>
          <span>Select a photo to enlarge</span>
        </div>
        {showAll && <div className={styles.allPhotos}>
          {stay.photos.map((src, n) => <button type="button" key={src} className={styles.allPhoto} onClick={() => view(n)} aria-label={"Enlarge photo: " + stay.photoAlts[n]}>
            <PropertyPhoto src={src} alt={stay.photoAlts[n]} className={styles.image} />
            {nearby(n) && <span className={styles.nearby}>Nearby</span>}
          </button>)}
        </div>}
      </>}
      {!compact && <dialog className={styles.lightbox} ref={dialog} onClose={() => setOpened(null)} onClick={e => { if (e.target === dialog.current) close(); }} onKeyDown={e => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); stepPhoto(e.key === "ArrowLeft" ? -1 : 1); }
      }} aria-label={stay.name + " enlarged photo"}>
        {opened !== null && <div className={styles.lightboxInner}>
          <button type="button" className={styles.close} onClick={close} aria-label="Close enlarged photo">×</button>
          <PropertyPhoto key={opened} src={stay.photos[opened]} alt={stay.photoAlts[opened]} className={styles.fullImage} eager />
          <div className={styles.lightboxBar}>
            <button type="button" aria-label="Previous photo" onClick={() => stepPhoto(-1)}>‹</button>
            <div><strong>{stay.photoAlts[opened]}</strong><span>{opened + 1} / {count}</span></div>
            <button type="button" aria-label="Next photo" onClick={() => stepPhoto(1)}>›</button>
          </div>
        </div>}
      </dialog>}
    </section>
  );
}
