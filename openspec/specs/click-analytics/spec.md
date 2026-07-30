## Purpose

Records click events for redirected short links and exposes aggregate click counts (total and last-30-days) per shortcode, so link usage is visible without affecting redirect behavior.

## Requirements

### Requirement: Record click events on redirect
The system SHALL record a click event whenever a short code is successfully resolved and redirected, capturing at minimum the timestamp of the click. Referrer, user agent, and client IP SHALL be captured when available, but are not required for the click to be recorded.

#### Scenario: Click recorded with full metadata
- **WHEN** a client with a `Referer` header and a `User-Agent` header requests a known short code
- **THEN** a click event is recorded with the short code, timestamp, referrer, user agent, and client IP

#### Scenario: Click recorded with missing optional metadata
- **WHEN** a client without a `Referer` header requests a known short code
- **THEN** a click event is still recorded with the short code and timestamp, with the referrer field absent

### Requirement: Click recording never affects the redirect
The system SHALL send the redirect response independently of click recording. A failure while recording a click SHALL NOT cause the redirect request to fail, delay perceptibly, or return an error to the client.

#### Scenario: Click recording fails silently to the client
- **WHEN** a known short code is requested and the click-recording step raises an error
- **THEN** the client still receives a 302 redirect to the original URL, and the error is logged server-side, not returned to the client

### Requirement: Aggregate click analytics endpoint
The system SHALL expose a `GET /analytics` endpoint returning, for every shortcode currently in the system, the shortcode, its original long URL, its total click count, and its click count over the last 30 days (a rolling 30×24-hour window ending now).

#### Scenario: Analytics includes all shortcodes
- **WHEN** a client requests `GET /analytics`
- **THEN** the response includes one entry per shortcode in the system, including shortcodes with zero recorded clicks

#### Scenario: Total and 30-day counts reflect recorded clicks
- **WHEN** a shortcode has clicks recorded both within and outside the last 30 days
- **THEN** its total click count includes all recorded clicks, and its last-30-days count includes only clicks with a timestamp within the last 30 days

#### Scenario: Analytics entry includes the original URL
- **WHEN** a client requests `GET /analytics`
- **THEN** each entry includes the long URL that shortcode was created for

### Requirement: Analytics demo page
The system SHALL serve a static page that fetches the analytics endpoint and displays, for each shortcode, its short code (as a clickable link to that shortcode's redirect endpoint), total clicks, and last-30-days clicks in a table.

#### Scenario: Analytics page renders current data
- **WHEN** a person opens the analytics demo page
- **THEN** the page displays a table row for every shortcode returned by the analytics endpoint, showing its short code, total clicks, and last-30-days clicks

#### Scenario: Clicking a short code from the analytics page follows the redirect
- **WHEN** a person clicks a short code link on the analytics page
- **THEN** the browser navigates to that shortcode's `GET /:shortcode` endpoint and is redirected to the original long URL

### Requirement: Rate limiting on analytics requests
The system SHALL apply per-IP rate limiting to `GET /analytics`, rejecting requests over a configurable threshold (default 10 requests per minute per IP) with a 429 status.

#### Scenario: Requests within the limit succeed normally
- **WHEN** a client submits requests to `GET /analytics` at or below the configured rate limit
- **THEN** each request is processed normally per the existing analytics behavior

#### Scenario: Requests over the limit are rejected
- **WHEN** a client exceeds the configured rate limit for `GET /analytics` within the current window
- **THEN** the system responds with a 429 status and does not process the request further
