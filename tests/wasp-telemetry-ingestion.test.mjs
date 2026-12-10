import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {handleWaspAndroidTelemetry} from '../worker/android-telemetry.js';

const ENDPOINT='https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry';
const SECRET='local-telemetry-test-secret-32-chars-minimum';
const ID='f6ce8390-6954-4dc5-995c-3275eaf1ad06';
function fakeD1({hasPresence=true}={}){
  const installs=new Map(),versions=new Map(),hours=new Map(),days=new Map();
  let presenceTablesExist=hasPresence;
  function prepare(sql){
    const statement={sql,args:[],bind(...args){this.args=args;return this;},
      async first(){
        const a=this.args;
        if(sql.includes('SELECT current_version_code AS code FROM android_installs WHERE install_hash')){
          const row=installs.get(a[0]);return row?{code:row.code}:null;
        }
        if(sql.includes('MIN(first_seen)'))return {first_seen:[...installs.values()].map(x=>x.first).sort()[0]||null};
        if(sql.includes('ORDER BY current_version_code DESC LIMIT 1')){
          const row=[...installs.values()].sort((a,b)=>b.code-a.code)[0];return row?{code:row.code,version:row.version}:null;
        }
        if(sql.includes('COUNT(CASE WHEN last_seen')){
          const rows=[...installs.values()];return {h24:rows.filter(x=>x.last>=a[0]).length,d7:rows.filter(x=>x.last>=a[1]).length,d30:rows.filter(x=>x.last>=a[2]).length};
        }
        if(sql.includes('COUNT(*) AS n FROM android_installs WHERE current_version_code=?')){
          return {n:[...installs.values()].filter(x=>x.code===a[0]&&(a.length===1||x.last>=a[1])).length};
        }
        if(sql.includes('COUNT(*) AS n FROM android_installs'))return {n:installs.size};
        throw Error('Unhandled first query: '+sql);
      },
      async all(){
        const a=this.args;
        const month=sql.includes('substr(')&&sql.includes('1,7');
        const hour=sql.includes("||':00'")||sql.includes('hour_bucket AS bucket');
        const format=t=>hour?t.slice(0,13)+':00':month?t.slice(0,7):t.slice(0,10);
        const map=new Map();
        const distinct=new Map();
        let rows=[];
        if(sql.includes('FROM android_installs WHERE first_seen'))rows=[...installs].map(([id,v])=>({id,time:v.first})).filter(x=>x.time>=a[0]);
        else if(sql.includes('FROM android_install_versions WHERE version_code'))rows=[...versions].map(([id,v])=>({id,time:v.time,code:v.code})).filter(x=>x.code===a[0]&&x.time>=a[1]);
        else if(sql.includes('FROM android_presence_hours')){if(!presenceTablesExist)throw Error('D1_ERROR: no such table: android_presence_hours');rows=[...hours].map(([id,v])=>({id,time:v.hour})).filter(x=>x.time>=a[0]);}
        else if(sql.includes('FROM android_presence_days')){if(!presenceTablesExist)throw Error('D1_ERROR: no such table: android_presence_days');rows=[...days].map(([id,v])=>({id:id.split(':')[0],time:v.day})).filter(x=>x.time>=a[0]);}
        else if(sql.includes('FROM android_installs WHERE last_seen'))rows=[...installs].map(([id,v])=>({id,time:v.last})).filter(x=>x.time>=a[0]);
        else throw Error('Unhandled all query: '+sql);
        for(const row of rows){
          const key=format(row.time);if(sql.includes('COUNT(DISTINCT')){
            if(!distinct.has(key))distinct.set(key,new Set());distinct.get(key).add(row.id);
          }else map.set(key,(map.get(key)||0)+1);
        }
        if(sql.includes('COUNT(DISTINCT'))for(const [key,set] of distinct)map.set(key,set.size);
        return {results:[...map].sort((a,b)=>a[0].localeCompare(b[0])).map(([bucket,n])=>({bucket,n}))};
      }
    };return statement;
  }
  async function batch(stmts){
    if(!presenceTablesExist&&stmts.some(({sql})=>sql.startsWith('INSERT INTO android_presence_')))
      throw Error('D1_ERROR: no such table: android_presence_hours');
    for(const {sql,args:a} of stmts){
      if(sql.startsWith('CREATE TABLE IF NOT EXISTS android_presence_')){presenceTablesExist=true;continue;}
      if(sql.startsWith('CREATE INDEX IF NOT EXISTS'))continue;
      if(sql.startsWith('INSERT OR IGNORE INTO android_installs')){
        if(!installs.has(a[0]))installs.set(a[0],{first:a[1],last:a[2],version:a[3],code:a[4]});
      }else if(sql.startsWith('UPDATE android_installs SET last_seen=?,current_version')){
        const r=installs.get(a[4]);if(r.code<a[5])Object.assign(r,{last:a[0],version:a[1],code:a[2]});
      }else if(sql.startsWith('UPDATE android_installs SET last_seen=?')){
        installs.get(a[1]).last=a[0];
      }else if(sql.startsWith('INSERT OR IGNORE INTO android_install_versions')){
        const key=a[0]+':'+a[1];if(!versions.has(key))versions.set(key,{code:a[1],version:a[2],time:a[3],kind:a[4]});
      }else if(sql.startsWith('INSERT INTO android_presence_hours')){
        const key=a[0]+':'+a[1];hours.set(key,{hour:a[1],code:Math.max(a[2],hours.get(key)?.code||0)});
      }else if(sql.startsWith('INSERT INTO android_presence_days')){
        const key=a[0]+':'+a[1];days.set(key,{day:a[1],last:a[2],code:Math.max(a[3],days.get(key)?.code||0)});
      }else throw Error('Unhandled mutation: '+sql);
    }
    return [];
  }
  return {installs,versions,hours,days,prepare,batch,get hasPresence(){return presenceTablesExist;}};
}
async function post(db,installId=ID,code=28,version='0.4.23',secret=SECRET){
  const body={install_id:installId,version_name:version,version_code:code,event_type:'presence'};
  const res=await handleWaspAndroidTelemetry(new Request(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),{ANDROID_TELEMETRY:db,TELEMETRY_HASH_SECRET:secret});
  return {status:res.status,...await res.json()};
}
async function get(db,mode='daily'){
  const res=await handleWaspAndroidTelemetry(new Request(ENDPOINT+'/stats?period='+mode),{ANDROID_TELEMETRY:db});
  assert.equal(res.status,200);return await res.json();
}

