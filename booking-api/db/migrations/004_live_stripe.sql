-- Preserve historical test rows and prevent live/test session cross-linking.
ALTER TABLE defstar.stripe_checkouts ADD COLUMN provider_mode text NOT NULL DEFAULT 'test' CHECK(provider_mode IN ('test','live'));
ALTER TABLE defstar.stripe_checkouts DROP CONSTRAINT stripe_checkouts_session_id_check;
ALTER TABLE defstar.stripe_checkouts ADD CONSTRAINT stripe_session_mode CHECK (
  session_id IS NULL OR (provider_mode='test' AND session_id ~ '^cs_test_[A-Za-z0-9]+$')
  OR (provider_mode='live' AND session_id ~ '^cs_live_[A-Za-z0-9]+$')
);
ALTER TABLE defstar.stripe_checkouts ADD COLUMN security_consent_at timestamptz;
ALTER TABLE defstar.stripe_checkouts ADD COLUMN tax_snapshot jsonb;
ALTER TABLE defstar.stripe_checkouts ADD COLUMN payment_configuration text;
ALTER TABLE defstar.stripe_checkouts ADD CONSTRAINT live_stripe_tax_snapshot CHECK(provider_mode <> 'live' OR (tax_snapshot IS NOT NULL AND payment_configuration IS NOT NULL));
ALTER TABLE defstar.security_authorizations ADD COLUMN stripe_payment_method_id text;
ALTER TABLE defstar.security_authorizations ADD COLUMN authorization_started_at timestamptz;
ALTER TABLE defstar.security_authorizations ADD COLUMN scheduled_release_at timestamptz;
ALTER TABLE defstar.security_authorizations ADD COLUMN provider_mode text CHECK(provider_mode IN ('live','test'));
ALTER TABLE defstar.security_authorizations ADD COLUMN coverage_shortfall boolean NOT NULL DEFAULT false;
CREATE INDEX security_authorization_work ON defstar.security_authorizations(provider_mode,status,planned_authorization_at,scheduled_release_at);
