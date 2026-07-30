## Context

Greenfield project — `package.json` already scaffolds `express`, `nanoid`, `zod`, and a Jest/Supertest test setup, but no `src/` or `tests/` code exists yet. See proposal.md for motivation. This design covers the data model, code-generation, and routing approach needed to satisfy the `url-shortening`, `url-redirect`, and `shortener-demo-ui` specs.

Persistence uses Node's built-in `node:sqlite` module (`DatabaseSync`), not the `better-sqlite3` package originally scaffolded. `better-sqlite3`'s prebuilt binary did not cover the Node version available in this environment, and compiling it from source failed against that Node's V8 API (removed/renamed symbols like `v8::Object::GetPrototype`) plus an incompatible MSBuild/LTO linker flag. `node:sqlite` has no native addon and no compile step, which removes that failure mode entirely for anyone else running this project — at the cost of requiring Node ≥ 22.5 and living behind an `ExperimentalWarning` (SQLite in `node:sqlite` is still marked experimental as of Node 22–24, though stable enough for a local demo).

## Goals / Non-Goals

**Goals:**
- Single local process (`npm run dev` / `npm start`), single SQLite file, no external services.
- Idempotent shortening enforced at the data layer, not just in application logic.
- Short codes generated with `nanoid` defaults (no custom alphabet/length).

**Non-Goals:**
- URL normalization (trailing slashes, casing, query param ordering) — out of scope, see spec's exact-match requirement.
- Analytics, expiry, rate limiting, auth, or multi-user ownership of links.
- Any persistence backend other than SQLite.

## Decisions

**Data model: dual unique indexes on one `urls` table.**
```
urls(
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  long_url   TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)
```
- `code UNIQUE` guarantees two different long URLs can never resolve to the same redirect target.
- `long_url UNIQUE` is what makes idempotency a DB-level guarantee rather than a check-then-act race: even if two requests for the same URL arrive concurrently, the second insert fails on the constraint and the app falls back to a lookup instead of creating a duplicate.
- Alternative considered: app-level "SELECT then INSERT if missing" with no DB constraint. Rejected because it's race-prone (two concurrent requests for the same new URL could both pass the SELECT check) and the constraint is nearly free to add.

**Persistence: `node:sqlite` (`DatabaseSync`), not `better-sqlite3`.**
- No native addon to compile — eliminates the class of failure where a recipient's Node version lacks a prebuilt binary and the source build breaks against that version's V8 internals (see Context).
- API shape is similar to `better-sqlite3`: `db.exec(sql)` for DDL, `db.prepare(sql).run(...params)` / `.get(...params)` for DML/queries — synchronous, no callbacks/promises, so the rest of this design (lookup-first flow, retry-on-collision) is unaffected by the swap.
- Constraint violations surface as a plain `Error` with `code: 'ERR_SQLITE_ERROR'` and a message containing `UNIQUE constraint failed: <table>.<column>` — the app distinguishes a `code` collision from a `long_url` race by checking which column name appears in that message.
- Alternative considered: keep `better-sqlite3` and pin/document a compatible Node version instead. Rejected because it only documents around the risk rather than removing it, and the target audience for this demo (someone else running it locally) shouldn't need to match a specific Node version for a dependency to compile.

**Code generation: `nanoid()` with library defaults, retry on collision.**
- Generate a code, attempt insert; on a `code` uniqueness violation, regenerate and retry. Collisions are astronomically unlikely at default nanoid length, so a small bounded retry loop (e.g. 3 attempts) is sufficient rather than needing pre-allocation or a sequence-based scheme.
- Alternative considered: hash-based codes (e.g. truncated SHA of the URL). Rejected — reintroduces exactly the normalization/collision questions nanoid sidesteps, for no benefit given idempotency is already handled via the `long_url` unique index.

**Shorten flow (lookup-first, insert-on-miss):**
```
POST /shorten
  → validate body with zod (must be absolute http/https URL)
  → SELECT code FROM urls WHERE long_url = ?
      HIT  → 200 { code }
      MISS → generate nanoid, INSERT (code, long_url)
             → on unique violation on code: retry generate+insert
             → on unique violation on long_url (race): re-SELECT and return 200 { code }
             → success → 201 { code }
```

**Redirect flow:**
```
GET /:shortcode
  → SELECT long_url FROM urls WHERE code = ?
      HIT  → 302 redirect to long_url
      MISS → 404
```

**Demo page: static HTML+vanilla JS served by the same Express app, not a JS-driven redirect.**
- The "visit" affordance is a plain `<a href="/:shortcode">`, letting the browser hit the real redirect endpoint natively. This keeps the demo page an honest end-to-end validator of the actual `GET /:shortcode` behavior rather than a mock of it.
- Alternative considered: a small SPA/build step. Rejected as unnecessary complexity for a static form + result display.

**Persistence location: `data/urls.sqlite`, gitignored.**
- Keeps the working directory clean and makes "reset local state" as simple as deleting one file. Test suite should use a separate/in-memory database, not this file, to avoid cross-run pollution.

## Risks / Trade-offs

- [Two requests for the same brand-new URL race between the SELECT and INSERT] → Mitigated by the `long_url` unique constraint: the losing request's INSERT fails, and the app re-queries and returns the winner's code instead of erroring.
- [nanoid collision on `code` across unrelated URLs] → Mitigated by retrying generation on a unique-constraint violation; default nanoid length makes repeated collisions negligible for a local demo's scale.
- [SQLite file grows unbounded over time] → Acceptable for a local demo; no expiry/cleanup is in scope.
