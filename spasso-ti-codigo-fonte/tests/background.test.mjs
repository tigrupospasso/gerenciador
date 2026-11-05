import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server/index.mjs';
import {MemoryStore} from '../server/store.mjs';
import {hash,token,publicDevice,report} from '../server/domain.mjs';

test('heartbeat without a user session keeps status online and preserves last known measured position',async t=>{
 const store=new MemoryStore(), secret=token();
 const app=await createApp({password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180},store);
 const d=await store.create({name:'fixture',assetTag:'fixture'},hash(secret));
 app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));
 const send=body=>fetch('http://127.0.0.1:'+app.address().port+'/api/agent/report',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify(body)});
 let time=new Date().toISOString();assert.equal((await send({status:'waiting-session',observedAt:time})).status,200);
 let current=(await store.list())[0];assert.equal(publicDevice(current,180).online,true);assert.equal(current.location,null);assert.equal(current.status,'waiting-session');
 assert.throws(()=>report({status:'waiting-session',observedAt:time,latitude:0,longitude:0,accuracyMeters:10,measuredAt:time}));
 time=new Date().toISOString();await send({status:'available',observedAt:time,measuredAt:time,latitude:0,longitude:0,accuracyMeters:25,source:'WiFi'});
 await send({status:'waiting-session',observedAt:new Date().toISOString()});current=(await store.list())[0];assert.equal(current.status,'waiting-session');assert.equal(current.location.measuredAt,time);assert.equal(current.location.source,'WiFi');
 assert.equal(publicDevice(current,180,Date.parse(current.receivedAt)+181000).online,false);
 assert.equal((await fetch('http://127.0.0.1:'+app.address().port+'/api/agent/capabilities').then(r=>r.json())).backgroundHeartbeat,true);
});
