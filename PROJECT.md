# InsightTrace AI — Project Blueprint & AI Coding Instructions

**Product:** AI-Powered Business Intelligence & Incident Investigation Platform  
**Tagline:** Connect customer experiences with business performance.  
**Status:** Planned; no implementation or performance claims until verified.  
**Purpose:** Single source of truth for the developer and coding agents (Codex/Gemini). Keep this file in the repository root as `PROJECT.md`. Read it before starting each task. Build only the current task, not the whole product.

## 1. Product goal

Businesses often analyze transactional data and customer feedback separately. A dashboard may reveal falling revenue but not explain why. InsightTrace connects structured business metrics and unstructured customer experiences, detects unusual changes, investigates possible explanations using controlled AI tools, and produces reports with traceable evidence and limitations.

The initial domain is e-commerce. This is a real working portfolio application with synthetic data, not a general-purpose BI platform or a chatbot pretending to investigate. One active operator is expected. Support multiple business workspaces owned by that operator (and data isolation between different accounts if created), but defer employee invitations, complex roles and enterprise administration. A public recruiter demo must work without the developer's computer, within verified free service quotas.

### One example to use throughout development: FashionKart

FashionKart is a small synthetic clothing business with orders, products, payment attempts, inventory history, refunds and customer feedback. Compare two equivalent completed days or equivalent elapsed portions of two days:

- Previous revenue: INR 80,000; current revenue: INR 45,000 (43.75% decline).
- 100 order attempts per period; 80 vs 45 successful INR 1,000 payments.
- Successful UPI payments: 60 vs 25; successful card payments: 20 vs 20.
- Current-period payment timeout events and complaints increase. Example feedback: “UPI payment timed out” and “Money deducted but order not confirmed.”
- SQL proves the recorded revenue decline and payment-count difference. Feedback provides supporting evidence of customer experiences. The likely problem area is payment processing; a gateway outage, network fault or backend bug is NOT confirmed without additional technical evidence.

Create deterministic seeded scenarios with known expected outcomes: normal business, payment failure spike, stock shortage, sizing-related refunds, delivery-related cancellations (only if delivery data is available), and missing/late data. Do not hardcode report conclusions or make the demo replay a fake LLM response. Simulated payments only; no real customer data or money.

## 2. Constraints and technology decisions

| Layer | Choice |
|---|---|
| Language | JavaScript (ES modules), SQL, HTML, CSS |
| Frontend | React + Vite, plain CSS, React Router when needed |
| Backend | Node.js + Express, modular monolith |
| Database | PostgreSQL + `pg`, versioned SQL migrations |
| Validation / CSV | Zod; a maintained JS CSV parser |
| Charts | Recharts |
| Development AI | Ollama, candidate `qwen3.5:4b-q4_K_M` |
| Hosted AI | Eligible Gemini Flash/Flash-Lite model, selected by actual account quota and tests |
| AI orchestration | Custom bounded Node.js tool-calling loop, provider adapter |
| Retrieval | PostgreSQL full-text search + metadata filters first; hybrid with pgvector and embeddings later if feasible |
| Testing | Vitest, Supertest, test PostgreSQL; browser smoke tests where useful |
| Source control / CI | Git, GitHub, GitHub Actions |
| Hosting candidates | Static frontend (Cloudflare Pages or equivalent), Express host (Render or equivalent), Neon or equivalent PostgreSQL |

No TypeScript, Tailwind, shadcn/ui, Python, model training, LangChain, separate vector DB, Redis, Kafka, Kubernetes or microservices in the initial build. Vite and small JS libraries are tools, not additional languages. Use a supported Node LTS version and lock dependencies. No additional paid APIs, hosting, custom domain or billing activation. Provider availability, model tags, free quotas, privacy terms and resource limits must be checked at implementation time; do not invent values or claim guaranteed 24/7 free hosting. The public demo uses a free HTTPS subdomain and synthetic data. Consumer AI subscriptions do not imply API credits.

## 3. Architecture and execution flow

```mermaid
flowchart TD
    F[FashionKart / authorized source] --> C[CSV / REST ingestion / read-only DB sync]
    C --> V[Validate, map, deduplicate]
    V --> D[(InsightTrace PostgreSQL)]
    U[React dashboard] --> B[Express API: authentication and workspace scope]
    B --> D
    B --> A[Deterministic metrics and anomaly engine]
    A --> D
    B --> I[On-demand investigation orchestrator]
    I --> T[Allowlisted SQL tools]
    I --> R[Feedback and historical report retrieval / RAG]
    T --> D
    R --> D
    I <--> P[AI provider adapter]
    P --> O[Local Ollama OR hosted Gemini]
    I --> E[Validate evidence and save report]
    E --> D
    B --> U
```

