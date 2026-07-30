# AI Usage Log

Traceability record for AI-assisted work on this project: what was generated, edited, or
rejected, and why. Entries are in chronological order across the three OpenSpec changes
(`add-url-shortener`, `add-click-analytics`, `add-production-hardening`).

Each entry states **who caught the issue** — self-caught (AI identified its own defect
during subsequent testing/verification, without user intervention) or user-caught (the
engineer redirected, corrected, or overrode an AI proposal).

---

## 1. Engineering decision: `better-sqlite3` → `node:sqlite`

**Caught by:** self-caught (AI diagnosis, engineer made the call)

**What happened:** The project was scaffolded (prior to this session) with `better-sqlite3`
as the SQLite driver. During initial `npm install`, the native addon failed to compile:
no prebuilt binary existed for the active Node v26.3.0, and the source build broke against
that Node version's V8 API (`v8::Object::GetPrototype` and related symbols removed/renamed),
plus an incompatible MSBuild/LTO linker flag.

**AI's role:** Diagnosed the root cause fully (read the npm debug log, identified the specific
V8 API breakage and the linker flag issue) and laid out three concrete options — switch to a
different installed Node version, fix the native build toolchain, or swap the DB driver
entirely — with the trade-offs of each.

**Engineer's decision:** Chose to swap to Node's built-in `node:sqlite` module over the other
two options, specifically because the project's purpose included being handed to someone else
to run locally — a driver requiring no native compile step removes this entire failure class
for a future recipient on a different Node version, which the other two options (pin a Node
version, fix a Windows-specific toolchain) do not. This decision reshaped the data-access layer
(`src/db.ts`) and was carried forward into every subsequent change in the project.

---

## 2. Engineering decision: rate limiter refactored from singleton to per-instance factory

**Caught by:** self-caught, during test-writing for `add-production-hardening`

**What was generated:** The first implementation of `src/rateLimit.ts` exported a single,
module-level `rateLimiter` instance, created once at import time:

```ts
export const rateLimiter = rateLimit({ windowMs: 60_000, limit: requestsPerMinute, ... });
```

**Defect found:** While updating the existing test suite (`shorten.test.ts`, `redirect.test.ts`,
`analytics.test.ts`) to use the new `createApp` signature, it became clear this singleton would
be shared across **every test file in the Jest process** (Jest module caching means one import
= one instance for the whole run). With a default limit of 10 req/min and `shorten.test.ts`
alone making 8+ `/shorten` calls, the shared limiter would trip partway through the suite —
and *which* test failed would depend on run order, a classic flaky-test signature.

**Engineer's decision:** Directed that this be fixed as an architectural change, not a test
workaround (e.g., not "just add delays between tests") — the rate limiter should be a
per-app-instance concern, not global mutable state, consistent with how the rest of the app
already injects `UrlStore`/`ClickStore`/`db` per instance rather than as globals. Implemented
as `createRateLimiter(requestsPerMinute?)`, a factory instantiated per `createApp()` call.
Existing tests pass a high limit (10,000/min) to functionally disable limiting for tests not
targeting rate-limiting behavior; the dedicated `hardening.test.ts` suite uses small,
deliberate limits (2, 1) to test the 429 behavior precisely.

---

## 3. Graceful-shutdown test: race condition (self-caught, two failed attempts)

**Caught by:** self-caught, through actual test failures (not anticipated in advance)

**What was generated (attempt 1):** A test that fired a `POST /shorten` request via
`supertest` against a real listening server, then immediately called `gracefulShutdown(server, db)`
in the same tick, asserting the in-flight request still completed successfully.

**Defect found:** `ECONNREFUSED`. Diagnosed via an isolated repro outside Jest: `supertest`'s
`.send()` builds the request object synchronously, but the actual TCP connection is
established asynchronously on a later tick. `server.close()` (called immediately after) stops
the listener from accepting new connections before the test's own request had actually
connected — a genuine race in the *test*, not in the shutdown code being tested.

**What was generated (attempt 2):** Added a 50ms `setTimeout` before triggering shutdown, to
"give the request time to connect."

