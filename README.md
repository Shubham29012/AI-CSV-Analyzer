# GrowEasy AI CSV Lead Importer

An AI-powered CSV importer that accepts lead exports in **any column layout** (Facebook Lead Ads, Google Ads,
real-estate CRMs, sales reports, manually built spreadsheets, ...) and intelligently maps them into the
GrowEasy CRM schema using Groq.

**Position applied for:** _\<fill in: Intern / Full-Time\>_

## How it works

1. **Upload** - drag & drop (or browse) a `.csv` file in the browser.
2. **Preview** - the file is parsed entirely client-side (no AI, no network call) and shown in a
   virtualized, sticky-header table so you can sanity-check it before committing to anything.
3. **Confirm** - only on clicking "Confirm & Import with AI" does the browser upload the original file to
   the backend.
4. **AI extraction** - the backend parses the CSV again server-side, splits it into batches, and sends each
   batch to Groq with a forced tool-call schema so every response is structured, valid JSON - never
   free-text that needs fragile parsing.
5. **Live progress** - the backend streams batch-completion events back over Server-Sent Events; the UI
   shows a progress bar as batches complete.
6. **Results** - the final screen shows imported vs. skipped records, with counts, a CSV download for
   each, and full row detail for why a row was skipped.

## Repository layout

```
Project/
├── backend/    Express + TypeScript API, Groq batch extraction, job/progress orchestration
├── frontend/   Next.js (App Router) + TypeScript + Tailwind UI
├── samples/    Example messy CSVs (Facebook export, real-estate CRM export) to try the mapping on
└── docker-compose.yml
```

Each app is independently runnable and has its own `README`-equivalent setup below.

## Prerequisites

