import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createApp} from '../server/index.mjs';
import {MemoryStore,PgStore} from '../server/store.mjs';
import {Enrollments} from '../server/enrollment.mjs';

for(const backend of ['memory',...(process.env.TEST_DATABASE_URL?['postgres']:[])])test('quick enrollment requires admin, is one-time, and preserves truthful initial status ('+backend+')',async t=>{
  let store,pool,schema;
  if(backend==='postgres'){
    const pg=(await import('pg')).default;schema='test_enroll_'+randomUUID().replaceAll('-','');
    const root=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});await root.query('CREATE SCHEMA '+schema);await root.end();
    pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,options:'-c search_path='+schema+',public'});store=new PgStore(pool);
  }else store=new MemoryStore();
  const app=await createApp({password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:backend,onlineSeconds:180},store);
  app.listen(0,'127.0.0.1');await once(app,'listening');t.after(async()=>{await new Promise(r=>app.close(r));if(schema)await pool.query('DROP SCHEMA '+schema+' CASCADE');await store.close();});
  const base=`http://127.0.0.1:${app.address().port}`;let cookie='',csrf='';
  async function call(path,body,headers={}){const r=await fetch(base+path,{method:'POST',headers:{Origin:'http://localhost:3000','Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf,...headers},body:JSON.stringify(body)});return {r,b:await r.json()};}
  assert.equal((await call('/api/enrollments',{})).r.status,401);
  const login=await call('/api/login',{email:'admin@example.test',password:'initpass'});cookie=login.r.headers.get('set-cookie').split(';')[0];csrf=login.b.csrf;
  assert.equal((await call('/api/enrollments',{}, {'X-CSRF-Token':'bad'})).r.status,403);
  const made=await call('/api/enrollments',{owner:'TI'});assert.equal(made.r.status,201);
  const code=new URL(made.b.link).hash.slice(6);assert.equal(code.length,43);
  assert.equal((await call('/api/agent/enroll',{code,name:''},{Origin:''})).r.status,400);
  const payload={code,name:'TEST-PC',manufacturer:'Test manufacturer',model:'Test model'};
  const results=await Promise.all([call('/api/agent/enroll',payload,{Origin:'',Cookie:''}),call('/api/agent/enroll',payload,{Origin:'',Cookie:''})]);
  assert.deepEqual(results.map(x=>x.r.status).sort(),[201,401]);const linked=results.find(x=>x.r.status===201).b;
  assert.equal(linked.device.name,'spnt109');assert.equal(linked.device.hostname,'TEST-PC');assert.equal(linked.device.assetTag,'spnt109');assert.equal(linked.token.length,43);assert.equal('tokenHash' in linked.device,false);
  const devices=await(await fetch(base+'/api/devices',{headers:{Cookie:cookie}})).json();assert.equal(devices.length,1);assert.equal(devices[0].status,'registered');assert.equal(devices[0].online,true);assert.equal(devices[0].location,null);assert.equal(devices[0].serial,'');
  assert.equal((await call('/api/agent/report',{status:'denied',observedAt:new Date().toISOString()},{Origin:'',Cookie:'',Authorization:'Bearer '+linked.token})).r.status,200);
  assert.equal((await call('/api/agent/enroll',{...payload,code:'bad'})).r.status,401);
  const services=new Enrollments(store);await services.init();const expired=await services.create({assetTag:'',owner:''},Date.now()-16*60000);assert.equal(await services.redeem(expired.code,{name:'EXPIRED-PC'}),null);
  const viewer=await call('/api/users',{name:'Viewer',email:'viewer@example.test',password:'viewerpass',role:'viewer',active:true});assert.equal(viewer.r.status,201);
  const vl=await call('/api/login',{email:'viewer@example.test',password:'viewerpass'});cookie=vl.r.headers.get('set-cookie').split(';')[0];csrf=vl.b.csrf;
  assert.equal((await call('/api/enrollments',{})).r.status,403);
});
