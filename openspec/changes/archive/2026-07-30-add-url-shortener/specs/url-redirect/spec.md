## Purpose

Lets anyone visit a previously generated short code and be redirected to the original long URL it represents.

## ADDED Requirements

### Requirement: Redirect to original URL
The system SHALL accept a short code via `GET /:shortcode` and redirect the client to the original long URL associated with it.

#### Scenario: Known short code redirects
- **WHEN** a client requests a short code that exists in the system
- **THEN** the system responds with a 302 redirect to the original long URL

#### Scenario: Unknown short code
- **WHEN** a client requests a short code that does not exist in the system
- **THEN** the system responds with a 404 status and does not redirect
