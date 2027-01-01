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

## Master roadmap Phase 3 — pending reservations and local inventory

Migration `002_checkout_holds.sql` adds immutable versioned rental agreement
snapshots (including server-recorded acceptance time) and retry-safe checkout
attempt records. Existing reservation tables and migration 001 are unchanged.

The internal checkout engine in `booking-api/db/checkout.mjs`:

- Validates guest details, property capacity, the current version of the rental
  agreement, the rolling six-month horizon, and a high-entropy attempt key.
- Bypasses the ordinary Airbnb cache; fails closed on a missing/stale feed,
  invalid promo, outdated agreement, competing reservation or changed price.
- Recalculates integer-cent nightly prices, approved fees and authorized discounts
  server-side, requiring the full reviewed quote to match. Taxes remain unset.
- Locks a property row in a single database transaction, expires stale holds,
  merges local and fresh upstream blocks, and creates the pending reservation,
  unique DS reference, guest record, nightly rate snapshot, agreement snapshot
  and audit record atomically. The unique property/night keys independently
  prevent overlapping occupied dates. Checkout dates are excluded.
- Sets a non-renewing 15-minute hold. Retries with the same request key return
  the original pending reference, not another reservation or an extension.
  Changed input requires a new attempt. Expired holds stop appearing in read-only
  availability immediately and are transitioned to expired before a new hold
  acquires that property's inventory. No confirmed record is produced.
- Uses keyed digests for retry keys, payload comparisons and validated promotion
  identities. Before enabling this engine, provision a dedicated, stable
  server-only `CHECKOUT_DIGEST_SECRET` (at least 32 characters). Never store it
  in source or ask guests to supply it. No Stripe credentials are needed here.

The public calendar and quote API now merges the current Airbnb feed with
active local holds, confirmed local/external reservation nights, and locally
stored non-Airbnb blocks. The database's private connection pool and migrations
initialize on startup. If either source cannot be verified, availability is
unknown; no guest or reservation details appear in public responses. The
upstream iCal feed may still lag Airbnb's true inventory. The read API has no
write/hold/check-out endpoint, and existing manual inquiry UI stays unchanged.

Before opening the public checkout: add verified guest/session identity, abuse
controls and a secure server-side attempt workflow. Stripe test-mode Checkout
session creation, webhook signature verification, atomic confirmation after
verified full payment, taxes, refunds, payment/hold-expiry races, late payments,
card holds and releases, confirmation emails and reconciliation are Phase 4+
dependencies. Do not reuse the phase-3 expiry operation for payment-bearing
holds without payment-session cancellation and reconciliation safeguards.
Keep public booking disabled until those tests pass. PGlite tests validate
the SQL and serialized hold contention; test concurrent separate PostgreSQL
connections against a non-production database in the Stripe phase.

## Stripe payment portal — isolated test preview

Use an isolated test checkout first, not the production booking API or production
reservation database. The production site keeps its existing email/phone flow
and read-only calendar. The new preview is intentionally incapable of accepting
live-mode Stripe keys or confirming real stays.

### Payment flow
1. Select test dates and review the server quote, guest details and current rental
   agreement. The preview uses synthetic open calendar dates, not Airbnb feeds.
2. Enter the private test access code and synthetic guest information (email
   ending in `@example.invalid`). A server transaction verifies the reviewed
   prices and terms, locks the nights and creates a Stripe-managed hold.
3. Go to Stripe-hosted Checkout and submit a Stripe test card. The payment is
   the full pre-tax rental amount after discounts, with cleaning and pet fees
   included. No $250 security authorization is placed or collected here.
4. Return to the test result page and re-enter the access code to check server
   status. The result page does not confirm anything based on the redirect.
   Signed Stripe events and server-side retrieval verify the payment amount,
   currency, provider mode, reference and payment status before marking the
   sandbox reservation paid and confirmed in a single transaction.
5. An unpaid checkout can be cancelled. Inventory is released only if Stripe
   confirms the session expired unpaid. The 45-minute local deadline matches
   the Stripe session expiration (Stripe allows 30 minutes to 24 hours;
   creation is only attempted with at least 31 minutes remaining). The
   original 15-minute non-payment hold policy is unchanged. Even after the
   deadline, a Stripe-managed hold remains blocked if payment is unresolved.
   Known open/review sessions are reconciled once per minute.

