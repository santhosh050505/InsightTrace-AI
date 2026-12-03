# InsightTrace AI

InsightTrace connects changes in business performance to customer experiences. React displays the results, Express enforces workspace ownership, PostgreSQL computes the metrics, and a bounded investigator uses Ollama or Gemini to select tools and synthesize cited findings. The included FashionKart records are synthetic.

## Run on this Windows workspace

The local development cluster and a read-only FashionKart workspace have been provisioned. Use Node 24 LTS. This machine also has Node 25 on its system path. Put the workspace-local Node 24 binary first in **each PowerShell terminal**.

```powershell
$env:Path = (Resolve-Path .local/runtime/node_modules/node/bin).Path + ';' + $env:Path
node --version
npm.cmd run db:local --prefix backend
npm.cmd run migrate --prefix backend
npm.cmd run dev --prefix backend
```

In the second terminal:

```powershell
$env:Path = (Resolve-Path .local/runtime/node_modules/node/bin).Path + ';' + $env:Path
npm.cmd run dev --prefix frontend
```

Open the Vite address, normally **http://localhost:5173**. Select **Explore synthetic demo**. Compare 27 November 2026 with the previous day. The Overview shows INR 45,000 collected against INR 80,000. Open **Reports** to read a saved investigation. **Investigator** starts a new model run. To import your own data, create an account and workspace, then open **Sources**. Sessions expire after eight hours. Reloading the page requires signing in again because the browser keeps its bearer token in memory.

## Fresh installation

Install Node 24 LTS, npm, PostgreSQL 15 or later, and Ollama for local inference. Run `npm.cmd ci --prefix backend` and `npm.cmd ci --prefix frontend` from the repository root.

On Windows with PostgreSQL 19 installed in its usual location, `npm.cmd run db:local --prefix backend` initializes a separate SCRAM-authenticated development cluster on 127.0.0.1:55439. Set `PG_BIN` to your PostgreSQL bin directory for a different installation. It creates separate non-superuser application, test, source-owner and source-reader accounts and databases. It creates new private settings in `backend/.env` and `.local/`. Keep both locations readable only by your OS account and trusted administrators. A second run starts the existing managed cluster. It refuses to overwrite an existing env file or data directory. The system PostgreSQL service on port 5432 remains available to its original users.

For an existing PostgreSQL service, use its administrator credentials locally. On this machine the client command is:

```powershell
& 'C:\Program Files\PostgreSQL\19\bin\psql.exe' -X -h 127.0.0.1 -p 5432 -U postgres -d postgres
```

For **new** databases and role names, run the following in psql. The password prompts keep secrets out of shell history. If a name exists already, have its administrator confirm ownership and grants before reusing it.

```sql
CREATE ROLE insighttrace_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password insighttrace_app
CREATE DATABASE insighttrace_dev OWNER insighttrace_app;
REVOKE ALL ON DATABASE insighttrace_dev FROM PUBLIC;
CREATE ROLE insighttrace_test LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password insighttrace_test
CREATE DATABASE insighttrace_test OWNER insighttrace_test;
REVOKE ALL ON DATABASE insighttrace_test FROM PUBLIC;
CREATE ROLE fashionkart_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password fashionkart_owner
CREATE DATABASE fashionkart OWNER fashionkart_owner;
REVOKE ALL ON DATABASE fashionkart FROM PUBLIC;
CREATE ROLE fashionkart_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password fashionkart_reader
GRANT CONNECT ON DATABASE fashionkart TO fashionkart_reader;
```

Copy the root `.env.example` to `backend/.env` for manual setup. Fill `DATABASE_URL`, `TEST_DATABASE_URL`, and `DEMO_SOURCE_URL` using the respective app, test and reader accounts. URL shape is `postgresql://ROLE:ENCODED_PASSWORD@HOST:PORT/DATABASE`. Percent-encode reserved characters in the password. Provide `DEMO_SETUP_URL` with the source-owner URL **only to the source CLI**. PostgreSQL 15+ defaults give the database owner creation rights on the public schema. For an upgraded installation the administrator should verify the schema ACL. Remote PostgreSQL uses verified TLS. The browser receives only `frontend/.env`'s public `VITE_API_BASE_URL`.

```powershell
npm.cmd run migrate --prefix backend
npm.cmd run demo:source --prefix backend
npm.cmd run demo --prefix backend
```

The demo command applies outstanding migrations, imports the payment-spike scenario and detects incidents. Add `-- --report` to generate its first genuine saved report with the configured model. It reuses an existing completed demo report. Migrations run under a transaction and advisory lock and verify previously applied file checksums.

## Local and hosted AI

