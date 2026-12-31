-- Private owner overrides. Only encrypted values are persisted; existing environment
-- settings remain the default until an owner explicitly saves a change.
CREATE TABLE defstar.property_settings (
  scope text PRIMARY KEY CHECK (scope IN ('promotions','owner-test','door:nickel-plate-beach-cottage','door:nickel-plate-beach-house')),
  encrypted_value text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON defstar.property_settings FROM PUBLIC;