Duplicate starts use one reservation and one Stripe idempotency key, and
duplicate events cannot insert a second successful payment or release a paid
stay. A lost create response may be recovered using the same attempt while the
creation window permits; unresolved creation after that window remains blocked
for operator review, not silently released. Do not purge these test rows without
checking the associated Stripe dashboard session. This is an intentional
fail-closed preview limitation, not a production operations solution.

### Configure a private test environment
- Create a Stripe sandbox/test API key and a test webhook endpoint at
  `https://<test-api-host>/v1/stripe-test/webhook`. Subscribe to
  `checkout.session.completed`, `checkout.session.expired`,
  `checkout.session.async_payment_succeeded`, and
  `checkout.session.async_payment_failed`. The webhook must point at the
  separately deployed preview API, not the production booking service.
- Provision a separate PostgreSQL database named `defstar_stripe_test`
  (or `defstar_stripe_test_<suffix>`). Do not reuse the production database or
  copy real guest data. The preview refuses to start if `DATABASE_URL` is set.
- The preview API build command is
  `npm ci --prefix booking-api/db --omit=dev` and start command is
  `node booking-api/stripe-preview-server.mjs`. Set these server-only environment variables:
  - `STRIPE_TEST_DATABASE_URL`: private test database URL.
  - `STRIPE_TEST_SECRET_KEY`: `sk_test_...` or appropriate `rk_test_...`.
  - `STRIPE_TEST_WEBHOOK_SECRET`: test endpoint signing secret.
  - `STRIPE_TEST_ACCESS_TOKEN`: random secret of at least 32 characters, shared only with authorized testers.
  - `CHECKOUT_DIGEST_SECRET`: independently generated stable secret of at least 32 characters.
  - `STRIPE_TEST_FRONTEND_URL`: distinct HTTPS preview origin (local localhost
    also supported, no trailing slash). Never use defstarmanagement.com.
- Build a separate static frontend with `NEXT_PUBLIC_STRIPE_TEST_CHECKOUT=true`
  and `NEXT_PUBLIC_BOOKING_API_URL` set to that preview API. Do not set the flag
  on the public site; do not put secrets in NEXT_PUBLIC variables.
- Test happy path, card decline, cancellation, session expiry, reload,
  duplicate events, lost responses and competing nights. Stripe sandbox
  documentation: https://docs.stripe.com/testing .
- Unit tests simulate Stripe and use local PGlite; a real test payment and
  concurrency against two actual PostgreSQL connections are still needed.

### Live activation remains blocked
Confirm final lodging taxes and show the full tax-inclusive amount; integrate
the approved separate $250 authorization and consent with explicit card
authorization expiry handling; implement refunds, confirmation email delivery,
admin review, abuse/guest verification, reconciliation and payment incident
workflows; verify synchronization with Airbnb (and any other channels) rather
than relying on stale iCal; verify actual limits, permits and legal agreement.
No real charges, security authorizations, emails or inventory changes are
enabled by this preview. A separate reviewed live release is required.

## Live Stripe payment and incidental authorization foundation (not activated)

The production website uses its own restricted live key, independently of
ChatGPT's Stripe connection. The feature branch now includes live-mode payment
verification, durable separate tax and payment configuration snapshots, a
signed live webhook handler, and a manual-capture security authorization
worker. The existing live website is still inquiry-only. No real payment,
authorization, deployment, event registration, or account change was made.

### Credentials and deployment

Use the existing `defstar-booking-api` Render web service, currently serving
`https://defstar-booking-api.onrender.com`. Do not create another service just
for account linkage. Once this code is reviewed and deployed, enter only
server-side credentials directly in Render's protected environment settings:

- `STRIPE_LIVE_ACCOUNT_ID`: intended DefStar Management Stripe account ID.
- `STRIPE_LIVE_SECRET_KEY`: restricted live key. Start with Account read;
  later grant Checkout Sessions write/read, PaymentIntents write/read, and
  read access to associated Customers, Payment Methods and Charges required
  by expanded responses. Confirm actual permissions in sandbox logs before
  live use. Never send a real key through chat or GitHub.
