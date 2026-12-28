# Direct booking phase 1

The public property directory and detail pages use data/stays.js. The two properties
are sourced from the owner-provided Airbnb listings. Five photos from each owner-supplied listing are stored as optimized local WebP assets in public/images/properties.

This is a static-site inquiry release. The search filters by guest capacity, not live
availability. The email request is prefilled but not transmitted by the website;
a guest must send it from their email app. No reservation, rate, inventory hold,
payment, or credit card data is recorded. Staff confirm dates and issue a quote.

Before instant booking:
- Obtain approved nightly/seasonal rates, minimum stays, fees, occupancy rules and taxes.
- Store Airbnb/Vrbo calendar URLs on a server only. Import/update availability with
  freshness checks, and keep direct reservations in a shared durable database.
- Prevent overlapping reservations with atomic holds and reliable calendar updates;
  fail closed when availability cannot be verified. iCal feeds alone can lag.
- Use a server-backed checkout with hosted payment processing and authenticated
  webhooks. Never accept raw card data in the DefStar frontend.
- Obtain approved cancellation, deposit, damage and rental agreements and applicable
  compliance requirements; add confirmation, admin access, audit logs and alerts.
- Add transaction and integration tests before enabling instant booking.
