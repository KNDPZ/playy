{
  "name": "playy",
  "main": "src/index.js",
  "compatibility_date": "2026-12-10",
  "assets": {
    "directory": "./public",
    "binding": "ASSETS",
    "run_worker_first": ["/api/wasp-android/*"]
  },
  "d1_databases": [
    {
      "binding": "ANDROID_TELEMETRY",
      "database_name": "wasp-android-telemetry",
      "database_id": "REPLACE_WITH_YOUR_D1_DATABASE_ID"
    }
  ]
}
