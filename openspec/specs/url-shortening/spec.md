## Purpose

Lets a client submit a long URL and receive a short code that uniquely identifies it, reusing the same code if that exact URL has already been shortened.

## Requirements

### Requirement: Shorten a URL
The system SHALL accept a long URL via `POST /shorten` and respond with a short code that can later be resolved back to that URL.

#### Scenario: Shorten a new URL
- **WHEN** a client submits a well-formed `http`/`https` URL that has not been shortened before
- **THEN** the system creates a new unique short code, persists the mapping, and returns the code with a 201 status

#### Scenario: Reject malformed input
- **WHEN** a client submits a request body missing the URL field, or a value that is not a well-formed absolute `http`/`https` URL
- **THEN** the system responds with a 400 status and does not create a mapping

### Requirement: Idempotent shortening per long URL
The system SHALL return the existing short code when the same exact long URL is submitted again, rather than creating a duplicate mapping.

#### Scenario: Re-shorten an already-shortened URL
- **WHEN** a client submits a long URL that exactly matches one already stored
- **THEN** the system returns the previously generated short code with a 200 status, and no new mapping is created

#### Scenario: Distinct URLs never share a code
- **WHEN** two different long URLs are shortened
- **THEN** each receives its own unique short code, and no two distinct long URLs ever resolve to the same code

### Requirement: Exact-match URL comparison
The system SHALL treat long URLs as identical only when their string representation matches exactly, without normalization (e.g. trailing slashes, case, or query parameter order are not reconciled).

#### Scenario: Trivially different URL is treated as new
- **WHEN** a client submits a long URL that differs from a stored URL only by a trailing slash or letter casing
- **THEN** the system treats it as a distinct URL and creates a new short code for it

### Requirement: Rate limiting on shorten requests
The system SHALL apply per-IP rate limiting to `POST /shorten`, rejecting requests over a configurable threshold (default 10 requests per minute per IP) with a 429 status.

#### Scenario: Requests within the limit succeed normally
- **WHEN** a client submits requests to `POST /shorten` at or below the configured rate limit
- **THEN** each request is processed normally per the existing shortening behavior

#### Scenario: Requests over the limit are rejected
- **WHEN** a client exceeds the configured rate limit for `POST /shorten` within the current window
- **THEN** the system responds with a 429 status and does not process the request further