- `CHECKOUT_DIGEST_SECRET`: stable server-only random secret, at least 32
  characters; do not rotate while attempts exist without a migration plan.
- `STRIPE_LIVE_CHECKOUT_ENABLED=false`: no live starts until the actual
  tax provider, tax-inclusive guest quote, verified guest checkout access,
  abuse controls and launch approval are implemented.
- `STRIPE_LIVE_WEBHOOK_SECRET`: endpoint signing secret from the live Stripe
  event destination after deploying the handler, not the sandbox secret.
- `STRIPE_LIVE_SECURITY_ENABLED=false`: the worker must remain off until
  separate reviewed activation, saved-card consent and durable scheduler
  configuration are tested. The runtime also requires the separate
  `STRIPE_LIVE_SECURITY_RELEASE_APPROVED` and
  `STRIPE_LIVE_SCHEDULER_VERIFIED` switches for security mutations.
  Do not set any activation flags now.

The live key preflight verifies account identity, charges/payouts eligibility
and the key's mode. The application does not accept live keys in the test
preview. Register the live webhook at
`https://defstar-booking-api.onrender.com/v1/stripe-live/webhook`
once the handler is deployed. Subscribe to:
- checkout.session.completed
- checkout.session.expired
- checkout.session.async_payment_succeeded
- checkout.session.async_payment_failed
- payment_intent.amount_capturable_updated
- payment_intent.canceled
- payment_intent.payment_failed
- payment_intent.succeeded

The raw-body signature, timestamp and live mode are verified before processing.
The handler retrieves Stripe's canonical Checkout Session and PaymentIntent,
matches the local reference, currency, full tax-inclusive amount, subtotal,
manual tax metadata, provider mode and payment status, and writes the successful rental payment
plus reservation confirmation atomically. Delivery retries are idempotent;
unresolved or delayed payments keep nights blocked rather than risk selling
them twice. Unknown creation responses outside the safe retry window require
operator reconciliation; no silent inventory release.

### $250 hotel-style hold

For a regular paid booking, Checkout is designed to use a Stripe payment-method
configuration with an eligible card and save it for later (only after a separate
versioned, recorded authorization consent). The rental payment excludes the
$250. A valid discount waives the authorization and the card-storage requirement.
The worker schedules a separate PaymentIntent for **3 PM Eastern on the arrival
date** (one hour before scheduled check-in), with manual capture, $250 USD and
no actual charge. Creation and confirmation use separately stable idempotency
keys, persist the PaymentIntent ID before confirmation, and retrieve provider
truth if a response is lost. The guest's card is never stored locally; only
Stripe IDs and the consent record are stored.

The normal release target is 48 hours after scheduled 10 AM Eastern checkout;
if actual checkout is recorded later, the target extends to 48 hours after
that actual checkout. A cancellation can release an outstanding authorization
before the stay. A documented issue can place the authorization into review;
automatic capture is not implemented and no callback can capture money.
Manual resolution, any documented damage charge, incident alerting and
guest reauthentication will require the operator workflow before launch.

Stripe card holds have finite authorization windows. Use the real
`capture_before` value from the expanded Charge. The worker flags a short
window or verification/decline issue, and does not silently reauthorize,
double-hold or capture. Extended authorization may be requested only after
confirming account/network eligibility; the worker supports an opt-in
`STRIPE_LIVE_EXTENDED_AUTH_VERIFIED` flag, default off. A bank may release
funds later than the cancellation time.

A minute-based worker is wired into the existing API runtime but cannot provide
reliable timed actions on Render's sleeping free plan. Before enabling it,
confirm an always-on existing service or a durable scheduled job; no new
resources or plan upgrades were requested or made. Provider webhooks,
reconciliation and alerts must remain available during any outage.

### Remaining release gates

