// Set the package declaration to match your actual Android application's package.
// Call WaspTelemetry.report(this, BuildConfig.VERSION_NAME) once during Activity startup.
// No Android analytics SDK or extra Android permissions required if INTERNET already exists.
import android.content.Context;
import android.content.SharedPreferences;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.Executors;

public final class WaspTelemetry {
    private static final String ENDPOINT = "https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry";
    private static final java.util.concurrent.ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private WaspTelemetry() {}
    public static void report(Context context, String version) {
        Context app = context.getApplicationContext();
        SharedPreferences prefs = app.getSharedPreferences("wasp_telemetry", Context.MODE_PRIVATE);
        String id = prefs.getString("install_id", null);
        if (id == null) { id = UUID.randomUUID().toString(); prefs.edit().putString("install_id", id).apply(); }
        final String installId = id;
        final String safeVersion = version == null ? "unknown" : version;
        EXECUTOR.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(ENDPOINT).openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(5000); connection.setReadTimeout(5000);
                connection.setDoOutput(true); connection.setRequestProperty("Content-Type", "application/json");
                org.json.JSONObject body = new org.json.JSONObject();
                body.put("install_id", installId); body.put("version", safeVersion);
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream stream = connection.getOutputStream()) { stream.write(bytes); }
                connection.getResponseCode();
            } catch (Exception ignored) { /* Never interrupt player startup. */ }
            finally { if (connection != null) connection.disconnect(); }
        });
    }
}
