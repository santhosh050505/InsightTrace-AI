CREATE TABLE anomalies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces(id),source_id uuid,
 metric text NOT NULL,current_from timestamptz NOT NULL,current_to timestamptz NOT NULL,
 baseline_from timestamptz NOT NULL,baseline_to timestamptz NOT NULL,
 details jsonb NOT NULL,detected_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE NULLS NOT DISTINCT(workspace_id,source_id,metric,current_from,current_to,baseline_from,baseline_to),
 FOREIGN KEY(workspace_id,source_id) REFERENCES data_sources(workspace_id,id) ON DELETE CASCADE, UNIQUE(workspace_id,id)
);
CREATE INDEX anomalies_history ON anomalies(workspace_id,detected_at DESC);
CREATE TABLE feedback_analysis (
 workspace_id uuid NOT NULL,source_id uuid NOT NULL,external_id text NOT NULL,content_hash text NOT NULL,
 model text NOT NULL,prompt_version text NOT NULL,sentiment text NOT NULL,aspects text[] NOT NULL,issues text[] NOT NULL,
 classified_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(workspace_id,source_id,external_id),
 FOREIGN KEY(workspace_id,source_id,external_id) REFERENCES feedback ON DELETE CASCADE
);
CREATE TABLE ai_usage (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,workspace_id uuid NOT NULL REFERENCES workspaces(id),
 purpose text NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),latency_ms int,tokens int,status text NOT NULL DEFAULT 'reserved'
);
CREATE INDEX ai_usage_day ON ai_usage(created_at);

