import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { handleWaspAndroidTelemetry } from '../worker/android-telemetry.js';

const endpoint = 'https://playy.kirbydepaz1236834.workers.dev/api/wasp-android/telemetry';
const installId = 'f6ce8390-6954-4dc5-995c-3275eaf1ad06';
const secret = 'local-telemetry-test-secret-32-chars-minimum';

function fakeD1() {
  const installs = new Map();
  const versions = new Map();
  return {
    installs, versions,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            sql,args,
            async first() {
              if (sql.includes('SELECT current_version_code')) {
                const old = installs.get(args[0]);
                return old ? {code: old.code} : null;
              }
              throw new Error('Unexpected SQL read: ' + sql);
            }
          };
        }
      };
    },
    async batch(statements) {
      assert.equal(statements.length,3);
      const [create,change,event]=statements;
      const [hash,firstSeen,lastSeen,ver,code,updatedAt] = create.args;
      if (!installs.has(hash)) installs.set(hash,{firstSeen,lastSeen,ver,code,updatedAt});
      const [when,newVersion,newCode,whenUpdated,identity,minimum] = change.args;
      const row=installs.get(identity);
      if (row.code < minimum) Object.assign(row,{lastSeen:when,ver:newVersion,code:newCode,updatedAt:whenUpdated});
      const [eventId,eventCode,eventVersion,eventAt,kind]=event.args;
      if (!versions.has(eventId + ':' + eventCode)) versions.set(eventId + ':' + eventCode,{eventVersion,eventAt,kind});
      return [];
    }
  };
}

async function submit(env,code=26,version='0.4.21') {
  const request=new Request(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({install_id:installId,version_name:version,version_code:code})});
  const result=await handleWaspAndroidTelemetry(request,env);
  return [result.status,await result.json()];
}

test('POST hashes installation id using HMAC-SHA-256, records exactly once, and accepts higher version', async () => {
  const db=fakeD1();
  const env={ANDROID_TELEMETRY:db,TELEMETRY_HASH_SECRET:secret};
  const [firstStatus,first]=await submit(env);
  assert.equal(firstStatus,200);
  assert.deepEqual(first,{ok:true,recorded:true,kind:'first_launch'});
  const expected=createHmac('sha256',secret).update(installId).digest('hex');
  assert.ok(db.installs.has(expected),'Actual HMAC-SHA-256 digest should be stored, not raw UUID');
  assert.equal(db.versions.get(expected+':26').kind,'first_launch');
  assert.equal(db.versions.size,1);
  const [retryStatus,retry]=await submit(env);
  assert.equal(retryStatus,200);
  assert.deepEqual(retry,{ok:true,recorded:false});
  assert.equal(db.versions.size,1);
  const [updateStatus,update]=await submit(env,27,'0.4.22');
  assert.equal(updateStatus,200);
  assert.deepEqual(update,{ok:true,recorded:true,kind:'updated'});
  assert.equal(db.versions.get(expected+':27').kind,'updated');
  assert.equal(db.installs.get(expected).code,27);
  assert.equal(db.versions.size,2);
});

test('malformed requests are rejected and missing secret never writes',async()=>{
  const db=fakeD1();
  const env={ANDROID_TELEMETRY:db,TELEMETRY_HASH_SECRET:secret};
  const browser=new Request(endpoint,{method:'POST',headers:{Origin:'https://playy.online','Content-Type':'application/json'},body:JSON.stringify({install_id:installId,version_name:'0.4.21',version_code:26})});
  const browserResponse=await handleWaspAndroidTelemetry(browser,env);
  assert.equal(browserResponse.status,403);
  const orig=console.error; console.error=()=>{};
  try{
    const [status,payload]=await submit({ANDROID_TELEMETRY:db});
    assert.equal(status,503);
    assert.equal(payload.error,'Ingestion unavailable');
  } finally {console.error=orig;}
  assert.equal(db.installs.size,0);
});