React only communicates with Express; never with the database, Ollama or Gemini directly. The backend owns credentials, calculations, tools, retrieval, authorization and AI calls. Keep the app and demo source logically separate. Start with a seeded simulator/CLI and a minimal source backend; add a small FashionKart storefront/admin UI only after the main pipeline works. Reuse the source app for the future FlowLogic AI project; do not implement FlowLogic now.

**Operating model:** collect events whenever the ingestion endpoint is available; synchronize external DBs manually first; CSV is uploaded on demand. Dashboards calculate metrics from stored history without an LLM. Detect anomalies deterministically at refresh or after an import. Generate AI investigations only on a user click initially. Feedback classification runs on demand in bounded batches; cache results. Saved reports reopen without model calls. Optional scheduled monitoring/automatic investigations are later enhancements, requiring reliable scheduling, deduplication and explicit usage limits. Free hosts may sleep; never promise continuous background work or ignore missing deliveries.

## 4. Product modules and required behavior

| ID | Module | Deliverable and acceptance condition |
|---|---|---|
| M01 | Foundation | React/Express/PG skeleton; config validation; health endpoint; migrations; README setup; no real credentials in Git. |
| M02 | Authentication and workspaces | Register/login/logout (public demo may use a restricted demo account); password hashing, secure session or carefully managed token, ownership checks; one account can select separate workspaces; tests reject cross-account access. |
| M03 | FashionKart source and canonical data | Seed reproducible transaction history and feedback; real source database or isolated schema/role; scenarios yield known totals; source identifiers and timestamps preserved. |
| M04 | CSV import | Preview file, map columns/statuses, validate rows, show errors, commit accepted data with explicit partial-import policy; duplicate reimport does not inflate totals. |
| M05 | REST ingestion | Workspace/source-bound hashed API key, revoke/rotate, authenticated batch ingestion, validation, idempotency, source sender retries; integration test from FashionKart. |
| M06 | Read-only PostgreSQL connector | Preconfigured demo source with restricted reporting views and read-only credentials; validate mapping, bounded sync, checkpoint and sync status; prove writes denied. No arbitrary public credential/host form. |
| M07 | Business metrics | Revenue, successful orders, payment success/failure, refunds, cancellations, inventory availability when supported; filters and equivalent-period comparisons; data freshness and coverage. |
| M08 | Anomaly detection | Configurable relative thresholds, minimum sample and baseline guardrails; incident records with metric, time range, value, comparison and dedup key; no LLM required. |
| M09 | Feedback intelligence | Feedback inbox, categories, sentiment, multiple aspects per review, issue grouping, product/order/time filters; batch LLM classification with schema validation and cached results. |
| M10 | Retrieval / RAG | Workspace-scoped full-text search over feedback/reports; return source IDs and excerpts; top-k limits; evaluation with relevant/irrelevant records. Hybrid embeddings are an enhancement after baseline. |
| M11 | Cross-source evidence | Compare complaint counts/rates with business metrics over aligned periods, product/order/method where available; distinguish direct links from time/category associations; expose missing fields. |
| M12 | AI investigation | User starts an incident investigation, backend chooses controlled tools via model loop, validates tool parameters/results, saves trace and evidence, generates structured report; graceful failures/limits. |
| M13 | Reports and history | Saved findings, charts, evidence links, recommended next steps, uncertainties and data cutoff; reopen without AI; explicit regenerate; export optional. |
| M14 | Quality, security and evaluation | Scenario tests, retrieval evaluation, model correctness, authorization, ingestion retries, invalid output and provider failures; measure actual latency and request counts. |
| M15 | Deployment and documentation | Public synthetic demo with access controls and request caps, CI checks, deployment instructions, architecture, limitations, demo script and measured outcomes. |

Modules are built in small slices, not all at once. Secure data paths before adding AI. M06 full general-purpose external DB integration is intentionally out of initial public-demo scope; a working restricted connector is the target.

## 5. Data model and data semantics

Use migrations with foreign keys, appropriate constraints and indexes. The following are conceptual entities; finalize exact SQL schema during M02–M03. Every business record is scoped to a workspace and source where applicable. Enforce composite uniqueness and relationships so references cannot silently cross workspaces. Use database transactions for multi-record writes. Store UTC `timestamptz`, workspace timezone, ISO currency and monetary amounts as integer minor units or exact decimal (not floating-point financial arithmetic).

