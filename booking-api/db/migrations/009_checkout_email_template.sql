-- Add a third template type without changing already saved templates.
ALTER TABLE defstar.email_templates DROP CONSTRAINT email_templates_kind_check;
ALTER TABLE defstar.email_templates ADD CONSTRAINT email_templates_kind_check CHECK(kind IN ('confirmation','arrival','checkout'));
