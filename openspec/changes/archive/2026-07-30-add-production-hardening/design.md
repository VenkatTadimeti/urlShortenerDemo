## Context

The app (`src/server.ts`, `src/app.ts`, `src/routes.ts`, `src/db.ts`) runs as a single Express process over a local `node:sqlite` `DatabaseSync` file. It has no middleware today beyond `express.json()` and static file serving (see `src/app.ts`). See proposal.md for motivation. This design covers middleware ordering, the logging approach, and the specific mechanics of graceful shutdown against `DatabaseSync`.

## Goals / Non-Goals

**Goals:**
- Baseline production hardening (error handling, logging, health check, security headers, rate limiting, graceful shutdown) that a single local process can reasonably support.
- No new required external services — everything runs within the existing single Node process.
- Rate limit thresholds are configurable via environment variable, not hardcoded, so they can be tuned per environment without a code change.

**Non-Goals:**
- No horizontal scaling, no multi-instance coordination (e.g. no shared rate-limit store like Redis — in-memory per-process limiting is sufficient here).
- No change to the persistence layer (`node:sqlite` stays).
- No containerization or deployment pipeline work.
- No fix for devDependency-only `npm audit` findings (eslint/jest tooling never ships in the running server).
- No authentication/authorization on any endpoint — out of scope for this pass.

## Decisions

**Error handling: one Express error-handling middleware, registered last.**
A single 4-argument `(err, req, res, next)` middleware at the end of the middleware chain in `src/app.ts`. It logs the error (via the structured logger) and responds `{ error: string }` with an appropriate status (500 for unexpected errors; handlers that want a specific status call `next(err)` with a typed error carrying that status, or continue setting `res.status()` themselves for expected cases like validation, which already works today). This preserves the existing `{ error: string }` response shape used by `/shorten` and `/:shortcode` today — no breaking change to error responses clients may already depend on.
- Alternative considered: try/catch in every route handler individually. Rejected — that's what already exists ad hoc (only the click-recording path has one today) and doesn't guarantee a crash-safe fallback for handlers that forget it.

**Logging: a minimal structured-logging utility, no new heavyweight dependency.**
A small `src/logger.ts` wrapping `console.log`/`console.error` to emit single-line JSON (`{ level, message, ...fields, timestamp }`), plus a request-logging middleware that times each request and logs method/path/status/duration on `res.on('finish', ...)`. This avoids pulling in `pino`/`winston` for a single local process where their buffering/transport features aren't needed — a JSON-per-line format is sufficient for structure and still greppable/parseable.
- Alternative considered: `pino`. Reasonable alternative if log volume or transport needs grow later; not justified for this scope.

**Health check: `GET /health`, registered before rate limiting.**
Returns `{ status: 'ok' }` with a `db.prepare('SELECT 1').get()` check; if that throws, responds 503. Registered before the rate limiters so health checks are never themselves rate-limited (a health check that can be throttled defeats its purpose for monitoring).

**Security headers: `helmet` with defaults.**
No custom CSP or header tuning — the app is simple server-rendered static HTML plus same-origin `fetch` calls to JSON APIs, so `helmet`'s defaults are a safe fit without extra configuration.

**Rate limiting: `express-rate-limit`, applied per-route, not globally.**
Two separate limiter instances (or one shared instance applied to two routes) targeting `POST /shorten` and `GET /analytics` only. `GET /:shortcode` is deliberately excluded — rate-limiting the redirect path would throttle legitimate link usage, which is the core purpose of the app. Threshold: `RATE_LIMIT_PER_MINUTE` env var, default `10`, applied per-IP using `express-rate-limit`'s default in-memory store (acceptable given the explicit non-goal of multi-instance support — an in-memory store doesn't share state across instances, which is fine here since there's only ever one instance by design).
- Alternative considered: a single global rate limiter across all routes. Rejected per the proposal's explicit exclusion of `GET /:shortcode`.

**Graceful shutdown: `SIGTERM`/`SIGINT` handler calling `server.close()` then `db.close()`.**
`node:sqlite`'s `DatabaseSync` exposes a `.close()` method (confirmed present on the instance). On shutdown signal: stop the HTTP server from accepting new connections via `server.close()`, wait for in-flight requests to finish (via its callback), then call `db.close()`, then `process.exit(0)`. This directly protects against the risk of an abrupt kill leaving the SQLite file in a partially-written state mid-transaction.
- Alternative considered: rely on OS/process manager to just kill the process. Rejected — this is the one piece of hardening that's not generic best practice but specifically mitigated by this app's synchronous single-file database.
- Implementation note: the shutdown sequence itself is extracted into a standalone `gracefulShutdown(server, db): Promise<void>` (`src/shutdown.ts`), independent of `process.on(...)`/`process.exit`. `src/server.ts` wires signal handlers that call it and then exit. This keeps the sequence unit-testable without needing to actually deliver an OS signal in a test.

## Risks / Trade-offs

- [In-memory rate-limit store resets on every process restart] → Acceptable: this app is explicitly single-instance, and a restart clearing counters is a minor, expected trade-off, not a correctness issue.
- [`helmet` defaults may be stricter than needed for a simple demo, e.g. certain caching headers] → Low risk given the app's simplicity; can be tuned later if a specific header causes an issue.
- [Structured logging to stdout only, no log aggregation/rotation] → Acceptable given the explicit non-goal of operational/deployment infrastructure; stdout is the right target for a process that may be run under any external log collector later.
- [End-to-end `SIGTERM`/`SIGINT` delivery cannot be reliably verified via automated test on Windows] → `child_process.kill('SIGINT')` does not deliver a catchable signal to a Node child process on Windows (confirmed via isolated repro: the child is terminated directly, its `process.on('SIGINT', ...)` handler never runs). Mitigated by testing the `gracefulShutdown` sequence directly (it is invoked the same way regardless of what triggers it) rather than depending on OS signal delivery in CI/tests. On Linux/macOS, or a real Ctrl+C in a console on any platform, signal delivery works as expected — this is a test-environment limitation, not a runtime one.
