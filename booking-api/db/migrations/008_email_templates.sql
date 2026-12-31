-- Operator-editable plain text only; no credentials or guest data in templates.
CREATE TABLE defstar.email_templates (
  kind text PRIMARY KEY CHECK(kind IN ('confirmation','arrival')),
  copy jsonb NOT NULL CHECK(jsonb_typeof(copy)='object'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON defstar.email_templates FROM PUBLIC;
