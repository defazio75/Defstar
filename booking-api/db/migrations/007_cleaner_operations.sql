-- Private operations only: dates and notes do not change inventory or payments.
CREATE TABLE defstar.cleaning_tasks (
  property_slug text NOT NULL REFERENCES defstar.properties(slug),
  clean_date date NOT NULL,
  status text NOT NULL CHECK(status IN ('needs_review','scheduled','completed','not_needed')),
  assigned_to text NOT NULL DEFAULT '' CHECK(length(assigned_to)<=100),
  notes text NOT NULL DEFAULT '' CHECK(length(notes)<=2000),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(property_slug,clean_date)
);
CREATE INDEX cleaning_tasks_date ON defstar.cleaning_tasks(clean_date);
CREATE TABLE defstar.cleaning_supplies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_slug text NOT NULL REFERENCES defstar.properties(slug),
  item text NOT NULL CHECK(length(btrim(item)) BETWEEN 1 AND 200),
  purchased boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX cleaning_supplies_status ON defstar.cleaning_supplies(purchased,property_slug,created_at);
REVOKE ALL ON defstar.cleaning_tasks,defstar.cleaning_supplies FROM PUBLIC;
