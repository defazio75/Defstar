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


## Phase 2 — read-only direct calendar and pricing foundation

The public static site calls a separate free Node web service for calendar data and
server-validated estimate/promotion requests. No direct reservation is created in
this phase. Airbnb feeds are configured in Render environment variables
`HOUSE_ICAL_URL` and `COTTAGE_ICAL_URL`; never put these links in frontend or source.
The API exposes only dates, blocked/open/unknown state, optional rate, and sync time.
A rolling six-month limit in America/New_York applies to checkout as well as nights.
Airbnb calendar export is one-way and can lag; open dates are not guaranteed.
The server caches a successful feed for five minutes; malformed, unavailable or
unsupported feeds expire to unknown rather than being interpreted as open.

Configure the two independent twelve-month tables in `booking-api/rates.mjs`, with
USD cents `[Sun–Thu, Fri–Sat]` per month. At the initial Phase 2 launch, rates were intentionally null until the
owner provided approved values. Exact-date overrides take priority. At that launch no cleaning
fee, taxes, card charges, cancellation policy or minimum-stay requirement had been
assumed, and quotes were lodging-only. See Phase 3 for the current rates and fees. Normal promo codes can be configured
server-side via `PROMO_CODES_JSON`; none are activated yet. The special owner stay
code is reserved in `OWNER_STAY_CODE`; it is rejected for public quote issuance
and cannot waive charges or authorize a booking until authenticated owner access,
durable reservations and synchronization are implemented. Usage caps likewise
require durable storage and are not yet enabled. The existing phone/email flow
remains available, including prefilled dates from the direct calendar.

## Phase 3 — owner-approved pricing and per-stay fees

The rate tables in `booking-api/rates.mjs` now contain the approved twelve-month
schedule: back house winter Dec–Mar $99/$125 and front house $75/$99; Nov matches
Oct; higher summer weekend rates. Holiday windows repeat annually and override
monthly rates. The 2027 windows are May 28–29 and May 30–Jun 1 (Memorial premium),
Jul 3–5, Sep 3–5, Nov 25, Dec 23–26, and Dec 31. The full tables and tests are the
source of truth. Cleaning is $165 for the four-bedroom back house and $135 for
the two-bedroom front house. The optional pet fee is $100 flat per stay. The
shared integer-cent calculator applies cleaning and pet fees once, never per
night or per pet. Ordinary discounts apply to lodging only; no promo codes have
been activated. Displayed totals are before applicable taxes, which are not
calculated at this stage. The email inquiry can include the unconfirmed calendar
estimate when dates, guests and pet selection have not changed. The API still
never confirms reservations or takes payment. Minimum-stay rules, including a
proposed NYE minimum, and owner-stay authorization remain pending approval and
implementation.

## Phase 4 — durable reservation database foundation

Dedicated Render Postgres 17 instance `defstar-reservations`, Ohio, paid entry plan
(1 GB disk). It is separate from BitPanel; external IP allow list is empty.
Use the internal connection URL in the booking API's **server-only** `DATABASE_URL`
environment variable. Never put it in GitHub, frontend, chat or logs. The booked
calendar remains read-only until the authenticated reservation workflow is built.

The versioned SQL schema is in `booking-api/db/migrations`. Install the database
package with `npm ci --prefix booking-api/db --omit=dev` and run the migration
`npm --prefix booking-api/db run migrate` in an authorized private environment.
The existing web service optionally migrates on startup when `DATABASE_URL` is set;
public calendar health is independent of this schema. Check migration registration
and seeded property records before enabling any booking writes. No customer or
financial data is used in tests. Run tests with `npm ci --prefix booking-api/db &&
npm --prefix booking-api/db test` (local PGlite PostgreSQL engine).

Approved policy: one full payment, no split/partial payments. A normal direct,
manual or phone reservation requires a separate $250 **card authorization**,
not a charge. Only a valid, applied discount code waives it (and owner stays are
exempt); an invalid code or a manual price adjustment alone does not waive it.
External platform reservations do not receive a DefStar hold. Release is scheduled
48 hours after completed checkout, unless a documented, authorized review requires
an eligible capture. No automatic capture, authorization, release or email sending
is enabled by this migration. Stripe's capture_before timestamp must be checked;
standard holds cannot cover many long stays, and extended authorizations depend
on account/card eligibility. Confirm consent, authorization timing, failures,
long-stay handling, inspections and release behavior before enabling live Stripe.

