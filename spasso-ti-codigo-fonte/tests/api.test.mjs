import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/index.mjs';
import { MemoryStore,PgStore } from '../server/store.mjs';
import { report,publicDevice } from '../server/domain.mjs';

test('coordinates, accuracy, clock and unavailable reports are validated',()=>{
  const now=Date.now(), observedAt=new Date(now).toISOString();
  assert.throws(()=>report({status:'available',observedAt,measuredAt:observedAt,latitude:91,longitude:0,accuracyMeters:10},now));
  assert.throws(()=>report({status:'available',observedAt,measuredAt:observedAt,latitude:0,longitude:0,accuracyMeters:0},now));
  assert.throws(()=>report({status:'denied',observedAt,latitude:0},now));
  assert.throws(()=>report({status:'timeout',observedAt:'bad'},now));
  assert.throws(()=>report({status:'timeout',observedAt:observedAt.slice(0,-1)},now));
  assert.throws(()=>report({status:'timeout',observedAt:new Date(now+180000).toISOString()},now));
  assert.equal(report({status:'denied',observedAt},now).location,undefined);
  assert.equal(publicDevice({receivedAt:new Date(now-181000).toISOString(),tokenHash:'secret'},180,now).online,false);
  assert.equal('tokenHash' in publicDevice({},180),false);
});
for(const backend of ['memory',...(process.env.TEST_DATABASE_URL?['postgres']:[])])test(`authenticated lifecycle (${backend})`,async t=>{
  const store=backend==='memory'?new MemoryStore():new PgStore(new (await import('pg')).default.Pool({connectionString:process.env.TEST_DATABASE_URL}));
  const app=await createApp({password:'test-only-strong-password',email:'ti@example.test',origin:'http://localhost:3000',production:false,store:backend,onlineSeconds:180},store);
  app.listen(0,'127.0.0.1');await once(app,'listening');
  t.after(async()=>{await new Promise(r=>app.close(r));await store.close();});
  let cookie='',csrf='';const base=`http://127.0.0.1:${app.address().port}`;
  async function request(path,method='GET',body,extra={}){const r=await fetch(base+path,{method,headers:{Origin:'http://localhost:3000','Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf,...extra},...(body?{body:JSON.stringify(body)}:{})});return {r,b:await r.json()};}
  assert.equal((await request('/api/devices')).r.status,401);
  assert.equal((await request('/api/login','POST',{email:'ti@example.test',password:'wrong'})).r.status,401);
  const login=await request('/api/login','POST',{email:'ti@example.test',password:'test-only-strong-password'});
  assert.equal(login.r.status,200);cookie=login.r.headers.get('set-cookie').split(';')[0];csrf=login.b.csrf;
  const fields={name:'NOTE-TEST',assetTag:'TEST-'+Date.now(),manufacturer:'',model:'',serial:'',owner:'TI'};
  assert.equal((await request('/api/devices','POST',fields,{'X-CSRF-Token':'wrong'})).r.status,403);
  assert.equal((await request('/api/devices','POST',fields,{Origin:'https://attacker.test'})).r.status,403);
  const created=await request('/api/devices','POST',fields);assert.equal(created.r.status,201);
  const {id,token}=created.b;assert.equal(token.length,43);assert.equal('tokenHash' in created.b,false);
  assert.equal((await request('/api/devices','POST',fields)).r.status,409);
  const attempt={status:'denied',observedAt:new Date().toISOString()};
  assert.equal((await request('/api/agent/report','POST',attempt)).r.status,401);
  const auth={Authorization:'Bearer '+token};
  assert.equal((await request('/api/agent/report','POST',attempt,auth)).r.status,200);
  let device=(await request('/api/devices')).b.find(d=>d.id===id);assert.equal(device.status,'denied');assert.equal(device.online,true);assert.equal(device.location,null);
  // Synthetic coordinates exist only inside automated validation; no seed or demo report is sent to a real server.
  const ts=new Date().toISOString();const fix={status:'available',observedAt:ts,measuredAt:ts,latitude:0,longitude:0,accuracyMeters:250};
  assert.equal((await request('/api/agent/report','POST',fix,auth)).r.status,200);
  assert.equal((await request('/api/agent/report','POST',{...fix,accuracyMeters:-1},auth)).r.status,400);
  const older=new Date(Date.now()-60000).toISOString();await request('/api/agent/report','POST',{...fix,observedAt:older,measuredAt:older,latitude:1},auth);
  await request('/api/agent/report','POST',{status:'unavailable',observedAt:new Date().toISOString()},auth);
  device=(await request('/api/devices')).b.find(d=>d.id===id);assert.equal(device.location.latitude,0);assert.equal(device.status,'unavailable');assert.equal(device.location.accuracyMeters,250);
  const rotated=await request(`/api/devices/${id}/token`,'POST',{});assert.equal(rotated.r.status,200);
  assert.equal((await request('/api/agent/report','POST',attempt,auth)).r.status,401);
  assert.equal((await request('/api/agent/report','POST',attempt,{Authorization:'Bearer '+rotated.b.token})).r.status,200);
  await request('/api/logout','POST',{});assert.equal((await request('/api/devices')).r.status,401);
});