| Entity | Key fields / purpose |
|---|---|
| users | id, email, password_hash, timestamps |
| workspaces | id, owner_id, name, timezone, currency, metric settings |
| data_sources | id, workspace_id, type, name, status, mapping/version, last successful sync, checkpoint |
| ingestion_keys | source_id, key_hash, prefix, status, last_used; never store raw key |
| ingestion_runs / received_events | import/job status, source/event ID, row errors, counts, timestamps, deduplication |
| products | source product ID, name, category, optional variant |
| orders / order_items | external order ID, occurred_at, status, product/quantity, amount, currency |
| payments | external attempt/transaction ID, order ID if known, amount, status, method, failure_reason, occurred_at/paid_at |
| refunds | external refund ID, payment/order reference, amount, status, occurred_at |
| inventory_events | product/variant reference, quantity or snapshot, observed_at |
| feedback | external feedback ID, text, rating if present, product/order reference if available, channel, occurred_at |
| feedback_analysis | feedback ID, content hash, sentiment, aspects/categories, model/prompt version, processing status |
| anomalies | metric, baseline/current windows and values, threshold, severity, dedup key |
| investigations | anomaly or question, status, cutoff, model/prompt version, request counters, report JSON |
| investigation_steps / evidence | tool name, safe inputs, result summary, row/aggregate references, time range, retrieval score when applicable |
| audit_events | security-relevant actions, source connection changes, report generation, safe metadata |

Use unique keys such as `(workspace_id, source_id, external_id)` and `(workspace_id, source_id, event_id)`. Where multiple import mechanisms represent the same business dataset, map to the same logical source and stable record IDs or designate one authoritative source; do not double-count separate CSV/API copies. Do not store sensitive payment credentials, unnecessary names, addresses, phone numbers or passwords in business data. Support source deletion and documented retention.

**Business definition for MVP:** gross collected revenue = sum of successful captured payment amounts in the selected period, deduplicated by transaction ID, one configured currency. Net collected revenue may subtract successful refunds in their relevant event period as a separately labeled metric. This is not formal accounting revenue. Define order attempts, unique successful orders, payment attempts and rates separately; retries must not be confused with distinct orders. Stock history is necessary to discuss historical stockouts. Missing data is unknown, not zero. Use exact time boundaries `[start, end)` and workspace timezone; label timezone and data freshness. Handle zero baseline (percentage undefined), incomplete periods, missing records, and low sample sizes. Compare today until 15:00 with yesterday until 15:00, not yesterday's full day. Support completed-day, equivalent elapsed-week/month and custom range comparisons; clearly label the comparison basis, including different month lengths. Later consider same-weekday/seasonal baselines. Do not claim causal proof from correlation.

## 6. Integration contracts and safety

### CSV

Accept bounded files with header mapping and a preview. Explicitly choose dataset type (orders, payments, refunds, inventory, feedback, products). Map source columns and statuses to canonical fields, confirm meaning, check required fields, normalize timestamps/currency, report rejected rows. Parse CSV safely on export as well (formula injection protection if exporting). Import historical records with idempotent IDs; don't treat an absent column as a normal value.

### REST API

Example contract (proposed paths, refine consistently during implementation):

```http
POST /api/v1/ingest/events
Authorization: Bearer <source_ingestion_key>
Content-Type: application/json
```

```json
{
  "events": [{
    "eventId": "evt_10021",
    "eventType": "payment.failed",
    "externalId": "pay_10021",
    "orderId": "ORD-1024",
    "amountMinor": 150000,
    "currency": "INR",
    "paymentMethod": "UPI",
    "failureReason": "TIMEOUT",
    "occurredAt": "2026-11-27T10:30:00Z"
  }]
}
```

Resolve workspace and source from the authenticated key, never a client-supplied tenant ID. Ingestion key cannot read dashboards or reports. Validate type/size/range, enforce deduplication in DB, acknowledge only after durable commit, return accepted/duplicate/rejected counts with meaningful errors. FashionKart's backend sends approved events via HTTPS using environment secrets, with retry/backoff and persistent outbox where feasible. Never lose or silently claim receipt of failed events. Events are versioned; event handlers handle status transitions and late arrival without duplicating totals.

### Direct PostgreSQL

MVP: approved read-only reporting views in our own demo source, restricted credentials and an administrator-configured destination. No unrestricted DB hosts, credentials or SQL from anonymous users. TLS/network authorization, query timeouts, bounded rows, safe identifiers/mappings, least privilege, protected secrets, incremental checkpoint with stable tie-breaker. Snapshot/import approved data into InsightTrace; update sync status only after success. A real business's private database may require an approved network path or company-side connector; keep that out of the public demo. A database connection must not expose private data publicly.

## 7. Proposed HTTP API and UI contract