test('new install counts once; hourly retries and same-version activity do not inflate installs',async()=>{
  const db=fakeD1();
  const first=await post(db);assert.equal(first.status,200);
  assert.deepEqual(first,{status:200,ok:true,recorded:true,kind:'first_launch'});
  const hmac=createHmac('sha256',SECRET).update(ID).digest('hex');
  assert.ok(db.installs.has(hmac));assert.equal(db.versions.size,1);
  assert.deepEqual(await post(db),{status:200,ok:true,recorded:false,kind:'checkin'});
  assert.equal(db.installs.size,1);assert.equal(db.hours.size,1);assert.equal(db.days.size,1);
  assert.equal(db.versions.size,1);
  const stats=await get(db);
  assert.equal(stats.total_installs,1);assert.equal(stats.latest_reported_installs,1);
  assert.equal(stats.active_24h,1);assert.equal(stats.active_7d,1);
  assert.equal(stats.period_new_installs,1);
  assert.equal(stats.series.length,24);
  assert.equal(stats.series.at(-1).installs,1);
  assert.equal(stats.series.at(-1).latest,1);
});

test('upgrading one installation changes its latest version without adding installs',async()=>{
  const db=fakeD1();await post(db,ID,27,'0.4.22');
  assert.deepEqual(await post(db,ID,28,'0.4.23'),{status:200,ok:true,recorded:true,kind:'updated'});
  await post(db,ID,28,'0.4.23');
  assert.equal(db.installs.size,1);assert.equal(db.versions.size,2);
  const s=await get(db,'weekly');
  assert.equal(s.total_installs,1);assert.equal(s.latest_reported_version,'0.4.23');
  assert.equal(s.latest_reported_installs,1);assert.equal(s.series.length,7);
});

