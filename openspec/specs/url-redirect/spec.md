## Purpose

Lets anyone visit a previously generated short code and be redirected to the original long URL it represents.

## Requirements

### Requirement: Redirect to original URL
The system SHALL accept a short code via `GET /:shortcode` and redirect the client to the original long URL associated with it. A successful redirect SHALL also trigger best-effort click recording (see the `click-analytics` capability); recording is not required to complete, or to succeed, before or after the redirect response is sent.

#### Scenario: Known short code redirects
- **WHEN** a client requests a short code that exists in the system
- **THEN** the system responds with a 302 redirect to the original long URL

#### Scenario: Unknown short code
- **WHEN** a client requests a short code that does not exist in the system
- **THEN** the system responds with a 404 status and does not redirect, and no click event is recorded
