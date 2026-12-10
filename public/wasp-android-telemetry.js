// Read-only public chart. Never contacts a phone or posts device telemetry.
// Native Android APKs alone initiate installation/version-update POST events.
const API = 'https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry/stats';
const toggle = document.getElementById('waspTelemetryToggle');
const panel = document.getElementById('waspTelemetryPanel');
const root = document.getElementById('wasp-android-telemetry');

if (toggle && panel && root) {
  const periods = [
    ['daily', 'Daily', 'Last 24 hours · hourly'],
    ['weekly', 'Weekly', 'Last 7 days · daily'],
    ['monthly', 'Monthly', 'Last 30 days · daily'],
    ['yearly', 'Yearly', 'Last 12 months · monthly'],
    ['all', 'All time', 'Complete recorded history · daily']
  ];
  const escapeText = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const formatCount = value => Number(value || 0).toLocaleString('en-US');
  let loaded = false;
  let requestId = 0;

  function init() {
    if (loaded) return;
    loaded = true;
    root.innerHTML = `
      <div class="wasp-telemetry-header">
        <div>
          <p class="wasp-telemetry-eyebrow">WASP mobile · public analytics</p>
          <h3 class="wasp-telemetry-heading">Android installs &amp; updates</h3>
          <p class="wasp-telemetry-description">Follow the growth of WASP for Android, from first launches to successful app upgrades.</p>
        </div>
        <span class="wasp-telemetry-badge">Public statistics</span>
      </div>
      <div class="wasp-telemetry-summary" aria-label="All-time totals">
        <div class="wasp-telemetry-stat"><span class="wasp-telemetry-stat-label">All-time installations</span><strong class="wasp-telemetry-stat-value" id="waspTelemetryInstalls">—</strong></div>
        <div class="wasp-telemetry-stat"><span class="wasp-telemetry-stat-label">Successful version updates</span><strong class="wasp-telemetry-stat-value" id="waspTelemetryUpdates">—</strong></div>
      </div>
      <div class="wasp-telemetry-periods" role="group" aria-label="Telemetry date range">
        ${periods.map(([period, label]) => `<button class="wasp-telemetry-period" data-period="${period}" type="button" aria-pressed="${period === 'weekly'}">${label}</button>`).join('')}
      </div>
      <div class="wasp-telemetry-graph-top">
        <span class="wasp-telemetry-period-detail" id="waspTelemetryPeriodDetail">Last 7 days · daily</span>
        <div class="wasp-telemetry-legend"><span>Installs</span><span class="wasp-telemetry-updates">Updates</span></div>
      </div>
      <div class="wasp-telemetry-plot">
        <svg class="wasp-telemetry-chart" id="waspTelemetryChart" viewBox="0 0 800 280" role="img" aria-label="Android installs and updates over the selected period" preserveAspectRatio="xMidYMid meet">
          <title>WASP Android installs and updates</title>
        </svg>
      </div>
      <p class="wasp-telemetry-plot-status" id="waspTelemetryStatus" role="status" aria-live="polite"></p>
      <p class="wasp-telemetry-footer">An installation is counted at first successful app launch; an update at first launch after a newer APK is installed. Time buckets use UTC. Only the Android app submits events; the website reads aggregate statistics.</p>
    `;
    root.querySelectorAll('[data-period]').forEach(btn => {
      btn.addEventListener('click', () => render(btn.dataset.period));
    });
  }

  function draw(series) {
    const svg = root.querySelector('#waspTelemetryChart');
    const width = 800, left = 51, right = 782, top = 22, bottom = 227;
    const values = series.flatMap(point => [Number(point.installs || 0), Number(point.updates || 0)]);
    const maxValue = Math.max(1, ...values);
    // Nice integer ticks, ensuring a flat zero chart displays without misleading scales.
    const steps = Math.max(1, Math.ceil(maxValue / 4));
    const scaleMax = steps * 4;
    const x = i => left + i * (right - left) / Math.max(1, series.length - 1);
    const y = val => bottom - Number(val || 0) / scaleMax * (bottom - top);
    const path = key => series.map((item, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)},${y(item[key]).toFixed(2)}`).join(' ');
    const grid = [0, 1, 2, 3, 4].map(i => {
      const yy = bottom - (bottom - top) * i / 4;
      return `<line class="wasp-telemetry-gridline" x1="${left}" x2="${right}" y1="${yy}" y2="${yy}"/><text class="wasp-telemetry-axis-label" x="${left - 12}" y="${yy + 4}" text-anchor="end">${i * steps}</text>`;
    }).join('');
    const start = series.length ? escapeText(series[0].bucket) : '—';
    const end = series.length ? escapeText(series.at(-1).bucket) : '—';
    svg.innerHTML = `<title>WASP Android installs and updates</title><desc>Two lines showing new installs and app version updates. Values use UTC buckets.</desc>${grid}<path class="wasp-telemetry-chart-line installs" d="${path('installs')}"/><path class="wasp-telemetry-chart-line updates" d="${path('updates')}"/><text class="wasp-telemetry-axis-label" x="${left}" y="260">${start}</text><text class="wasp-telemetry-axis-label" x="${right}" y="260" text-anchor="end">${end}</text>`;
  }

  async function render(period) {
    const current = ++requestId;
    const status = root.querySelector('#waspTelemetryStatus');
    const periodData = periods.find(row => row[0] === period) || periods[1];
    root.querySelector('#waspTelemetryPeriodDetail').textContent = periodData[2];
    root.querySelectorAll('[data-period]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.period === period));
    });
    status.textContent = 'Loading statistics…';
    try {
      const response = await fetch(`${API}?period=${encodeURIComponent(period)}`, {credentials:'omit', cache:'no-store'});
      if (!response.ok) throw new Error('Statistics unavailable');
      const data = await response.json();
      if (current !== requestId) return;
      root.querySelector('#waspTelemetryInstalls').textContent = formatCount(data.total_installs);
      root.querySelector('#waspTelemetryUpdates').textContent = formatCount(data.total_successful_updates);
      const series = Array.isArray(data.series) ? data.series : [];
      draw(series);
      status.textContent = series.some(item => Number(item.installs || 0) || Number(item.updates || 0)) ? '' : 'No recorded events in this period yet.';
    } catch (error) {
      if (current !== requestId) return;
      status.textContent = 'Statistics are temporarily unavailable. Please try again later.';
      root.querySelector('#waspTelemetryChart').innerHTML = '';
    }
  }

  toggle.addEventListener('click', () => {
    const expand = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(expand));
    panel.hidden = !expand;
    document.getElementById('waspTelemetryToggleTitle').textContent = expand ? 'Hide install telemetry' : 'How popular are we getting?';
    document.getElementById('waspTelemetryToggleHint').textContent = expand ? 'Collapse public statistics' : 'View install telemetry';
    if (expand) {
      init();
      // Load data only when a visitor explicitly opens the public panel.
      render('weekly');
    }
  });
}
