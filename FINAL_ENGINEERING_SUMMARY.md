# Final Engineering Summary

## Plan and Rationale

The project was built as three sequential OpenSpec changes, each following the same fixed
phase order: **explore → propose → apply → archive**.

1. `add-url-shortener` — the greenfield build: `POST /shorten`, `GET /:shortcode`, a demo page,
   SQLite persistence.
2. `add-click-analytics` — a brownfield extension: click tracking on redirects, a
   `GET /analytics` endpoint, an analytics demo page.
3. `add-production-hardening` — a second brownfield extension: centralized error handling,
   structured logging, a health check, security headers, rate limiting, graceful shutdown.

Each phase exists for a specific reason:
- **Explore** comes first because every one of the three changes started from an ambiguous
  request, not a fully-specified one. "Unique for the long URL" (idempotent vs. merely
  collision-free), "average clicks in last 30 days" (rolling window vs. calendar month vs.
  divide-by-age), and "production ready" (which of several possible deployment targets) were
  all genuinely ambiguous phrases that would have produced a different system if guessed at
  rather than resolved through direct questions before any artifact was written.
- **Propose** produces a written plan (proposal, delta specs, design, tasks) that the engineer
  reviews and approves *before* implementation starts, not after. This is the actual control
  point in the workflow — code was never written on spec alone.
- **Apply** executes the approved task list one item at a time, checking off only completed
  work, and surfaces deviations from the plan back into the plan itself rather than silently
  diverging from it (see: the `better-sqlite3` → `node:sqlite` swap, documented in the
  `add-url-shortener` proposal and design after it happened, not hidden).
- **Archive** merges each change's delta specs into a permanent `openspec/specs/` tree and
  preserves the full proposal/design/tasks history in a dated archive directory — the plan and
  its rationale remain readable after the fact, not just the resulting code.

**Why OpenSpec + Claude Code as the execution model:** a plain chat-driven build produces
working code but no durable record of *why* particular decisions were made or what
alternatives were rejected. The explore/propose/apply structure makes that record a side
effect of the workflow itself — every decision in this project has a corresponding written
rationale in a `design.md`, not just a memory of a conversation.

## Artifacts Produced

**Planning artifacts** (`openspec/changes/archive/`, one directory per change):
- `2026-07-30-add-url-shortener/` — proposal.md, design.md, tasks.md (31/31 complete), 3 spec deltas
- `2026-07-30-add-click-analytics/` — proposal.md, design.md, tasks.md (25/25 complete), 3 spec deltas
- `2026-07-30-add-production-hardening/` — proposal.md, design.md, tasks.md (30/30 complete), 3 spec deltas

**Main specs** (`openspec/specs/`, synced from the above): `url-shortening`, `url-redirect`,
`shortener-demo-ui`, `click-analytics`, `production-hardening`.

**Source code** (`src/`): `server.ts`, `app.ts`, `routes.ts`, `db.ts`, `shortener.ts`,
`schema.ts`, `middleware.ts`, `logger.ts`, `errors.ts`, `rateLimit.ts`, `shutdown.ts`.

**Tests** (`tests/`): `shorten.test.ts`, `redirect.test.ts`, `analytics.test.ts`,
`hardening.test.ts` — 25 tests total, all passing as of the last full run.

**Demo pages** (`public/`): `index.html` + `index.js` (shorten form + link listing),
`analytics.html` + `analytics.js` (per-shortcode click stats). Client-side logic lives in
external `.js` files, not inline `<script>` tags, to satisfy the default Content-Security-Policy
set by `helmet`.

**Supporting documentation**: `README.md` (setup/run instructions, env vars, audit status),
`ARCHITECTURE.md` (components, tools, execution approach, control flow, key decisions),
`API.md` (endpoint reference, request/response shapes, data model), `AI_USAGE_LOG.md`
(generated/edited/rejected traceability with rationale), this document.

## Risks, Trade-offs, and How They Were Validated

Each change's `design.md` documents its own risks in `[Risk] → Mitigation` form. Consolidated
here, with what was actually tested versus accepted without testing:

