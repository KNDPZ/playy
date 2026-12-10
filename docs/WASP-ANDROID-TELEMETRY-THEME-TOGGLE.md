# WASP Android telemetry — theme, disclosure and period fix

## Changes
- Public telemetry remains at `/wasp#wasp-android`, inside the official Android announcement; there is no separate product page.
- A themed **How popular are we getting? / View install telemetry** button appears at the bottom of the Android promotion. The panel is **collapsed by default**; pressing the same button again hides it.
- The public panel honors playy.online light and dark design tokens, with its own graph, themed controls and mobile responsive layout.
- Date tabs are **Daily, Weekly, Monthly, Yearly, All time**. Time buckets represent **24 hours, 7 days, 30 days, 12 months, and the complete database history** respectively.
- The server-side yearly aggregation also changes from **19** to **12** monthly buckets. Existing D1 tables and stored events are untouched.
- Statistics are fetched only after the visitor expands the panel, using a read-only GET endpoint on the persistent `workers.dev` address. The website cannot initiate device reports.
- The totals shown are **all-time** totals; range selection changes the graph, not the all-time totals.

## Deploy
1. Extract **update-only ZIP** at the root of the *current* `playy` repository (root includes `src/`, `worker/`, `public/` and `wrangler.jsonc`). Replace included files without deleting other website files.
2. Commit and push to the Cloudflare-connected branch, or deploy with `npx wrangler deploy` from the correct project directory. Cloudflare build command: `npx wrangler deploy`.
3. No D1 migration or secret update needed. Do not recreate `wasp-android-telemetry`, do not run the older migrations again, and do not touch `musicwebapp-db`.
4. Open `https://playy.kirbydepaz1236834.workers.dev/wasp#wasp-android`, confirm panel is hidden; click the new button; switch Yearly and confirm 12 monthly buckets; click again to hide. Repeat on `https://playy.online/wasp#wasp-android`.
5. Verify `/api/wasp-android/telemetry/stats?period=yearly` returns **12** buckets. If a proxy/cache still shows the old script, hard refresh and inspect the deployed Worker version.

## Scope and testing
- Website + Worker only: no Android app code or APK is changed by this update.
- Node syntax checks and scripted source/API regression checks included. Actual Cloudflare production deployment and real Android device reporting were not performed here.

## Copy-ready GitHub Release
**Title:** `playy — WASP Android Telemetry Theme, Collapsible Panel & 12-Month Yearly View`

**Description:**
Public Android telemetry now lives in a collapsed, themed panel at the bottom of the existing WASP Android announcement on `/wasp`. The toggle opens and hides the graph. The updated graph includes Daily, Weekly, Monthly, Yearly (12 months), and All time views; the API now produces 12 calendar-month buckets for the Yearly period. Retains the D1 database, aggregate-only website reads, Worker API routes, Android download links and all other product pages. No database migration or Android APK rebuild required. Validated with automated checks; live deployment still required.
