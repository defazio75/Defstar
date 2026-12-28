-- DefStar reservation foundation. No public write endpoints or automatic payments.
CREATE SCHEMA IF NOT EXISTS defstar;

CREATE TABLE defstar.properties (
  slug text PRIMARY KEY,
  name text NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  timezone text NOT NULL DEFAULT 'America/New_York',
  active boolean NOT NULL DEFAULT true
);
INSERT INTO defstar.properties(slug,name,capacity) VALUES
  ('nickel-plate-beach-house','Nickel Plate Beach House',10),
  ('nickel-plate-beach-cottage','Nickel Plate Beach Cottage',6);

CREATE TABLE defstar.guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 200),
  email text CHECK (length(email) <= 320),
  phone text CHECK (length(phone) <= 50),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guests_email_lookup ON defstar.guests(lower(email));

-- Only private server-side code validation may associate a promotion with a booking.
-- A digest, not a publicly discoverable/plaintext promotional code, is stored.
CREATE TABLE defstar.promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_digest text UNIQUE NOT NULL,
  label text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('fixed','percent')),
  value integer NOT NULL CHECK (value > 0),
  active boolean NOT NULL DEFAULT false,
  valid_from timestamptz,
  valid_until timestamptz,
  max_uses integer CHECK (max_uses > 0),
  min_nights integer CHECK (min_nights > 0),
  property_slug text REFERENCES defstar.properties(slug),
  CHECK (kind <> 'percent' OR value < 100),
  CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until > valid_from)
);

CREATE TABLE defstar.reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text UNIQUE NOT NULL DEFAULT ('DS-' || upper(replace(gen_random_uuid()::text,'-',''))),
  property_slug text NOT NULL REFERENCES defstar.properties(slug),
  guest_id uuid REFERENCES defstar.guests(id),
  source text NOT NULL CHECK (source IN ('direct','phone','manual','airbnb','vrbo','booking_com','owner')),
  external_reference text,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','held','confirmed','checked_in','checked_out','cancelled','expired')),
  check_in date NOT NULL,
  check_out date NOT NULL,
  guests integer CHECK (guests > 0),
  bringing_pets boolean NOT NULL DEFAULT false,
  pet_count integer CHECK (pet_count > 0),
  pet_details text,
  guest_request text,
  internal_notes text,
  currency text NOT NULL DEFAULT 'USD' CHECK (currency='USD'),
  -- Snapshot historical prices independently of future rate changes. Nullable is
  -- intentional for external records with unavailable price/tax data.
  lodging_cents integer CHECK (lodging_cents >= 0),
  cleaning_cents integer CHECK (cleaning_cents >= 0),
  pet_fee_cents integer CHECK (pet_fee_cents >= 0),
  discount_cents integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  promotion_id uuid REFERENCES defstar.promotions(id),
  tax_cents integer CHECK (tax_cents >= 0),
  pre_tax_total_cents integer GENERATED ALWAYS AS (lodging_cents + cleaning_cents + pet_fee_cents - discount_cents) STORED,
  total_due_cents integer GENERATED ALWAYS AS (lodging_cents + cleaning_cents + pet_fee_cents - discount_cents + tax_cents) STORED,
  -- No valid applied discount = $250 hold for direct-channel bookings. Owner
  -- and externally paid stays do not get a DefStar card authorization.
  security_required_cents integer GENERATED ALWAYS AS (
    CASE WHEN source IN ('direct','phone','manual') AND NOT (promotion_id IS NOT NULL AND discount_cents > 0) THEN 25000 ELSE 0 END
  ) STORED,
  security_release_delay_hours integer NOT NULL DEFAULT 48 CHECK (security_release_delay_hours = 48),
  hold_expires_at timestamptz,
  checkout_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in),
  CHECK (check_out - check_in <= 366),
  CHECK (discount_cents = 0 OR (lodging_cents IS NOT NULL AND discount_cents <= lodging_cents)),
  CHECK (promotion_id IS NULL OR discount_cents > 0),
  CHECK (bringing_pets OR (pet_count IS NULL AND COALESCE(pet_fee_cents,0) = 0)),
  CHECK (state <> 'held' OR hold_expires_at IS NOT NULL),
  CHECK (state NOT IN ('confirmed','checked_in','checked_out') OR source IN ('airbnb','vrbo','booking_com','owner') OR (guest_id IS NOT NULL AND guests IS NOT NULL))
);
CREATE UNIQUE INDEX reservations_channel_reference ON defstar.reservations(source, external_reference) WHERE external_reference IS NOT NULL;
CREATE INDEX reservations_dates ON defstar.reservations(property_slug,check_in,check_out);
CREATE INDEX reservations_guest ON defstar.reservations(guest_id);
CREATE INDEX reservations_hold_expiry ON defstar.reservations(hold_expires_at) WHERE state='held';

CREATE TABLE defstar.reservation_rates (
  reservation_id uuid NOT NULL REFERENCES defstar.reservations(id) ON DELETE RESTRICT,
  night date NOT NULL,
  rate_cents integer NOT NULL CHECK (rate_cents >= 0),
  PRIMARY KEY(reservation_id,night)
);

