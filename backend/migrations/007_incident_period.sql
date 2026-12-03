ALTER TABLE anomalies ADD COLUMN period_end timestamptz;
UPDATE anomalies SET period_end=current_to WHERE period_end IS NULL;
ALTER TABLE anomalies ALTER COLUMN period_end SET NOT NULL;
CREATE UNIQUE INDEX anomalies_period ON anomalies(workspace_id,source_id,metric,current_from,period_end,baseline_from) NULLS NOT DISTINCT;

