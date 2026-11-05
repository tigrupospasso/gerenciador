import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server/index.mjs';
import {MemoryStore} from '../server/store.mjs';
import {report} from '../server/domain.mjs';

test('Windows sources are explicit and manual/unknown positions are rejected',()=>{
  const t=new Date().toISOString();const fix={status:'available',observedAt:t,measuredAt:t,latitude:0,longitude:0,accuracyMeters:30000};
  for(const source of ['IPAddress','Obfuscated','WiFi','Satellite','Cellular'])assert.equal(report({...fix,source}).location.source,source);
  for(const source of ['Default','Unknown','invented',2])assert.throws(()=>report({...fix,source}));
  assert.equal(report(fix).location.source,'Legacy');
  assert.throws(()=>report({...fix,source:'IPAddress',accuracyMeters:0}));
});
test('API advertises source support and persists approximate provenance without fabricating fixes',async t=>{
  const store=new MemoryStore();const app=await createApp({email:'admin@example.test',password:'initpass',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180},store);
  app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));const base=`http://127.0.0.1:${app.address().port}`;
  const capabilities=await(await fetch(base+'/api/agent/capabilities')).json();assert.equal(capabilities.locationSources,true);
  async function post(path,body,headers={}){const r=await fetch(base+path,{method:'POST',headers:{Origin:'http://localhost:3000','Content-Type':'application/json',...headers},body:JSON.stringify(body)});return {r,b:await r.json()};}
  const login=await post('/api/login',{email:'admin@example.test',password:'initpass'});const headers={Cookie:login.r.headers.get('set-cookie').split(';')[0],'X-CSRF-Token':login.b.csrf};
  const created=await post('/api/devices',{name:'SOURCE-TEST',assetTag:'SOURCE-TEST',manufacturer:'',model:'',serial:'',owner:''},headers);
  const auth={Authorization:'Bearer '+created.b.token};const now=new Date().toISOString();
  const fix={status:'available',observedAt:now,measuredAt:now,latitude:0,longitude:0,accuracyMeters:30000,source:'IPAddress'};
  assert.equal((await post('/api/agent/report',fix,auth)).r.status,200);
  assert.equal((await post('/api/agent/report',{...fix,source:'Default'},auth)).r.status,400);
  assert.equal((await post('/api/agent/report',{status:'unavailable',observedAt:new Date().toISOString()},auth)).r.status,200);
  const d=(await(await fetch(base+'/api/devices',{headers})).json())[0];assert.equal(d.location.source,'IPAddress');assert.equal(d.location.accuracyMeters,30000);assert.equal(d.location.measuredAt,now);assert.equal(d.status,'unavailable');
});
