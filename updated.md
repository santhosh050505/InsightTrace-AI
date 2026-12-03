# InsightTrace AI development record

## UI enhancement · 3 December 2026

- Phase 1. Reviewed the master brief, blueprint, previous checkpoints, repository, API and existing UI. Recorded findings in `docs/UI-UX-AUDIT.md`. Started the stopped local PostgreSQL cluster and reran the baseline. Backend 27/27, frontend 4/4, production build and Edge guest smoke passed. Next task is shared design tokens and interaction components.
- Phase 2. Updated styles.css, Common.jsx, Icon.jsx and Dialog.jsx. Shared tokens, feedback, native modal and error boundary compiled. Four frontend tests passed. Next check was the workspace shell.
- Phase 3. Added React Router, a workspace-scoped shell, account menu and mobile navigation. Guest Edge walkthrough passed. Production deep-link testing subsequently exposed two competing login redirects. A single declarative redirect passed the protected saved-report reload check.
- Phase 4. Added sign-in and registration routes, password visibility, workspace cards and creation feedback. Operator Edge passed native validation, registration, two-workspace switching, incorrect password, login and logout.
- Phase 5. Improved analytics comparisons and source management, including source details, one-time key handling and confirmation of key operations. Operator Edge passed import, duplicate replay, key issue, rotate, revoke and restricted database sync. Next check was investigation and report detail.
- Phase 6. Added feedback and incident drawers, report search and bounded polling. Guest Edge passed detail opening, focus restoration and saved report reopening. Qwen3:4b classified two reviews in 20.77 s. The separate real SQL-to-report smoke completed in 39.885 s with two model calls. Search and provider-failure UI regressions are included in the final run.
- Phases 7–8. Expanded the Edge interaction suite and backend auth contracts. Adjusted scrypt cost with compatible upgrades, session cache headers, proxy trust and logout throttling. Backend lint and 28/28 tests passed, including expiry, old-hash login, two-account isolation and restricted demo writes. Next task is final responsive, failure-state and bundle verification.

## Current checkpoint · 2 December 2026

The master implementation request authorizes sequential development across the full roadmap with verification between stages. The former daily timebox is superseded. The permanent product specification remains in PROJECT.md.

**Recovery verification.** Read the specification, historical A01/A02 log, current scripts and UI, migrations, test sources, deployment configuration, module guides and Git state. The existing database and AI implementation are substantially ahead of the original A02 progress entry. The worktree contains staged foundation changes and unstaged implementation changes. The pre-existing staged PROJECT.md edit belongs to the earlier work. No commit, push or external deployment was performed.

| Scope | Status | Evidence or remaining acceptance |
|---|---|---|
| A01–02 / M01 | COMPLETED AND VERIFIED locally | PostgreSQL 19 on 127.0.0.1:55439 returned SELECT 1 as insighttrace_app against insighttrace_dev. Live API DB health returned HTTP 200. Seven versioned migrations and a completed saved report were present at recovery. Failure-path health, pool reuse/closure and remote certificate enforcement have tests. |
| A03 | COMPLETED AND VERIFIED for constrained local inference | Ollama lists qwen3:4b. Structured classification, controlled tool selection and saved synthesis passed on real hardware. The preferred qwen3.5 tag was absent. Native tool calling produced prose at the 100-token limit. |
| A04 / A05 | PARTIALLY COMPLETE / BLOCKED | Gemini adapter has mock success, validation, quota, timeout and failure tests. No backend Gemini key is configured. Project-specific model access, effective quotas and hosted inference need separate verification. Public deployment needs authorization. |
| B / M02 | COMPLETED AND VERIFIED locally | Live HTTP/DB and browser checks passed for registration, login, logout, workspace creation/selection, settings and cross-account denial. |
| C–D / M03–04 | COMPLETED AND VERIFIED locally | Seven canonical datasets, five deterministic FashionKart scenarios, mapping, validation, atomic rejection and duplicate handling. True CSV preview/commit over HTTP fed the real-model smoke run. |
| E / M07–08 | COMPLETED AND VERIFIED locally | PostgreSQL matched INR 80,000 vs INR 45,000, a 43.75% drop. Calendar/custom comparisons, sparse data, thresholds and incident deduplication have regression coverage. |
| F–H / M09–11 | COMPLETED AND VERIFIED locally | Real batched labels, cache behavior, scoped full-text retrieval and order/payment links verified. Fixed search evaluation covers UPI timeout vs “timed out”, irrelevant text and foreign workspaces. |
| I–J / M12–13 | COMPLETED AND VERIFIED locally | A real model selected tools and evidence and saved a six-finding report. Mocked failure tests retained partial steps and rejected invalid tool calls/citations. Reopen reads persisted output without generation. |
| K / M05–06 | COMPLETED AND VERIFIED locally | Secure key rotation/revocation, event/record replay, durable sender retry after lost acknowledgement, checkpointed view import, duplicate cross-connector records and source INSERT denial passed against PostgreSQL. |
| L / M14 | COMPLETED AND VERIFIED locally | Final suite passed 27 backend and 4 frontend tests, zero skips. Default development UI, isolated operator workflow, real Ollama investigation and compiled desktop/mobile UI passed browser smoke checks. |
| L / M15 | PARTIALLY COMPLETE | Read-only guest, global usage cap, Render blueprint, Pages settings, Neon setup and GitHub Actions workflow exist. Hosted CI, account quotas and the public workflow remain unverified. |
| Optional M | BLOCKED for hybrid retrieval | PostgreSQL reported zero available vector extensions, and Ollama listed no embedding model. Hosted embedding quota is unverified. Retain PostgreSQL full-text RAG. Delivery-specific scenarios require delivery data. Scheduling and a storefront remain optional. |

