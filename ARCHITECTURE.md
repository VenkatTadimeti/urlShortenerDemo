# Architecture Overview

## Components

```
┌─────────────────────────────────────────────────────────────────────┐
│                         Node.js process                              │
│                                                                       │
│   ┌─────────────────────────────────────────────────────────────┐   │
│   │                      Express app (app.ts)                    │   │
│   │                                                               │   │
│   │  requestLogger → helmet → express.json() → static(public/)   │   │
│   │        → router (routes.ts) → errorHandler                   │   │
│   │                                                               │   │
│   │   router:                                                     │   │
│   │     GET  /health      (no rate limit)                        │   │
│   │     POST /shorten     (rate limited)                         │   │
│   │     GET  /analytics   (rate limited)                         │   │
│   │     GET  /:shortcode  (no rate limit — redirect path)        │   │
│   └─────────┬───────────────────────┬───────────────┬───────────┘   │
│             │                       │               │               │
│             ▼                       ▼               ▼               │
│      ┌────────────┐         ┌─────────────┐  ┌──────────────┐       │
│      │ shortener.ts│        │  UrlStore   │  │  ClickStore  │       │
│      │ (business   │◄──────►│  (db.ts)    │  │  (db.ts)     │       │
│      │  logic)     │        └──────┬──────┘  └──────┬───────┘       │
│      └────────────┘                │                │               │
│                                     └────────┬───────┘               │
│                                              ▼                       │
│                                   ┌─────────────────────┐            │
│                                   │  node:sqlite         │            │
│                                   │  DatabaseSync         │            │
│                                   │  (data/urls.sqlite)   │            │
│                                   │  tables: urls, clicks │            │
│                                   └─────────────────────┘            │
│                                                                       │
│   Cross-cutting: logger.ts (structured JSON logs), errors.ts         │
│   (HttpError), rateLimit.ts (per-instance factory), shutdown.ts      │
│   (gracefulShutdown, used by SIGTERM/SIGINT handlers in server.ts)   │
└─────────────────────────────────────────────────────────────────────┘

   public/index.html ──fetch──► /shorten, /analytics
   public/analytics.html ──fetch──► /analytics
```

**Module responsibilities:**

| File | Responsibility |
|---|---|
| `server.ts` | Process entrypoint. Wires `db` → stores → `app`, starts listening, registers `SIGTERM`/`SIGINT` handlers. |
| `app.ts` | Builds the Express app and its middleware chain. Pure composition — no route logic. |
| `routes.ts` | Route definitions: `/health`, `/shorten`, `/analytics`, `/:shortcode`. |
| `db.ts` | SQLite schema (`urls`, `clicks` tables), `UrlStore` and `ClickStore` data-access classes, `checkHealth()`. |
| `shortener.ts` | Idempotent shorten logic: lookup-by-URL, code generation, collision/race handling. |
| `schema.ts` | `zod` request validation for `POST /shorten`. |
| `middleware.ts` | `requestLogger` (per-request structured log) and `errorHandler` (centralized error → `{ error }` JSON). |
| `logger.ts` | Minimal structured (JSON-line) logger wrapping `console.log`/`console.error`. |
| `errors.ts` | `HttpError` — a typed error carrying an HTTP status, consumed by `errorHandler`. |
| `rateLimit.ts` | `createRateLimiter(requestsPerMinute?)` factory — per-app-instance, not a shared singleton. |
| `shutdown.ts` | `gracefulShutdown(server, db)` — closes the HTTP server, then the DB handle. |
| `public/index.html` + `index.js` | Demo page: shorten form + table of all existing short links. Client logic is in `index.js` (external file, not inline), required by `helmet`'s default `script-src 'self'` CSP. |
| `public/analytics.html` + `analytics.js` | Analytics page: table of per-shortcode click stats. Same external-script requirement as above. |

## Tools Used