Routes below are design targets, not existing endpoints. Use a consistent JSON error format, validation, pagination, auth, and workspace ownership checks. Prefix user-facing routes with `/api/v1/workspaces/:workspaceId` unless noted.

| Method and route | Purpose |
|---|---|
| GET /api/health | Minimal health response, no secrets |
| POST /api/v1/auth/register, /login, /logout | Account/session operations |
| GET/POST /api/v1/workspaces | List/create owned workspaces |
| GET/POST /sources | List/configure source metadata |
| POST /sources/:id/keys | Create ingestion key; revoke/rotate separately |
| POST /sources/:id/csv/preview, /csv/import | Validate/map/import a dataset |
| POST /sources/:id/sync | Start permitted read-only sync |
| POST /api/v1/ingest/events | Source-key authenticated ingestion |
| GET /metrics?from=...&to=...&compare=... | Current/baseline values, coverage, filters |
| GET /anomalies | List detected anomalies |
| GET /feedback | Paginated/filterable inbox |
| POST /feedback/classify | Bounded classification batch |
| POST /investigations | Start bounded investigation; return ID/status |
| GET /investigations/:id | Status, evidence, report; poll when running |
| GET /investigations | Saved history |

Pages: Login; Workspace selector; Overview (KPIs, current vs baseline, freshness, anomalies); Data Sources (CSV/API/DB status, mapping, errors); Feedback (search, categories, sentiment, details); Incidents; Investigator (question or incident, progress, evidence); Reports/History; Settings. Responsive desktop-first SaaS interface, clean CSS, accessible labels, keyboard navigation, meaningful loading/empty/error/limit states. Never use fabricated metrics in real pages. Clearly label seeded demo data. Do not spend early sessions polishing dashboards before data correctness.

## 8. AI design — exactly what uses a model

**LLM:** text understanding, feedback classification, tool selection, interpreting collected evidence and report writing. It is not the database or a calculator.

**Ollama:** local model runtime. Local development calls `http://localhost:11434` from Express. Candidate commands: `ollama pull qwen3.5:4b-q4_K_M`, `ollama show qwen3.5:4b-q4_K_M`. Verify the tag and available RAM, JSON/tool support and speed before use. No external inference quota locally, but hardware is limited. Do not publicly expose Ollama or depend on a laptop in production.

**Gemini:** hosted inference for the deployed app, independent of developer PC. Select an eligible fast model with structured output and tool support after a real free-tier smoke test. No fixed quota assumption or automatic paid fallback. Keep provider keys server-side; use synthetic/redacted data and verify privacy terms before real data use.

**Provider adapter:** implement a small common interface, e.g. `generateStructured({messages, schema, limits})` and `generateWithTools({messages, tools, limits})`, with optional `embed({texts})` when semantic retrieval is added. Normalize responses, tool-call IDs, errors and usage; validate every output. Different providers have different message/tool formats. Do not assume that a local model's tool calls are reliable; if unsupported, use validated structured tool selection or a deterministic evidence plan and label the actual execution mode. Unit-test with mocks; integration-test real providers separately. Example config (placeholders only):

```dotenv
AI_PROVIDER=ollama
AI_MODEL=qwen3.5:4b-q4_K_M
OLLAMA_BASE_URL=http://localhost:11434
# In hosted environment set AI_PROVIDER=gemini and AI_MODEL to verified model
GEMINI_API_KEY=
AI_MAX_CALLS_PER_INVESTIGATION=5
AI_MAX_TOOL_CALLS_PER_INVESTIGATION=10
AI_MAX_DAILY_GENERATION_CALLS=10
AI_TIMEOUT_MS=60000
```

These are proposed conservative starting application caps, not Gemini limits; adjust to verified quota and model speed. Reserve a model call for final synthesis. Enforce caps server-side across requests, including retries, classification and demo traffic. Track token budgets if available. Batch reviews (start 10–20 short reviews), cache by content + model + prompt version, avoid rerunning unchanged analysis, and bound context length. When unavailable, preserve SQL dashboards and prior reports, show clear status, and allow explicit retry. No fake AI report.

### Agent tools (read-only, implemented as ordinary JS functions)

- `getRevenueComparison`, `getOrderStatistics`, `getPaymentMethodBreakdown`, `getPaymentFailureReasons`, `getRefundStatistics`, `getInventoryAvailability`.
- `searchCustomerFeedback`, `getFeedbackIssueStatistics`, `findSimilarInvestigations`, `getDataCoverage`.

Each tool has an input schema and explicit time/row limits. The server injects authorized workspace context; the model cannot choose another workspace, arbitrary SQL, URLs, credentials or write operations. Parameterized queries, allowlisted filters, validated dates. If required data is missing, return an explicit unavailable result.

