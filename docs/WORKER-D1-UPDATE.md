# playy Worker conversion — app-only Android telemetry

## Summary

This repository previously deployed as **static assets only**, which prevents adding D1 bindings in Cloudflare's UI. The update adds an executable Worker and a dedicated D1 binding while keeping all website static files under `public/`.

Website: `https://playy.kirbydepaz1236834.workers.dev/wasp` (and `/wasp.html`).
Telemetry endpoint: `https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry`.
Stats endpoint: `https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry/stats?period=weekly`.

The website does not send POST events or contact Android devices. The **native APK** must separately be integrated and rebuilt. This repository contains an Android helper for that future merge but **is not an Android app**.

## One-time Cloudflare setup (PowerShell / Command Prompt)

1. Extract repo and open a terminal in the folder containing `wrangler.jsonc`. On Windows PowerShell, run `cd "D:\Project\playy-main"` (adjust to your actual folder).
2. Run `npm install` followed by `npx wrangler login` (requires permission to access the correct Cloudflare account).
3. In the Cloudflare Dashboard > D1 > Create database named `wasp-android-telemetry`, or run `npx wrangler d1 create wasp-android-telemetry` **only if it has not already been created**. Never delete or change `musicwebapp-db`.
4. Copy the new database UUID shown in D1 and run `node scripts/configure-d1.mjs YOUR-D1-UUID`. This replaces the `REPLACE_WITH_YOUR_D1_DATABASE_UUID` placeholder in `wrangler.jsonc`. Commit the resulting config to GitHub.
5. Generate a long random server-side secret and run `npx wrangler secret put TELEMETRY_HASH_SECRET` (paste the secret at the prompt). Do not commit the secret into Git or place it in the APK. **Cloudflare may create a Worker when setting secrets; check the target is `playy`**.
6. Run `npx wrangler d1 migrations apply wasp-android-telemetry --remote` (or `npm run d1:migrate`). This applies the tables to the new database only.
7. Run `npm run check`, then `npx wrangler deploy`. This deploys the Worker plus assets under the existing Worker name `playy`. Keep `workers_dev = true` and verify the current custom-domain route stays attached in Cloudflare.
8. If using Cloudflare's GitHub-integrated Builds, set its **deploy command** to `npx wrangler deploy` (and build command to `npm install` or `npm ci` if a lockfile is present). The root directory should be repository root. An alternative is to push and deploy with the CLI; avoid two conflicting deploy pipelines.

**Critical:** if the existing Worker has dashboard-managed environment settings/custom domains beyond those shown in this archive, review them before running Wrangler: a Wrangler deploy may replace settings. Back up the existing Worker first. Verify `playy.online` routing in Cloudflare after deployment.

## Verify after deployment

- `https://playy.kirbydepaz1236834.workers.dev/` shows the homepage.
- `/wasp` serves the unified WASP page with Android section plus the chart. `/wasp.html` redirects once to `/wasp` as the canonical path.
- `/capturra.html` and `/wasp-assets/...` still load.
- GET `/api/wasp-android/telemetry/stats?period=weekly` returns JSON with zero counts initially.
- No POST is emitted from browsing the website. Android sends POST only at first successful launch / first launch after versionCode increases.
- Keep updating the `public/` copies of site files in future website changes. Root `index.html`, `wasp.html` remain review copies; **the deployed website is `public/`**.

## Privacy and limitations

Telemetry includes app-generated random install UUID + app version name/code. Worker HMAC-hashes UUID before D1 persistence. It does not collect phone hardware IDs, music, accounts, usernames or device location. IP addresses may still be present in normal Cloudflare infrastructure logs; avoid logging incoming report bodies.

A public API cannot strongly prove POST requests came from a genuine Android app. Origin/header restrictions and rate limiting are not sufficient to guarantee that; robust authenticity requires verified Android app attestation.

The APK helper supplied in `android/WaspTelemetry.java` is **not merged** into your current `KNDPZ/WASP-mobile` repository. D1 counts begin only when a deployed instrumented APK sends events. Installs that never launch cannot be counted.

## Source layout

- `src/index.js` Worker entry point
- `worker/android-telemetry.js` Android event API and aggregate stats
- `worker/migrations/0001_wasp_android.sql` D1 schema
- `public/` website assets (including Android chart)
- `wrangler.jsonc` deployment config (needs actual D1 UUID)
- `scripts/configure-d1.mjs` configuration helper
