# url-shortener

A local URL shortener with click analytics.

## Running

```
npm install
npm run build
npm start
```

Or for development: `npm run dev`.

Environment variables:

- `PORT` — port to listen on (default `3000`)
- `DB_PATH` — path to the SQLite database file (default `data/urls.sqlite`)
- `RATE_LIMIT_PER_MINUTE` — per-IP rate limit for `POST /shorten` and `GET /analytics` (default `10`)

## Security

`npm audit --omit=dev` reports zero vulnerabilities in production dependencies. `npm audit` (without `--omit=dev`) reports findings in devDependencies only (`eslint`/`jest` tooling) — these never ship in the running server and are not addressed, since fixing them requires a semver-major `eslint` upgrade with no benefit to the deployed app.
