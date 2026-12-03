CREATE TABLE investigations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL,anomaly_id uuid NOT NULL,
 status text NOT NULL CHECK(status IN('running','completed','failed')),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz,data_cutoff timestamptz NOT NULL,provider text NOT NULL,model text NOT NULL,prompt_version text NOT NULL,
 calls int NOT NULL DEFAULT 0,tokens int NOT NULL DEFAULT 0,error text,report jsonb,
 document tsvector GENERATED ALWAYS AS (to_tsvector('english',coalesce(report->>'summary',''))) STORED,
 FOREIGN KEY(workspace_id,anomaly_id) REFERENCES anomalies(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX reports_search ON investigations USING gin(document);
CREATE INDEX investigations_history ON investigations(workspace_id,created_at DESC);
CREATE UNIQUE INDEX investigation_active ON investigations(workspace_id) WHERE status='running';
CREATE TABLE investigation_steps (
 investigation_id uuid NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,sequence int NOT NULL,
 tool text NOT NULL,entries jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(investigation_id,sequence)
);

