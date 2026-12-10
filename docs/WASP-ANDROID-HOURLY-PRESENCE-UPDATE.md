# WASP Android — Cloudflare D1 hourly presence & 24-hour dashboard

## What changed

- `worker/android-telemetry.js`: accepts legacy app POST payloads and new `event_type: "presence"` payloads at the same permanent `workers.dev` URL. HMAC-SHA-256 installation hashing remains unchanged.
- `worker/migrations/0002_wasp_android_presence.sql`: **additive** D1 migration; does not drop the existing installations or version history. New hourly/day tables deduplicate an installation ID within a UTC hour/day. `android_installs.last_seen` updates on every successful check-in.
- `public/wasp-android-telemetry.js`: collapsible public dashboard showing lifetime registered installs, latest version adoption (count + progress bar), unique last-seen counts (24h/7d/30d), and new installs in each selected period. Daily shows **24 UTC hourly buckets**, Weekly 7 days, Monthly 30 days, Yearly 12 months, All Time full history.
- `public/wasp.html` and `wasp.html`: WASP theme only. Muted green-grey registered installation area and lime latest-version area, matching the current dark/light site colors.

## Important metrics

- Registered installations: one per random app-private installation ID (including historical successful installations).
- Latest reported version: highest versionCode **any installation reported**; no independent comparison to a GitHub release. This is explicitly labeled so an as-yet-unreported new GitHub release cannot falsely be shown as adopted.
- Adoption: number of registered IDs whose highest reported version matches the highest observed version. A phone that doesn't check in or that was uninstalled may remain counted. `active_24h`, `active_7d`, `active_30d` give separate presence-based estimates.
- Daily timeline: each hourly point shows **cumulative** registered installations and the number whose last reported version is currently the newest observed. The data also include `new_installs` per UTC hour, shown on chart point hover, and `checkins` for unique devices that hour. `period_new_installs` is the sum across the selected buckets.
- 1 phone + many check-ins = 1 installation; version update changes adoption and the version event but does **not** add an installation.
- Uninstall cannot be conclusively detected. New hourly activity requires installing WASP Android v0.4.23; older APKs still report first launch and version updates only.
- No music, tracks, account IDs, IP addresses or hardware identifiers are stored by this new telemetry logic. Ordinary network metadata may still exist in Cloudflare infrastructure logs.

## IMPORTANT: DEPLOY WEBSITE FIRST, then Android

1. Extract the **website update-only ZIP** into your playy Git checkout (`D:\Project\PLAYY.ONLINE\playy.online\12`) while retaining its folder structure.
2. From that directory, run **BEFORE git push / Cloudflare deploy**:

   ```powershell
   npx.cmd wrangler d1 migrations apply wasp-android-telemetry --remote
   ```

   Approve migration `0002_wasp_android_presence.sql`. It runs once. It reuses the existing D1 database and `TELEMETRY_HASH_SECRET` unchanged.
3. `npm run check` (or `node --test tests/*.test.mjs`), then commit and push. Cloudflare deploys the new site/Worker.
4. Check `https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry/stats?period=daily`; expect JSON with `series` length 24. It may include old installation counts and the last seen times from earlier version submissions. New hourly presence data starts when v0.4.23 begins checking in.
5. Then install/release the **Android v0.4.23** APK. Do not uninstall old WASP or clear its app data; install as a signed in-place update.

If the Worker is deployed before applying migration 0002, POST/GET telemetry can return 503 until migration is applied. Do not rotate the HMAC secret. The Worker accepts legacy v0.4.21 and v0.4.22 payloads as before.

## Regression checks

- `npm run check`: local Node contract/route/schema-mock tests.
- `python tests/check_d1_presence_schema.py`: validates D1 SQL migrations and UPSERTs with actual SQLite.
- Browser check: `public/wasp.html` static UI with mocked read-only statistics in both themes and mobile viewport.

## Production caveats

- WorkManager's hourly schedule is **best effort**: offline phones, Android Doze / manufacturer battery saver, force-stop and power-off may delay check-ins even with a network. Do not describe the number as precise contemporaneous connected devices.
- Cloudflare D1 rows are updated at most once per phone per hour in normal operation; the new hour/day tables deduplicate duplicate reports within the same UTC bucket.
- Unauthenticated HTTP clients can imitate a native app. Installation identity is pseudonymous and not cryptographically attested.
