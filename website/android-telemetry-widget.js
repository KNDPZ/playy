// Put <div id="wasp-android-telemetry"></div> under the existing Android section,
// then load this module: <script type="module" src="/android-telemetry-widget.js"></script>
const API='https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry/stats';
const target=document.getElementById('wasp-android-telemetry');
if(target){
 const root=target.attachShadow({mode:'open'});
 root.innerHTML=`<style>:host{display:block;font:inherit;color:inherit}.panel{border:1px solid #7775;border-radius:14px;padding:18px}.tabs{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}.tabs button{padding:7px 10px;border:1px solid #8886;border-radius:8px;background:transparent;color:inherit;cursor:pointer}.tabs button[aria-pressed=true]{background:#7774}.summary{font-size:1.35rem;font-weight:700}svg{width:100%;height:auto;max-height:230px}.empty{color:inherit;opacity:.75}small{opacity:.7}</style><section class="panel"><strong>WASP Android telemetry</strong><div class="tabs" role="group" aria-label="Statistics period"></div><p class="summary" aria-live="polite">Loading…</p><svg role="img" aria-label="New Android app installations over time" viewBox="0 0 600 220"></svg><small>UTC · Distinct first launches; not APK download counts</small></section>`;
 const tabs=root.querySelector('.tabs'),summary=root.querySelector('.summary'),svg=root.querySelector('svg');
 const items=[['daily','Daily'],['weekly','Weekly'],['monthly','Monthly'],['yearly','Yearly'],['all','All time']];
 let selected='weekly';
 for(const [key,label] of items){let b=document.createElement('button');b.textContent=label;b.type='button';b.onclick=()=>{selected=key;update()};b.dataset.period=key;tabs.append(b)}
 async function update(){
   tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.period===selected)));
   summary.textContent='Loading…';svg.replaceChildren();
   try{
     const res=await fetch(API+'?period='+selected,{headers:{accept:'application/json'}});
     if(!res.ok)throw new Error('HTTP '+res.status);
     const data=await res.json();summary.textContent=`${Number(data.total_installations).toLocaleString()} total installations`;
     const pts=data.series||[];if(!pts.length){svg.setAttribute('aria-label','No installations recorded yet');return;}
     const top=Math.max(1,...pts.map(p=>Number(p.installs)));const x=i=>30+i*540/Math.max(1,pts.length-1);const y=v=>190-160*v/top;
     const ns='http://www.w3.org/2000/svg';
     const axis=document.createElementNS(ns,'path');axis.setAttribute('d','M30 20 V190 H580');axis.setAttribute('fill','none');axis.setAttribute('stroke','currentColor');axis.setAttribute('opacity','.35');svg.append(axis);
     const poly=document.createElementNS(ns,'polyline');poly.setAttribute('points',pts.map((p,i)=>`${x(i)},${y(Number(p.installs))}`).join(' '));poly.setAttribute('fill','none');poly.setAttribute('stroke','#a78bfa');poly.setAttribute('stroke-width','3');poly.setAttribute('stroke-linejoin','round');svg.append(poly);
     const labels=[pts[0],pts[pts.length-1]];labels.forEach((p,i)=>{let text=document.createElementNS(ns,'text');text.setAttribute('x',String(i?580:30));text.setAttribute('y','212');text.setAttribute('text-anchor',i?'end':'start');text.setAttribute('font-size','12');text.setAttribute('fill','currentColor');text.textContent=p.bucket;svg.append(text)});
   }catch{summary.textContent='Telemetry currently unavailable';}
 }
 update();
}
