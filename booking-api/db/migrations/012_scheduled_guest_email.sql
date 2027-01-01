-- Provider outbox records retain private arrival instructions only in encrypted payloads.
ALTER TABLE defstar.email_outbox DROP CONSTRAINT email_outbox_notification_type_check;
ALTER TABLE defstar.email_outbox ADD CONSTRAINT email_outbox_notification_type_check
 CHECK(notification_type IN ('owner_confirmation','guest_confirmation','owner_update','owner_cancellation','deposit_alert','guest_arrival','guest_checkout'));
ALTER TABLE defstar.email_outbox ADD COLUMN encrypted_payload text;
CREATE TABLE defstar.marketing_email_optouts(
 email_digest text PRIMARY KEY CHECK(email_digest ~ '^[a-f0-9]{64}$'),
 opted_out_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON defstar.marketing_email_optouts FROM PUBLIC;
