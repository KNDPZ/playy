import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleWaspAndroidTelemetry} from '../worker/android-telemetry.js';
const html = readFileSync(new URL('../public/wasp.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../public/wasp-android-telemetry.js', import.meta.url), 'utf8');
test('Android app page has a collapsed toggle beneath promo and a single panel', () => {
  assert.equal((html.match(/id="waspTelemetryToggle"/g) || []).length,1);
  assert.equal((html.match(/id="wasp-android-telemetry"/g) || []).length,1);
  assert.match(html,/aria-expanded="false"/);
  assert.match(html,/id="waspTelemetryPanel" hidden/);
  assert.ok(html.indexOf('id="waspTelemetryToggle"') > html.indexOf('wasp-android-note'));
  assert.ok(html.indexOf('id="waspTelemetryPanel"') < html.indexOf('<section id="mobile"'));
  assert.match(html,/\.wasp-telemetry-panel\[hidden\]\{display:none!important\}/);
});
test('widget uses app site design system and labels all five periods', () => {
  for(const text of ["'Daily'", "'Weekly'", "'Monthly'", "'Yearly'", "'All time'", "Last 12 months"])
    assert.ok(js.includes(text),text);
  assert.ok(!js.includes('19 months'));
  assert.match(js,/Android popularity &amp; activity/);
  assert.match(js,/Registered installs/);
  assert.match(js,/Active installations/);
  assert.ok(!js.includes('wasp-telemetry-summary'));
  assert.ok(!js.includes('wasp-telemetry-adoption'));
  assert.ok(!js.includes('waspTelemetryLatest'));
  assert.ok(js.includes("area('active')"));
  assert.ok(js.includes("toggle.addEventListener('click'"));
  assert.ok(js.includes('if(expand)'));
  assert.match(html,/\.wasp-telemetry-stat\{[^}]*var\(--paper2\)/);
  assert.match(html,/:root\[data-theme="light"\] \.wasp-telemetry-panel/);
  assert.ok(!/fetch\([^)]*,\s*\{[^}]*method\s*:\s*['\"]POST['\"]/.test(js));
});
test('yearly API returns twelve months without modifying stored events', async()=>{
  const db={ prepare(sql) {
    return { first: async () => ({n:0}), all: async () => ({results:[]}), bind() { return this; } };
  }};
  const response = await handleWaspAndroidTelemetry(new Request('https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry/stats?period=yearly'),{ANDROID_TELEMETRY:db});
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.equal(payload.series.length,12);
  assert.equal(payload.series.at(-1).bucket,new Date().toISOString().slice(0,7));
  assert.equal(payload.period,'yearly');
});
