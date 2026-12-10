# WASP Android popularity + D1 resilience hotfix

## Why the existing installation disappeared visually

The previous Worker read the new `android_presence_hours`/`android_presence_days` tables unconditionally. When migration 0002 had not been applied to **remote** D1, the stats GET returned HTTP 503, leaving the website showing dashes. POSTs placed the version update and presence writes into the *same transactional batch*, so missing presence tables rolled back the entire update. This patch does not drop or replace the legacy tables.

## Fix

- Read GET stats from original `android_installs` even without the optional presence tables. Until tables exist, use legacy `last_seen` to approximate the activity chart.
- Commit install/version changes separately from presence updates; a missing optional table cannot roll back the registered installation.
- On the first successful POST, the Worker creates missing presence tables with `CREATE TABLE IF NOT EXISTS`, then saves the hourly/daily check-in. Once deployed, updating the website alone is sufficient for requests that reach the existing D1 binding; no D1 reset and no separate migration step is necessary. The numbered migration remains compatible and can be applied later if desired.
- New display shows only lifetime registered installations, last-24-hour presence, new installs for the selected period, and overlapping cumulative-install + unique-presence lines. The four big cards and version adoption progress section are removed. Colors follow WASP dark/light theme.
- No Android APK changes required: v0.4.23 already retries unacknowledged POSTs on a subsequent launch or background job; requests remain best effort.

## Deployment (GitHub-upload approach)

Extract `playy-WASP-popularity-recovery-update-only.zip` and upload files to the **same existing playy repository**, preserving relative paths:

- `worker/android-telemetry.js` **required**
- `public/wasp-android-telemetry.js` **required**
- `public/wasp.html` **required**
- `wasp.html` site mirror
- `tests/...` regression tests, `docs/...` notes optional

Commit and allow Cloudflare to deploy. Verify the worker's `ANDROID_TELEMETRY` D1 binding still points to the original database UUID `abcb8835-9979-4d2a-876f-adf1362a6a16`, and that the existing `TELEMETRY_HASH_SECRET` has not changed.

### Check existing data (read-only)

From `D:\Project\PLAYY.ONLINE\playy.online\12` in PowerShell:

```
npx.cmd wrangler d1 execute wasp-android-telemetry --remote --command "SELECT COUNT(*) AS installs FROM android_installs;"
npx.cmd wrangler d1 execute wasp-android-telemetry --remote --command "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'android_%' ORDER BY name;"
```

Launch the already-installed v0.4.23 app with internet after deployment (or leave its hourly WorkManager check-in enabled). A failed POST is *not* acknowledged, so it can retry. No reinstall is needed; do not delete app data or rotate the hashing secret.

The graph counts unique app IDs per time bucket; it is not an accurate count of currently installed or simultaneously online phones.