- **Runtime:** Node.js ≥ 22.5, TypeScript 5.6
- **Web framework:** Express 4
- **Persistence:** `node:sqlite` (`DatabaseSync`) — Node's built-in SQLite module, no native addon
- **Validation:** `zod`
- **ID generation:** `nanoid`
- **Security/reliability middleware:** `helmet`, `express-rate-limit`
- **Testing:** Jest, `ts-jest`, Supertest
- **Linting:** ESLint 9 + `typescript-eslint`
- **Planning/traceability:** OpenSpec (proposal → specs → design → tasks → archive workflow)
- **AI-assisted execution:** Claude Code (explore mode for requirement clarification, propose/apply for spec-driven implementation)

## Execution Approach

One OpenSpec change per scenario. Each change followed the same fixed sequence:

```
engineer-approved proposal → AI-executed tasks → quality gates → engineer verification → archive
```

Concretely, for each of the three changes built (`add-url-shortener`, `add-click-analytics`,
`add-production-hardening`):

1. **Explore** — ambiguity in the request was surfaced and resolved through direct questions
   before any artifact was written (e.g., idempotency semantics, the meaning of "average
   clicks in last 30 days," what "production ready" should scope to).
2. **Propose** — a proposal, delta specs, a design doc, and a task list were generated and
   shown to the engineer before any code was touched. The engineer confirmed scope at this
   point, not after implementation.
3. **Apply** — tasks were implemented one at a time against the approved plan, each task
   checked off only once actually done. Deviations from the plan (e.g., the `better-sqlite3` →
   `node:sqlite` swap, the rate-limiter singleton fix) were surfaced back into the plan
   documents, not silently absorbed.
4. **Quality gates** — every change was run through the same fixed set of checks before being
   considered complete: `npm run build` (typecheck), `npm run lint`, `npm test`, and
   `npm audit --omit=dev`. A change was not marked complete until all four passed.
5. **Engineer verification** — manual end-to-end checks were run against a live instance of
   the server for each change (shorten → redirect → analytics flows, rate-limit thresholds,
   health check), in addition to the automated test suite.
6. **Archive** — once complete, the change's delta specs were merged into the main
   `openspec/specs/` tree and the change directory moved into `openspec/changes/archive/`,
   leaving a permanent, dated record of the proposal, design, and task history.

## Control Flow: Single Request

**Shorten path — `POST /shorten`:**

```
Client                    Express                    shortener.ts / UrlStore          SQLite
  │                          │                                │                          │
  │  POST /shorten {url}     │                                │                          │
  │─────────────────────────►│                                │                          │
  │                          │  requestLogger, helmet,        │                          │
  │                          │  express.json(), rate limiter  │                          │
  │                          │───────────────────────────────►│                          │
  │                          │                                │  zod validate url        │
  │                          │                                │  (400 if invalid)        │
  │                          │                                │                          │
  │                          │                                │  SELECT * FROM urls      │
  │                          │                                │  WHERE long_url = ?      │
  │                          │                                │─────────────────────────►│
  │                          │                                │◄─────────────────────────│
  │                          │                                │                          │
  │                          │                        HIT ────┤ return existing code,    │
  │                          │                                │ 200                       │
  │                          │                                │                          │
  │                          │                       MISS ────┤ nanoid() → INSERT         │
  │                          │                                │─────────────────────────►│
  │                          │                                │  (retry on code          │
  │                          │                                │   collision; re-query    │
  │                          │                                │   on long_url race)      │
  │                          │                                │◄─────────────────────────│
  │                          │                                │ return new code, 201      │
  │                          │◄───────────────────────────────│                          │
  │◄─────────────────────────│                                │                          │
  │  { code, shortUrl,       │                                │                          │
  │    originalUrl }         │                                │                          │
```

**Redirect path — `GET /:shortcode`:**

```
Client                    Express                 UrlStore / ClickStore              SQLite
  │                          │                                │                          │
  │  GET /:shortcode         │                                │                          │
  │─────────────────────────►│                                │                          │
  │                          │  requestLogger, helmet          │                          │
  │                          │  (no rate limiter on this route)│                          │
  │                          │───────────────────────────────►│                          │
  │                          │                                │  SELECT * FROM urls      │
  │                          │                                │  WHERE code = ?          │
  │                          │                                │─────────────────────────►│
  │                          │                                │◄─────────────────────────│
  │                          │                                │                          │
  │                          │                     MISS ──────┤ 404, no click recorded    │
  │                          │◄───────────────────────────────│                          │
  │◄─────────────────────────│                                │                          │
  │                          │                                │                          │
  │                          │                      HIT ──────┤ res.redirect(302, url)    │
  │◄─────────────────────────│◄───────────────────────────────│  ← response sent HERE     │
  │  302 → Location: url     │                                │                          │
  │  (client navigates away) │                                │  THEN, after response:   │
  │                          │                                │  INSERT INTO clicks      │
  │                          │                                │  (fire-and-forget;        │
  │                          │                                │─────────────────────────►│  failure → logged,
  │                          │                                │                          │   never re-raised)
```

The redirect response is sent to the client **before** the click is recorded — the insert
happens after `res.redirect()` has already been called, wrapped in a try/catch that only logs
on failure. This ordering is what makes click recording unable to delay or fail the redirect,
not an explicit queue or async dispatch (`node:sqlite`'s `DatabaseSync` is synchronous; there is
no true fire-and-forget I/O to defer to).

## Key Decisions and Why

**302 (temporary) redirect, not 301 (permanent).**
A 301 tells browsers to cache the redirect permanently, which would make it impossible to ever
repoint a short code without stale client-side caching. 302 keeps every redirect request live,
matching the fact that this system currently has no reason to guarantee a code's target is
immutable forever (and gives an escape hatch if that changes later).

**`node:sqlite`, not `better-sqlite3`, not Postgres.**
The project started with `better-sqlite3`, which failed to install: no prebuilt binary
existed for the Node version in this environment, and building it from source broke against
that Node version's V8 API. `node:sqlite` (Node's built-in module) was chosen over both fixing
the native toolchain and switching to Postgres, specifically because:
- It requires no native compilation step at all, removing the exact failure that occurred —
  relevant because this project needs to run on someone else's machine, not just this one.
