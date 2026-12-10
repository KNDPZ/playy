/* WASP Android event API, called by the native APK only (no web JS writer).
 * Returns null for all non-telemetry routes. Attach before the existing router.
 * Unauthenticated internet endpoints cannot attest that an APK is genuine.
 */
const ROOT='/api/wasp-android/telemetry';
const VERSIONS=/^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(x,status=200,extra={})=>new Response(JSON.stringify(x),{status,headers:{...JSON_HEADERS,...extra}});
const modes=new Set(['daily','weekly','monthly','yearly','all']);
const allowedOrigin=new Set(['https://playy.online','https://www.playy.online','https://playy.kirbydepaz1236834.workers.dev']);
const utc=d=>d.toISOString();
const dateBucket=(iso,mode)=>mode==='daily'?iso.slice(0,13)+':00':mode==='yearly'?iso.slice(0,7):iso.slice(0,10);
function keys(mode,now){
  if(mode==='all')return null;
  const n=mode==='daily'?24:mode==='weekly'?7:mode==='monthly'?30:12;
  const base=new Date(now);
  if(mode==='daily')base.setUTCMinutes(0,0,0);
  else if(mode==='yearly')base.setUTCDate(1),base.setUTCHours(0,0,0,0);
  else base.setUTCHours(0,0,0,0);
  const out=[];
  for(let i=n-1;i>=0;i--){
    const d=new Date(base);
    if(mode==='daily')d.setUTCHours(d.getUTCHours()-i);
    else if(mode==='yearly')d.setUTCMonth(d.getUTCMonth()-i);
    else d.setUTCDate(d.getUTCDate()-i);
    out.push(dateBucket(utc(d),mode));
  }
  return out;
}
async function hashId(id,env){
  const secret=env.TELEMETRY_HASH_SECRET;
  if(typeof secret!=='string'||secret.length<32)throw Error('Missing TELEMETRY_HASH_SECRET');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const b=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(id)));
  return [...b].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function stats(env,mode){
  const db=env.ANDROID_TELEMETRY;
  const [installTotal,updateTotal,distribution]=await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM android_installs').first(),
    db.prepare("SELECT COUNT(*) AS n FROM android_install_versions WHERE event_kind='updated'").first(),
    db.prepare('SELECT current_version AS version,COUNT(*) AS installs FROM android_installs GROUP BY current_version ORDER BY installs DESC LIMIT 30').all()
  ]);
  const chartKeys=keys(mode,new Date());
  const cut=chartKeys?chartKeys[0]:null;
  const selectBucket=mode==='daily'?"substr(first_reported_at,1,13)||':00'":mode==='yearly'?"substr(first_reported_at,1,7)":"substr(first_reported_at,1,10)";
  const where=cut? ' WHERE first_reported_at >= ?' : '';
  // Count both first-launch and successful-update events per time bucket.
  const sql=`SELECT ${selectBucket} AS bucket, SUM(CASE WHEN event_kind='first_launch' THEN 1 ELSE 0 END) AS installs, SUM(CASE WHEN event_kind='updated' THEN 1 ELSE 0 END) AS updates FROM android_install_versions${where} GROUP BY bucket ORDER BY bucket`;
  const statement=db.prepare(sql);
  const found=cut?await statement.bind(mode==='daily'?cut+':00.000Z':mode==='yearly'?cut+'-01T00:00:00.000Z':cut+'T00:00:00.000Z').all():await statement.all();
  const lookup=new Map((found.results||[]).map(x=>[x.bucket,x]));
  const series=(chartKeys||[...lookup.keys()]).map(bucket=>({bucket,installs:Number(lookup.get(bucket)?.installs||0),updates:Number(lookup.get(bucket)?.updates||0)}));
  return {period:mode,timezone:'UTC',total_installs:Number(installTotal?.n||0),total_successful_updates:Number(updateTotal?.n||0),series,versions:distribution.results||[],definition:'First successful app launch per random installation; updates counted once per higher versionCode after an app launch'};
}
export async function handleWaspAndroidTelemetry(request,env){
  const u=new URL(request.url);
  if(u.pathname!==ROOT&&u.pathname!==ROOT+'/stats')return null;
  if(!env.ANDROID_TELEMETRY)return reply({error:'ANDROID_TELEMETRY D1 not bound'},503);
  if(u.pathname===ROOT+'/stats'){
    if(request.method!=='GET')return reply({error:'Method not allowed'},405);
    const mode=u.searchParams.get('period')||'weekly';
    if(!modes.has(mode))return reply({error:'Invalid period'},400);
    try{
      const origin=request.headers.get('Origin');
      const extra=origin&&allowedOrigin.has(origin)?{'access-control-allow-origin':origin,'vary':'Origin'}:{};
      return reply(await stats(env,mode),200,extra);
    }catch(e){console.error('Stats error',e);return reply({error:'Stats unavailable'},503);}
  }
  if(request.method!=='POST')return reply({error:'Method not allowed'},405);
  // Browsers cannot normally submit cross-origin JSON without a preflight, but
  // Origin/User-Agent checks are NOT security/attestation and can be forged.
  if(request.headers.get('Origin'))return reply({error:'Browser-origin requests not accepted'},403);
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return reply({error:'JSON required'},415);
  let p;
  try{
    const raw=await request.text();
    if(raw.length>1024)return reply({error:'Payload too large'},413);
    p=JSON.parse(raw);
  }catch{return reply({error:'Invalid JSON'},400);}
  if(!p||typeof p!=='object'||!UUID.test(p.install_id||'')||typeof p.version_name!=='string'||!VERSIONS.test(p.version_name)||!Number.isSafeInteger(p.version_code)||p.version_code<1||p.version_code>2147483647)return reply({error:'Invalid event'},400);
  try{
    const id=await hashId(p.install_id,env);
    const now=new Date().toISOString();
    // D1's batch is transactional. Guard against downgraded versions and duplicates.
    // INSERT OR IGNORE in the version table ensures retry doesn't double count.
    const db=env.ANDROID_TELEMETRY;
    const old=await db.prepare('SELECT current_version_code AS code FROM android_installs WHERE install_hash=?').bind(id).first();
    if(old&&p.version_code<=old.code)return reply({ok:true,recorded:false});
    const kind=old?'updated':'first_launch';
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO android_installs(install_hash,first_seen,last_seen,current_version,current_version_code,updated_at) VALUES(?,?,?,?,?,?)').bind(id,now,now,p.version_name,p.version_code,now),
      db.prepare('UPDATE android_installs SET last_seen=?,current_version=?,current_version_code=?,updated_at=? WHERE install_hash=? AND current_version_code < ?').bind(now,p.version_name,p.version_code,now,id,p.version_code),
      db.prepare('INSERT OR IGNORE INTO android_install_versions(install_hash,version_code,version_name,first_reported_at,event_kind) VALUES(?,?,?,?,?)').bind(id,p.version_code,p.version_name,now,kind)
    ]);
    return reply({ok:true,recorded:true,kind});
  }catch(e){console.error('Telemetry ingestion error',e);return reply({error:'Ingestion unavailable'},503);}
}
