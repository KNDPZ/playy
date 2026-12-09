# GitHub Release

**Title:** `playy Website — Cloudflare Worker + D1 WASP Android Telemetry`

**Description:**

Converts the existing static-assets-only playy Cloudflare deployment into a Worker with static assets and a dedicated Android telemetry API. Preserves the website pages, WASP Android landing section, images and linked downloads. Adds a public read-only graph for first app launches and successful app-version updates (24h/7d/30d/19mo/all-time).

Telemetry POST is initiated exclusively by a separately instrumented native Android app, not the browser. No website-to-device data gathering. Android helper is included for later merge but **no signed APK is built in this release**.

**Upgrade requirements:** one-time D1 `wasp-android-telemetry` provisioning, replace UUID in Wrangler config, set `TELEMETRY_HASH_SECRET` Worker secret, apply D1 migrations, then deploy through Wrangler GitHub build or CLI. The old static-assets-only GitHub deploy settings must be updated. Keep `musicwebapp-db` unchanged.

**Compatibility:** existing root website files are kept as review copies; live assets are now served from `public/`. Check custom-domain mappings and Worker settings before overwriting any existing dashboard settings. Requires an active Cloudflare account and Worker.

**Testing:** JavaScript syntax/static asset assertions; no live Cloudflare deploy, real device data, signed APK build, or production integration test performed in this package.