## Measured verification

- Workspace Node 24.23.0 LTS is installed under `.local/runtime`. The system Node is 25.2.1. Existing locked dependencies are installed. The historical system-service credential issue on 5432 does not affect the dedicated development/testing cluster on 55439.
- First single-review Ollama classification took 13,912 ms, 21 output tokens. Its native tool probe took 21,730 ms with no function call. Schema-constrained tool selection is the implemented mode.
- First successful investigation took 45,538 ms, two calls and 777 provider-reported tokens. Another local provider attempt failed during final synthesis and remained a failed job. After simplifying the provider-facing hypothesis schema while retaining server validation, the seven-dataset CSV → report smoke passed in 50,686 ms, two investigation calls and 832 tokens. Two-review classification took 26,237 ms and 196 tokens in that run. The two synthetic reviews were labeled negative/payment_timeout.
- The final live report counted one matching review out of two in the baseline and 13 out of 14 currently. All 13 current matches referenced a failed payment on the same order. Operational root cause remains unknown.
- The browser smoke verified both health indicators, the KPI comparison, inbox, incidents, source history, reopening a real persisted report, settings, sign-out and 390 px overflow in an isolated Edge profile.
- Initial dependency audits found advisories in CSV parsing and frontend tooling. Patched lockfiles installed with zero reported advisories in the final install audits. No model was downloaded. No credentials were included in output.

## Implementation inventory

| Location | Responsibility |
|---|---|
| backend/src/config, db, middleware, http.js, app.js, server.js | Environment checks, scoped DB queries, pools/transactions, errors, CORS, request size, process lifecycle |
| backend/src/modules/accounts.js, ingestion.js, metrics.js, feedback.js, investigations.js, connectors.js | Accounts, imports, dashboards, issue classification, reports, REST and fixed read-only source integration |
| backend/src/ai | Ollama/Gemini adapters, schema validation, bounded tools, usage ledger, evidence generation |
| backend/migrations/001–008 | users, sessions, workspaces, audit_events, data_sources, ingestion_runs, seven business datasets, anomalies, feedback_analysis, ai_usage, investigations, investigation_steps, ingestion_keys, received_events, full report and feedback search, incident indexes |
| backend/scripts, demo/fashionkart.js | Safe local cluster setup, checksummed migrations, deterministic source simulator/outbox, demo setup and provider smoke |
| frontend/src, frontend/scripts | React login, workspaces, dashboard, charts, feedback, source mapping, incidents, investigator, saved reports, settings, headless browser verification |
| backend/tests, frontend/src/components/Common.test.jsx | HTTP, DB, security, scenario, retrieval, provider, sender and component regression suites |
| .github/workflows/check.yml, render.yaml, frontend/public/_headers | Local-equivalent checks and hosted configuration |

**Dependencies.** Express, pg, dotenv, cors and Helmet provide the API foundation. Zod validates input/model contracts. csv-parse handles bounded uploads. React and Vite power the frontend. Recharts renders the comparison charts. Supertest and Vitest supplement the Node test runner. Node crypto provides scrypt, secure random tokens and digests.