The live Checkout core consumes a verified, DefStar-calculated lodging tax
breakdown and reviewed tax-inclusive amount; it never defaults to zero tax.
The operator elected to remit the taxes manually rather than use Stripe Tax.
The fee treatment and applicable tax obligations still require verification. It also requires a verified card-compatible payment-method
configuration, guest/session authentication, frontend consent and full-price
review, durable scheduler, secure live keys, signed event destination,
confirmation email delivery, refund/incident/admin workflows and actual
channel synchronization verification. Private live routes are not exposed
to guests yet. The automated tests use simulated Stripe responses and PGlite,
not genuine live transactions. Run end-to-end tests in the Stripe sandbox and
isolated database before switching on live payments.

### Huron lodging-tax configuration (preflight only)

The operator confirmed both Huron properties are registered with Erie County,
remit the 4% Erie County and 3% Huron city lodging taxes, and currently exclude
cleaning and pet fees from the taxable rent. The proposed direct-booking
calculation therefore applies the two tax rates to the nightly rental subtotal
after valid discounts, not to cleaning, pet fees, or the separate refundable
card authorization. The official Huron rent definition is broad; confirm the
fee exclusions with the county tax office or tax professional for direct
bookings, and confirm that no additional Ohio sales tax applies, before setting
the policy verification switch. The county collects both local portions.
Sources: https://auditor.eriecounty.oh.gov/lodging-tax and
https://codelibrary.amlegal.com/codes/huron/latest/huron_oh/0-0-0-3685 .
Stays of 30 nights or more are not covered by this calculation and require
manual review.

The operator elected manual tax collection and remittance on December 29, 2026.
DefStar calculates the two tax amounts, itemizes them on the booking review,
and creates two ordinary, separately labelled Checkout line items for positive
amounts. Stripe processes the full payment; Stripe Tax is disabled on these
sessions. No `txr_` IDs, Stripe Tax registration, or Tax Rates permission is
required for this architecture. The application must not enable automatic
Stripe Tax in addition to these line items.

The versioned `defstar_manual_lodging_v1` tax snapshot holds the separate tax
amounts in integer cents and is saved alongside the Stripe Checkout row. The
reservation stores the total tax; session and PaymentIntent metadata carry
county and city amounts for reconciliation. Stripe's native tax fields will
show zero because those amounts are ordinary line items, not Stripe tax-rate
objects. Use DefStar's ledger and reconciliation records, not Stripe Tax
reports, for manual quarterly remittance. A quarterly report and refund
adjustment workflow remain to be developed before operational launch.

The calculator rounds each jurisdiction once against discounted lodging.
`DEFSTAR_LODGING_TAX_POLICY_VERIFIED` remains false/unset until fee exclusions
and other applicable obligations are confirmed. A verified policy exposes the
backend quote function but the public checkout start remains disabled until
the other release gates are satisfied. Verify Stripe's tax-inclusive full
amount in the sandbox. No live payment or authorization is created by this
configuration.

### Direct booking payment-review screen

The online route now advances from the guest-details and stay review screens to
agreement acceptance and **Review & pay**. The email reservation form remains a
separate manual reservation option at the initial choice, not the result of
accepting terms in the online flow. The payment screen itemizes nightly lodging,
fees, any applied discount, the two proposed local lodging tax estimates, and
the total excluding the separate $250 authorization. The frontend uses the
same pure integer-cent calculation as the backend preflight. The estimate is
explicitly provisional until tax rates and fee exclusions are verified. Longer
stays show a manual-review requirement instead of a zero tax estimate.

The screen displays the planned, versioned card authorization consent for
non-waived bookings; it is local preview UI only, not a recorded consent or
saved payment method. In the separately authorized sandbox, the existing
test-only Stripe Checkout component follows agreement acceptance on this
screen. In production the "Continue to secure payment" action is visibly
disabled with an availability notice, and no card fields, guest-data POST,
live Stripe request, booking write or email is triggered. Live checkout
activation, pricing verification and server-persisted consent remain separate
release gates. Going back to terms requires a fresh acknowledgement.

### Guarded Stripe checkout button