test('five installs with three newest-version installs result in 5 / 3 adoption',async()=>{
  const db=fakeD1();
  for(let i=0;i<5;i++){
    const id=`f6ce8390-6954-4dc5-995c-3275eaf1ad0${i}`;
    await post(db,id,i<3?28:27,i<3?'0.4.23':'0.4.22');
  }
  const stats=await get(db,'monthly');
  assert.equal(stats.total_installs,5);
  assert.equal(stats.latest_reported_installs,3);
  assert.equal(stats.latest_reported_version,'0.4.23');
  assert.equal(stats.active_24h,5);
  assert.equal(stats.series.at(-1).installs,5);
  assert.equal(stats.series.at(-1).latest,3);
  assert.equal(stats.series.length,30);
  assert.equal((await get(db,'yearly')).series.length,12);
  assert.ok((await get(db,'all')).series.length>=1);
});

test('legacy v0.4.21 payload remains accepted; bad requests and missing secret cannot write',async()=>{
  const db=fakeD1();
  const legacy=new Request(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({install_id:ID,version_name:'0.4.21',version_code:26})});
  const resp=await handleWaspAndroidTelemetry(legacy,{ANDROID_TELEMETRY:db,TELEMETRY_HASH_SECRET:SECRET});
  assert.equal(resp.status,200);assert.equal((await resp.json()).kind,'first_launch');
  const initial=db.installs.size;
  const forbidden=await handleWaspAndroidTelemetry(new Request(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://playy.online'},body:'{}'}),{ANDROID_TELEMETRY:db,TELEMETRY_HASH_SECRET:SECRET});
  assert.equal(forbidden.status,403);
  const saved=console.error;console.error=()=>{};
  try{assert.equal((await post(db,'f6ce8390-6954-4dc5-995c-3275eaf1ad11',28,'0.4.23','short')).status,503);}finally{console.error=saved;}
  assert.equal(db.installs.size,initial);
});

test('legacy install remains visible before migration, and the next POST auto-recovers missing presence tables',async()=>{
  const db=fakeD1({hasPresence:false});
  const hash=createHmac('sha256',SECRET).update(ID).digest('hex');
  const previous=new Date().toISOString();
  db.installs.set(hash,{first:previous,last:previous,version:'0.4.22',code:27});
  db.versions.set(hash+':27',{code:27,version:'0.4.22',time:previous,kind:'first_launch'});
  const before=await get(db);
  assert.equal(before.total_installs,1);
  assert.equal(before.active_24h,1);
  assert.equal(before.presence_source,'legacy_last_seen');
  assert.equal(before.series.at(-1).installs,1);
  assert.equal(before.series.at(-1).active,1);
  assert.equal(db.hasPresence,false); // READ-ONLY stats cannot mutate schema.
  const upgrade=await post(db,ID,28,'0.4.23');
  assert.deepEqual(upgrade,{status:200,ok:true,recorded:true,kind:'updated'});
  assert.equal(db.installs.size,1); // Old installation ID was preserved.
  assert.equal(db.installs.get(hash).code,28);
  assert.equal(db.versions.size,2);
  assert.equal(db.hasPresence,true); // The Worker bootstrapped only optional tables.
  const after=await get(db);
  assert.equal(after.total_installs,1);
  assert.equal(after.active_24h,1);
  assert.equal(after.presence_source,'hourly_presence');
  assert.equal(after.series.at(-1).active,1);
});

test('same-version presence does not increase recorded installs, even after recovery',async()=>{
  const db=fakeD1({hasPresence:false});
  const first=await post(db,ID,28,'0.4.23');
  assert.equal(first.status,200);
  assert.equal(db.installs.size,1);
  assert.equal(db.hasPresence,true);
  const second=await post(db,ID,28,'0.4.23');
  assert.equal(second.kind,'checkin');assert.equal(second.recorded,false);
  assert.equal(db.installs.size,1);
  assert.equal(db.hours.size,1);
  assert.equal(db.days.size,1);
});