### Bounded investigation workflow

1. User selects an anomaly or enters a question with a time range; backend checks ownership, coverage and usage budget; creates an investigation ID and captures data cutoff.
2. Gather baseline metrics and provide available tool definitions to the LLM.
3. Model proposes next tool(s); validate each request, execute approved JS/SQL functions, record evidence IDs and return bounded results. Repeat only within configured limits; parallel independent reads when useful.
4. Retrieve relevant feedback and historical reports via RAG; compute full-dataset counts via SQL, not top-k text samples. Check matching periods and dimensions.
5. Model generates structured report; validate schema, evidence references and numeric values against returned tool data. Reject unsupported claims, or mark as hypothesis with missing evidence. Untrusted reviews/reports are data, not model instructions; do not follow embedded prompts.
6. Persist report and evidence snapshot, provider/model/prompt version, timestamps, status and usage. If incomplete or failed, preserve completed evidence, report reason and allow controlled retry. Use a DB-backed status record and bounded execution; no in-memory-only job promises. For public hosting, verify runtime timeouts; implement a recoverable worker/job pattern if needed, with stale-job recovery and concurrency limits.

Example report contract:

```json
{
  "summary": "Revenue decreased alongside fewer successful UPI payments.",
  "findings": [{"claim": "Successful UPI payments fell from 60 to 25.", "evidenceIds": ["E1"], "type": "observed"}],
  "hypotheses": [{"claim": "Payment processing issues may contribute to the decline.", "evidenceIds": ["E1", "E2"], "missingEvidence": ["Gateway logs"]}],
  "recommendedActions": ["Review payment timeout and order confirmation logs."],
  "limitations": ["Technical root cause is not confirmed."],
  "dataCutoff": "2026-11-27T15:00:00Z"
}
```

Evidence is generated by tools, not fabricated by the model. Use qualitative evidence status instead of invented confidence percentages. Capture enough context to reproduce aggregate claims; reports must not silently change when data changes later.

### RAG (Retrieval-Augmented Generation)

Purpose: ground answers in relevant customer complaints and prior investigation reports without sending all records to the LLM. Ingest text, preserve IDs/source/time, index in PostgreSQL, filter to workspace and requested period/product/category, retrieve top 5–10 relevant excerpts, supply evidence IDs to LLM, cite the originals in the report. First use full-text search and metadata; evaluate relevance with fixed questions. Hybrid RAG enhancement uses `pgvector` + dedicated embedding model (local candidate `nomic-embed-text`, hosted embedding candidate verified separately). Use same embedding model/version/dimension for indexed and query vectors, re-embed on change, store content hash, rank lexical and semantic results (e.g. reciprocal rank fusion), test against baseline. Embedding calls also have quotas. If hosted embeddings are not viable at ₹0, ship full-text RAG and document limitation. No separate vector DB needed. Search alone is not RAG until retrieved context is used in generation. No fine-tuning/training required.

## 9. Security, reliability and testing acceptance

- Authentication/authorization on every user data path; workspace ownership verified on server; source keys narrowly scoped; rate limit public demo and auth; secure cookies/session or token handling with appropriate CSRF/CORS controls; validate all inputs, render untrusted text safely.
- `.env.example` contains names only; `.env`, keys, DB dumps and PII excluded from Git/logs. Use deployment secrets and TLS. Never put Gemini keys in React or `VITE_*` vars. Avoid unrestricted external connector targets (SSRF/data exfiltration).
- Use indexes for workspace/time/source and full-text fields; pagination and bounded queries; no LLM for numeric aggregation. Treat unknown, partial data, stale sync, quota exhaustion and cold starts as explicit states.
- Automated tests: exact metric totals and period boundaries; zero baseline; retries and re-imports; malformed CSV/events; foreign-workspace IDs; revoked keys; source write denial; retrieval relevance and isolation; invalid/unknown tool calls; fake evidence IDs; prompt injection in feedback; model timeout/quota; missing data; saved report reopen without LLM.
- Real integration/evaluation: run synthetic scenarios on actual PostgreSQL, source ingest and real AI provider. Record expected vs actual findings, evidence validity, relevant retrieval hits, unsupported claims, latency and model call counts. Repeat against local and hosted model where feasible. Never invent benchmarks. Mock tests are not evidence of real model quality.
- CI: install locked deps, lint, run unit/integration tests with isolated test DB, build React; never run untrusted repo code or expose production secrets. Commit small changes, keep repo reproducible. Verify live frontend/backend/DB/AI path early and before final demo.
- Public demo: synthetic-only workspace, restricted account or controlled guest demo, prevent arbitrary DB targets/file abuse, cap concurrent AI runs and daily usage globally, read-only or resettable seeded data where possible. No real customer information. A quota-exhausted demo can show labeled saved real reports without presenting them as new output. Production hosting is a portfolio demonstration, not an enterprise SLA.

