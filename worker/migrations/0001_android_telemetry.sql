CREATE TABLE IF NOT EXISTS android_installations (
  install_hash TEXT PRIMARY KEY,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  app_version TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS android_install_daily (
  install_hash TEXT NOT NULL,
  day TEXT NOT NULL,
  app_version TEXT NOT NULL,
  PRIMARY KEY (install_hash, day)
);
CREATE INDEX IF NOT EXISTS idx_android_installs_first ON android_installations(first_seen);
CREATE INDEX IF NOT EXISTS idx_android_installs_last ON android_installations(last_seen);
CREATE INDEX IF NOT EXISTS idx_android_daily_day ON android_install_daily(day);
