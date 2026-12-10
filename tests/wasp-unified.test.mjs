import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from '../src/index.js';

const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
const homepage = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const wasp = readFileSync(new URL('../public/wasp.html', import.meta.url), 'utf8');

const assetCalls = [];
const env = {
  ASSETS: {
    async fetch(request) {
      const url = new URL(request.url);
      assetCalls.push(url.pathname);
      if (url.pathname === '/wasp' || url.pathname === '/wasp.html') {
        // Simulate the documented Cloudflare auto-trailing-slash behavior.
        if (url.pathname === '/wasp.html') return Response.redirect(new URL('/wasp', url), 307);
        return new Response('WASP page', {status: 200});
      }
      if (url.pathname === '/') return new Response('Home page', {status: 200});
      return new Response('Other asset', {status: 200});
    }
  }
};

test('canonical /wasp request stays at /wasp (no rewrite loop)', async () => {
  assetCalls.length = 0;
  const res = await worker.fetch(new Request('https://example.org/wasp'), env);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'WASP page');
  assert.deepEqual(assetCalls, ['/wasp']);
});

test('old /wasp.html returns one canonical redirect', async () => {
  assetCalls.length = 0;
  const res = await worker.fetch(new Request('https://example.org/wasp.html'), env);
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), 'https://example.org/wasp');
  assert.deepEqual(assetCalls, ['/wasp.html']);
});

test('Cloudflare will not force Worker ahead of static WASP asset', () => {
  assert.equal(config.assets.html_handling, 'auto-trailing-slash');
  assert.deepEqual(config.assets.run_worker_first, ['/api/wasp-android/*']);
  assert.equal(config.d1_databases[0].binding, 'ANDROID_TELEMETRY');
  assert.equal(config.d1_databases[0].database_id, 'abcb8835-9979-4d2a-876f-adf1362a6a16');
});

test('homepage has one WASP card and uses /wasp without duplicate product', () => {
  assert.equal((homepage.match(/name: "WASP",/g) || []).length, 1);
  assert.equal((homepage.match(/name: "WASP for Android",/g) || []).length, 0);
  assert.match(homepage, /url: "\/wasp",/);
  assert.doesNotMatch(homepage, /\/wasp\.html/);
});

test('Android content and read-only public telemetry remain on WASP page', () => {
  assert.match(wasp, /id="wasp-android"/);
  assert.match(wasp, /id="wasp-android-telemetry"/);
  assert.match(wasp, /WASP-Mobile-Slate\.apk/);
  assert.match(wasp, /wasp-android-telemetry\.js/);
});