-- Unique property/night keys provide a database-level concurrency guard, even
-- when two transactions attempt a booking simultaneously. Checkout date is excluded.
-- A provisional hold remains unavailable until an explicit expiry transition.
CREATE TABLE defstar.reservation_nights (
  property_slug text NOT NULL REFERENCES defstar.properties(slug),
  night date NOT NULL,
  reservation_id uuid NOT NULL REFERENCES defstar.reservations(id) ON DELETE RESTRICT,
  PRIMARY KEY(property_slug,night),
  UNIQUE(reservation_id,night)
);
CREATE FUNCTION defstar.reserve_nights() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cap integer;
BEGIN
  SELECT capacity INTO cap FROM defstar.properties WHERE slug=NEW.property_slug;
  IF NEW.guests IS NOT NULL AND NEW.guests > cap THEN RAISE EXCEPTION 'Guest count exceeds capacity' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' THEN
    DELETE FROM defstar.reservation_nights WHERE reservation_id=NEW.id;
  END IF;
  IF NEW.state IN ('held','confirmed','checked_in','checked_out') THEN
    INSERT INTO defstar.reservation_nights(property_slug,night,reservation_id)
      SELECT NEW.property_slug, NEW.check_in + day_offset, NEW.id
      FROM generate_series(0, NEW.check_out-NEW.check_in-1) AS day_offset;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER reserve_nights_on_change AFTER INSERT OR UPDATE OF property_slug,check_in,check_out,state,guests ON defstar.reservations
  FOR EACH ROW EXECUTE FUNCTION defstar.reserve_nights();

-- iCal provides availability only, never guest identities. Imported blocks are
-- kept separately because an event may echo a DefStar reservation exported later.
CREATE TABLE defstar.external_calendar_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_slug text NOT NULL REFERENCES defstar.properties(slug),
  source text NOT NULL CHECK (source IN ('airbnb','vrbo','booking_com','maintenance','other')),
  fingerprint text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CHECK(end_date > start_date),
  UNIQUE(property_slug,source,fingerprint)
);
CREATE INDEX external_calendar_dates ON defstar.external_calendar_blocks(property_slug,start_date,end_date);

-- Full rental payment only for now. Store Stripe identifiers, never raw PAN/CVC.
CREATE TABLE defstar.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES defstar.reservations(id),
  provider text NOT NULL CHECK(provider IN ('stripe','manual','external')),
  kind text NOT NULL CHECK(kind IN ('full_payment','refund')),
  status text NOT NULL CHECK(status IN ('pending','succeeded','failed','cancelled')),
  amount_cents integer NOT NULL CHECK(amount_cents > 0),
  provider_reference text UNIQUE,
  idempotency_key text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX one_successful_full_payment ON defstar.payments(reservation_id) WHERE kind='full_payment' AND status='succeeded';

-- Hotel-style hold. No automated capture is configured. Stripe's actual expiry
-- must be checked against the 48-hour post-checkout release target.
CREATE TABLE defstar.security_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES defstar.reservations(id),
  amount_cents integer NOT NULL DEFAULT 25000 CHECK (amount_cents = 25000),
  captured_cents integer NOT NULL DEFAULT 0 CHECK (captured_cents BETWEEN 0 AND amount_cents),
  status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','authorizing','authorized','review','release_pending','released','failed','expired','capture_pending','captured')),
  stripe_payment_intent_id text UNIQUE,
  stripe_customer_id text,
  consent_recorded_at timestamptz,
  planned_authorization_at timestamptz,
  authorized_at timestamptz,
  capture_before timestamptz,
  checkout_completed_at timestamptz,
  release_not_before timestamptz,
  released_at timestamptz,
  reviewed_by text,
  review_reason text,
  idempotency_key text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status NOT IN ('authorized','review','release_pending','released','capture_pending','captured') OR (stripe_payment_intent_id IS NOT NULL AND consent_recorded_at IS NOT NULL AND authorized_at IS NOT NULL AND capture_before IS NOT NULL AND capture_before > authorized_at)),
  CHECK ((checkout_completed_at IS NULL AND release_not_before IS NULL) OR (checkout_completed_at IS NOT NULL AND release_not_before IS NOT NULL AND release_not_before = checkout_completed_at + interval '48 hours')),
  CHECK (released_at IS NULL OR release_not_before IS NULL OR released_at >= release_not_before),
  CHECK (status NOT IN ('capture_pending','captured') OR (reviewed_by IS NOT NULL AND length(trim(COALESCE(review_reason,'')))>0)),
  CHECK (status <> 'captured' OR captured_cents > 0),
  CHECK (status <> 'released' OR (released_at IS NOT NULL AND captured_cents=0))
);
CREATE UNIQUE INDEX one_active_security_authorization ON defstar.security_authorizations(reservation_id) WHERE status IN ('scheduled','authorizing','authorized','review','release_pending','capture_pending');
CREATE FUNCTION defstar.require_security_policy() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE required integer;
BEGIN
  SELECT security_required_cents INTO required FROM defstar.reservations WHERE id=NEW.reservation_id FOR UPDATE;
  IF required IS DISTINCT FROM NEW.amount_cents AND NEW.status IN ('scheduled','authorizing','authorized','review','capture_pending') THEN
    RAISE EXCEPTION 'Security hold not required for this reservation' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER enforce_security_policy BEFORE INSERT OR UPDATE OF reservation_id,amount_cents,status ON defstar.security_authorizations FOR EACH ROW EXECUTE FUNCTION defstar.require_security_policy();

-- Append-only application audit trail and idempotent email delivery outbox.
CREATE TABLE defstar.reservation_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reservation_id uuid NOT NULL REFERENCES defstar.reservations(id),
  event_type text NOT NULL,
  actor text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE defstar.email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES defstar.reservations(id),
  notification_type text NOT NULL CHECK(notification_type IN ('owner_confirmation','guest_confirmation','owner_update','owner_cancellation','deposit_alert')),
  recipient text NOT NULL,
  dedupe_key text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts >= 0),
  provider_message_id text,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX email_outbox_pending ON defstar.email_outbox(next_attempt_at) WHERE status IN ('pending','failed');

-- No privileges are granted to PUBLIC. No public API is wired to this schema yet.
REVOKE ALL ON SCHEMA defstar FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA defstar FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA defstar FROM PUBLIC;
