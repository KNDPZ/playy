# playy WASP unified-page + redirect-loop hotfix

## Problem observed
- Homepage showed two separate product cards (WASP and WASP for Android), both opening the same project document.
- `/wasp` produced a browser redirect loop (`ERR_TOO_MANY_REDIRECTS`).

## Cause
- The previous Worker `src/index.js` converted `/wasp` into an internal `ASSETS.fetch('/wasp.html')` request.
- With Workers static assets' default `auto-trailing-slash` HTML behavior, `/wasp.html` responds with a redirect to `/wasp`. Therefore the Worker and asset canonicalizer formed a loop.

## Fix
- Remove the internal `/wasp` -> `/wasp.html` rewrite from `src/index.js`.
- Remove `/wasp` and `/wasp/` from `assets.run_worker_first`. Cloudflare serves `/wasp` as the `/wasp.html` asset automatically; `/wasp.html` redirects once to `/wasp`.
- Explicitly set `assets.html_handling` to `auto-trailing-slash`.
- Remove duplicate WASP for Android homepage product card; change the remaining WASP card and footer link to `/wasp`.
- Keep Android screenshots, APK release link, public telemetry chart, and `#wasp-android` section **inside the same WASP page**.
- Correct D1 UUID in repository config to `abcb8835-9979-4d2a-876f-adf1362a6a16`; this is already the user's existing database. Do not create another database or rerun the applied migration.

## Apply
- **Update-only ZIP**: extract directly over the root of your current GitHub-connected `playy` repository, preserving paths; stage and commit changed files (including `src/index.js`, `wrangler.jsonc`, `public/index.html`, and `public/wasp.html`).
- **Full-source ZIP**: reference clean complete source; use if replacing the entire website deployment rather than patching.
- Cloudflare GitHub build should deploy with `npx wrangler deploy`, from the repository root.
- For testing via Windows CMD in the project directory: `npx wrangler deploy` (only if you intend to publish locally).

## Verify after deploy
1. Open `https://playy.kirbydepaz1236834.workers.dev/`; Products list contains one WASP card.
2. Click it; `https://playy.kirbydepaz1236834.workers.dev/wasp` should load the WASP page (no redirect loop).
3. Open `/wasp#wasp-android`: the Android section, APK release link and telemetry chart appear **in the same page**.
4. Open `/wasp.html`: Cloudflare may issue a **single** redirect to `/wasp`, which is expected.
5. Visit `/capturra.html` to check unrelated pages; open `/api/wasp-android/telemetry/stats?period=weekly` for aggregate JSON.
6. Repeat on `https://playy.online/wasp` if the custom domain still points at this Worker.
7. If old HTML remains cached, hard refresh. If custom-domain redirects still loop while workers.dev works, inspect zone-level Redirect Rules/Page Rules for `/wasp` separately.

## Data safety
- The existing `wasp-android-telemetry` D1 binding, data tables, API handler and secret are preserved.
- No new telemetry submissions originate from the website. The Android app needs an **independent** signed APK update to send first-install/update events.
- No database migration is needed for this hotfix.

## Validation
- Syntax, static source assertions and mocked Worker routing checks provided under `tests/wasp-unified.test.mjs`.
- Exact production Cloudflare behavior is confirmed only after deploying; runtime behavior is based on official static asset HTML routing documentation.
