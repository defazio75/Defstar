-- Dashboard blocks use the existing shared calendar-inventory table. Preserve an
-- audit record when a shared-password operator creates or removes one.
CREATE TABLE defstar.admin_calendar_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  block_id uuid NOT NULL,
  property_slug text NOT NULL REFERENCES defstar.properties(slug),
  action text NOT NULL CHECK(action IN ('blocked','released')),
  start_date date NOT NULL,
  end_date date NOT NULL CHECK(end_date>start_date),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL DEFAULT 'shared-dashboard'
);
REVOKE ALL ON defstar.admin_calendar_events FROM PUBLIC;