The payment-review screen now calls the live API readiness endpoint
(`GET /v1/stripe-live/availability`). It stays disabled by default. In an
explicitly released **private operator pilot**, an authorized operator enters
their access code, accepts the required security authorization, and presses
Continue to secure payment. The browser sends the reviewed quote, tax amount,
guest details, agreement version, security consent and a cryptographically
random retry key to the protected API. Only the server creates a Checkout
Session and only the validated Stripe-hosted URL is opened. On return,
`/booking-result/` checks the server's verified status (with the same operator
access code); the redirect itself never confirms a booking. An unresolved
attempt remains in the same browser tab; do not discard it or start over until
resolved. No access code or personal information is stored in browser storage.

Public live checkout is still blocked. Private pilot readiness requires all of:
- `STRIPE_LIVE_PRIVATE_CHECKOUT_ENABLED=true` and
  `STRIPE_LIVE_PRIVATE_RELEASE_APPROVED=true` (explicit owner approval).
- Verified direct merchant account, restricted server key, active charges,
  configured webhook secret and stable checkout digest secret.
- `DEFSTAR_LODGING_TAX_POLICY_VERIFIED=true`, only after applicable obligations
  and fee treatment are checked.
- `STRIPE_LIVE_PAYMENT_CONFIGURATION=pmc_...` for the reviewed card-compatible
  payment method configuration and `STRIPE_LIVE_PAYMENT_CONFIGURATION_VERIFIED=true`.
- `STRIPE_LIVE_SECURITY_ENABLED=true`,
  `STRIPE_LIVE_SECURITY_RELEASE_APPROVED=true` and
  `STRIPE_LIVE_SCHEDULER_VERIFIED=true` only after durable scheduling and
  release handling are verified. The sleeping free API is not a durable scheduler.
- `STRIPE_LIVE_OPERATOR_TOKEN` (random 32+ character server-only secret).

Do not set these approval flags merely to make the button clickable. Test the
separate Stripe sandbox with synthetic data first; the private live pilot will
create a real hold and can collect real money. Actual public release requires
guest identity and abuse controls, verified inventory synchronization,
confirmation email, operational refunds and reconciliation; the existing
`STRIPE_LIVE_CHECKOUT_ENABLED=true` remains rejected. No live flags or secrets
were changed in this code release.

### One-use owner live $1 smoke test

Owner requested a direct live payment instead of the separate sandbox. This
is an isolated release option, not approval to open unrestricted public
checkout. Enable only `STRIPE_LIVE_OWNER_TEST_ENABLED=true` with a random
`STRIPE_LIVE_OWNER_TEST_CODE` (OWNERTEST- followed by 32–48 uppercase hex
characters), `STRIPE_LIVE_OWNER_TEST_EMAIL` and an ISO timestamp
`STRIPE_LIVE_OWNER_TEST_EXPIRES_AT`. Keep the regular live checkout and
security authorization flags off. The code is server-only and authorizes the private live test start. It is never committed.
The pilot can use the account-default Stripe payment configuration without
saving a card, as the authorization is waived; the ordinary checkout still
requires its own reviewed card-compatible configuration.

The code grants one available cottage night, no pets, for the configured
owner email only. It discounts nightly lodging to $0.93 and waives cleaning;
the current 4% and 3% lodging-tax calculation adds $0.04 + $0.03, for exactly
$1.00. This uses the existing entered tax estimates for the owner-only test,
not a declaration that the general tax policy is verified. The transaction
locks the property row and stores a one-use promotion identity before Stripe
creation. Reuse on a different attempt is rejected even if the first attempt
is abandoned; use status/reconciliation for the original attempt. The
$250 authorization is not created, saved-card setup is not requested, and
the original pricing for all regular bookings is unchanged. A confirmed test
really occupies its selected night in the production database; arrange
cancellation/release after testing if the stay is not desired. A $1 test does
not verify authorization scheduling, refunds, actual guest verification,
tax compliance, or all production payment methods.


### Guest reservation confirmation

After Stripe returns the browser to `/booking-result/`, the guest page
automatically checks the reservation through the live `guest-result` route,
using the 256-bit random checkout attempt capability stored in the original
browser tab. The route checks authoritative server-side payment state, not
the redirect itself, and returns confirmed booking details only for a
matching attempt. The reference number alone cannot retrieve a booking.
An unpaid checkout may be securely resumed or cancelled with that same
capability; an already-paid booking cannot be cancelled through this route.

