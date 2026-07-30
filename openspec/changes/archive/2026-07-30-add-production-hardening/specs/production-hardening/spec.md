## Purpose

Provides the cross-cutting operational behavior needed to run this app as more than a throwaway local demo: consistent error responses, structured logs, a health check, and a clean shutdown — without introducing external infrastructure or multi-instance concerns.

## ADDED Requirements

### Requirement: Centralized error handling
The system SHALL handle all unhandled route errors in one place, responding with the existing `{ error: string }` JSON shape and never including a stack trace or internal error detail in the response body.

#### Scenario: Unexpected error returns a safe response
- **WHEN** a route handler throws or forwards an unexpected error
- **THEN** the client receives a JSON response with an `error` message and no stack trace, and the server process does not crash

### Requirement: Structured request logging
The system SHALL emit a structured (JSON) log line for every request, including at minimum the HTTP method, path, response status, and duration, and SHALL emit structured log lines for server-side errors and warnings instead of unstructured console output.

#### Scenario: Request produces a structured log line
- **WHEN** any request is handled, successfully or not
- **THEN** a single structured log line is emitted containing the method, path, status, and duration

### Requirement: Health check endpoint
The system SHALL expose a `GET /health` endpoint that returns a 200 status with `{ status: "ok" }` when the server and its database connection are functioning, and a non-200 status if the database is not reachable.

#### Scenario: Healthy system reports ok
- **WHEN** a client requests `GET /health` while the database is reachable
- **THEN** the system responds with a 200 status and `{ status: "ok" }`

### Requirement: Graceful shutdown
The system SHALL, upon receiving `SIGTERM` or `SIGINT`, stop accepting new connections and explicitly close the database connection before the process exits.

#### Scenario: Shutdown signal closes the database cleanly
- **WHEN** the process receives `SIGTERM` or `SIGINT`
- **THEN** the HTTP server stops accepting new connections, the database connection is explicitly closed, and the process then exits
