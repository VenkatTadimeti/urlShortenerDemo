## ADDED Requirements

### Requirement: Rate limiting on shorten requests
The system SHALL apply per-IP rate limiting to `POST /shorten`, rejecting requests over a configurable threshold (default 10 requests per minute per IP) with a 429 status.

#### Scenario: Requests within the limit succeed normally
- **WHEN** a client submits requests to `POST /shorten` at or below the configured rate limit
- **THEN** each request is processed normally per the existing shortening behavior

#### Scenario: Requests over the limit are rejected
- **WHEN** a client exceeds the configured rate limit for `POST /shorten` within the current window
- **THEN** the system responds with a 429 status and does not process the request further
