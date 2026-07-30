## Why

Right now every redirect is a black box — there's no visibility into which short links are actually used. Adding lightweight, best-effort click tracking lets us answer "how many times was this link clicked, and how recently" without risking the redirect itself or adding noticeable latency to it.

## What Changes

- Every successful `GET /:shortcode` redirect is recorded as a click event (timestamp mandatory; referrer, user agent, and IP captured when available) in a new `clicks` table, separate from the `urls` table.
- Click recording happens **after** the redirect response is sent (fire-and-forget) and never causes the redirect to fail, slow down meaningfully, or surface an error to the client. Any failure while recording a click is logged to the console and otherwise swallowed.
- Add a `GET /analytics` endpoint returning, for every shortcode in the system, its total click count and its click count over the last 30 days (rolling window, not calendar-month), including shortcodes with zero clicks.
- Add a static analytics demo page (linked from the existing demo page) that fetches `/analytics` and renders the results as an HTML table.
- `GET /analytics` also returns each shortcode's original long URL (`longUrl`), and the analytics page renders the short code as a clickable link to `GET /:shortcode` (previously it rendered as plain text — no working link existed).
- The home page (`public/index.html`) gains a table listing every shortcode as a clickable link alongside its original long URL, sourced from the same `/analytics` data.

## Capabilities

### New Capabilities
- `click-analytics`: Recording click events for redirects and exposing aggregate click counts (total and last-30-days) per shortcode via an API and a demo page.

### Modified Capabilities
- `url-redirect`: The redirect requirement is extended to note that a successful redirect also triggers best-effort click recording, and that recording failures never affect the redirect response.
- `shortener-demo-ui`: The demo page now also lists every shortcode (as a clickable link) with its original long URL, not just the shorten form.

## Impact

- New `clicks` table (`code`, `clicked_at`, `referrer`, `user_agent`, `ip`), indexed on `code` so per-code aggregation (`COUNT(*)`, optionally filtered by `clicked_at`) stays cheap regardless of overall table size.
- Modified `GET /:shortcode` handler: unchanged redirect behavior, plus a fire-and-forget click-recording call after the response is sent.
- New `GET /analytics` route and a new static `public/analytics.html` page, linked from `public/index.html`.
- `GET /analytics` response gains a `longUrl` field per entry.
- `public/index.html` gains a shortcode listing table; `public/analytics.html`'s existing table gains a working link on the short code cell.
- No breaking changes to existing endpoints or response shapes.
