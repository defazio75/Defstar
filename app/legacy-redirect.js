"use client";
import { useEffect } from "react";

export default function LegacyRedirect({ to }) {
  useEffect(() => { window.location.replace(to); }, [to]);
  return (
    <main className="container page-shell">
      <h1>DefStar Management</h1>
      <p>We've moved everything to our homepage.</p>
      <a className="btn btn-primary" href={to}>Continue to DefStar Management</a>
    </main>
  );
}
