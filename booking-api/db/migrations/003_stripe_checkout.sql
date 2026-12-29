-- Test-provider payment state. An attached checkout must be reconciled with
-- Stripe before its inventory can be released; elapsed wall time is insufficient.
CREATE TABLE defstar.stripe_checkouts (
  reservation_id uuid PRIMARY KEY REFERENCES defstar.reservations(id) ON DELETE RESTRICT,
  state text NOT NULL DEFAULT 'creating' CHECK (state IN ('creating','open','paid','expired','review')),
  session_id text UNIQUE CHECK (session_id LIKE 'cs_test_%'),
  payment_intent_id text UNIQUE,
  amount_cents integer NOT NULL CHECK (amount_cents >= 50),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (state NOT IN ('open','paid','expired') OR session_id IS NOT NULL),
  CHECK (state <> 'paid' OR payment_intent_id IS NOT NULL)
);
REVOKE ALL ON defstar.stripe_checkouts FROM PUBLIC;
