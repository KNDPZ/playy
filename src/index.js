import { handleWaspAndroidTelemetry } from '../worker/android-telemetry.js';

// The Android app alone initiates POST telemetry requests. The website
// only reads aggregated /stats. Cloudflare Assets handles /wasp as /wasp.html
// via auto-trailing-slash; never rewrite it manually (would redirect-loop).
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/wasp-android/telemetry')) {
      const telemetry = await handleWaspAndroidTelemetry(request, env);
      return telemetry ?? new Response('Not found', {status: 404});
    }
    if (url.pathname.startsWith('/api/')) {
      return new Response('Not found', {status: 404});
    }
    return env.ASSETS.fetch(request);
  }
};