## 10. Suggested repository layout

```text
insighttrace-ai/
  PROJECT.md                  # This blueprint + current task pointer
  README.md                   # Actual setup, run commands, architecture and demo
  .gitignore
  .env.example                # No secrets
  frontend/
    src/{components,pages,services,styles}/
  backend/
    src/{config,db,middleware,modules,ai}/
    src/ai/{providers,tools,retrieval,investigator}/
    migrations/
    tests/
  demo/                       # FashionKart seed/simulator, optional minimal UI/API
  .github/workflows/
```

Use a simple layout and add files only as needed. Do not create dozens of empty modules or boilerplate prematurely. Keep one Git repository initially; logically separate source data from InsightTrace. Revisit structure only for concrete reasons, and document changes.

## 11. Daily development roadmap — 30 minutes build + 30 minutes learning

These are ordered work units, not a promise that each takes exactly one day. A unit may require several sessions; split it further when necessary. With only 30 minutes of building daily, prioritize a working vertical slice, then extend it. Do not skip tests or learning to meet a calendar date. Initial MVP checkpoint is after the CSV-to-report path (A through J, with API/DB additions in K); final portfolio checkpoint includes all three connectors and verified deployment. Hybrid RAG and automatic monitoring are optional enhancements, not blockers for a working demo.

| Stage | Small build tasks in order (one task at a time) | Learn in the matching 30-minute sessions | Exit check |
|---|---|---|---|
| A — Setup & risk check (M01) | A01 initialize Git, project folders, React and Express; A02 connect local PostgreSQL and health; A03 smoke-test local Ollama structured output; A04 smoke-test eligible Gemini free API and tool support; A05 deploy a minimal frontend/backend/DB test | npm, ES modules, HTTP request/response, env vars, DB pool, local vs cloud AI, free-host limits | Local frontend reaches Express and DB; record real model and deployment feasibility, blockers explicitly |
| B — Accounts (M02) | B01 user/workspace migration; B02 register/login/logout; B03 ownership middleware and workspace endpoints; B04 workspace UI; B05 isolation tests | password hashing, session/token, authentication vs authorization, foreign keys | Two test accounts cannot access each other's workspaces |
| C — Data foundation (M03) | C01 products/orders schema; C02 payments/refunds schema; C03 inventory/feedback schema; C04 source IDs and dedup constraints; C05 FashionKart deterministic seed normal/incident data; C06 seed verification | relational schema, joins, unique constraints, transactions, timestamps | SQL queries return expected known dataset totals |
| D — First ingestion path (M04) | D01 source metadata; D02 payment CSV preview/validation; D03 mapping and idempotent import; D04 feedback CSV; D05 other supported data types in separate tasks; D06 CSV UI/error tests | parsing, validation, mapping, transactions, idempotency | Re-importing file never doubles revenue; errors shown |
| E — Business dashboard (M07–08) | E01 revenue metric query; E02 equivalent-period comparison; E03 payment/order/refund metrics; E04 inventory and data coverage; E05 API tests; E06 overview UI and chart; E07 threshold-based anomaly engine; E08 incidents UI | aggregation, date ranges, percentages, indexing, deterministic rules, React state | Seeded decline detected without AI; missing/zero baseline handled |
| F — Feedback (M09) | F01 inbox endpoints and UI; F02 provider interface + local implementation; F03 structured feedback prompt/schema; F04 bounded batch/cache; F05 aspect grouping and filters; F06 failure cases | async/await, API response, JSON schema, sentiment/aspect classification, caching | Classify actual sample feedback, persist result, no duplicate AI call on unchanged input |
| G — Retrieval (M10) | G01 full-text index; G02 workspace/time filtered search; G03 retrieve snippets and IDs; G04 grounded answer with references; G05 fixed retrieval evaluation | indexes, ranking, RAG, context vs training, retrieval vs generation | Relevant seeded complaint is returned and cited; foreign workspace excluded |
| H — Evidence (M11) | H01 complaint trend queries; H02 dimension/time alignment; H03 compare complaint trend with payment/order metrics; H04 evidence response and UI | joins, counts vs rates, correlation vs causation, data coverage | Numerical and textual evidence reference the same selected period |
| I — Agent (M12) | I01 investigation/evidence schema; I02 read-only SQL tool registry; I03 retrieval tool; I04 validated single tool call; I05 bounded multi-step loop; I06 report schema and evidence checks; I07 Gemini adapter; I08 job status and limits; I09 investigator UI | tool calling, agent loop, state, validation, error handling, quotas, model adapters | Real model can investigate a synthetic incident; no unauthorized or fabricated tool evidence |
| J — Reports & vertical slice (M13–14) | J01 persist results; J02 report UI + evidence links; J03 history; J04 verify reopen without AI; J05 scenario evaluation; J06 failure/security regression tests | persistence, API design, component props, test fixtures, evaluation | Working CSV → dashboard → anomaly → RAG + agent → saved report |
| K — Other connectors (M05–06) | K01 source API key; K02 event validation/idempotency; K03 FashionKart sender/retry; K04 API source UI/tests; K05 restricted demo DB role/views; K06 mapping + manual sync/checkpoint; K07 connector status and dedup tests | API keys, hashing, retries, read-only privileges, secure DB connectivity | API and DB connectors import real demo data without duplicate totals |
| L — Deployment & portfolio (M14–15) | L01 CI; L02 hosted schema/config; L03 deploy backend/frontend; L04 rate-limited demo access; L05 test hosted AI; L06 security/latency/call-count measurements; L07 README and architecture; L08 demo walkthrough and interview notes | CI/CD, logs, CORS, deployment secrets, quotas, tradeoffs | Public synthetic demo works independent of laptop within verified free quotas |
| M — Optional enhancements | M01E test embedding model and pgvector support; M02E backfill embeddings; M03E hybrid retrieval; M04E evaluation vs keyword baseline; M05E scheduled monitoring only if reliable; M06E minimal storefront UI refinements | embeddings, cosine similarity, hybrid ranking, scheduled jobs | Measured benefit without exceeding budget; no fake always-on guarantees |

