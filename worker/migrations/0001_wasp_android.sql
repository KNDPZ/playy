CREATE TABLE IF NOT EXISTS android_installs (
  install_hash TEXT PRIMARY KEY,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  current_version TEXT NOT NULL,
  current_version_code INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS android_install_versions (
  install_hash TEXT NOT NULL,
  version_code INTEGER NOT NULL,
  version_name TEXT NOT NULL,
  first_reported_at TEXT NOT NULL,
  event_kind TEXT NOT NULL CHECK(event_kind IN ('first_launch','updated')),
  PRIMARY KEY (install_hash,version_code)
);
CREATE INDEX IF NOT EXISTS idx_android_install_versions_date ON android_install_versions(first_reported_at);
CREATE INDEX IF NOT EXISTS idx_android_install_versions_kind ON android_install_versions(event_kind, first_reported_at);
CREATE INDEX IF NOT EXISTS idx_android_installs_first ON android_installs(first_seen);