- Postgres was not considered a serious option: the project's explicit requirement was to run
  entirely from local space with no external services to install or configure. A file-based
  embedded database matches that constraint directly; a client-server database does not.

**In-memory rate limiting, not Redis-backed.**
`express-rate-limit`'s default in-memory store was used rather than a Redis-backed store.
Redis-backed rate limiting exists to share limit state across multiple server instances — this
project explicitly runs as a single process with no horizontal scaling, so there is no second
instance to share state with. An in-memory store resetting on process restart is a minor,
expected trade-off, not a correctness gap, given that constraint.

**Fire-and-forget click analytics, ordered after the redirect response.**
Click recording (timestamp, referrer, user agent, IP) happens after `res.redirect()` is
called, wrapped in a try/catch that logs and discards any failure. This guarantees a broken or
slow analytics write can never delay or fail the redirect itself. Because `node:sqlite`'s
`DatabaseSync` executes synchronously, this is "outside the response's critical path," not "zero
CPU cost" — the insert still runs on the same thread, just after the client has already
received its response.

**Idempotent shortening via a unique constraint on `long_url`, not just an app-level check.**
The `urls` table has separate unique constraints on both `code` and `long_url`. The `code`
constraint guarantees two different long URLs never collide on the same redirect target; the
`long_url` constraint is what makes idempotency (same input URL → same output code) safe under
concurrent requests — a race between two simultaneous shorten calls for the same new URL is
resolved by re-querying after a constraint violation, not by trusting a check-then-insert
sequence to never race.

**Rate limiting excludes `GET /:shortcode`.**
`POST /shorten` and `GET /analytics` are rate-limited (10 req/min per IP, configurable);
`GET /:shortcode` — the redirect path — is not. Throttling redirects would throttle the actual
purpose of a link shortener, since redirect traffic is expected to scale with a link's
popularity, unlike the write and full-listing endpoints.

**Structured JSON logging via a small custom wrapper, not `pino`/`winston`.**
A single-process local application has no need for the buffering, transport, or multi-target
features a full logging library provides. A ~15-line wrapper emitting one JSON object per line
to `console.log`/`console.error` gives the same structural benefit (greppable, parseable
fields) without adding a dependency whose extra capability goes unused.