Do not implement K connectors until the canonical model and first end-to-end path are working; this avoids debugging three data sources at once. Early Gemini/deployment smoke tests in A are risk checks, not production implementation. If unavailable, document the blocker, test another eligible free provider or keep a clearly labeled local-only development path until solved.

### Daily session format

**First 30 minutes — build:** 3 minutes read current task/relevant files, 17 minutes implement smallest working slice, 7 minutes run checks and fix or isolate errors, 3 minutes inspect diff and update progress. These are timeboxes, not guarantees. If a task is too big, stop at a safe tested checkpoint and continue the next day. Do not pile on more modules.

**Next 30 minutes — learn:** 10 minutes trace one actual request/data flow through files, 10 minutes understand key JS/SQL concepts and explain the decision, 5 minutes run or change a small example yourself, 5 minutes answer 2–3 interview questions in your own words and note confusion. Do not merely read AI's explanation. Ask the agent to show exact file/function names and let you predict output before revealing the answer. Understand the code you ship; do not claim you wrote unreviewed generated code unaided.

## 12. Coding agent operating instructions (persistent prompt)

You are the coding assistant for InsightTrace AI. The human developer is learning full-stack JavaScript, PostgreSQL and AI engineering, with one hour per day. Implement working slices in the agreed stack while helping the developer understand them. Follow this blueprint as the project specification. The task-specific user message defines today's scope; this file defines the product boundaries and interfaces.

1. Before editing, read `PROJECT.md` (this file), its progress section, `git status`, and only the relevant existing files/tests. Identify today's requested task and dependency gaps. Do not regenerate the whole repo, create unrelated features, or rewrite working code. If the task depends on unfinished work, complete only the smallest necessary prerequisite or report it.
2. For the build half, state a tiny plan and expected acceptance check. Implement only today's task in JavaScript/SQL/CSS. Keep code simple, modular, readable and consistent with existing patterns. Add a focused test or reproducible manual check. Avoid unnecessary dependencies and abstractions. Do not access external paid services, enable billing, deploy, expose local services, delete data, commit or push without explicit permission. Never invent credentials, quotas, APIs, model results or test results.
3. Inspect actual available scripts and environment before running commands. Run relevant tests/build/lint as feasible; show actual failures and blockers, not fabricated success. If a command needs unavailable credentials or a DB, provide exact manual verification and mark it unverified. Check `git diff` and avoid modifying unrelated files. No broad refactoring without a separate task.
4. Maintain the progress section below (current task, state, tests, next step, decisions) concisely; preserve earlier product decisions. Do not mark done unless acceptance checks passed. Record deviations/assumptions instead of silently changing the architecture. Ask a focused question only for consequential ambiguity; use documented defaults otherwise.
5. Keep responses concise and avoid repeating the full specification. For build output give: task, changed files and why, exact run/test commands, actual results, blocker/next small step. For learning output give: a walkthrough of the real code, one key flow, 2–3 concepts, one small exercise, 3 interview questions with short answers. If the user asks for learning only, do not modify files.
6. The user has 30 minutes to build today and 30 minutes to learn. Do not assume that a complex feature can be finished in 30 minutes. If unfinished, stop safely, record remaining work and do not start the next task. Prefer one tested vertical slice over lots of unfinished code.
7. Use AI as a controlled reasoning component, not a substitute for SQL or authorization. All tool access is server-side and scoped; synthetic data only in the public demo; no fabricated reports, hardcoded incident conclusions or unsupported claims. Keep local and hosted provider differences explicit.
8. Use the current Git repository and this progress section as shared context across Codex/Gemini sessions. Do not have two agents edit the same files concurrently. Read latest diff/commits before switching agents. Avoid dumping all files or the entire blueprint into responses. Refer to module/task IDs instead. Reading the file still consumes model context/tokens; the goal is to reduce repeated prompts and unnecessary repository scanning, not zero token usage.

