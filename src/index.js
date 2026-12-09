import { handleWaspAndroidTelemetry } from '../worker/android-telemetry.js';

// The Android app alone initiates POST telemetry requests. The website
// only reads aggregated /stats, and static files are handled by ASSETS.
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
    if (url.pathname === '/wasp' || url.pathname === '/wasp/') {
      const mapped = new URL('/wasp.html', url);
      return env.ASSETS.fetch(new Request(mapped, request));
    }
    return env.ASSETS.fetch(request);
  }
};
