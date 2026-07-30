# API / Schema Reference

Base URL: `http://localhost:3000` (port configurable via `PORT`).

All responses are JSON except `GET /:shortcode`, which returns an HTTP redirect with no body.

---

## `GET /health`

Health check. Not rate-limited.

**Request:** no parameters, no body.

**Response — 200 OK** (database reachable):
```json
{ "status": "ok" }
```

**Response — 503 Service Unavailable** (database check failed):
```json
{ "status": "error" }
```

---

## `POST /shorten`

Create or retrieve a short code for a long URL. Rate-limited (see Rate Limiting below).

**Request body:**
```json
{ "url": "https://example.com/some/long/path" }
```

| Field | Type | Required | Constraints |
|---|---|---|---|
| `url` | string | yes | Must be a well-formed absolute URL using the `http` or `https` scheme |

**Response — 201 Created** (new URL, code generated):
```json
{
  "code": "3fk54OrkGKhAJMV-9szF3",
  "shortUrl": "http://localhost:3000/3fk54OrkGKhAJMV-9szF3",
  "originalUrl": "https://example.com/some/long/path"
}
```

**Response — 200 OK** (URL was already shortened — same `url` string submitted again returns
the existing code, not a new one):
```json
{
  "code": "3fk54OrkGKhAJMV-9szF3",
  "shortUrl": "http://localhost:3000/3fk54OrkGKhAJMV-9szF3",
  "originalUrl": "https://example.com/some/long/path"
}
```

| Field | Type | Description |
|---|---|---|
| `code` | string | The short code (nanoid-generated, default alphabet/length) |
| `shortUrl` | string | Fully-qualified short URL (`{protocol}://{host}/{code}`) |
| `originalUrl` | string | The submitted `url`, echoed back |

**Response — 400 Bad Request** (missing/invalid `url`):
```json
{ "error": "url must be a well-formed absolute URL" }
```
Other possible `error` messages from the same status: `"url is required"`,
`"url must use the http or https scheme"`.

**Response — 429 Too Many Requests** (rate limit exceeded):
```json
{ "error": "too many requests, please try again later" }
```

**Matching semantics:** a URL is considered "the same" only if it matches a previously stored
`url` as an exact string — no normalization (trailing slashes, casing, query parameter order are
all treated as distinct URLs).

---

## `GET /:shortcode`

Redirect to the long URL associated with `:shortcode`. Not rate-limited.

**Request:** `:shortcode` as a URL path segment, e.g. `GET /3fk54OrkGKhAJMV-9szF3`.

**Response — 302 Found** (known code):
- `Location` header set to the original long URL.
- No JSON body.
- As a side effect, a click event is recorded asynchronously after the response is sent
  (see Click Recording below) — this never affects the response itself.

**Response — 404 Not Found** (unknown code):
```json
{ "error": "short code not found" }
```
No click event is recorded for unknown codes.

---

## `GET /analytics`

Per-shortcode click statistics for every shortcode in the system. Rate-limited (see below).

**Request:** no parameters, no body.

**Response — 200 OK:**
```json
[
  {
    "code": "3fk54OrkGKhAJMV-9szF3",
    "totalClicks": 4,
    "last30DaysClicks": 4,
    "longUrl": "https://example.com/some/long/path"
  },
  {
    "code": "aBcDeFgHiJkLmNoPqRsTu",
    "totalClicks": 0,
    "last30DaysClicks": 0,
    "longUrl": "https://example.com/another-path"
  }
]
```

| Field | Type | Description |
|---|---|---|
| `code` | string | The short code |
| `totalClicks` | number | All-time recorded click count for this code |
| `last30DaysClicks` | number | Click count within a rolling 30×24-hour window ending now (not calendar-month) |
| `longUrl` | string | The original long URL for this code |

One entry is returned per shortcode currently in the system, including shortcodes with zero
recorded clicks.

**Response — 429 Too Many Requests:** same shape as `/shorten`'s 429 response.

---

## Error Response Shape

Every error response across every endpoint uses the same shape:

```json
{ "error": "<message>" }
```

This includes validation errors (400), not-found errors (404), rate-limit errors (429), and
unhandled server errors (500 — the message is always the fixed string
`"internal server error"` in this case; no stack trace or internal detail is ever included).

---

## Rate Limiting

Applies to `POST /shorten` and `GET /analytics` only. `GET /:shortcode` and `GET /health` are
never rate-limited.

- **Limit:** 10 requests per minute per IP by default.
- **Configurable via:** `RATE_LIMIT_PER_MINUTE` environment variable.
- **Window:** fixed 60-second window (`express-rate-limit` defaults).
- **Scope:** in-memory, per process — does not share state across multiple instances (this
  application runs as a single instance).
- **Response headers:** standard `RateLimit-*` headers are included (via `standardHeaders: true`);
  legacy `X-RateLimit-*` headers are not sent.

---

## Click Recording (side effect of `GET /:shortcode`)

Not a separate endpoint, but a schema worth documenting since it's stored data:

| Field | Type | Notes |
|---|---|---|
| `code` | string | The shortcode that was clicked |
| `clicked_at` | string (SQLite datetime) | Timestamp, always recorded |
| `referrer` | string or null | From the `Referer` request header, if present |
| `user_agent` | string or null | From the `User-Agent` request header, if present |
| `ip` | string or null | From Express's `req.ip` |

Recording happens after the 302 response has already been sent. If recording throws for any
reason, the error is logged and discarded — it never affects the client-visible response, and
no click is recorded for the failed attempt.

---

## Security Headers

All responses include `helmet`'s default security headers (e.g. `X-Content-Type-Options: nosniff`,
`X-DNS-Prefetch-Control: off`, and others per `helmet`'s current default set). No custom CSP
configuration is applied.

---

## Data Model

```sql
CREATE TABLE urls (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  long_url   TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE clicks (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL,
  clicked_at TEXT NOT NULL DEFAULT (datetime('now')),
  referrer   TEXT,
  user_agent TEXT,
  ip         TEXT
);

CREATE INDEX idx_clicks_code ON clicks(code);
```

`urls.code` and `urls.long_url` both carry unique constraints — the former guarantees no two
long URLs ever share a redirect target, the latter is what makes `POST /shorten` idempotent per
input URL. `clicks` has no foreign key to `urls` (SQLite foreign keys are off by default and
none is enforced here).