The confirmation includes the property, dates, guests, payment and tax
breakdown, security authorization requirement, arrival/departure times,
accepted rental agreement and DefStar contact information, and can be
printed. The tab retains the confirmation capability for refreshes but does
not make it a public, guessable link or store it permanently. If the
capability has been cleared or the guest returns on another device, the
page directs them to DefStar rather than disclosing reservation details.

Exact property addresses, private access instructions, and confirmation
email delivery remain separate work. The page does not promise an email
has been sent. Public checkout activation and security authorization
configuration are unchanged by this release.

### Transactional guest confirmation email (Resend)

New verified live payments enqueue one guest confirmation transactionally
with the paid reservation. Sandbox payments do not enqueue or send email;
previously confirmed bookings are not automatically backfilled. The outbox
uses a lease, retries and a stable Resend idempotency key with an immutable
request payload. It stops automatic delivery attempts before the provider's
24-hour idempotency window expires. Review persistent failures manually.
The browser shows email sent only after the provider accepts the message,
and never exposes its email address, payload, or private access instructions.
Provider acceptance does not guarantee inbox delivery; bounce webhooks are
a separate future improvement.

Production settings on the booking API only (not on the static site):
- `RESEND_API_KEY`: domain-scoped sending-only API key, stored as a Render secret.
- `DEFSTAR_CONFIRMATION_FROM`: verified sender email; use info@defstarmanagement.com.
- `DEFSTAR_CONFIRMATION_REPLY_TO`: monitored address (verify forwarding first).
- `DEFSTAR_ARRIVAL_INSTRUCTIONS_JSON`: object keyed by each property slug,
  each containing the actual `address`, `parking`, and `entry` strings;
  optional `extra` string. Do not store permanent access codes in Git.
- `DEFSTAR_CONFIRMATION_EMAIL_ENABLED=true`: set only after the above
  are configured and the domain is verified. Defaults off.

The runtime sends via the Resend HTTPS API. The free Render service may sleep;
the webhook and guest confirmation request trigger delivery when awake,
and background reconciliation retries while awake. The payment remains
confirmed even if the email provider fails. This release does not enable
public payment starts or alter the security authorization configuration.

### Private arrival guide and house manual

The separate pre-arrival email template renders the booked property's own arrival address,
directions, parking description and check-in information from the existing
`DEFSTAR_ARRIVAL_INSTRUCTIONS_JSON` setting; each property can also have a
`directions` field. `DEFSTAR_HOUSE_MANUAL_JSON` contains an array of
`{title,body}` sections shared by both houses. The Wi-Fi network and
password are included in the private pre-arrival guide only, using
`DEFSTAR_WIFI_NETWORK` and `DEFSTAR_WIFI_PASSWORD` on the booking API.

The owner-provided parking graphic is stored outside the public GitHub repo,
as a JPEG split into numbered base64 values `DEFSTAR_PARKING_IMAGE_01`,
`_02`, etc. The total number of chunks is `DEFSTAR_PARKING_IMAGE_PARTS`.
The backend checks the complete encoded image and attaches it inline with
the private pre-arrival email (Resend content ID); no public image link is used.
There is a written parking description as fallback if an email client
blocks images. All private values stay on the booking API service.

Physical door-access credentials must never enter the confirmation template,
the static website, or source control. Store approved codes separately on
the booking API using `DEFSTAR_COTTAGE_DOOR_CODE` and
`DEFSTAR_BACK_HOUSE_DOOR_CODE`. The separate `arrivalMessage` builder
includes only the booked property's code, keypad operation, directions,
parking, diagram, Wi-Fi and house manual, plus booking details. The ordinary
`confirmationMessage` excludes all private arrival details and says the guide
will be emailed the day before check-in; the booking confirmation page says
the same. For same-day bookings or a missing guide, guests are directed to
contact DefStar. The arrival message builder is not connected to a delivery
worker in this release. Before enabling guest email, implement and test
reliable day-before scheduling (the free Render web service can sleep), or
arrange manual day-before delivery. Keep email sending disabled until DNS,
API key and the delivery workflow have been verified.

