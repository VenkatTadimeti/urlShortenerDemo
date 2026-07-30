## 1. Click event storage

- [x] 1.1 Add `clicks` table (`id`, `code`, `clicked_at`, `referrer`, `user_agent`, `ip`) to the schema, with an index on `code`
- [x] 1.2 Implement a `ClickStore` (or equivalent) with `recordClick(code, { referrer, userAgent, ip })` that inserts one row
- [x] 1.3 Implement `getClickStats(code)` / a bulk equivalent returning `{ totalClicks, last30DaysClicks }` per shortcode via `COUNT(*)` queries against the `code` index

## 2. Redirect integration

- [x] 2.1 Update `GET /:shortcode` to call `res.redirect(302, ...)` first, then attempt click recording afterward
- [x] 2.2 Wrap the click-recording call in try/catch; on error, `console.error` and otherwise swallow — never affect the response already sent
- [x] 2.3 Pass through `referrer` (from `Referer` header), `user_agent` (from `User-Agent` header), and `ip` (from `req.ip`) when available; omit gracefully when absent
- [x] 2.4 Confirm no click is recorded for unknown short codes (404 path)

## 3. Analytics endpoint

- [x] 3.1 Implement `GET /analytics` returning an array of `{ code, totalClicks, last30DaysClicks }` for every shortcode in `urls`, including those with zero clicks (field named `code` for consistency with the rest of the API, not `shortCode`)
- [x] 3.2 Verify the last-30-days figure uses a rolling 30×24-hour window (`datetime('now', '-30 days')`), not calendar-month boundaries
- [x] 3.3 Add `longUrl` to the `GET /analytics` response, sourced from the `UrlRecord` already available in the handler (no extra query)

## 4. Analytics demo page

- [x] 4.1 Create `public/analytics.html` that fetches `GET /analytics` and renders the results as an HTML table (short code, total clicks, last-30-days clicks)
- [x] 4.2 Add a link to the analytics page from the existing demo page (`public/index.html`)
- [x] 4.3 Update `public/analytics.html` so the short code cell renders as a clickable `<a href="/{code}">` link instead of plain text

## 5. Tests

- [x] 5.1 Test: requesting a known short code still returns a 302 redirect even if click recording is forced to fail (e.g. inject a failing click store)
- [x] 5.2 Test: a successful redirect records a click with the correct short code and a timestamp
- [x] 5.3 Test: a redirect without `Referer`/`User-Agent` headers still records a click, with those fields absent/null
- [x] 5.4 Test: requesting an unknown short code does not create a click row
- [x] 5.5 Test: `GET /analytics` includes a shortcode with zero clicks, showing `0` for both totals
- [x] 5.6 Test: `GET /analytics` correctly separates clicks inside vs. outside the last 30 days for a given shortcode
- [x] 5.7 Test: `GET /analytics` response includes `longUrl` matching the shortcode's stored long URL

## 6. Validation

- [x] 6.1 Run `npm run lint` and fix any issues
- [x] 6.2 Run `npm test` and confirm all tests pass
- [x] 6.3 Manually verify end to end: shorten a URL, click through the redirect a few times, open the analytics page, and confirm the counts match, and confirm the short code link on the analytics page and the new home page listing both redirect correctly

## 7. Home page shortcode listing

- [x] 7.1 Update `public/index.html` to fetch `GET /analytics` and render a table listing every shortcode (as a clickable link to `/{code}`) alongside its original long URL
- [x] 7.2 Confirm the listing reflects newly shortened URLs after a page refresh (no live-update requirement, just correctness on reload)