| Risk | Mitigation | Validated how |
|---|---|---|
| Two concurrent requests for the same new URL race between lookup and insert | `long_url` unique constraint; losing insert re-queries and returns the winner's code | Reasoned through in design; not covered by an automated concurrency test |
| `nanoid` code collision across unrelated URLs | Retry generation on unique-constraint violation | Reasoned through in design; not forced/tested directly |
| SQLite file grows unbounded over time | Accepted — no expiry/cleanup implemented | Not tested; explicitly out of scope |
| `DatabaseSync` click inserts consume main-thread time even after the redirect is sent | Accepted at local-demo scale | Confirmed via manual timing observation during end-to-end checks, not load-tested |
| Repeated clicks from the same reload inflate counts (no dedup/bot-filtering) | Accepted — out of scope | Not tested; explicitly out of scope |
| `req.ip` shows `127.0.0.1`/`::1` for all local testing | Expected, not a bug | Observed directly during manual verification |
| In-memory rate-limit store resets on every process restart | Accepted — single-instance app, no shared state needed | Not tested; follows directly from the single-instance constraint |
| `helmet` defaults may be stricter than a demo needs | Materialized: default CSP (`script-src 'self'`) blocked both demo pages' inline scripts, found through manual use after shipping | Fixed by extracting inline scripts to external `.js` files, keeping the strict CSP intact |
| Structured logs go to stdout only, no aggregation/rotation | Accepted — no operational infrastructure in scope | Verified log lines are emitted correctly via test and manual run; rotation not applicable |
| `SIGTERM`/`SIGINT` end-to-end delivery cannot be verified via automated test on Windows | `gracefulShutdown` tested directly as a function, independent of signal delivery | Confirmed via isolated repro that Windows does not deliver a catchable signal via `child_process.kill()`; shutdown logic itself covered by unit tests |

**A risk that was raised but not carried through to a decision or task:** during exploration of
the production-hardening scope, the fact that `POST /shorten` accepts any `http`/`https` URL
with no allowlist/denylist — a standard open-redirect/phishing vector for URL shorteners — was
named directly in conversation. No task, spec change, or explicit accept-the-risk decision was
made afterward.

## Assumptions

- Single-instance, single-process local deployment — no horizontal scaling, no shared state
  across instances, no external database or cache.
- No authentication or authorization requirement on any endpoint, including `/analytics` (which
  currently exposes every shortcode and its click history to any caller).
- SQLite (via `node:sqlite`) is acceptable for the actual scale this system runs at — a local
  demo/prototype, not a production traffic volume.
- The demo/analytics pages are sufficient as the user-facing surface; no requirement for a
  richer frontend framework or client-side routing.
- Best-effort click analytics is an acceptable trade-off — occasional lost clicks under a
  failure are acceptable, exact accounting is not a requirement.
- The project may be handed to someone else to run locally on a different machine/Node version,
  which shaped the `node:sqlite` decision specifically.
- A full OpenAPI/Swagger specification is unnecessary for a 4-endpoint system at this scale — a
  plain markdown reference (`API.md`) documents the same request/response shapes without the
  tooling overhead a machine-readable spec format would add for no practical benefit here.

## Limitations

- No distributed or shared-state rate limiting — the in-memory limiter only makes sense for a
  single process, and resets on every restart.
- No data retention or cleanup policy for click events or shortened URLs — both tables grow
  unbounded.
- No load or concurrency testing was performed. Concurrency-sensitive logic (the `long_url`
  race, nanoid collision retry) was reasoned through and unit-tested at the level of "does the
  constraint/retry exist," not stress-tested under real concurrent load.
- No authentication/authorization on any endpoint.
- The open-redirect risk on `POST /shorten` (arbitrary URL acceptance, no allowlist) remains
  unresolved — named during exploration, not acted on.
- `SIGTERM`/`SIGINT` end-to-end behavior could not be verified via an automated test on this
  Windows development environment; the shutdown *logic* is unit-tested, but real signal
  delivery was only reasoned about, not observed working end-to-end in this environment.
- DevDependency-only `npm audit` findings (eslint/jest tooling) are unresolved by choice —
  they do not affect the deployed server and fixing them requires an unrelated major-version
  upgrade.
