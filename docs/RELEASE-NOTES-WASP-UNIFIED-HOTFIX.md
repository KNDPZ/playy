# playy — WASP Unified Page & Redirect Loop Hotfix

**GitHub Release title:** `playy — WASP Unified Page & Redirect Loop Hotfix`

## Changes
- Consolidated WASP and WASP for Android into **one** project card on the homepage.
- The single WASP card now opens `/wasp`, which contains the Android screenshots, APK download links and D1 telemetry chart under `#wasp-android`.
- Fixed redirect loop (`ERR_TOO_MANY_REDIRECTS`) caused by the Worker rewriting `/wasp` to `/wasp.html` while Cloudflare's default HTML handling redirects `/wasp.html` to `/wasp`.
- Limited Worker-first execution to `/api/wasp-android/*`; static assets now serve `/wasp` directly.
- Preserved existing D1 telemetry API, migrations, secret name and stats display; set the already-provisioned database UUID in the Wrangler config.

## Compatibility and deployment
- Update-only ZIP targets the earlier playy Worker + D1 source package.
- No D1 migration, secret rotation, APK change, music-data change or new Worker is required.
- Replace the relevant source files in the GitHub-connected playy repository. Cloudflare Builds can continue to use `npx wrangler deploy` from the repository root.
- Deployment must be verified live, especially `/wasp`, `/wasp#wasp-android`, `/capturra.html`, and `/api/wasp-android/telemetry/stats?period=weekly`.
- If `playy.online` behaves differently from the `workers.dev` URL after deployment, inspect custom-domain Cloudflare Redirect Rules/Page Rules and caches.

## Validation
- Five local Node tests passed: canonical WASP route, legacy `.html` redirect, Worker-first configuration, one product card, Android/telemetry section presence.
- JavaScript syntax checks passed for the Worker entry point, telemetry handler, and public telemetry chart.
- The tests mock documented Cloudflare static-asset routing; no live Worker deployment or signed APK build was performed here.
