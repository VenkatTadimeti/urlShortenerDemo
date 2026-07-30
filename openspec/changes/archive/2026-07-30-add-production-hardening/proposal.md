## Why

The app has been built and validated purely as a local demo: no rate limiting, no security headers, ad-hoc `console.log`/`console.error` for all output, no health check, and no graceful shutdown of the SQLite connection. Before deploying it anywhere, it needs baseline production hardening — while deliberately staying a single local process (no external database, no multi-instance/horizontal scaling, no containerization pipeline).

## What Changes

- Add centralized Express error-handling middleware: all errors funnel through one place, respond with the existing `{ error: string }` shape, and never leak stack traces to the client.
- Replace ad-hoc `console.log`/`console.error` calls with structured (JSON) logging, including a request log line (method, path, status, duration) for every request.
- Add a `GET /health` endpoint returning `{ status: 'ok' }`, including a quick DB check (e.g. `SELECT 1`) to confirm the SQLite connection is alive.
- Add security headers via `helmet` with its default configuration.
- Add per-IP rate limiting (`express-rate-limit`) to `POST /shorten` and `GET /analytics`, defaulting to 10 requests/minute per IP, configurable via an environment variable rather than hardcoded. `GET /:shortcode` (the redirect path) is explicitly NOT rate-limited, since throttling redirects would defeat the purpose of a link shortener.
- Add a graceful shutdown handler: on `SIGTERM`/`SIGINT`, stop accepting new connections and explicitly close the SQLite database handle (`db.close()`) before exiting, to protect against corruption from an abrupt kill mid-write.
- Confirm and document that `npm audit --omit=dev` reports zero vulnerabilities in production dependencies (already verified: 0). DevDependency-only vulnerabilities (eslint/jest tooling, never shipped in the running server) are explicitly out of scope for this change.

## Capabilities

### New Capabilities
- `production-hardening`: Cross-cutting operational concerns — centralized error handling, structured logging, health check, and graceful shutdown — that aren't owned by any single existing feature capability.

### Modified Capabilities
- `url-shortening`: `POST /shorten` gains per-IP rate limiting; requests over the configured threshold receive a 429 response instead of being processed.
- `click-analytics`: `GET /analytics` gains the same per-IP rate limiting behavior.

## Impact

- New Express middleware: error handler, `helmet`, `express-rate-limit` (applied selectively per-route, not globally), structured request logging.
- New `GET /health` route.
- New `SIGTERM`/`SIGINT` handlers in `src/server.ts`, plus explicit `db.close()`.
- New dependencies: `helmet`, `express-rate-limit`, and a minimal structured-logging approach (either a small logger utility or a lightweight library — decided in design.md).
- New environment variable(s) for rate-limit configuration (default 10 req/min).
- No breaking changes to existing successful-path response shapes; the only new client-visible behavior is 429 responses under rate limiting and the new `/health` endpoint.
- Explicitly out of scope: horizontal scaling, swapping the persistence layer, containerization/deployment pipeline, and fixing devDependency-only `npm audit` findings.
