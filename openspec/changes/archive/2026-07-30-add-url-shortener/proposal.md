## Why

There is no URL shortener yet in this repository. We need a minimal, fully local end-to-end system: submit a long URL, get back a short code, and follow that code to redirect back to the original URL — with a simple page to demo the whole flow without needing a separate API client.

## What Changes

- Add a `POST /shorten` API that accepts a long URL and returns a short code, backed by SQLite (Node's built-in `node:sqlite` module — no native dependency to compile).
- Shortening is idempotent per long URL: submitting the same long URL again returns the same short code instead of minting a new one (enforced via a unique constraint on the stored long URL, not just an app-level check).
- Add a `GET /:shortcode` route that looks up the short code and issues a redirect (302) to the original long URL, or a 404 if the code is unknown.
- Add a static demonstrator page (served by the same Express app) with a plain form to submit a URL, a result display showing the generated short code/URL, and a link to click through and follow the redirect.
- Validate incoming URLs with `zod` (must be a well-formed absolute `http`/`https` URL).
- Persist data in a local SQLite file so the whole system runs from a single local process with no external services.

## Capabilities

### New Capabilities
- `url-shortening`: Accepting a long URL, generating/reusing a unique short code, and persisting the mapping.
- `url-redirect`: Resolving a short code back to its original long URL and redirecting the client.
- `shortener-demo-ui`: A static page that exercises both APIs as a manual end-to-end validator.

### Modified Capabilities
(none — greenfield project, no existing specs)

## Impact

- New Express server (`src/server.ts`) and route handlers for `POST /shorten` and `GET /:shortcode`.
- New SQLite schema/database file (e.g. `data/urls.sqlite`, gitignored) with a `urls` table holding unique indexes on both `code` and `long_url`.
- New static demo page under a `public/` (or similar) directory served by Express.
- Dependencies: `express`, `nanoid`, `zod`; persistence via Node's built-in `node:sqlite` (requires Node ≥ 22.5, no separate package); dev tooling: `jest`, `supertest`, `ts-node-dev`, `typescript`, `eslint`.
- `better-sqlite3` was scaffolded initially but dropped: its native addon has no prebuilt binary for newer Node versions (e.g. v26) and fails to compile from source against those V8 APIs on Windows, which would break the "just clone and run" experience for anyone on a different Node install. `node:sqlite` has no native compile step at all.
- No breaking changes — this is net-new functionality in a project with no prior implementation.
