-- Additive migration: keep existing android_installs and android_install_versions.
-- A check-in increments neither installs nor update events. Keys deduplicate
-- repeated reports from the same installation within each UTC bucket.
CREATE TABLE IF NOT EXISTS android_presence_hours (
  install_hash TEXT NOT NULL,
  hour_bucket TEXT NOT NULL,
  version_code INTEGER NOT NULL,
  PRIMARY KEY (install_hash, hour_bucket)
);
CREATE INDEX IF NOT EXISTS idx_android_presence_hours_hour ON android_presence_hours(hour_bucket);
CREATE TABLE IF NOT EXISTS android_presence_days (
  install_hash TEXT NOT NULL,
  day_bucket TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  version_code INTEGER NOT NULL,
  PRIMARY KEY (install_hash, day_bucket)
);
CREATE INDEX IF NOT EXISTS idx_android_presence_days_day ON android_presence_days(day_bucket);
CREATE INDEX IF NOT EXISTS idx_android_installs_last_seen ON android_installs(last_seen);
CREATE INDEX IF NOT EXISTS idx_android_installs_version ON android_installs(current_version_code);
CREATE INDEX IF NOT EXISTS idx_android_install_versions_version_time ON android_install_versions(version_code,first_reported_at);
