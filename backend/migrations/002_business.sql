CREATE TABLE data_sources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES workspaces(id),
 name text NOT NULL, synthetic boolean NOT NULL DEFAULT false, last_sync timestamptz, checkpoint bigint NOT NULL DEFAULT 0,
 UNIQUE(workspace_id,id), UNIQUE(workspace_id,name)
);
CREATE TABLE ingestion_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, source_id uuid NOT NULL,
 method text NOT NULL,status text NOT NULL, accepted integer DEFAULT 0, duplicates integer DEFAULT 0, errors jsonb DEFAULT '[]',
 created_at timestamptz DEFAULT now(), FOREIGN KEY(workspace_id,source_id) REFERENCES data_sources(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX runs_workspace ON ingestion_runs(workspace_id,created_at DESC);
CREATE TABLE products (
 workspace_id uuid NOT NULL,source_id uuid NOT NULL,external_id text NOT NULL,occurred_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,
 name text NOT NULL,category text NOT NULL, PRIMARY KEY(workspace_id,source_id,external_id),
 FOREIGN KEY(workspace_id,source_id) REFERENCES data_sources(workspace_id,id) ON DELETE CASCADE
);
CREATE TABLE orders (
 workspace_id uuid NOT NULL,source_id uuid NOT NULL,external_id text NOT NULL,occurred_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,
 status text NOT NULL CHECK(status IN ('placed','completed','cancelled')),amount_minor bigint NOT NULL CHECK(amount_minor>=0),currency char(3) NOT NULL,
 PRIMARY KEY(workspace_id,source_id,external_id),FOREIGN KEY(workspace_id,source_id) REFERENCES data_sources(workspace_id,id) ON DELETE CASCADE
);
CREATE TABLE order_items (
 workspace_id uuid NOT NULL,source_id uuid NOT NULL,external_id text NOT NULL,occurred_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,
 order_id text NOT NULL, product_id text NOT NULL,quantity int NOT NULL CHECK(quantity>0),
 PRIMARY KEY(workspace_id,source_id,external_id),
 FOREIGN KEY(workspace_id,source_id,order_id) REFERENCES orders ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,source_id,product_id) REFERENCES products ON DELETE CASCADE
);
CREATE TABLE payments (
 workspace_id uuid NOT NULL,source_id uuid NOT NULL,external_id text NOT NULL,occurred_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,
 order_id text,status text NOT NULL CHECK(status IN ('captured','failed','pending')),amount_minor bigint NOT NULL CHECK(amount_minor>=0),currency char(3) NOT NULL,
 method text NOT NULL,failure_reason text,
 PRIMARY KEY(workspace_id,source_id,external_id),FOREIGN KEY(workspace_id,source_id) REFERENCES data_sources(workspace_id,id) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,source_id,order_id) REFERENCES orders ON DELETE CASCADE
);
CREATE TABLE refunds (
 workspace_id uuid NOT NULL,source_id uuid NOT NULL,external_id text NOT NULL,occurred_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,
 payment_id text,order_id text,status text NOT NULL CHECK(status IN ('completed','pending','failed')),amount_minor bigint NOT NULL CHECK(amount_minor>=0),currency char(3) NOT NULL,
 PRIMARY KEY(workspace_id,source_id,external_id),FOREIGN KEY(workspace_id,source_id) REFERENCES data_sources(workspace_id,id) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,source_id,payment_id) REFERENCES payments ON DELETE CASCADE,FOREIGN KEY(workspace_id,source_id,order_id) REFERENCES orders ON DELETE CASCADE
);
CREATE TABLE inventory_events (
 workspace_id uuid NOT NULL,source_id uuid NOT NULL,external_id text NOT NULL,occurred_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,
 product_id text NOT NULL,quantity int NOT NULL CHECK(quantity>=0), PRIMARY KEY(workspace_id,source_id,external_id),
 FOREIGN KEY(workspace_id,source_id,product_id) REFERENCES products ON DELETE CASCADE
);
CREATE TABLE feedback (
 workspace_id uuid NOT NULL,source_id uuid NOT NULL,external_id text NOT NULL,occurred_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,
 text text NOT NULL,rating int CHECK(rating BETWEEN 1 AND 5),product_id text,order_id text,method text,channel text NOT NULL,
 document tsvector GENERATED ALWAYS AS (to_tsvector('english',text)) STORED,
 PRIMARY KEY(workspace_id,source_id,external_id),FOREIGN KEY(workspace_id,source_id) REFERENCES data_sources(workspace_id,id) ON DELETE CASCADE,
 FOREIGN KEY(workspace_id,source_id,product_id) REFERENCES products ON DELETE CASCADE,FOREIGN KEY(workspace_id,source_id,order_id) REFERENCES orders ON DELETE CASCADE
);
CREATE INDEX feedback_search ON feedback USING gin(document);
CREATE INDEX feedback_window ON feedback(workspace_id,occurred_at);
CREATE INDEX orders_window ON orders(workspace_id,occurred_at);
CREATE INDEX payments_window ON payments(workspace_id,occurred_at);
CREATE INDEX refunds_window ON refunds(workspace_id,occurred_at);
CREATE INDEX inventory_window ON inventory_events(workspace_id,occurred_at);
CREATE INDEX items_order ON order_items(workspace_id,source_id,order_id);

