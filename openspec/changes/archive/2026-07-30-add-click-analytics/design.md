## Context

Builds on the existing `url-shortening`/`url-redirect` implementation (`src/db.ts`, `src/routes.ts`, `src/app.ts`), which uses `node:sqlite`'s synchronous `DatabaseSync` API — every `.run()`/`.get()` call blocks the event loop until SQLite finishes. See proposal.md for motivation. This design covers the click event schema, how recording is decoupled from the redirect response, and how the analytics aggregation is computed.

## Goals / Non-Goals

**Goals:**
- Redirect behavior and latency are unaffected by click recording, even when recording fails.
- Total and last-30-days click counts are computed directly from the event log (no separate counter column), and remain cheap as the table grows.
- Minimal new surface area: one new table, one new route, one new static page.

**Non-Goals:**
- No IP geolocation, bot filtering, or dedup of repeated clicks from the same client.
- No pagination or per-shortcode analytics endpoint — the list endpoint returns everything, matching the current single-tenant local-demo scope.
- No retention/cleanup policy for click history.
- `GET /analytics` is not becoming a general-purpose "list links" API — `longUrl` is added because it's already in hand when computing click stats, not because this endpoint is meant to serve arbitrary link-management use cases.

## Decisions

**Event log, no counter column.**
A `clicks` table with one row per click, rather than an incrementing counter on `urls`. This is the only shape that can answer "clicks in the last 30 days" retroactively, since a counter has no memory of *when* each click happened. Total clicks becomes `COUNT(*) WHERE code = ?`; last-30-days becomes the same query plus `AND clicked_at >= datetime('now', '-30 days')`. With an index on `clicks(code)`, both are index range scans over just that shortcode's rows, not a scan of the whole table — efficiency scales with clicks-per-code, not total clicks across all codes.

```sql
CREATE TABLE clicks (
  id          INTEGER PRIMARY KEY,
  code        TEXT NOT NULL,
  clicked_at  TEXT NOT NULL DEFAULT (datetime('now')),
  referrer    TEXT,
  user_agent  TEXT,
  ip          TEXT
);
CREATE INDEX idx_clicks_code ON clicks(code);
```
No foreign key constraint to `urls.code` — SQLite FKs are off by default and enforcing one adds a lookup on every insert for no behavior this design needs (an orphaned click row for a deleted shortcode is harmless here, since nothing deletes shortcodes).

**Fire-and-forget: redirect first, record after, synchronously.**
```
router.get('/:shortcode', (req, res) => {
  const record = store.findByCode(req.params.shortcode);
  if (!record) { res.status(404)...; return; }

  res.redirect(302, record.long_url);

  try {
    recordClick(clickStore, record.code, {
      referrer: req.get('referer'),
      userAgent: req.get('user-agent'),
      ip: req.ip,
    });
  } catch (err) {
    console.error('failed to record click', err);
  }
});
```
Because `DatabaseSync` is synchronous, there is no true async I/O to defer — the insert still runs on the main thread and briefly blocks the event loop either way. What matters is *ordering*: `res.redirect()` is called and the response is flushed to the client before the click insert runs, so the click-recording step cannot delay or fail the client-visible redirect. This is "doesn't sit in the request's critical path," not "doesn't cost any CPU time" — worth being precise about, since it's a real limitation of an in-process synchronous DB rather than a true fire-and-forget queue.
- Alternative considered: `setImmediate(() => recordClick(...))` to push the insert to the next event loop tick. Rejected as unnecessary — it doesn't change the blocking nature of `DatabaseSync`, and only adds a layer of indirection for no measurable benefit at local-demo scale.
- Alternative considered: an in-memory queue with periodic batch flush. Rejected as over-engineering for "bare minimum" analytics on a local single-process demo.

**Failure handling: catch and `console.error`, never rethrow.**
Matches the "never fail the redirect" requirement while still surfacing a signal for debugging, rather than swallowing errors invisibly.

**30-day window: rolling, not calendar-based.**
`datetime('now', '-30 days')` — a moving 30×24-hour cutoff — rather than "since the 1st of the month 30 days ago." Simpler, avoids month-boundary edge cases, and matches the plain-English reading of "last 30 days."

**Analytics endpoint: single list, includes zero-click shortcodes.**
`GET /analytics` computes, for every row in `urls`, its total and 30-day click counts via a `LEFT JOIN`-style aggregation (or one query per shortcode over a small local dataset — either is fine at this scale) so shortcodes with no clicks yet still appear with `0`/`0` rather than being omitted.

**Analytics endpoint also returns `longUrl`; analytics page and home page both consume it.**
`ClickStats` (returned per shortcode by `GET /analytics`) gains a `longUrl` field, populated from the `UrlRecord` already fetched via `store.listAll()` in the same handler — no extra query, since the handler already has each `UrlRecord` in hand before calling `clickStore.getStats(url.code)`. This one field serves two UI needs: the analytics page can now render the short code as a real `<a href="/{code}">` link (previously it rendered as plain `<code>` text with no link at all — an oversight, not a deliberate choice), and the home page (`public/index.html`) can render a table of every shortcode + its original URL without needing a separate endpoint.
- Alternative considered: a dedicated `GET /links` endpoint returning just `{ code, longUrl }` pairs, decoupled from click stats. Rejected — `GET /analytics` already returns one row per shortcode with `code` in hand; adding one field is simpler than introducing and maintaining a second endpoint that returns almost the same rows.

## Risks / Trade-offs

- [`DatabaseSync` inserts still consume main-thread time per click, even after the redirect is sent] → Acceptable at local-demo scale; a future move to a truly async driver or worker thread would be needed only if click volume ever became a real concern.
- [No dedup/bot-filtering means repeated clicks from the same reload inflate counts] → Out of scope per Non-Goals; a demo doesn't need this rigor.
- [`req.ip` will show `127.0.0.1`/`::1` for all local testing, since there's no reverse proxy] → Expected; not a bug, just a property of running locally.
