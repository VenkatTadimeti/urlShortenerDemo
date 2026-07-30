## 1. Project scaffolding

- [x] 1.1 Install dependencies from existing `package.json` (`npm install`) — required switching active Node to v24.3.0 (via nvm) after native compile of `better-sqlite3` failed under Node v26; `better-sqlite3` subsequently dropped in favor of `node:sqlite` (see design.md)
- [x] 1.2 Add `tsconfig.json` and base ESLint config consistent with the `lint`/`build` scripts already in `package.json`
- [x] 1.3 Create `data/` directory for the SQLite file and add it to `.gitignore`

## 2. Database layer

- [x] 2.1 Create SQLite connection module using `node:sqlite` (`DatabaseSync`), pointed at `data/urls.sqlite`
- [x] 2.2 Create `urls` table (via migration or startup `CREATE TABLE IF NOT EXISTS`) with columns `id`, `code` (UNIQUE), `long_url` (UNIQUE), `created_at`
- [x] 2.3 Implement `findByLongUrl(longUrl)` and `findByCode(code)` lookup functions
- [x] 2.4 Implement `insertUrl(code, longUrl)` with handling for unique-constraint violations on both `code` and `long_url`

## 3. Shorten endpoint

- [x] 3.1 Define zod schema validating request body as `{ url: string }` where `url` is an absolute `http`/`https` URL
- [x] 3.2 Implement `POST /shorten`: validate input, look up existing mapping by exact `long_url` match, return 200 with existing code on hit
- [x] 3.3 On miss, generate a code with `nanoid()`, insert, retry generation on `code` collision, return 201 with new code
- [x] 3.4 Handle the race where a concurrent insert wins on `long_url` — re-query and return 200 with the winning code instead of erroring
- [x] 3.5 Return 400 with a clear error body for validation failures

## 4. Redirect endpoint

- [x] 4.1 Implement `GET /:shortcode`: look up code, 302 redirect to `long_url` on hit
- [x] 4.2 Return 404 for unknown short codes

## 5. Demonstrator page

- [x] 5.1 Create static HTML page (served from a `public/` directory via Express static middleware) with a form for entering a long URL
- [x] 5.2 Add vanilla JS to submit the form via `fetch` to `POST /shorten` and render the returned short code/URL
- [x] 5.3 Render a clickable link (`<a href="/:shortcode">`) pointing at the real redirect endpoint so clicking it exercises `GET /:shortcode` directly
- [x] 5.4 Handle and display validation errors from the shorten API in the page

## 6. Server wiring

- [x] 6.1 Create `src/server.ts` wiring Express app: JSON body parsing, static file serving, the two routes, and app listen on a configurable port
- [x] 6.2 Confirm `npm run dev` and `npm run build && npm start` both serve the app end to end

## 7. Tests

- [x] 7.1 Set up test database isolation (separate SQLite file or in-memory DB per test run, not `data/urls.sqlite`)
- [x] 7.2 Test: shortening a new URL returns 201 and a unique code
- [x] 7.3 Test: re-shortening the same exact URL returns 200 and the same code as before, with no duplicate row created
- [x] 7.4 Test: two different URLs never receive the same code
- [x] 7.5 Test: shortening an invalid/malformed URL returns 400
- [x] 7.6 Test: `GET /:shortcode` for a known code returns a 302 redirect to the correct long URL
- [x] 7.7 Test: `GET /:shortcode` for an unknown code returns 404
- [x] 7.8 Test: a URL differing only by trailing slash or casing is treated as distinct (gets its own code)

## 8. Validation

- [x] 8.1 Run `npm run lint` and fix any issues
- [x] 8.2 Run `npm test` and confirm all tests pass
- [x] 8.3 Manually verify the demo page end to end: shorten a URL, click the generated link, confirm redirect lands on the original URL
