# WASP Android telemetry — integration package (not deployed)

Target: https://playy.kirbydepaz1236834.workers.dev/wasp
API: https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry

## Cloudflare Worker

1. In the Cloudflare account hosting `playy`, create a D1 database named `wasp-android-telemetry` (one time):

   npx wrangler d1 create wasp-android-telemetry

2. Add its returned UUID to your existing Worker's `wrangler.jsonc` d1_databases binding as `ANDROID_TELEMETRY`. Do not replace the existing Worker config or existing D1 bindings.
3. Set a random secret at least 24 characters long:

   npx wrangler secret put TELEMETRY_HASH_SECRET

   Keep the secret persistent across releases. Rotating it will cause returning installs to count again as new.
4. Add `worker/migrations/0001_android_telemetry.sql` to the site's D1 migrations directory, apply it to the remote D1 database:

   npx wrangler d1 execute wasp-android-telemetry --remote --file=worker/migrations/0001_android_telemetry.sql

   For production CI use `wrangler d1 migrations apply wasp-android-telemetry --remote` with the migration in the configured migrations directory, rather than execute. Run it only for the new telemetry database.
5. Import `handleAndroidTelemetry` from `worker/telemetry.js` into the existing Worker entrypoint. At the start of its fetch handler, before other routes:

   const telemetryResponse = await handleAndroidTelemetry(request, env);
   if (telemetryResponse) return telemetryResponse;

6. Do not deploy this module as a second Worker. Keep the `playy` Worker name and routes unchanged. Its workers.dev hostname should stay enabled.

## Website

Within the current `/wasp` page's Android section:

    <div id="wasp-android-telemetry"></div>
    <script type="module" src="/android-telemetry-widget.js"></script>

Deploy `website/android-telemetry-widget.js` as `/android-telemetry-widget.js` from the same Worker. If the site's asset location differs, update the import path.

If `playy.online` hosts a separate origin instead of a route to the same Worker, your CORS policy needs to allow only GET `/api/wasp-android/telemetry/stats` from that origin. Do not enable cross-origin POST for telemetry ingestion.

## Android

Set `package ...;` in `WaspTelemetry.java` to the actual app package, place in the appropriate `app/src/main/java/.../` folder, and call `WaspTelemetry.report(this, BuildConfig.VERSION_NAME);` once in the existing main activity's `onCreate`, after `super.onCreate`. The application must already have `android.permission.INTERNET`. On each app launch the API upserts the same randomly generated install UUID, therefore one app installation is counted once unless app data is erased or the app is reinstalled.

This intentionally does not change the WASP audio server URL. Android server switching remains user-controlled. Telemetry uses a fixed HTTPS worker endpoint even if `playy.online` expires.

## Data protection / hardening

- The client sends only a random local install UUID and app version. The Worker hashes the UUID using a secret; D1 stores only the hash, timestamps and version. No phone number, music history, hardware ID, or location fields are stored.
- Hashing is pseudonymization, not guaranteed anonymization. Disclose telemetry in the app's privacy notice and allow a user to opt out if needed.
- Endpoint rejects browser-origin POST and limits declared payload length, but malicious clients can still spoof traffic; add Cloudflare WAF rate limits and anti-abuse rules, and consider a signed device attestation if high-assurance counts are needed.
- `first launch` is not proof of an OS-level APK installation and reinstall or data clear may create a new count. APK download counting needs a separate tracked release-link redirect and is not implemented here.
- D1 counts are based on UTC time buckets; no real telemetry is available until both Worker and Android app are deployed.
- No online deployment, GitHub push, APK compilation or actual device test has occurred. Review, integrate and stage before production.

## Validation checklist

1. With D1 provisioned and code deployed, GET `/api/wasp-android/telemetry/stats?period=weekly` returns empty series and total 0 before first app launch.
2. First app launch increments total by one; subsequent launches do not increment total, but do update `last_seen` and current version.
3. All five graph periods display correct UTC buckets, including zero buckets.
4. Different app versions update distribution correctly.
5. Disable `playy.online` in a test environment: Android still reports via workers.dev, and workers.dev `/wasp` still renders telemetry.
6. Confirm existing website routes, release download links, and Android playback remain unchanged.