**Defect found:** Still flaky (`ECONNREFUSED` intermittently) — a fixed sleep is not a
synchronization primitive and doesn't reliably bound the race; it just makes it less likely.

**Rejected and replaced with:** Two separate, deterministic tests instead of one racy one:
1. A direct test that `gracefulShutdown(server, db)` closes the DB (querying the closed `db`
   throws) — no HTTP traffic involved, fully deterministic.
2. A test that spies on `server.close()` to confirm `gracefulShutdown` only resolves *after*
   `close()`'s own callback fires — proving the code correctly awaits Node's own connection-
   draining guarantee, rather than re-testing Node's guarantee itself (which is documented
   behavior, not this project's code to verify).

**Rationale:** Two failed attempts at a timing-based test is a signal to stop tuning delays and
instead test the actual code-level contract deterministically — a judgment call to change
approach rather than keep patching the same flaky strategy.

---

## 4. Windows `SIGINT`/`SIGTERM` delivery: acknowledged testing limitation, not a code defect

**Caught by:** self-caught, via direct experimentation before claiming task completion

**What happened:** After implementing graceful shutdown, the AI attempted to verify it
end-to-end by sending a real `SIGINT` to a running server process and observing a clean exit.
Multiple approaches failed to trigger the shutdown handler:
- Git-Bash `kill -INT <pid>` targeted the wrong PID (a subshell PID, not the actual Windows
  `node.exe` process) — diagnosed by cross-checking with `Get-NetTCPConnection` to find the
  real owning process.
- `child_process.kill('SIGINT')` from a Node wrapper script against the correct PID still did
  not invoke the handler — the child process exited with `signal: SIGINT` reported by the
  parent, but no "shutdown signal received" log line was ever emitted, meaning the handler
  itself never ran.

**Root cause confirmed via isolated repro:** A minimal script (`process.on('SIGINT', ...)`
in a spawned child, killed via `child.kill('SIGINT')`) reproduced the same failure outside the
project entirely — confirming this is a Node-on-Windows platform limitation (Windows has no
true POSIX signals; Node's signal emulation does not reliably deliver a catchable `SIGINT` to
a child process via `.kill()`, as opposed to a real Ctrl+C in an attached console).

**What was NOT done:** The AI did not claim "graceful shutdown verified end-to-end" once this
limitation was found, and did not silently drop the verification requirement either.

**Resolution:** Refactored the shutdown sequence into a standalone, directly-testable function
(`gracefulShutdown(server, db)` in `src/shutdown.ts`), separated from the `process.on(...)`/
`process.exit` wiring in `src/server.ts`. This makes the *logic* verifiable by a normal unit
test regardless of whether the *signal delivery* can be exercised in this environment. Both
`design.md` and `tasks.md` for `add-production-hardening` explicitly document this as an
accepted testing-environment limitation, not a resolved-and-hidden gap.

**Engineer instruction:** Told to treat this as "a valid testing limitation and leave it" —
confirming the scope boundary rather than continuing to chase a platform-level workaround.

---

## 5. IP-per-click display: engineer overrode the AI's recommended design

