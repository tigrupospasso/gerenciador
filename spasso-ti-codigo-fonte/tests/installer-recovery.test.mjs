import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server/index.mjs';
import {MemoryStore} from '../server/store.mjs';
import {hash,token,report} from '../server/domain.mjs';
import {Enrollments} from '../server/enrollment.mjs';

test('explicit admin repair replaces a revoked token without changing inventory, position or numbering',async()=>{
 const store=new MemoryStore();await createApp({password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180},store);
 const old=token(),d=await store.deviceManager.create({name:'spnt109',model:'Modelo manual',serial:'SERIE-MANUAL'},hash(old));
 const time=new Date().toISOString();await store.ingest(hash(old),report({status:'available',source:'WiFi',observedAt:time,measuredAt:time,latitude:0,longitude:0,accuracyMeters:50}));
 const numbering=await store.deviceManager.getSettings(),before=(await store.list())[0];
 await store.rotate(d.id,hash(token()));assert.equal(await store.connection(hash(old)),null);
 const e=new Enrollments(store);
 const repair=await e.create({deviceType:'NT',deviceId:d.id});
 const result=await e.redeem(repair.code,{name:'PC',existingBinding:true});assert.equal(result.device.id,d.id);assert.equal(result.token.length,43);assert.equal('location' in result.device,false);assert.equal('hardware' in result.device,false);assert.equal('tokenHash' in result.device,false);
 const after=(await store.list())[0];for(const field of ['name','serial','model','status','receivedAt'])assert.deepEqual(after[field],before[field]);assert.deepEqual(after.location,before.location);assert.deepEqual(await store.deviceManager.getSettings(),numbering);
 assert.equal((await store.connection(hash(result.token))).id,d.id);assert.equal(await e.redeem(repair.code,{name:'PC'}),null);assert.equal((await store.list()).length,1);
});

test('API distinguishes stale credential from expired link and authorizes target only for admin',async t=>{
 const store=new MemoryStore(),config={password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180};
 const app=await createApp(config,store);app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));
 const base='http://127.0.0.1:'+app.address().port;let cookie='',csrf='';
 async function call(path,method='GET',body,headers={}){const r=await fetch(base+'/api'+path,{method,headers:{Origin:config.origin,'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf,...headers},...(body?{body:JSON.stringify(body)}:{})});return {r,b:await r.json()};}
 const login=await call('/login','POST',{email:config.email,password:config.password});cookie=login.r.headers.get('set-cookie').split(';')[0];csrf=login.b.csrf;
 const d=(await call('/devices','POST',{name:'spnt109'})).b;
 assert.equal((await call('/agent/connection','GET',undefined,{Authorization:'Bearer '+d.token})).r.status,200);
 const code=new URL((await call('/enrollments','POST',{deviceId:d.id})).b.link).hash.slice(6);
 const stale=token(),bad=await call('/agent/reinstall','POST',{code},{Authorization:'Bearer '+stale});assert.equal(bad.r.status,409);assert.equal(bad.b.code,'existing_binding_invalid');
 assert.equal((await call('/install/check','POST',{code})).r.status,200);
 const recovered=await call('/agent/enroll','POST',{code,name:'PC',existingBinding:true});assert.equal(recovered.r.status,201);assert.equal(recovered.b.device.id,d.id);
 assert.equal((await call('/agent/connection','GET',undefined,{Authorization:'Bearer '+d.token})).r.status,401);
 assert.equal((await call('/agent/connection','GET',undefined,{Authorization:'Bearer '+recovered.b.token})).r.status,200);
 const used=await call('/agent/reinstall','POST',{code},{Authorization:'Bearer '+recovered.b.token});assert.equal(used.r.status,401);assert.equal(used.b.code,'install_link_invalid');
 const check=await call('/install/check','POST',{code});assert.equal(check.r.status,401);assert.equal(check.b.code,'install_link_invalid');
 const unknown=await call('/enrollments','POST',{deviceId:'00000000-0000-0000-0000-000000000000'});assert.equal(unknown.r.status,404);
});
test('a deleted PC can enroll again only through a fresh admin link despite its stale local configuration',async()=>{
 const store=new MemoryStore();await createApp({password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180},store);
 const enrollment=new Enrollments(store),originalLink=await enrollment.create({deviceType:'NT'});
 const original=await enrollment.redeem(originalLink.code,{name:'PC-EXCLUIDO'});await store.deviceManager.remove(original.device.id);
 assert.equal(await store.connection(hash(original.token)),null);assert.equal(await enrollment.redeem(originalLink.code,{name:'PC-EXCLUIDO',existingBinding:true}),null);
 assert.equal(await enrollment.redeem('invalid',{name:'PC-EXCLUIDO',existingBinding:true}),null);assert.equal((await store.list()).length,0);
 const expired=await enrollment.create({deviceType:'NT'},Date.now()-16*60000);assert.equal(await enrollment.redeem(expired.code,{name:'PC-EXCLUIDO',existingBinding:true}),null);
 const fresh=await enrollment.create({deviceType:'NT'});assert.equal(await enrollment.reinstall(fresh.code,hash(original.token)),null);
 const replacement=await enrollment.redeem(fresh.code,{name:'PC-EXCLUIDO',existingBinding:true});assert.notEqual(replacement.device.id,original.device.id);assert.equal((await store.list()).length,1);
 assert.equal((await store.list())[0].location,null);assert.equal(await store.connection(hash(original.token)),null);assert.equal((await store.connection(hash(replacement.token))).id,replacement.device.id);
 assert.equal(await enrollment.redeem(fresh.code,{name:'PC-EXCLUIDO',existingBinding:true}),null);assert.equal((await store.list()).length,1);
});
