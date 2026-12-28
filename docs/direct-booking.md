# Direct booking phase 1

The public property directory and detail pages use data/stays.js. The two properties
are sourced from the owner-provided Airbnb listings. Five photos from each owner-supplied listing are stored as optimized local WebP assets in public/images/properties.

This is the phone/email advertising release. The property cards and detail pages open a reservation-choice dialog with a click-to-call link, an email inquiry link inside the phone option, and an online-booking coming-soon screen. The email button opens an on-site form; valid selected dates and guest count are prefilled. The guest enters their name, phone, dates, guest count, pet information and notes, then copies the recipient, subject and formatted message into their preferred email service and sends it manually. No mailto link, external application chooser, or automatic email transmission is invoked. Form data remains in transient client state. The search filters by guest capacity, not live availability. Staff confirm rates and availability. No email is sent automatically and no reservation, rate, inventory hold, payment or credit card data is recorded. An on-site form delivery integration is planned for a future phase.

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
