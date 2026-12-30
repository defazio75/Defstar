-- Lease and frozen provider request for retry-safe guest confirmations.
ALTER TABLE defstar.email_outbox
  ADD COLUMN send_payload jsonb,
  ADD COLUMN first_attempt_at timestamptz,
  ADD COLUMN lease_token uuid;
