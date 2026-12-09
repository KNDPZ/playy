// Integration module for an existing Cloudflare Worker (ES module syntax).
// The request handler returns null if this is not a telemetry endpoint.
const BASE = '/api/wasp-android/telemetry';
const VALID_PERIODS = new Set(['daily','weekly','monthly','yearly','all']);
const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers = {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers});}
function bucketKey(date, period){
  if(period==='daily') return date.toISOString().slice(0,13)+':00';
  if(period==='yearly'||period==='all') return date.toISOString().slice(0,7);
  return date.toISOString().slice(0,10);
}
function shift(date,period,n){let d=new Date(date); if(period==='daily')d.setUTCHours(d.getUTCHours()+n);else if(period==='yearly'||period==='all')d.setUTCMonth(d.getUTCMonth()+n);else d.setUTCDate(d.getUTCDate()+n);return d;}
function chartDates(period,now){
 const n={daily:24,weekly:7,monthly:30,yearly:19,all:1}[period];
 if(period==='all')return [];
 const current = new Date(now);
 if(period==='daily')current.setUTCMinutes(0,0,0);
 else if(period==='yearly')current.setUTCDate(1),current.setUTCHours(0,0,0,0);
 else current.setUTCHours(0,0,0,0);
 return Array.from({length:n},(_,i)=>bucketKey(shift(current,period,i-n+1),period));
}
async function hashInstallation(id, env){
  const pepper=env.TELEMETRY_HASH_SECRET;
  if(!pepper || pepper.length<24) throw new Error('TELEMETRY_HASH_SECRET must be set (24+ chars)');
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pepper+':'+id));
  return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function getStats(env,period){
  const now=new Date();
  const dates=chartDates(period,now);
  const start = period==='all'?'1970-01-01T00:00:00.000Z':dates[0].replace(' ','T')+(period==='daily'?':00:00.000Z':period==='yearly'?'-01T00:00:00.000Z':'T00:00:00.000Z');
  const expression=period==='daily'?"substr(first_seen,1,13)||':00'":(period==='yearly'||period==='all')?'substr(first_seen,1,7)':'substr(first_seen,1,10)';
  const rows=await env.ANDROID_TELEMETRY.prepare(`SELECT ${expression} AS bucket, count(*) AS installs FROM android_installations WHERE first_seen >= ? GROUP BY bucket ORDER BY bucket`).bind(start).all();
  const pairs=new Map((rows.results||[]).map(r=>[r.bucket,r.installs]));
  const series=period==='all'?[...pairs.entries()].map(([bucket,installs])=>({bucket,installs})):dates.map(bucket=>({bucket,installs:pairs.get(bucket)||0}));
  const total=await env.ANDROID_TELEMETRY.prepare('SELECT count(*) AS n FROM android_installations').first();
  const versions=await env.ANDROID_TELEMETRY.prepare('SELECT app_version AS version, count(*) AS installations FROM android_installations GROUP BY app_version ORDER BY installations DESC LIMIT 30').all();
  return {period,timezone:'UTC',metric:'unique first launches',total_installations:total?.n||0,series,versions:versions.results||[]};
}
export async function handleAndroidTelemetry(request,env){
  const url=new URL(request.url);
  if(url.pathname!==BASE && url.pathname!==BASE+'/stats')return null;
  if(!env.ANDROID_TELEMETRY)return json({error:'D1 binding ANDROID_TELEMETRY not configured'},503);
  if(url.pathname===BASE+'/stats'){
    if(request.method!=='GET')return json({error:'Method not allowed'},405);
    const period=url.searchParams.get('period')||'weekly';
    if(!VALID_PERIODS.has(period))return json({error:'Invalid period'},400);
    try{
      const response=json(await getStats(env,period));
      const origin=request.headers.get('origin');
      if(origin==='https://playy.online'||origin==='https://www.playy.online'||origin==='https://playy.kirbydepaz1236834.workers.dev'){
        response.headers.set('Access-Control-Allow-Origin',origin);
        response.headers.set('Vary','Origin');
      }
      return response;
    }catch(e){console.error('Telemetry stats failed',e);return json({error:'Statistics temporarily unavailable'},503);}
  }
  if(request.method!=='POST')return json({error:'Method not allowed'},405);
  if(Number(request.headers.get('content-length')||0)>1024)return json({error:'Payload too large'},413);
  // Native app requests should not need browser CORS access.
  if(request.headers.get('origin'))return json({error:'Browser submissions not permitted'},403);
  let payload;try{payload=await request.json();}catch{return json({error:'Malformed JSON'},400);}
  if(!payload||typeof payload.install_id!=='string'||!UUID_RE.test(payload.install_id)||typeof payload.version!=='string'||!VERSION_RE.test(payload.version))return json({error:'Invalid payload'},400);
  try{
    const h=await hashInstallation(payload.install_id,env);
    const t=new Date().toISOString(),day=t.slice(0,10);
    await env.ANDROID_TELEMETRY.batch([
      env.ANDROID_TELEMETRY.prepare('INSERT INTO android_installations (install_hash,first_seen,last_seen,app_version) VALUES (?,?,?,?) ON CONFLICT(install_hash) DO UPDATE SET last_seen=excluded.last_seen,app_version=excluded.app_version').bind(h,t,t,payload.version),
      env.ANDROID_TELEMETRY.prepare('INSERT INTO android_install_daily (install_hash,day,app_version) VALUES (?,?,?) ON CONFLICT(install_hash,day) DO UPDATE SET app_version=excluded.app_version').bind(h,day,payload.version)
    ]);
    return json({ok:true});
  }catch(e){console.error('Telemetry ingest failed',e);return json({error:'Telemetry temporarily unavailable'},503);}
}
