## ADDED Requirements

### Requirement: Rate limiting on analytics requests
The system SHALL apply per-IP rate limiting to `GET /analytics`, rejecting requests over a configurable threshold (default 10 requests per minute per IP) with a 429 status.

#### Scenario: Requests within the limit succeed normally
- **WHEN** a client submits requests to `GET /analytics` at or below the configured rate limit
- **THEN** each request is processed normally per the existing analytics behavior

#### Scenario: Requests over the limit are rejected
- **WHEN** a client exceeds the configured rate limit for `GET /analytics` within the current window
- **THEN** the system responds with a 429 status and does not process the request further
