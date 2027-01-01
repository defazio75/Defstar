-- Public guest verification and persistent abuse limits; no plaintext OTP, email, or address.
CREATE TABLE defstar.guest_checkout_verifications (
 attempt_digest text PRIMARY KEY CHECK (attempt_digest ~ '^[a-f0-9]{64}$'),
 request_digest text NOT NULL,
 email_digest text NOT NULL,
 network_digest text NOT NULL,
 code_digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 failed_attempts integer NOT NULL DEFAULT 0 CHECK(failed_attempts BETWEEN 0 AND 5),
 verified_at timestamptz
);
CREATE INDEX guest_checkout_email_window ON defstar.guest_checkout_verifications(email_digest, created_at);
CREATE INDEX guest_checkout_network_window ON defstar.guest_checkout_verifications(network_digest, created_at);
REVOKE ALL ON defstar.guest_checkout_verifications FROM PUBLIC;