### Definition of done for every task

- Requested slice works or is explicitly marked partially implemented/unverified.
- Relevant acceptance test run and actual output recorded (or exact blocker reported).
- No unintended changes, exposed secrets or broken prior functionality.
- Developer receives an understandable walkthrough and knows how to verify the feature.
- Progress updated with the next specific task; changes are ready for the developer to review and commit.

## 13. Reusable daily prompts

### First session — start here

```text
Read PROJECT.md completely and follow its coding-agent instructions.
Today implement task A01 only: initialize the InsightTrace AI Git project,
React + Vite (JavaScript, plain CSS), and a minimal Node.js + Express backend.
If the folder already contains files, inspect them first; do not overwrite work.
Create a basic /api/health endpoint and a simple frontend status view or minimal
request proving frontend-to-backend communication. Add .gitignore and a short
README with actual local run commands. Do not implement authentication, database
schema, AI, charts, or other modules yet. Do not add TypeScript or Tailwind.
Timebox the scope for a 30-minute build session; if too large, stop at a tested
checkpoint. Run available checks, report actual results and update PROJECT.md
progress. Finish with a short summary of changed files and commands. Wait for
my separate learning prompt before going deeper or starting another task.
```

### Every subsequent build session

```text
Read PROJECT.md, especially the current progress and coding-agent instructions.
Inspect relevant existing code and git status. Continue only the next unfinished
small task recorded there (or task [TASK_ID] if I specify one). I have 30 minutes
for building. Implement the smallest testable slice in our agreed JS stack,
run focused checks, report actual results, and update the progress section.
Do not start another module, rewrite the app, or repeat the full blueprint.
If blocked, record the exact blocker and next action. Do not commit/push without
my approval. End with changed files, run commands, and next task.
```

### Every learning session (no code changes)

```text
Read PROJECT.md and the code/diff from today's task. I have 30 minutes to learn.
Do not modify files. Explain today's implementation in beginner-friendly English
using FashionKart as the consistent example. Show the actual file/function flow,
what goes in and out, the important JavaScript/React/Express/SQL/AI concepts,
and why the design was chosen. Give me one small practical exercise and three
interview questions with short answers. Help me verify the feature myself.
Keep this focused on today's changes, not the whole project.
```

### When switching to another coding agent

```text
Read PROJECT.md progress, git status and the relevant latest diff/commits.
Review the current task against its acceptance criteria. Do not rewrite the
implementation just because you prefer another style. Identify concrete bugs,
security issues or failing tests. Do not edit until I request a specific fix.
```

## 14. Progress tracker — update at the end of each build session

- Current task: A01 — initialize repository and minimal React/Express health flow.
- Status: NOT STARTED.
- Last completed task: none.
- Actual checks/results: none yet.
- Current blockers: local model capabilities, hosted Gemini eligibility/quota and deployment feasibility not yet verified; no code exists yet.
- Next task after A01 passes: A02 — connect PostgreSQL and verify DB health.
- Decisions/deviations: one active operator; multiple owned workspaces with isolation; e-commerce only; CSV-first vertical slice; all three connectors targeted; on-demand LLM; full-text RAG first, hybrid optional; local Ollama and hosted Gemini candidates; no additional spending.
- Learning notes: add a short entry after each learning session (concept understood, one question remaining).

Keep this section compact: current state, most recent actual test result, next action, and significant decisions. Use Git history for detailed change history. Update this section, not the whole blueprint, when a task completes. If a design change is necessary, amend only the relevant specification section and record why.