### Private reservation management dashboard

The static frontend route `/admin/` is deliberately not linked from the
public website and is marked noindex/nofollow. Unlinked URLs are not security:
the booking API authenticates every dashboard operation. A single shared
high-entropy password is set in the existing booking API service's private
`DEFSTAR_ADMIN_PASSWORD` environment variable (16–128 characters; use a
randomly generated secret, never the property address). Do not put the
password into NEXT_PUBLIC variables, source, URLs, logs, or chat. Render's
environment dashboard is the private source for retrieving/rotating it.
The project owner and manager share permissions; this does not distinguish
individual actors. If a password is lost or a user leaves, rotate it.

A successful sign-in returns a random 256-bit session capability with
four-hour expiry; the server retains only its digest, and the browser keeps
the token in memory rather than web storage. Sign-out revokes it; sleep,
restart, refresh, deploy, or expiry may require signing in again. Wrong
passwords are throttled. The API enforces the existing origin allowlist,
explicit bearer authorization, bounded request bodies and no-store responses.
No credentials, guest data, payment provider IDs, access codes or Wi-Fi
details are embedded in the exported site.

The dashboard queries real reservation records for the selected date range,
including guest details, booking source/state, paid/refunded ledger totals,
security and confirmation-email status. The calendar distinguishes direct
reservations, payment holds, external Airbnb calendar blocks, local blocks,
and unknown availability. Airbnb iCal feeds carry only date availability,
not guest names or payment details. Unverified feeds never become open dates.
The dashboard can create and release only its own direct-inventory calendar
blocks; creation acquires the same property lock as checkout and checks a
fresh upstream calendar plus local availability. Each mutation creates an
audit entry. No Airbnb dates are changed and no funds are collected or
refunded by dashboard actions. Refunds, paid-reservation changes/cancellations,
individual owner accounts and outbound calendar synchronization remain
separate future workflows. Existing public checkout/email/security flags
are unaffected.

Rotate the shared password via Render; this invalidates active sessions at
redeploy. Keep owner/manager access private, and do not share the password
with guests. The account is intentionally shared by owner and manager.

### Outbound iCal feeds and manual reservation amendments

The dashboard now includes a property-specific Airbnb calendar connection
section. The booking API serves `/v1/ical/<property-slug>/<token>.ics` as a
standard date-only iCalendar response with exclusive checkout dates, stable
opaque event UIDs, generic Unavailable summaries and no guest, payment,
address, or access data. A separate 256-bit hexadecimal
`DEFSTAR_ICAL_EXPORT_SECRET` is configured in the private API environment;
HMAC-derived per-property capability links appear only in the authenticated
dashboard. Treat the links like passwords (the recipient and hosting request
logs may retain the URL); rotating the secret invalidates both and requires
reconnecting the Airbnb calendars. Valid feeds return 503 when the database
is unavailable rather than a misleading empty calendar.

The feeds contain future/current confirmed local direct, phone, manual and
owner stays and local maintenance blocks, not upstream Airbnb/OTA records
or unpaid checkout holds. Cancelling a local reservation or releasing a
manual block removes its event from the next export. Import each link to the
matching Airbnb listing and refresh to verify dates; the integration remains
polling-based and can lag. Echoed unavailability in the inbound Airbnb feed
is retained conservatively until Airbnb refreshes rather than assuming open
dates. Do not turn on unrestricted public booking until channel
synchronization and conflict procedures have been verified.

Authorized shared-dashboard operators can edit guest contact, guest count
within capacity, and private notes; the original agreement and financial
snapshots remain immutable. An upcoming confirmed local booking can move to
new available dates of the same duration with operator-recorded guest
approval, if no unresolved or scheduled security authorization exists. The
server checks a fresh Airbnb feed, locks the property, excludes only the
booking's own occupied nights and checks other reservations and blocks.
Dates may conservatively remain blocked by an upstream feed echo, and
external channel stays must be changed at the source. Recheck the rental
agreement/guest communications and handle financial adjustments manually.
Amendments use optimistic version checks and leave an audit event.

