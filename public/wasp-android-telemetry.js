// Public, READ-ONLY aggregation. Native APK POSTs to permanent workers.dev host.
const API = 'https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry/stats';
const toggle = document.getElementById('waspTelemetryToggle');
const panel = document.getElementById('waspTelemetryPanel');
const root = document.getElementById('wasp-android-telemetry');
if(toggle && panel && root){
  const periods=[
    ['daily','Daily','Last 24 hours · hourly'],
    ['weekly','Weekly','Last 7 days · daily'],
    ['monthly','Monthly','Last 30 days · daily'],
    ['yearly','Yearly','Last 12 months · monthly'],
    ['all','All time','Complete recorded history']
  ];
  const number=x=>Number(x||0).toLocaleString('en-US');
  const safe=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let initialized=false,requestId=0;
  function init(){
    if(initialized)return;
    initialized=true;
    root.innerHTML=`
      <div class="wasp-telemetry-header"><div>
        <p class="wasp-telemetry-eyebrow">WASP mobile · public analytics</p>
        <h3 class="wasp-telemetry-heading">Android installs &amp; presence</h3>
        <p class="wasp-telemetry-description">Registered installations, version adoption and anonymous presence — no music or listening activity collected.</p>
      </div><span class="wasp-telemetry-badge">Public statistics</span></div>
      <div class="wasp-telemetry-summary" aria-label="Recorded installation and presence totals">
        <div class="wasp-telemetry-stat"><span class="wasp-telemetry-stat-label">Registered installations · all time</span><strong class="wasp-telemetry-stat-value" id="waspTelemetryInstalls">—</strong></div>
        <div class="wasp-telemetry-stat"><span class="wasp-telemetry-stat-label">On latest reported version</span><strong class="wasp-telemetry-stat-value" id="waspTelemetryLatest">—</strong></div>
        <div class="wasp-telemetry-stat"><span class="wasp-telemetry-stat-label">Seen in last 24 hours</span><strong class="wasp-telemetry-stat-value" id="waspTelemetryActiveDay">—</strong></div>
        <div class="wasp-telemetry-stat"><span class="wasp-telemetry-stat-label">New installs in selected period</span><strong class="wasp-telemetry-stat-value" id="waspTelemetryNew">—</strong></div>
      </div>
      <div class="wasp-telemetry-adoption">
        <div class="wasp-telemetry-adoption-heading"><span id="waspTelemetryVersionLabel">Latest reported version</span><strong id="waspTelemetryAdoptionLabel">—</strong></div>
        <div class="wasp-telemetry-adoption-track" role="progressbar" aria-label="Version adoption across registered installations" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="waspTelemetryProgress"><div id="waspTelemetryProgressFill"></div></div>
        <p class="wasp-telemetry-adoption-note" id="waspTelemetryVersionNote">Version adoption is based on the last successfully reported version, not verified active installs.</p>
      </div>
      <p class="wasp-telemetry-period-detail" id="waspTelemetryActiveSummary">Recently seen installations · —</p>
      <div class="wasp-telemetry-periods" role="group" aria-label="Telemetry date range">
        ${periods.map(([id,label])=>`<button class="wasp-telemetry-period" type="button" data-period="${id}" aria-pressed="${id==='daily'}">${label}</button>`).join('')}
      </div>
      <div class="wasp-telemetry-graph-top">
        <span class="wasp-telemetry-period-detail" id="waspTelemetryPeriodDetail">Last 24 hours · hourly</span>
        <div class="wasp-telemetry-legend"><span>Registered installations</span><span class="wasp-telemetry-latest">Reported latest version</span></div>
      </div>
      <div class="wasp-telemetry-plot"><svg class="wasp-telemetry-chart" id="waspTelemetryChart" role="img" viewBox="0 0 800 295" aria-label="Cumulative registered installations and latest reported version, hourly for daily" preserveAspectRatio="xMidYMid meet"></svg></div>
      <p class="wasp-telemetry-plot-status" id="waspTelemetryStatus" role="status" aria-live="polite"></p>
      <p class="wasp-telemetry-footer">Daily includes the last 24 hourly buckets (UTC). The upper line shows cumulative registered installations; the other line shows installations that have reported the highest version seen so far. Hover or tap a point to see new installs and presence check-ins in that bucket. Presence reports do not create additional installs. Android may defer hourly check-ins when the device is offline, asleep or battery-restricted. Uninstalls cannot be detected reliably.</p>
    `;
    root.querySelectorAll('[data-period]').forEach(btn=>btn.addEventListener('click',()=>render(btn.dataset.period)));
  }
  function draw(series,unit){
    const svg=root.querySelector('#waspTelemetryChart');
    const left=52,right=782,top=20,bottom=238;
    const maxValue=Math.max(1,...series.map(item=>Number(item.installs||0)));
    const step=Math.max(1,Math.ceil(maxValue/4)),max=step*4;
    const x=i=>left+(right-left)*i/Math.max(1,series.length-1);
    const y=n=>bottom-(Number(n||0)/max)*(bottom-top);
    const path=key=>series.map((p,i)=>`${i?'L':'M'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
    const area=key=>series.length?`${path(key)} L${x(series.length-1).toFixed(1)},${bottom} L${x(0).toFixed(1)},${bottom} Z`:'';
    const grid=Array.from({length:5},(_,i)=>{
      const yy=bottom-(bottom-top)*i/4;
      return `<line class="wasp-telemetry-gridline" x1="${left}" y1="${yy}" x2="${right}" y2="${yy}"/><text class="wasp-telemetry-axis-label" x="${left-10}" y="${yy+4}" text-anchor="end">${i*step}</text>`;
    }).join('');
    const tickEvery=unit==='hour'?3:series.length>18?5:series.length>12?2:1;
    const ticks=series.map((p,i)=>{
      const xx=x(i),mark=`<line class="wasp-telemetry-tick" x1="${xx}" x2="${xx}" y1="${bottom}" y2="${bottom+4}"/>`;
      if(i%tickEvery!==0&&i!==series.length-1)return mark;
      const label=unit==='hour'?p.bucket.slice(11,13)+':00':unit==='month'?p.bucket:p.bucket.slice(5);
      return mark+`<text class="wasp-telemetry-axis-label" x="${xx}" y="${bottom+19}" text-anchor="middle">${safe(label)}</text>`;
    }).join('');
    const dots=series.map((p,i)=>{
      const label=`${p.bucket} UTC · ${p.installs} total installs · ${p.latest} on latest version · ${p.new_installs} new installs · ${p.checkins} unique check-ins`;
      return `<circle class="wasp-telemetry-point" cx="${x(i)}" cy="${y(p.installs)}" r="3"><title>${safe(label)}</title></circle>`;
    }).join('');
    svg.innerHTML=`<title>WASP Android installation and version adoption timeline</title><desc>Cumulative registered installations and installations reporting the newest observed version. Each point also contains new installation and unique check-in counts.</desc><defs><linearGradient id="waspInstallFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--wasp-install-line)" stop-opacity=".22"/><stop offset="1" stop-color="var(--wasp-install-line)" stop-opacity=".01"/></linearGradient><linearGradient id="waspLatestFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--wasp-update-line)" stop-opacity=".25"/><stop offset="1" stop-color="var(--wasp-update-line)" stop-opacity=".03"/></linearGradient></defs>${grid}<path fill="url(#waspInstallFill)" d="${area('installs')}"/><path fill="url(#waspLatestFill)" d="${area('latest')}"/><path class="wasp-telemetry-chart-line installs" d="${path('installs')}"/><path class="wasp-telemetry-chart-line updates" d="${path('latest')}"/>${dots}${ticks}`;
  }
  async function render(period){
    const own=++requestId;
    const choice=periods.find(row=>row[0]===period)||periods[0];
    root.querySelector('#waspTelemetryPeriodDetail').textContent=choice[2];
    root.querySelectorAll('[data-period]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.period===period)));
    const status=root.querySelector('#waspTelemetryStatus');status.textContent='Loading statistics…';
    try{
      const response=await fetch(`${API}?period=${encodeURIComponent(period)}`,{credentials:'omit',cache:'no-store'});
      if(!response.ok)throw Error('Stats request failed');
      const data=await response.json();
      if(own!==requestId)return;
      const total=Number(data.total_installs||0),latest=Number(data.latest_reported_installs||0);
      const adoption=total?Math.max(0,Math.min(100,Math.round(latest/total*100))):0;
      root.querySelector('#waspTelemetryInstalls').textContent=number(total);
      root.querySelector('#waspTelemetryLatest').textContent=number(latest);
      root.querySelector('#waspTelemetryActiveDay').textContent=number(data.active_24h);
      root.querySelector('#waspTelemetryNew').textContent=number(data.period_new_installs);
      root.querySelector('#waspTelemetryVersionLabel').textContent=data.latest_reported_version?'Latest reported: v'+data.latest_reported_version:'No app versions recorded yet';
      root.querySelector('#waspTelemetryAdoptionLabel').textContent=`${number(latest)} / ${number(total)} · ${adoption}%`;
      root.querySelector('#waspTelemetryProgressFill').style.width=adoption+'%';
      root.querySelector('#waspTelemetryProgress').setAttribute('aria-valuenow',String(adoption));
      root.querySelector('#waspTelemetryActiveSummary').textContent=`Recently seen: ${number(data.active_24h)} in 24 hours · ${number(data.active_7d)} in 7 days · ${number(data.active_30d)} in 30 days`;
      const series=Array.isArray(data.series)?data.series:[];
      draw(series,data.bucket_unit||'hour');
      status.textContent=total?'':'No registered installations yet.';
    }catch(error){
      if(own!==requestId)return;
      status.textContent='Statistics are temporarily unavailable. Please try again later.';
      root.querySelector('#waspTelemetryChart').innerHTML='';
    }
  }
  toggle.addEventListener('click',()=>{
    const expand=toggle.getAttribute('aria-expanded')!=='true';
    toggle.setAttribute('aria-expanded',String(expand));panel.hidden=!expand;
    document.getElementById('waspTelemetryToggleTitle').textContent=expand?'Hide install telemetry':'How popular are we getting?';
    document.getElementById('waspTelemetryToggleHint').textContent=expand?'Collapse public statistics':'View install telemetry';
    if(expand){init();render('daily');}
  });
}