**Caught by:** user-caught (engineer rejected the AI's recommended option outright)

**What was proposed:** During exploration of two follow-up requests ("the analytics page
doesn't redirect" and "show the IP"), the AI recommended a specific design for showing IP data:
a new drill-down endpoint (`GET /analytics/:code/clicks`) returning full per-click records
(timestamp, referrer, user agent, IP), with the analytics page expanding to show them — labeled
explicitly as "(Recommended)" among three options via `AskUserQuestion`.

**Engineer response:** *"Ignore the IP part, I forgot my bad."* — rejected the recommended
option, and the entire feature request behind it, outright.

**Resolution:** No drill-down endpoint was built. The only follow-up work that proceeded was
the unrelated, already-agreed home-page listing change (`longUrl` field on `/analytics`,
clickable short-code links) — scoped down from the original two-part request to one part.

---

## 6. Engineering decision: `GET /:shortcode` explicitly excluded from rate limiting

**Caught by:** engineer-directed constraint, applied by the AI at design time

**What was considered:** While designing rate limiting for `add-production-hardening`, a
single rate limiter applied globally via `app.use(rateLimiter)` was the structurally simpler
of two options.

**Engineer's constraint:** During exploration, before any design was written, the engineer
established that redirects must not be throttled — a link shortener's redirect path is exactly
the traffic that's supposed to scale with usage, unlike the write/read-everything endpoints
(`/shorten`, `/analytics`). This constraint directly ruled out a global limiter.

**Resolution:** The rate limiter was applied per-route (`POST /shorten`, `GET /analytics` only),
with the rejected global-limiter alternative documented directly in `design.md`'s Decisions
section at design time. A dedicated test
(`does not rate-limit GET /:shortcode even after exceeding the shorten/analytics threshold`)
verifies the constraint holds in the shipped code.

---

## 7. Helmet's default CSP silently broke both demo pages' inline scripts

**Caught by:** user-caught (found by running the app, not by any automated test)

**What happened:** After `add-production-hardening` shipped `helmet()` with its default
configuration, both `public/index.html` and `public/analytics.html` appeared to hang on
"Loading…" indefinitely. The engineer reported this; initial investigation suspected a timing
issue (server not ready yet) and ruled that out via a fresh-clone reproduction that worked
correctly from the command line. The engineer then reported the same symptom persisting in
the browser after confirming the server had started.

**Root cause:** Both demo pages used inline `<script>` tags for all of their client-side logic.
Helmet's default Content-Security-Policy sets `script-src 'self'`, which blocks inline scripts
from executing at all (no nonce or hash was present to allowlist them). The pages' HTML and
CSS rendered correctly — only the JavaScript silently failed to run, which is why the API
worked fine when tested directly with `curl` but the pages themselves never called it.

**Resolution:** Both inline scripts were extracted to external files (`public/index.js`,
`public/analytics.js`), referenced via `<script src="...">`. This satisfies the default CSP's
`script-src 'self'` as-is — no CSP relaxation (`'unsafe-inline'`) was needed, since externally
hosted same-origin scripts are exactly what `'self'` already permits. Verified against a live
instance: both scripts return 200 with the correct content type, and the CSP header is
unchanged (still strict, no `unsafe-inline`).

**Note:** This was a real regression that shipped in the `add-production-hardening` change and
was only found afterward through actual manual use of the app, not by the test suite or the
"manually verify" step performed at the time (which checked headers were present, not that the
demo pages' own scripts still executed under them). `FINAL_ENGINEERING_SUMMARY.md`'s risk entry
for "helmet defaults may be stricter than a demo needs" is updated to reflect that this
specific risk did materialize, rather than remaining marked as untested.

---

## Summary

| # | What | Caught by | Outcome |
|---|---|---|---|
| 1 | `better-sqlite3` compile failure | AI diagnosed, **engineer decided** | Engineer chose `node:sqlite` over the other two options presented |
| 2 | Rate limiter as shared singleton | Self-caught (via test-writing) | **Engineer directed** an architectural fix, not a test workaround |
| 3 | Racy shutdown test (2 failed attempts) | Self-caught (via test failures) | Replaced with deterministic tests |
| 4 | Windows SIGINT not deliverable in test | Self-caught (via direct experimentation) | **Engineer instructed** to accept as a documented limitation and stop chasing it |
| 5 | IP-per-click drill-down design | **User-caught** | Rejected outright by engineer, feature dropped |
| 6 | Global rate limiter (design-time) | **Engineer's stated constraint** | Redirect-path-must-stay-unlimited rule ruled it out before implementation |
| 7 | Helmet CSP blocked both demo pages' inline scripts | **User-caught** (found by using the app) | Scripts extracted to external files; CSP kept strict |

Four of seven entries (1, 2, 4, 6) involved the engineer directly setting the constraint or
making the final call once the AI surfaced a diagnosis, option set, or defect. Two (5, 7) were
the engineer catching a problem directly — one an AI recommendation rejected outright, one a
real regression found through actual use of the app that the test suite and manual-verification
step at the time had not caught. One (3) was a self-corrected testing detail resolved without
engineer input.
