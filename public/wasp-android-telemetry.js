// Read-only website widget. Never talks to Android or requests any device data.
// Place <div id="wasp-android-telemetry"></div> in the Android section of /wasp.
// Include this file as <script type="module" src="/wasp-android-telemetry.js"></script>
const API='https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry/stats';
const root=document.getElementById('wasp-android-telemetry');
if(root){
  root.innerHTML=`<section style="max-width:900px;margin:24px auto;color:inherit;font-family:inherit"><h3>WASP Android telemetry</h3><p id="wasp-telemetry-counts" aria-live="polite">Loading statistics…</p><div role="group" aria-label="Telemetry period">${[['daily','24 hours'],['weekly','7 days'],['monthly','30 days'],['yearly','19 months'],['all','All time']].map(([a,b])=>`<button type="button" data-period="${a}" style="margin:3px;padding:7px 10px">${b}</button>`).join('')}</div><div style="overflow-x:auto"><svg id="wasp-telemetry-chart" viewBox="0 0 800 280" role="img" aria-label="New installs and app updates over time" style="min-width:480px;width:100%;height:auto"></svg></div><small>New installations = first successful app launches. Updates = first successful launch after a newer app version is installed. UTC data. No website-to-device telemetry.</small></section>`;
  const svg=root.querySelector('svg');const counts=root.querySelector('#wasp-telemetry-counts');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function line(data,key,max){return data.map((x,i)=>`${i?'L':'M'}${(45+i*720/Math.max(1,data.length-1)).toFixed(1)},${(230-185*Number(x[key]||0)/max).toFixed(1)}`).join(' ');}
  async function render(period){
    counts.textContent='Loading statistics…';
    try{
      const resp=await fetch(`${API}?period=${encodeURIComponent(period)}`,{cache:'no-store',credentials:'omit'});
      if(!resp.ok)throw Error('Unavailable');
      const data=await resp.json();
      counts.textContent=`${Number(data.total_installs).toLocaleString()} installs · ${Number(data.total_successful_updates).toLocaleString()} successful version updates`;
      const series=data.series||[];const max=Math.max(1,...series.flatMap(x=>[x.installs||0,x.updates||0]));
      svg.innerHTML=`<line x1="45" y1="230" x2="765" y2="230" stroke="currentColor" opacity=".35"/><line x1="45" y1="40" x2="45" y2="230" stroke="currentColor" opacity=".35"/><path d="${line(series,'installs',max)}" fill="none" stroke="#20b37a" stroke-width="3"/><path d="${line(series,'updates',max)}" fill="none" stroke="#9f83ff" stroke-width="3"/><text x="45" y="26" font-size="15" fill="currentColor">Max ${max} per bucket</text><text x="45" y="263" font-size="14" fill="currentColor">${esc(series[0]?.bucket||'')}</text><text x="765" y="263" text-anchor="end" font-size="14" fill="currentColor">${esc(series.at(-1)?.bucket||'')}</text><text x="460" y="26" font-size="14" fill="#20b37a">● Installs</text><text x="580" y="26" font-size="14" fill="#9f83ff">● Updates</text>`;
    }catch(e){counts.textContent='Telemetry is unavailable until the Cloudflare database and API are deployed.';svg.innerHTML='';}
  }
  root.querySelectorAll('button[data-period]').forEach(b=>b.addEventListener('click',()=>render(b.dataset.period)));
  render('weekly');
}