- Node.js 18+ (developed against Node 22)
- A [Groq API key](https://console.groq.com/) with access to a Groq model

## Quick start (local, no Docker)

### 1. Backend

```bash
cd backend
cp .env.example .env
# edit .env and set GROQ_API_KEY=gsk_...
npm install
npm run dev        # starts on http://localhost:4000
```

### 2. Frontend

```bash
cd frontend
cp .env.example .env.local   # NEXT_PUBLIC_API_URL defaults to http://localhost:4000
npm install
npm run dev        # starts on http://localhost:3000
```

Open http://localhost:3000, upload one of the CSVs in `samples/`, preview it, confirm, and watch the AI
mapping run.

## Quick start (Docker Compose)

```bash
GROQ_API_KEY=gsk_... docker compose up --build
```

Frontend at `http://localhost:3000`, backend at `http://localhost:4000`.

## Backend design

- **`POST /api/import`** - multipart upload (`file` field). Parses the CSV with no assumptions about
  column names, kicks off a background job, and immediately returns `{ jobId, totalRows, totalBatches }`
  (`202 Accepted`) rather than blocking the HTTP request for the whole AI run.
- **`GET /api/import/:jobId/stream`** - Server-Sent Events stream of `{ type: "progress" | "done" | "error", completedBatches, totalBatches, ... }`. The frontend uses this for the live progress bar.
- **`GET /api/import/:jobId`** - polling fallback that returns the same job snapshot; used automatically if
  the SSE connection drops.
- Batches run with a configurable concurrency (`BATCH_CONCURRENCY`, default 6) and each batch retries with
  exponential backoff on failure (`MAX_RETRIES`, default 2). A batch that still fails after retries doesn't
  fail the whole import - its rows are marked skipped with the underlying error so partial failures are
  visible and recoverable instead of aborting everything. The one exception is a Groq daily token-quota
  (429 "tokens per day") error - that's an account-wide condition that retrying can't fix, so it fails the
  whole job immediately with a clear message instead of retrying every batch until they all time out. Groq's
  raw error text (org id, token counts) is logged server-side only; the job/SSE payload carries a structured
  `errorCode: "quota_exceeded"` and `retryAfterMs` (parsed from Groq's own "try again in ..." text) so the
  frontend can show a clean message with a live countdown instead of the raw API error.
- Jobs are kept in an in-memory store with a 30 minute TTL. No database is required; the project is
  stateless by design as permitted by the brief. Swap in Redis/Postgres if you need durability across
  restarts or multiple backend instances.
- **Free trial guardrails**: uploads are capped at `MAX_ROWS_PER_UPLOAD` rows (default 70) per file, and
  `POST /api/import` is rate-limited per IP (`UPLOAD_RATE_LIMIT_MAX` requests per `UPLOAD_RATE_LIMIT_WINDOW_MS`,
  default 5/hour) - both exist to keep a single Groq API key's shared daily quota from being exhausted by one
  large file or a scripted burst of uploads. The row cap is also exposed via `GET /health` so the frontend
  can display and enforce it without hardcoding a duplicate number.

### AI extraction

- Uses Groq's OpenAI-compatible Chat Completions API with a forced **tool call**
  (`tool_choice: {type: "function", function: {name: "submit_crm_batch"}}`) whose `parameters` schema
  mirrors the CRM record shape. This guarantees structured JSON back from the model instead of parsing
  free-form text - no regex/JSON.parse gymnastics, no risk of the model wrapping output in prose.
- The system prompt embeds every rule from the brief: allowed `crm_status`/`data_source` enums, the
  `created_at` must be parseable by `new Date()`, multiple emails/phones collapse to the first + rest into
  `crm_note`, and rows with neither an email nor a phone must be skipped rather than guessed at.
- **The AI's output is never trusted blindly.** `validation.service.ts` re-checks every returned record
  server-side: invalid enum values are blanked (with the original value preserved in `crm_note`), unparsable
  dates are blanked, and any record that still has no email/mobile after mapping is moved to `skipped` -
  regardless of what the model claims. This keeps a prompt-injection attempt inside a CSV cell, or a model
  hallucination, from corrupting the CRM data contract.
- Swap providers by editing `backend/src/services/ai.service.ts` - the rest of the pipeline
  (`importJob.service.ts`, validation, routes) is provider-agnostic.

## Frontend design

- Pure client-side parsing (`papaparse`) for the preview step - per the brief, **no AI/network call**
  happens until "Confirm" is clicked.
- `VirtualizedTable` is a from-scratch windowed table (renders only the rows in view, computed from
  scroll position) used for both the CSV preview and the results tables, so a multi-thousand-row CSV
  doesn't jank the browser. It keeps a sticky header and scrolls both horizontally and vertically inside
  one container.
- Import flow is driven by `useImportFlow`, a small state machine (`upload -> preview -> processing ->
  results`) that owns the SSE subscription and falls back to REST polling if the stream drops.
- Dark mode via Tailwind's `class` strategy, toggled from the header and persisted to `localStorage`
  (with an inline pre-hydration script to avoid a flash of the wrong theme).

## Testing

```bash
cd backend
npm test        # vitest: validation rules + batching/retry/concurrency utilities
```

The AI call itself isn't unit tested (it's an external network call) - `validation.service.ts` is unit
tested precisely because it's the safety net around whatever the model returns.

## Environment variables

**backend/.env**

| Variable | Description | Default |
|---|---|---|
| `GROQ_API_KEY` | Groq API key | _required_ |
| `GROQ_MODEL` | Groq model id | `llama-3.3-70b-versatile` |
| `GROQ_BASE_URL` | Groq API base URL | `https://api.groq.com/openai/v1` |
| `PORT` | API port | `4000` |
| `CORS_ORIGIN` | Comma-separated allowed origins | `http://localhost:3000` |
| `BATCH_SIZE` | Rows sent to the AI per batch | `20` |
| `BATCH_CONCURRENCY` | Batches processed in parallel | `6` |
| `MAX_RETRIES` | Retry attempts per failed batch | `2` |
| `MAX_ROWS_PER_UPLOAD` | Free-trial cap: max rows accepted per uploaded CSV | `70` |
| `UPLOAD_RATE_LIMIT_MAX` | Max upload requests per IP per rate-limit window | `5` |
| `UPLOAD_RATE_LIMIT_WINDOW_MS` | Rate-limit window, in milliseconds | `3600000` (1 hour) |

**frontend/.env.local**

| Variable | Description | Default |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Backend base URL | `http://localhost:4000` |

## Deployment

Full step-by-step walkthrough (Render for the backend, Vercel for the frontend, including the
CORS/env-var wiring between them) is in **DEPLOYMENT.md**, kept locally and untracked by git (see
`.gitignore`) rather than published to the repo.

- **Backend**: any Node host (Render, Railway, Fly.io) - build with `npm run build`, run `npm start`, or
  use the included `backend/Dockerfile`.
- **Frontend**: Vercel is the path of least resistance for Next.js - set `NEXT_PUBLIC_API_URL` to the
  deployed backend URL as a build-time env var. `frontend/Dockerfile` is included for any other host.

## Known limitations / what I'd do next with more time

- Job state is in-memory, so it doesn't survive a backend restart or scale past one instance - fine for
  this brief's "stateless is OK" allowance, but a real deployment would move it to Redis.
- No auth on the API - out of scope per the brief, but would be required before exposing this publicly
  with a real CRM behind it.
- Batch size/concurrency are static; a production version could adapt batch size to the AI model's context
  window based on average row size.
