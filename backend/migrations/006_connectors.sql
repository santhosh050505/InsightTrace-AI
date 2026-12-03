CREATE TABLE ingestion_keys (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL,source_id uuid NOT NULL,
 prefix text NOT NULL,key_hash text NOT NULL UNIQUE,created_at timestamptz DEFAULT now(),last_used timestamptz,revoked_at timestamptz,
 FOREIGN KEY(workspace_id,source_id) REFERENCES data_sources(workspace_id,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX source_active_key ON ingestion_keys(workspace_id,source_id) WHERE revoked_at IS NULL;
CREATE TABLE received_events (
 workspace_id uuid NOT NULL, source_id uuid NOT NULL,event_id text NOT NULL,payload_hash text NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,source_id,event_id),
 FOREIGN KEY(workspace_id,source_id) REFERENCES data_sources(workspace_id,id) ON DELETE CASCADE
);

