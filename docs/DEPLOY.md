# WASP Android event telemetry - integration and deployment

## Guarantees and boundaries
- Only Android-native code initiates a POST. The public website uses GET /stats exclusively and does not inspect the user's phone.
- Native posting occurs only after first successful app launch or on first launch after an APK update (a newer `versionCode`). It is NOT a system-level install-completion broadcast and cannot count users who install but never open the APK.
- A successful upgrade is assumed once the new version starts; in-place installer success itself is not observable by the supplied module. Avoid calling the reporter from the updater before installation.
- A forged native HTTP POST cannot be distinguished from a real APK using Origin and User-Agent checks. For verified authenticity, integrate platform attestation (Google Play Integrity on supported distributions) and server-side verification; do not embed a permanent "secret" in the APK. Rate limit and watch for abuse until attestation is in place.
- Website cannot remotely fetch hardware, accounts, music, location or any other device data through this integration. A random local UUID and app version are the only submitted fields. The Worker stores only an HMAC-SHA256 of the UUID.
- This module does not track APK download counts. Those require a separate link-download counter, not device reporting.

## Cloudflare: separate D1 for the playy Worker

1. One-time provisioning (in the existing Cloudflare account):

    npx wrangler d1 create wasp-android-telemetry

2. Merge the returned database_id into the EXISTING playy Worker wrangler.toml/jsonc. Do not replace its other routes, environment bindings or Worker name:

    [[d1_databases]]
    binding = "ANDROID_TELEMETRY"
    database_name = "wasp-android-telemetry"
    database_id = "<UUID-RETURNED-BY-CLOUDFLARE>"
    migrations_dir = "worker/migrations"

3. Provide a consistent random HMAC secret (`openssl rand -hex 32`), set once via:

    npx wrangler secret put TELEMETRY_HASH_SECRET

4. Copy `worker/migrations/0001_wasp_android.sql` to the configured migrations directory. Apply **only this new database's** migrations:

    npx wrangler d1 migrations apply ANDROID_TELEMETRY --remote

5. Copy `worker/android-telemetry.js` into the Worker source. In the Worker fetch handler, BEFORE existing routing, invoke:

    import {handleWaspAndroidTelemetry} from './worker/android-telemetry.js';
    const telemetry = await handleWaspAndroidTelemetry(request, env);
    if (telemetry) return telemetry;

   Adapt path to your repo's actual entrypoint; for a class-based `fetch`, put those two lines inside `async fetch(request,env)`.

6. Deploy the EXISTING Worker with its existing deployment pipeline. Ensure the workers.dev subdomain remains enabled. In CI, apply the migrations before deployment; normal deployments preserve D1 records.

## Website

Add the snippet inside `/wasp#wasp-android`:

    <div id="wasp-android-telemetry"></div>
    <script type="module" src="/wasp-android-telemetry.js"></script>

Serve `website/wasp-android-telemetry.js` from that path. The script uses the workers.dev URL regardless of the site page's own hostname; GET stats is allowed for playy.online and workers.dev. A different custom hostname must be added to `allowedOrigin` in the Worker (GET only).

## Android

Add `android/WaspTelemetry.java` under the app's actual Java package directory and set its `package` declaration. In your actual launcher Activity's `onCreate`, AFTER `super.onCreate`, call:

    WaspTelemetry.reportIfNeeded(this, BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE);

For a Gradle setup where `BuildConfig.VERSION_CODE` is not generated, use:

    getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode()

and cast to int for the reporter. Confirm `android.permission.INTERNET` exists. Do not generate an APK from an unmerged integration file. Make sure every release increments Android `versionCode`, otherwise update events won't be recorded. Do not include `wasp_android_telemetry` SharedPreferences in Auto Backup: restoring the UUID to a different device would miscount installations.

## Verify before publishing

- GET `https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry/stats?period=weekly` returns a JSON `total_installs` after deployment.
- POST from the native APK on first launch returns `{ok:true,recorded:true,kind:'first_launch'}`.
- Ordinary subsequent launch issues **no POST** (verify Android/network logs).
- First launch after increasing versionCode posts once and yields `kind:'updated'`.
- Forced offline mode: no playback disruption; failed report is retried at next launch.
- Updating a user-selected WASP media server should not touch the telemetry destination.
- Dashboard on workers.dev continues to function with playy.online DNS unavailable.
- Existing `musicwebapp-db` is never migrated or written to by this telemetry module.

## Release notes template

Website: WASP website — Android event telemetry via workers.dev
Separate D1 with aggregate install/update counters and public read-only chart. Maintains existing Worker routing. Manual first-time D1 provisioning and secret are required. No current music database migration.

Android: WASP Mobile — install and successful-update event reporting
Sends random installation UUID + version on first launch and on first launch after higher versionCode is installed; one event per version, retries failures. No website-triggered phone queries. Requires merged source, signed build and deployed Worker API.

**Status**: Source integration only; no production deployment, GitHub merge, Cloudflare D1 provisioning or APK build has been performed.