Run `ollama list` first. The local verification used the installed `qwen3:4b`. Set `AI_PROVIDER=ollama`, `AI_MODEL=qwen3:4b` and optionally `OLLAMA_BASE_URL=http://127.0.0.1:11434` in the backend environment. The proposed `qwen3.5:4b-q4_K_M` tag was absent. A native tool probe produced prose at its token cap. The application uses schema-constrained JSON tool selection. A failed or timed-out generation leaves a failed investigation with the steps completed so far.

For hosted inference set `AI_PROVIDER=gemini`, `AI_MODEL=gemini-3.1-flash-lite` and backend-only `GEMINI_API_KEY` for a verified free-tier project. Actual project rate limits must be read in AI Studio. The adapter checks model availability in the provider smoke test. Standard text input and output are listed on the free tier. The free-tier data terms make synthetic data appropriate for the public demo. [Model capabilities](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) · [Pricing](https://ai.google.dev/gemini-api/docs/pricing) · [Project limits](https://ai.google.dev/gemini-api/docs/rate-limits)

The application defaults to ten generation attempts per UTC day globally, four calls and five tools per investigation, and 90 seconds per request. Two calls may be active globally. Prompt context, output tokens, time and retrieved rows are bounded. Classification and failed provider calls share the same persistent daily allowance. Configuration names are in `.env.example`. These caps are application settings. Provider quotas may be lower.

## Ingestion and analysis

- **CSV** — create/select a logical source, choose the dataset and file, map headers/statuses, review row errors, then import. The entire file must validate. Limits are 1,000 rows and 95 KB plus the API's 100 KB request cap. Timestamps require an explicit timezone. Orders/products must precede dependent rows. Use integer minor units and the workspace currency.
- **API** — create a source key in Sources. Send up to 100 versioned events to `POST /api/v1/ingest/events` with that bearer key. The key is displayed once. The FashionKart source owner can run `npm.cmd run demo:send --prefix backend` with `INGEST_URL`, `INGEST_KEY` and `DEMO_SETUP_URL` in its environment. Its database outbox retains unacknowledged deliveries and retries transient failures. An acknowledged outbox is specific to one destination.
- **PostgreSQL sync** — provision the FashionKart source view. In Sources choose the payment-spike scenario and **Connect the reporting database**, then **Sync next batch**. This can load an empty workspace directly from PostgreSQL. The fixed adapter maps sequence, dataset and payload from the approved view. Each transaction advances a stable checkpoint by up to 100 events.
- All paths use the same source/record identity and revision time. Newer revisions supersede earlier ones. The same logical business feed must use the same source to avoid double counting.
- Gross collected revenue sums captured payments. Periods are half-open in workspace time. A current week/month is compared with the equivalent elapsed portion of the previous calendar period, capped at its end. A completed month compares entire calendar months. Custom ranges use the immediately preceding range of equal calendar length. Coverage describes observations received. Absence of a manifest limits conclusions about completeness.
- Feedback and past reports use PostgreSQL full-text retrieval. The investigator compares full-period review counts separately from a few ranked excerpts. Reports persist the selected facts, original evidence IDs, trace, next actions, uncertainty and cutoff. Reopening reads PostgreSQL only.
- Business rows remain until the owner removes the source via its authenticated DELETE endpoint with exact name confirmation. Source-specific runs, keys, incidents and investigations cascade with source deletion. Historical workspace-wide aggregate snapshots can retain excerpts after source deletion. Keep real personal or payment credentials out of business records. Expired sessions are purged on session creation.

## Verification

```powershell
npm.cmd run lint --prefix backend
npm.cmd test --prefix backend
npm.cmd test --prefix frontend
npm.cmd run build --prefix frontend
npm.cmd run test:provider --prefix backend
npm.cmd run test:browser --prefix frontend
npm.cmd run test:browser --prefix frontend -- --operator
npm.cmd run test:browser --prefix frontend -- --production
```

Backend integration checks require a separate `TEST_DATABASE_URL` with “test” in the database name. Source tests also need the provisioned source DB. Test accounts and fixtures are unique and persist in the test database. The provider check uses synthetic test data and consumes its database's AI allowance. Browser smoke uses an isolated headless Edge profile and the provisioned demo with a saved report; set `BROWSER_BIN` for a different Chromium executable. It verifies the 390 px layout. CI uses ephemeral databases and deterministic provider mocks.

The operator smoke uses a fresh account in the isolated test database and uploads a real CSV. The production smoke builds and serves static assets against a local synthetic guest session. Add `-- --investigate` to the regular browser smoke to spend local model budget on a new investigation. The CI workflow includes the operator smoke.

See the [HTTP contract](docs/api.md), [learning index](docs/learning/README.md), [deployment instructions](docs/deployment.md) and [verification record](updated.md).
