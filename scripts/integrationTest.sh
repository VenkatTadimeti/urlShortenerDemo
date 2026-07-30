#!/usr/bin/env bash
# Manual end-to-end smoke test for the url-shortener + click-analytics features.
# Starts the server, exercises every endpoint, prints results, then stops the server.
set -uo pipefail

PORT="${PORT:-3902}"
BASE="http://localhost:$PORT"
DB_PATH="data/manual-test.sqlite"

cd "$(dirname "$0")/.."

echo "==> Building"
npm run build

rm -f "$DB_PATH"

echo "==> Starting server on $BASE"
PORT="$PORT" DB_PATH="$DB_PATH" node dist/server.js &
SERVER_PID=$!

cleanup() {
  echo "==> Stopping server (pid $SERVER_PID)"
  kill "$SERVER_PID" 2>/dev/null
  wait "$SERVER_PID" 2>/dev/null
  rm -f "$DB_PATH"
}
trap cleanup EXIT

# Give the server a moment to come up.
for _ in $(seq 1 20); do
  curl -sS -o /dev/null "$BASE/" && break
  sleep 0.25
done

extract_code() {
  node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).code))"
}

echo ""
echo "=== 1. Shorten a new URL (expect 201) ==="
curl -sS -i -X POST "$BASE/shorten" -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/foo"}'
echo ""

echo ""
echo "=== 2. Re-shorten the same URL (expect 200, same code) ==="
curl -sS -i -X POST "$BASE/shorten" -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/foo"}'
echo ""

CODE=$(curl -sS -X POST "$BASE/shorten" -H "Content-Type: application/json" \
  -d '{"url":"https://example.com/foo"}' | extract_code)
echo ""
echo "Using code: $CODE"

echo ""
echo "=== 3. Redirect for known code (expect 302 to original URL) ==="
curl -sS -i "$BASE/$CODE"
echo ""

echo ""
echo "=== 4. Redirect for unknown code (expect 404) ==="
curl -sS -i "$BASE/does-not-exist"
echo ""

echo ""
echo "=== 5. Invalid URL to /shorten (expect 400) ==="
curl -sS -i -X POST "$BASE/shorten" -H "Content-Type: application/json" \
  -d '{"url":"not-a-url"}'
echo ""

echo ""
echo "=== 6. Demo page loads (expect 200) ==="
curl -sS -o /dev/null -w "status: %{http_code}\n" "$BASE/"

echo ""
echo "=== 7. Click through the redirect 3 times with varying headers ==="
curl -sS -o /dev/null -w "click1: %{http_code}\n" "$BASE/$CODE" -H "Referer: https://google.com" -A "test-agent-1"
curl -sS -o /dev/null -w "click2: %{http_code}\n" "$BASE/$CODE" -A "test-agent-2"
curl -sS -o /dev/null -w "click3: %{http_code}\n" "$BASE/$CODE"

echo ""
echo "=== 8. Unknown code should not add a click (expect 404, no new row) ==="
curl -sS -o /dev/null -w "status: %{http_code}\n" "$BASE/nope"

echo ""
echo "=== 9. Analytics endpoint (expect the code above with 4 clicks: 1 from step 3 + 3 from step 7, and longUrl present) ==="
curl -sS "$BASE/analytics"
echo ""

echo ""
echo "=== 10. Analytics demo page loads (expect 200) ==="
curl -sS -o /dev/null -w "status: %{http_code}\n" "$BASE/analytics.html"

echo ""
echo "=== 11. Demo page links to analytics page ==="
curl -sS "$BASE/" | grep -o 'analytics.html' && echo "found link" || echo "LINK MISSING"

echo ""
echo "=== 12. Analytics page and home page both fetch /analytics client-side to render clickable links ==="
# Both pages build their links via client-side JS from GET /analytics, so a
# static curl of the HTML never contains a literal href to a code. Instead,
# confirm each page's JS fetches /analytics and that /analytics has the data
# (code + longUrl) each page needs to render its link.
curl -sS "$BASE/analytics.html" | grep -oE "fetch\([\"']\/analytics[\"']\)" && echo "analytics page fetches /analytics" || echo "ANALYTICS PAGE FETCH CALL MISSING"
curl -sS "$BASE/" | grep -oE "fetch\([\"']\/analytics[\"']\)" && echo "home page fetches /analytics" || echo "HOME PAGE FETCH CALL MISSING"
curl -sS "$BASE/analytics" | grep -o "\"code\":\"$CODE\"" && echo "analytics data includes $CODE" || echo "ANALYTICS DATA MISSING CODE"
curl -sS "$BASE/analytics" | grep -o "\"longUrl\":\"https://example.com/foo\"" && echo "analytics data includes longUrl" || echo "ANALYTICS DATA MISSING longUrl"

echo ""
echo "==> Done"
