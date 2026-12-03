-- Existing reports acquire a searchable document without regenerating them.
ALTER TABLE investigations ADD COLUMN report_document tsvector
  GENERATED ALWAYS AS (jsonb_to_tsvector('english'::regconfig, coalesce(report, '{}'::jsonb), '["string"]'::jsonb)) STORED;
CREATE INDEX investigations_full_report_search ON investigations USING gin(report_document);

