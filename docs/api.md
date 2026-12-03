# HTTP contract

The API accepts JSON. Errors have the shape `{"error":{"message":"…"}}`. Session endpoints return an opaque token. Supply it as `Authorization: Bearer <token>`. Workspace routes below start with `/api/v1/workspaces/:wid`. A foreign workspace or source returns 404. A public guest can read synthetic workspace data and request a bounded investigation.

| Method and path | Inputs and result |
|---|---|
| GET /api/health, /api/health/db | Process status and live SELECT 1. Database returns 200 or 503. |
| POST /api/v1/auth/register, /login | Email and password, 12–128 characters. Returns token and user. |
| POST /api/v1/auth/demo, /logout | Guest session or session revocation. Logout returns 204. |
| GET / POST /api/v1/workspaces | List owned workspaces or create with name, timezone, currency. |
| PATCH /settings | Name, timezone, threshold as a fraction, and min_sample. |
| GET / POST /sources | List sources or create by name. |
| POST /sources/fashionkart | Empty object. Attach the fixed FashionKart reporting source to an INR workspace before its first sync. |
| DELETE /sources/:sid | Exact confirmName required. Removes that source and dependent records. |
| POST /synthetic | Scenario name. Creates or reuses the scenario's INR source and imports its CSVs. |
| POST /sources/:sid/csv/preview, /csv/import | dataset, csv, optional mapping (canonical field → header) and statuses (source → canonical). Preview returns fields, headers, samples, row errors. Import returns accepted and duplicates. |
| GET /sources/:sid/history | Latest 50 ingestion runs with counts and errors. |
| POST / GET /sources/:sid/keys | Rotate/create key, or list key metadata. |
| DELETE /sources/:sid/keys/:keyId | Revoke active key. |
| POST /api/v1/ingest/events | Source key and events array. Returns durable accepted, duplicate and rejected counts. A rejected authenticated batch rolls back, returns counts and validation details, and records the failure in source history. |
| POST /sources/:sid/sync | Empty object. Returns accepted, duplicates, checkpoint, hasMore. |
| GET /metrics | period day/week/month, anchor date, or period custom with date-only from/to. Optional source UUID. Returns both snapshots and UTC window boundaries. |
| POST /anomalies/detect | Same selection in JSON. Detect and upsert incidents. |
| GET /anomalies | Recent incident history, optional source. |
| GET /feedback | Page of 25. Optional q, source, product, order, category, from, to. Filter instants require offsets. |
| POST /feedback/classify | Optional source UUID. Classify the next six uncached reviews. |
| GET /feedback/groups | Counts by specific issue. Optional source. |
| GET /search | Required q. Optional source, product, category, from, to. Returns bounded ranked feedback and past reports. |
| POST /investigations | anomalyId. Returns HTTP 202, ID and initial status. A second request after completion explicitly regenerates a new report. |
| GET /investigations, /investigations/:id | Paginated history (page, 25) or durable status, steps, usage and report. |

### Source event

```json
{"events":[{"version":1,"eventId":"pay-001-v1","dataset":"payments","row":{"external_id":"pay-001","occurred_at":"2026-11-27T09:30:00Z","amount_minor":100000,"currency":"INR","method":"UPI","status":"captured"}}]}
```

A new source returns `{"accepted":1,"duplicates":0,"rejected":0}`. Replay returns `{"accepted":0,"duplicates":1,"rejected":0}`. Reusing an event ID with different content returns 409. When sending a state transition, keep the external record ID, use a new event ID and a later updated_at.

### Canonical fields

All datasets require external_id and occurred_at. An optional updated_at defaults to occurred_at. The workspace and source come from the authenticated context.

| Dataset | Additional fields |
|---|---|
| products | name, category |
| orders | status (placed/completed/cancelled), amount_minor, currency |
| order_items | order_id, product_id, quantity |
| payments | status (captured/failed/pending), amount_minor, currency, method; optional order_id and failure_reason |
| refunds | status (completed/pending/failed), amount_minor, currency; optional payment_id and order_id |
| inventory_events | product_id, quantity (snapshot) |
| feedback | text, channel; optional rating 1–5, product_id, order_id, method |

A field mapping example is `{"external_id":"transaction_id","amount_minor":"paise"}`. A status mapping example is `{"paid":"captured"}`. Unknown data, missing required fields, foreign references and mixed-currency rows must be corrected before import.

