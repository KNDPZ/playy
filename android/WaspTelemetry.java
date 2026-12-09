// Change package declaration to your existing Android application's actual package.
// Invoke WaspTelemetry.reportIfNeeded(this, BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE)
// from your existing launcher Activity onCreate after super.onCreate.
// Reports only first successful launch and the first successful launch of a higher versionCode.
// This code does NOT inspect contacts, hardware identifiers, IP, account, browsing or music.
import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;
import java.io.OutputStream;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class WaspTelemetry {
    private static final String ENDPOINT = "https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry";
    private static final ExecutorService EXEC = Executors.newSingleThreadExecutor();
    private WaspTelemetry() { }

    public static void reportIfNeeded(Context context, String versionName, int versionCode) {
        final Context app = context.getApplicationContext();
        EXEC.execute(() -> {
            final SharedPreferences prefs = app.getSharedPreferences("wasp_android_telemetry", Context.MODE_PRIVATE);
            int acknowledged = prefs.getInt("acknowledged_version_code", 0);
            if (versionCode <= acknowledged) return; // Never send normal launch/website activity
            String installation = prefs.getString("installation_uuid", null);
            if (installation == null) {
                installation = UUID.randomUUID().toString();
                if (!prefs.edit().putString("installation_uuid", installation).commit()) return;
            }
            HttpURLConnection c = null;
            try {
                JSONObject body = new JSONObject();
                body.put("install_id", installation);
                body.put("version_name", versionName);
                body.put("version_code", versionCode);
                byte[] data = body.toString().getBytes(StandardCharsets.UTF_8);
                c = (HttpURLConnection) new URL(ENDPOINT).openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(6000);
                c.setReadTimeout(6000);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setFixedLengthStreamingMode(data.length);
                try (OutputStream out = c.getOutputStream()) { out.write(data); }
                if (c.getResponseCode() == 200) {
                    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                    try (InputStream in = c.getInputStream()) {
                        byte[] bytes = new byte[1024]; int n;
                        while ((n = in.read(bytes)) != -1 && buffer.size() < 4096) buffer.write(bytes, 0, n);
                    }
                    JSONObject ack = new JSONObject(new String(buffer.toByteArray(), StandardCharsets.UTF_8));
                    if (ack.optBoolean("ok")) prefs.edit().putInt("acknowledged_version_code", versionCode).commit();
                }
            } catch (Exception ignored) {
                // Offline/failed: retry on the next launch, without blocking playback.
            } finally { if (c != null) c.disconnect(); }
        });
    }
}
