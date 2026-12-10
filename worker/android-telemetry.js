/* Native Android installation and presence telemetry, on the permanent workers.dev host.
 * The website only reads anonymous aggregate statistics. A raw installation UUID
 * is HMAC-hashed before storage. HTTP clients cannot be cryptographically attested.
 */
const ROOT='/api/wasp-android/telemetry';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VERSION=/^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$/;
const MODES=new Set(['daily','weekly','monthly','yearly','all']);
const ORIGINS=new Set(['https://playy.online','https://www.playy.online','https://playy.kirbydepaz1236834.workers.dev']);
const HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers:{...HEADERS,...headers}});
const iso=(d)=>d.toISOString();
const bucket=(date,unit)=>unit==='hour'?date.slice(0,13)+':00':unit==='month'?date.slice(0,7):date.slice(0,10);
function bucketUnit(period,allStart,now){
  if(period!=='all') return period==='daily'?'hour':period==='yearly'?'month':'day';
  return now.getTime()-new Date(allStart||now).getTime()>180*86400000?'month':'day';
}
function buckets(period,now,allStart){
  const unit=bucketUnit(period,allStart,now);
  const base=new Date(now);
  if(unit==='hour')base.setUTCMinutes(0,0,0);
  else {base.setUTCHours(0,0,0,0);if(unit==='month')base.setUTCDate(1);}
  let count=period==='daily'?24:period==='weekly'?7:period==='monthly'?30:period==='yearly'?12:1;
  if(period==='all'&&allStart){
    const first=new Date(allStart);
    count=unit==='month'?(base.getUTCFullYear()-first.getUTCFullYear())*12+(base.getUTCMonth()-first.getUTCMonth())+1:
      Math.floor((base.getTime()-Date.UTC(first.getUTCFullYear(),first.getUTCMonth(),first.getUTCDate()))/86400000)+1;
  }
  // Keep response bounded even if an installation has a malformed historical date.
  count=Math.max(1,Math.min(count,500));
  return Array.from({length:count},(_,i)=>{
    const d=new Date(base);
    const offset=i-count+1;
    if(unit==='hour')d.setUTCHours(d.getUTCHours()+offset);
    else if(unit==='month')d.setUTCMonth(d.getUTCMonth()+offset);
    else d.setUTCDate(d.getUTCDate()+offset);
    return bucket(iso(d),unit);
  });
}
const begin=(key,unit)=>unit==='hour'?key+':00.000Z':unit==='month'?key+'-01T00:00:00.000Z':key+'T00:00:00.000Z';
const expr=(column,unit)=>unit==='hour'?`substr(${column},1,13)||':00'`:unit==='month'?`substr(${column},1,7)`:`substr(${column},1,10)`;
async function hashId(id,env){
  const secret=env.TELEMETRY_HASH_SECRET;
  if(typeof secret!=='string'||secret.length<32)throw Error('Missing TELEMETRY_HASH_SECRET');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(id)));
  return [...signature].map(n=>n.toString(16).padStart(2,'0')).join('');
}
async function stats(env,period){
  const db=env.ANDROID_TELEMETRY;
  const now=new Date(), nowIso=iso(now);
  const ago=hours=>iso(new Date(now.getTime()-hours*3600000));
  const [totals,latest,activity,earliest]=await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM android_installs').first(),
    db.prepare('SELECT current_version_code AS code,current_version AS version FROM android_installs ORDER BY current_version_code DESC LIMIT 1').first(),
    db.prepare('SELECT COUNT(CASE WHEN last_seen >= ? THEN 1 END) AS h24, COUNT(CASE WHEN last_seen >= ? THEN 1 END) AS d7,COUNT(CASE WHEN last_seen >= ? THEN 1 END) AS d30 FROM android_installs').bind(ago(24),ago(168),ago(720)).first(),
    period==='all'?db.prepare('SELECT MIN(first_seen) AS first_seen FROM android_installs').first():Promise.resolve(null)
  ]);
  const keys=buckets(period,now,earliest?.first_seen),unit=bucketUnit(period,earliest?.first_seen,now);
  const first=begin(keys[0],unit);
  const latestCode=Number(latest?.code||0);
  const basic=[
    db.prepare('SELECT COUNT(*) AS n FROM android_installs WHERE current_version_code=?').bind(latestCode).first(),
    db.prepare('SELECT COUNT(*) AS n FROM android_installs WHERE current_version_code=? AND last_seen >= ?').bind(latestCode,ago(720)).first(),
    db.prepare(`SELECT ${expr('first_seen',unit)} AS bucket, COUNT(*) AS n FROM android_installs WHERE first_seen >= ? GROUP BY bucket ORDER BY bucket`).bind(first).all(),
    db.prepare(`SELECT ${expr('first_reported_at',unit)} AS bucket, COUNT(*) AS n FROM android_install_versions WHERE version_code=? AND first_reported_at >= ? GROUP BY bucket ORDER BY bucket`).bind(latestCode,first).all()
  ];
  const [latestCount,latestActive,installRows,latestRows]=await Promise.all(basic);
  // GET statistics is read-only. Older deployments may lack migration 0002;
  // use legacy last_seen values until hourly presence storage exists.
  let presenceRows, presenceSource='hourly_presence';
  try {
    presenceRows=unit==='hour'
      ?await db.prepare('SELECT hour_bucket AS bucket,COUNT(*) AS n FROM android_presence_hours WHERE hour_bucket >= ? GROUP BY bucket ORDER BY bucket').bind(keys[0]).all()
      :await db.prepare(`SELECT ${unit==='month'?'substr(day_bucket,1,7)':'day_bucket'} AS bucket,COUNT(DISTINCT install_hash) AS n FROM android_presence_days WHERE day_bucket >= ? GROUP BY bucket ORDER BY bucket`).bind(unit==='month'?keys[0]+'-01':keys[0]).all();
  } catch (error) {
    if (!/no such table/i.test(String(error))) throw error;
    presenceSource='legacy_last_seen';
    presenceRows=await db.prepare(`SELECT ${expr('last_seen',unit)} AS bucket,COUNT(*) AS n FROM android_installs WHERE last_seen >= ? GROUP BY bucket ORDER BY bucket`).bind(first).all();
  }
  const lookup=rows=>new Map((rows?.results||[]).map(row=>[row.bucket,Number(row.n||0)]));
  const iMap=lookup(installRows), lMap=lookup(latestRows), aMap=lookup(presenceRows);
  let installs=Number(totals?.n||0)-[...iMap.values()].reduce((a,b)=>a+b,0);
  let upToDate=Number(latestCount?.n||0)-[...lMap.values()].reduce((a,b)=>a+b,0);
  const series=keys.map(key=>{
    const newInstalls=iMap.get(key)||0;
    installs+=newInstalls;upToDate+=lMap.get(key)||0;
    return {bucket:key,installs,latest:Math.max(0,Math.min(installs,upToDate)),new_installs:newInstalls,active:aMap.get(key)||0,checkins:aMap.get(key)||0};
  });
  return {
    period,timezone:'UTC',bucket_unit:unit,generated_at:nowIso,presence_source:presenceSource,
    total_installs:Number(totals?.n||0),active_24h:Number(activity?.h24||0),active_7d:Number(activity?.d7||0),active_30d:Number(activity?.d30||0),
    latest_reported_version:latest?.version||null,latest_reported_version_code:latestCode,
    latest_reported_installs:Number(latestCount?.n||0),latest_active_30d:Number(latestActive?.n||0),
    period_new_installs:[...iMap.values()].reduce((a,b)=>a+b,0),
    series,definition:'Lifetime installs count one app-private random ID each. Activity counts distinct reporting installations per time bucket, not listening sessions or concurrent users. Without presence tables, approximate activity is derived from the last historical report. Hourly check-ins are best-effort and never require changing app playback.'
  };
}
export async function handleWaspAndroidTelemetry(request,env){
  const url=new URL(request.url);
  if(url.pathname!==ROOT&&url.pathname!==ROOT+'/stats')return null;
  if(!env.ANDROID_TELEMETRY)return reply({error:'ANDROID_TELEMETRY D1 not bound'},503);
  if(url.pathname===ROOT+'/stats'){
    if(request.method!=='GET')return reply({error:'Method not allowed'},405);
    const mode=url.searchParams.get('period')||'daily';
    if(!MODES.has(mode))return reply({error:'Invalid period'},400);
    const origin=request.headers.get('Origin');
    const extra=origin&&ORIGINS.has(origin)?{'access-control-allow-origin':origin,'vary':'Origin'}:{};
    try{return reply(await stats(env,mode),200,extra);}catch(error){console.error('Stats error',error);return reply({error:'Stats unavailable'},503,extra);}
  }
  if(request.method!=='POST')return reply({error:'Method not allowed'},405);
  if(request.headers.get('Origin'))return reply({error:'Browser-origin requests not accepted'},403);
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return reply({error:'JSON required'},415);
  let payload;
  try{const raw=await request.text();if(raw.length>1024)return reply({error:'Payload too large'},413);payload=JSON.parse(raw);}
  catch{return reply({error:'Invalid JSON'},400);}
  if(!payload||typeof payload!=='object'||!UUID.test(payload.install_id||'')||typeof payload.version_name!=='string'||!VERSION.test(payload.version_name)||!Number.isSafeInteger(payload.version_code)||payload.version_code<1||payload.version_code>2147483647||(payload.event_type!==undefined&&payload.event_type!=='presence'))return reply({error:'Invalid event'},400);
  try{
    const hash=await hashId(payload.install_id,env), now=iso(new Date());
    const db=env.ANDROID_TELEMETRY;
    const old=await db.prepare('SELECT current_version_code AS code FROM android_installs WHERE install_hash=?').bind(hash).first();
    const isNew=!old, newer=!!old&&payload.version_code>Number(old.code);
    const kind=isNew?'first_launch':newer?'updated':'checkin';
    const sql=[];
    if(isNew){
      sql.push(db.prepare('INSERT OR IGNORE INTO android_installs(install_hash,first_seen,last_seen,current_version,current_version_code,updated_at) VALUES(?,?,?,?,?,?)').bind(hash,now,now,payload.version_name,payload.version_code,now));
    }else if(newer){
      sql.push(db.prepare('UPDATE android_installs SET last_seen=?,current_version=?,current_version_code=?,updated_at=? WHERE install_hash=? AND current_version_code < ?').bind(now,payload.version_name,payload.version_code,now,hash,payload.version_code));
    }else{
      sql.push(db.prepare('UPDATE android_installs SET last_seen=? WHERE install_hash=?').bind(now,hash));
    }
    if(isNew||newer){
      sql.push(db.prepare('INSERT OR IGNORE INTO android_install_versions(install_hash,version_code,version_name,first_reported_at,event_kind) VALUES(?,?,?,?,?)').bind(hash,payload.version_code,payload.version_name,now,kind));
    }
    // COMMIT THE INSTALL/VERSION FIRST. If the optional presence migration is
    // missing, its failure must not roll back historical installs or upgrades.
    await db.batch(sql);
    const hour=now.slice(0,13)+':00', day=now.slice(0,10);
    const presenceWrites=()=>[
      db.prepare('INSERT INTO android_presence_hours(install_hash,hour_bucket,version_code) VALUES(?,?,?) ON CONFLICT(install_hash,hour_bucket) DO UPDATE SET version_code=MAX(version_code,excluded.version_code)').bind(hash,hour,payload.version_code),
      db.prepare('INSERT INTO android_presence_days(install_hash,day_bucket,last_seen,version_code) VALUES(?,?,?,?) ON CONFLICT(install_hash,day_bucket) DO UPDATE SET last_seen=excluded.last_seen,version_code=MAX(version_code,excluded.version_code)').bind(hash,day,now,payload.version_code)
    ];
    let presenceRecorded=false;
    try {
      await db.batch(presenceWrites());
      presenceRecorded=true;
    } catch (error) {
      // If GitHub deployed the Worker but nobody ran migration 0002,
      // bootstrap just the missing presence tables. Existing tables remain intact.
      if (/no such table/i.test(String(error))) {
        try {
          await db.batch([
            db.prepare('CREATE TABLE IF NOT EXISTS android_presence_hours (install_hash TEXT NOT NULL,hour_bucket TEXT NOT NULL,version_code INTEGER NOT NULL,PRIMARY KEY (install_hash,hour_bucket))'),
            db.prepare('CREATE INDEX IF NOT EXISTS idx_android_presence_hours_hour ON android_presence_hours(hour_bucket)'),
            db.prepare('CREATE TABLE IF NOT EXISTS android_presence_days (install_hash TEXT NOT NULL,day_bucket TEXT NOT NULL,last_seen TEXT NOT NULL,version_code INTEGER NOT NULL,PRIMARY KEY (install_hash,day_bucket))'),
            db.prepare('CREATE INDEX IF NOT EXISTS idx_android_presence_days_day ON android_presence_days(day_bucket)'),
            db.prepare('CREATE INDEX IF NOT EXISTS idx_android_installs_last_seen ON android_installs(last_seen)'),
            db.prepare('CREATE INDEX IF NOT EXISTS idx_android_installs_version ON android_installs(current_version_code)')
          ]);
          await db.batch(presenceWrites());
          presenceRecorded=true;
        } catch (setupError) {
          console.error('Presence schema setup failed (core install still saved)',setupError);
        }
      } else {
        console.error('Presence write failed (core install still saved)',error);
      }
    }
    return reply({ok:true,recorded:isNew||newer,kind});
  }catch(error){console.error('Telemetry ingestion error',error);return reply({error:'Ingestion unavailable'},503);}
}