The explicit manual cancellation action is restricted to upcoming confirmed
local bookings; held/unresolved payments, external reservations, completed
stays and unresolved security authorizations cannot be cancelled by it.
Operators attest that applicable refunds have been handled independently in
Stripe (or no refund is due). The transaction marks the reservation cancelled,
releases its occupied nights, prevents scheduled but unstarted authorizations,
and records an audit event. It never writes a fictitious Stripe refund,
initiates a charge/refund or sends cancellation email. Original payment
records remain intact; Stripe refund ledger synchronization and revised guest
agreement/notifications are separate future work. The dashboard still requires
the shared password for all amendment endpoints.

### Cleaning operations and email template settings

Calendar connection links now live in the authenticated Settings tab. The Cleaners
section shows Monday–Sunday turnover dates based on confirmed local reservations;
inbound Airbnb calendar event end dates are **candidates to verify**, not confirmed
guest checkouts. An exact maintenance echo or known reservation checkout is not
duplicated. Saved cleaning tasks (including manually added tasks) and supply items
are stored independently in Postgres; they do not change booking availability or
payment records. Review saved tasks if a reservation is moved or cancelled. Supply
items can be marked purchased or restored; recent purchased items remain visible.
There is no separate cleaner-only sign-in in this release.

Settings also exposes editable plain-text subject, headline, introduction, guest
note and closing for confirmation and arrival templates. Preview uses synthetic
booking details and sample access information. Actual amounts, dates, house rules,
arrival instructions and door codes remain server-populated. The confirmation
worker loads saved wording when it first creates a send payload and preserves
that exact payload for retries. Editing does not send mail or enable either
provider delivery or the pending scheduled arrival workflow.

### Post-stay checkout thank-you template

The third editable email template is a post-checkout thank-you with a direct
booking link and the verified public SAVE10 lodging-only offer for repeat stays,
friends and family. The security-hold section is assembled from the booking's
required amount and recorded authorization status; it distinguishes waived,
released, pending, unverified and review states without claiming early release.
The checkout message omits entry instructions and private credentials. Its
preview uses fictional booking and compliance-footer details. This marketing
email is not scheduled or sent yet. Before enabling it, configure the business
postal address and working marketing opt-out/suppression, verify that SAVE10 is
still applicable, and implement a retry-safe post-checkout schedule.

### Public checkout candidate and scheduled communications (January 2027)

The public route is separate from private operator checkout. It sends a short-lived email verification code through Resend before creating an inventory hold. Verification is persisted with keyed digests, exact reviewed request binding, issuance/guess limits, and single pending reservation limits. Guests do not need a DefStar account or discount code. The private, rotating single-use $1 owner test remains restricted to the existing owner email, cottage, one night, no pets.

New public starts require all existing tax, live Stripe account, payment method configuration, security consent, scheduler and webhook gates plus STRIPE_LIVE_CHECKOUT_ENABLED and STRIPE_LIVE_PUBLIC_RELEASE_APPROVED. Do not enable the latter two until the approved card-compatible live payment configuration, permissions, email delivery, actual always-on compute, scheduler, and end-to-end live test have been verified. Existing checkout status remains accessible via the random attempt capability.

DEFSTAR_SCHEDULED_EMAIL_ENABLED enables the durable date-derived outbox worker alongside the existing confirmation sender. Arrival guides become due at 10 AM Eastern the day before arrival, including same-day paid reservations as soon as possible. Checkout messages become due at 10 AM Eastern on checkout day. Only paid active reservations are eligible. A retry uses the same provider idempotency key and encrypted payload; a superseded recipient/date prevents retry. Door codes are loaded from managed property details at send time. A cancellation after an email was already delivered cannot recall access instructions; rotate the physical lock if appropriate.

Checkout thank-you messages include the promotional template only when DEFSTAR_MARKETING_POSTAL_ADDRESS is configured and the recipient has not opted out. A signed unsubscribe link offers opt-out with a confirmation click. Otherwise the guest receives the transactional thanks and actual security-hold status without advertising. Never fake an applied or released authorization.
