# WASP Cloudflare Worker — HMAC ingestion hotfix (December 10, 2026)

## Symptom

Android or an HTTP client POSTs successfully to:

`https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry`

But returns `503 {"error":"Ingestion unavailable"}`, and `wrangler tail playy` logs:

`Telemetry ingestion error TypeError: Missing field "hash" in "algorithm".`

## Root cause and fix

`crypto.subtle.importKey()` for HMAC requires a hash algorithm specification. The Worker previously passed the string `HMAC` alone. It now passes `{name:'HMAC',hash:'SHA-256'}`.

## Deployment

1. Replace `worker/android-telemetry.js` in the existing **playy** GitHub repository (the other two files in this hotfix are tests and documentation).
2. Keep existing D1 binding `ANDROID_TELEMETRY`, database ID, and `TELEMETRY_HASH_SECRET` secret unchanged.
3. Commit/push to the branch connected to Cloudflare (or deploy from a synchronized local checkout using `npx.cmd wrangler deploy`).
4. Confirm the Cloudflare GitHub build succeeded.
5. Start `npx.cmd wrangler tail playy --format pretty`, then launch the installed WASP Android app while online. A successfully accepted first report should return HTTP 200 and increment aggregate stats.
6. Check `https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry/stats?period=weekly`. If you submit a synthetic test event, it will be recorded in real production statistics, so prefer testing from the real app.

**No changes** to the Android APK, client event payload, DB schema, existing hash key, or website layout. Keep telemetry pointed to `workers.dev`, independent of `playy.online`.

## Release title

`playy — Android telemetry ingestion HMAC-SHA-256 hotfix`

## Release notes

Fixed HTTP 503 responses on native Android telemetry POST events by supplying the required SHA-256 hash algorithm when importing an HMAC key. Preserves Worker-side hashing of installation IDs, event deduplication, the D1 schema, dashboard routes, and app-only reporting architecture. No migration or secret rotation. Offline JavaScript tests exercise first launch, duplicate rejection and higher-version update reports; production Cloudflare deployment and real-device ingestion require verification after the push.