**Security decisions.** Authenticated reads verify ownership. Canonical foreign keys include tenant and source. Plaintext session and source tokens are never stored in SQL. SQL values are parameterized and interpolated identifiers come from server allowlists. Remote DB TLS verifies certificates. The source reader can access the reporting view only. Evidence reads use a repeatable-read transaction. The model never supplies SQL or tenant scope. A daily DB counter covers classifications, investigations and failed provider attempts. The guest cannot import files, rotate keys, synchronize or change settings.

**Configuration and references.** Root .env.example lists backend variable names. Public VITE_API_BASE_URL is in frontend/.env.example. PG_BIN selects PostgreSQL tools. DEMO_SETUP_URL, INGEST_KEY and INGEST_URL belong to source administration. BROWSER_BIN and SMOKE_ORIGIN configure local smoke testing. The private local files are Git-ignored. See [setup and test commands](README.md), [HTTP endpoints and canonical fields](docs/api.md), [deployment](docs/deployment.md) and [all 15 learning guides](docs/learning/README.md).

## Sequential verification checkpoints

The existing Vite server now serves a consistent React Refresh runtime after refreshing its module graph. Headless Edge passed against http://localhost:5173 and the existing API on 3001, including mobile layout and reopening saved evidence. The isolated runner uses its own Vite cache. Added a favicon declaration to prevent a spurious 404 during browser checks.

On Node 24.23.0, `npm.cmd test --prefix backend` passed all 24 tests with zero skips; the source connector and outbox cases ran against real PostgreSQL. `npm.cmd test --prefix frontend` passed four tests, the syntax check passed, and Vite built the frontend. Next: verify the operator's forms and CSV import in a browser, exercise the async investigation endpoint, and verify the production bundle.

- B04/D06/E06/E08/I09/J02–04 browser acceptance passed. The new `--operator` smoke registered a unique account in the existing test DB, created a workspace and source, uploaded a CSV from disk, previewed/imported it twice, loaded a synthetic scenario, detected incidents, saved settings, signed out and logged back in. The normal local app's `--investigate` smoke requested an actual investigation through the UI, polled the durable job and displayed its evidence in 55,004 ms. The React and chart chunks now build without a size or empty-chunk warning. Next: verify production assets, temporal edge cases and the report full-text search index.
- E02/G01–G05/H01/K06–07 checks passed. Migration 008 indexed all saved report text in both existing databases. A query for wording found only in a recommended action returned the correct report. The DST regression preserves the actual instant during a repeated local hour, and March-to-February elapsed comparison caps at the shorter month. Correlation evidence records rated/negative complaints separately from all keyword matches. Operators can now attach the fixed database connector to an empty source and ingest its first records directly from the reporting view. Real connector tests verified canonical totals, write denial and duplicate-free CSV replay. Seven focused DB tests passed. The latest UI-triggered report recorded two calls, 964 tokens and 53.513 seconds of server execution.
- L/M14–15 verification: the compiled React site passed the real Edge desktop/mobile walkthrough against the local guest API. Auth rate limiting returned 429 with Retry-After. Rejected authenticated event batches rolled back and recorded zero accepted rows and error counts in source history. Five focused security/connector checks passed. The service entry-point lifecycle and late-arrival report snapshot tests passed. A late payment between detection and investigation now changes the report chart and cited evidence together. Next: repeat the full suite and browser checks on the final build.

## Final local acceptance and next external check

- Node 24.23.0, PostgreSQL 19 on 55439 and the installed Ollama qwen3:4b were retained. Eight migrations are applied. The development database contains two completed real reports. Re-running the demo bootstrap reused its existing synthetic source and returned two incidents.
- Final commands: `npm.cmd run lint --prefix backend` passed; `npm.cmd test --prefix backend` passed **27/27** in 16.98 seconds, with zero skips; `npm.cmd test --prefix frontend` passed **4/4**; `npm.cmd run build --prefix frontend` built 650 modules without warnings. The compiled bundle passed `npm.cmd run test:browser --prefix frontend -- --production`. Git whitespace verification passed, the blueprint hash matched recovery, and local credentials remain ignored.
- Reproducible startup, database and AI configuration are in [README.md](README.md). The [learning index](docs/learning/README.md) contains one guide per module. The current local demo is available through the existing Vite server at http://localhost:5173.
- **Next unfinished task: A04/L05.** On an eligible free-tier project, verify model access, the project's actual quota, structured tool selection and real Gemini synthesis. The application has no configured Gemini credential. Hosted CI and A05/L03 public deployment are separate external checks requiring authorization. The local build and browser tests do not establish public service availability.
