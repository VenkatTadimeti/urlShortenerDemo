## 1. Dependencies

- [x] 1.1 Add `helmet` and `express-rate-limit` to `package.json` dependencies

## 2. Centralized error handling

- [x] 2.1 Add an Express error-handling middleware (`(err, req, res, next)`), registered last in `src/app.ts`
- [x] 2.2 Ensure it responds with the existing `{ error: string }` shape and never includes a stack trace or internal detail in the response
- [x] 2.3 Ensure an unexpected thrown/forwarded error does not crash the process (verified by test in section 9)

## 3. Structured logging

- [x] 3.1 Add a small logging utility (e.g. `src/logger.ts`) emitting single-line JSON with level, message, fields, and timestamp
- [x] 3.2 Replace existing `console.log`/`console.error` calls (server startup, click-recording failure) with the structured logger
- [x] 3.3 Add request-logging middleware that logs method, path, status, and duration for every request

## 4. Health check

- [x] 4.1 Add `GET /health` returning `{ status: "ok" }` with a 200 status when a quick DB check (`SELECT 1`) succeeds
- [x] 4.2 Return a non-200 status if the DB check fails
- [x] 4.3 Register the health check route before the rate limiters, so it is never itself rate-limited (rate limiter is route-specific middleware, applied only to `/shorten` and `/analytics`, so `/health` is never subject to it)

## 5. Security headers

- [x] 5.1 Add `helmet` middleware with default configuration to the Express app

## 6. Rate limiting

- [x] 6.1 Add a rate limiter (via `express-rate-limit`) reading its per-minute threshold from an environment variable, defaulting to 10 requests/minute per IP
- [x] 6.2 Apply the rate limiter to `POST /shorten`
- [x] 6.3 Apply the rate limiter to `GET /analytics`
- [x] 6.4 Confirm `GET /:shortcode` is NOT rate-limited (verified by test in section 9)
- [x] 6.5 Confirm requests over the limit receive a 429 status and are not processed further (verified by test in section 9)

## 7. Graceful shutdown

- [x] 7.1 Add `SIGTERM`/`SIGINT` handlers in `src/server.ts`
- [x] 7.2 On signal: stop the HTTP server via `server.close()`, then call `db.close()`, then `process.exit(0)` — the sequence itself is extracted into a standalone `gracefulShutdown(server, db)` function (`src/shutdown.ts`) so it's independently testable, separate from the `process.on(...)`/`process.exit` wiring
- [x] 7.3 Confirm in-flight requests are allowed to finish before the process exits — verified at the code level (a test proves `gracefulShutdown` only resolves after `server.close()`'s callback fires, which is Node's own guarantee that in-flight connections finish first). End-to-end verification via an actual `SIGTERM`/`SIGINT` signal was attempted but is **not reliably testable on this Windows host**: `child_process.kill('SIGINT')` does not deliver a catchable signal to a Node child process on Windows (confirmed via isolated repro — the child is terminated directly rather than invoking its `process.on('SIGINT', ...)` handler). This is a known Windows/Node platform limitation, not a defect in the shutdown code; accepted as a testing limitation for this change.

## 8. Dependency audit

- [x] 8.1 Run `npm audit --omit=dev` and confirm it reports zero vulnerabilities (0 vulnerabilities across 81 production dependencies, including the two new ones)
- [x] 8.2 Document in the codebase (e.g. a brief note in README or a comment) that devDependency-only findings are a known, accepted gap out of scope for this change (added `README.md`)

## 9. Tests

- [x] 9.1 Test: an error thrown in a route handler is caught by the centralized handler and returns `{ error: string }` without crashing the process
- [x] 9.2 Test: `GET /health` returns 200 `{ status: "ok" }` when the DB is reachable
- [x] 9.3 Test: requests to `POST /shorten` beyond the configured rate limit receive a 429
- [x] 9.4 Test: requests to `GET /analytics` beyond the configured rate limit receive a 429
- [x] 9.5 Test: `GET /:shortcode` is unaffected by the rate limiter even after exceeding the `/shorten`/`/analytics` thresholds
- [x] 9.6 Test: security headers (from `helmet`) are present on responses

## 10. Validation

- [x] 10.1 Run `npm run lint` and fix any issues
- [x] 10.2 Run `npm test` and confirm all tests pass (25/25)
- [x] 10.3 Manually verify: rate limiting triggers a 429 after exceeding the threshold (confirmed live), `/health` reports ok (confirmed live), structured log lines appear for requests (confirmed live). Sending SIGINT to the running process to observe a clean exit could not be reliably demonstrated on this Windows host (see section 7.3) — the shutdown sequence itself is verified by an automated test instead.