The schema separates guests, reservation price snapshots and nights, imported
calendar blocks, full payments/refunds, promotional records, security authorizations,
audit events and an idempotent email outbox. After a database transaction confirms
a booking, the future server transaction should queue the owner confirmation email
to `dave.defazio@gmail.com` and the guest confirmation. No actual email is sent yet.
Authenticated manual entry, atomic availability checks spanning imported calendar
ranges and local occupancy, booking holds/expiry worker, authenticated payment
webhooks, email provider, guest terms and taxes are still pending. Unique occupied
property/night keys reject conflicting local holds or confirmed reservations.

## Reservation experience — Phase 2, guest details and review (step 1)

Existing calendar and quote routes remain read-only. Continue to guest details
requires the server's current calendar quote, a complete price, and successful
validation of any entered discount (invalid codes must be removed or changed).
The guest enters name, email, phone, pet details if applicable, and optional
notes. The review itemizes nights, fees, discount, pre-tax total, and the separate
planned security authorization ($250 or waived for a valid applied promotion).
This does not place an authorization or collect payment. It is an estimate, not
an availability or price lock; the existing iCal cache and upstream lag persist.
No personal information is sent to the API or persisted in the browser. The
reviewed information can be converted directly to the existing copyable email
request; the guest sends it manually. Closing the dialog clears contact details.
The owner code remains unavailable to anonymous public users, and real promotion
codes still require server-side configuration. Rental terms, minimum stays,
checkout holds, durable booking writes, confirmation and payment are pending.

## Rental agreement and house rules (Version DS-2026-12-28-v3)

The approved guest policy is in `data/rental-agreement.mjs`: 4 PM check-in,
10 AM checkout (Eastern), property-specific listed occupancy, no parties or indoor
smoking/vaping, 10 PM–8 AM quiet hours, shared parking, pet disclosure and $100
per-stay pet fee, and reasonable, documented extraordinary cleaning or damage
costs only. Pre-arrival cancellation rules: 100% refund at least 14 days before
check-in; 50% of lodging paid at least 7 but under 14 days; no lodging refund under
7 days. Cleaning and pet fees paid are fully refundable before check-in.

Version 2 clarifies that the security authorization is not a liability cap;
the guest may be responsible for documented recoverable costs exceeding it,
including on discounted stays. DefStar may pursue the outstanding amount by
invoice, applicable insurance, lawful collections or civil proceedings. Ordinary
wear, existing damage, weather, natural disasters and other circumstances outside
guest control are excluded except to the extent the guest caused or contributed
to the damage. No specific appliance-failure exemption is included. Itemized
evidence, an opportunity to dispute, and no duplicate recovery remain essential.
No new payment or collection automation is introduced.

Version 3 simplifies the public authorization wording without advertising the
discount-related exemption. The quote and review calculations are unchanged;
a guest with a valid applied exemption sees only the authorization required for
their own reservation. The agreement retains the 48-hour release policy and
responsibility for documented damages regardless of authorization status.

The review flow now opens a readable terms screen and requires an unchecked-by-
default affirmative agreement checkbox before generating its copyable email.
The copyable email includes version and acknowledgement time only if the guest,
property, dates, party and pet details match the accepted request. This is a
guest-authored email acknowledgement, not a server-verified signature, payment,
inventory hold, or confirmed reservation. The separate phone/email inquiry
remains available. Before instant booking, store an immutable server-side
agreement version/snapshot and server timestamp with each reservation, require
fresh acknowledgement for changes, and include the accepted agreement in the
confirmation. Implement and test actual cancellation/refund calculation during
payment integration. Verify certificate-specific legal occupancy, permits,
required taxes, and have the final legal agreement reviewed before live checkout.
OWNERSTAY and SMS owner approval remain deferred and are not part of this release.
