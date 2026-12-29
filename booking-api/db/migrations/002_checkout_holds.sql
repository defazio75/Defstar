-- Durable, versioned acceptance and idempotent checkout attempts.
-- Additive only; existing reservations and migration checksums are unchanged.
CREATE TABLE defstar.reservation_agreements (
  reservation_id uuid PRIMARY KEY REFERENCES defstar.reservations(id) ON DELETE RESTRICT,
  version text NOT NULL CHECK (length(version) BETWEEN 1 AND 100),
  terms jsonb NOT NULL CHECK (jsonb_typeof(terms)='object'),
  acceptance_text text NOT NULL CHECK (length(acceptance_text)>0),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  guest_snapshot jsonb NOT NULL CHECK (jsonb_typeof(guest_snapshot)='object')
);
CREATE FUNCTION defstar.no_agreement_edits() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Accepted rental terms are immutable' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER protect_rental_agreement BEFORE UPDATE OR DELETE ON defstar.reservation_agreements
  FOR EACH ROW EXECUTE FUNCTION defstar.no_agreement_edits();

CREATE TABLE defstar.checkout_attempts (
  attempt_digest text PRIMARY KEY CHECK (length(attempt_digest)=64),
  request_digest text NOT NULL CHECK (length(request_digest)=64),
  reservation_id uuid NOT NULL UNIQUE REFERENCES defstar.reservations(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

REVOKE ALL ON defstar.reservation_agreements,defstar.checkout_attempts FROM PUBLIC;
