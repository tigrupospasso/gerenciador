import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server/index.mjs';
import {MemoryStore} from '../server/store.mjs';
import {hardware} from '../server/hardware.mjs';
const fixture=()=>({collectedAt:new Date().toISOString(),hostname:'PC-TESTE',manufacturer:'Fabricante teste',model:'Modelo real',serial:'SERIE-TESTE',ramBytes:17179869184,network:[{name:'Ethernet',mac:'001122334455',addresses:['192.0.2.10','2001:db8::1']}],sessions:[{user:'DOMINIO\\usuario',sessionId:1,state:'Ativa'}],disks:[{name:'C:',sizeBytes:512000000000,freeBytes:250000000000}],errors:[]});
test('hardware strips firmware placeholders and rejects invalid memory, IPs and sessions',()=>{
 assert.equal(hardware({...fixture(),serial:'Default string'}).serial,'');
 assert.throws(()=>hardware({...fixture(),network:[{addresses:['999.2.3.4']}]}));
 assert.throws(()=>hardware({...fixture(),ramBytes:-1}));
 assert.throws(()=>hardware({...fixture(),sessions:Array(65).fill({})}));
});
test('detected inventory is separate; support is admin-only; download checks single-use link',async t=>{
 const store=new MemoryStore(),config={password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180};
 const app=await createApp(config,store);app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));
 const base='http://127.0.0.1:'+app.address().port;let cookie='',csrf='';
 async function call(path,method='GET',body,extra={}){const r=await fetch(base+'/api'+path,{method,headers:{Origin:config.origin,'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf,...extra},...(body?{body:JSON.stringify(body)}:{})});return {r,b:r.headers.get('content-type')?.startsWith('application/json')?await r.json():Buffer.from(await r.arrayBuffer())};}
 const login=await call('/login','POST',{email:config.email,password:config.password});cookie=login.r.headers.get('set-cookie').split(';')[0];csrf=login.b.csrf;
 const d=(await call('/devices','POST',{name:'spnt109',model:'Modelo manual'})).b;
 assert.equal((await call('/devices/'+d.id+'/support','POST',{})).r.status,409);
 const emit=body=>call('/agent/report','POST',body,{Authorization:'Bearer '+d.token});
 assert.equal((await emit({status:'waiting-session',observedAt:new Date().toISOString(),hardware:fixture()})).r.status,200);
 let actual=(await call('/devices')).b.find(x=>x.id===d.id);assert.equal(actual.hardware.serial,'SERIE-TESTE');assert.equal(actual.model,'Modelo manual');assert.equal(actual.location,null);
 await call('/devices/'+d.id,'POST',{name:'spnt109',model:'Alterado'});actual=(await call('/devices')).b.find(x=>x.id===d.id);assert.equal(actual.hardware.model,'Modelo real');assert.equal(actual.model,'Alterado');
 assert.equal((await call('/devices/'+d.id+'/support','POST',{}, {'X-CSRF-Token':'bad'})).r.status,403);
 const request=await call('/devices/'+d.id+'/support','POST',{});assert.equal(request.r.status,201);
 let report=await emit({status:'waiting-session',observedAt:new Date().toISOString()});assert.equal(report.b.supportRequests[0].kind,'quick-assist');assert.equal(report.b.supportRequests[0].id,request.b.id);
 report=await emit({status:'waiting-session',observedAt:new Date().toISOString()});assert.deepEqual(report.b.supportRequests,[]);
 const link=(await call('/enrollments','POST',{deviceType:'NT'})).b.link;assert.equal(new URL(link).pathname,'/install');const code=new URL(link).hash.slice(6);
 const download=await call('/install/download','POST',{code});assert.ok([200,503].includes(download.r.status));if(download.r.status===200)assert.equal(download.b.readUInt16LE(0),0x5a4d);
 assert.equal((await call('/agent/enroll','POST',{code,name:'HOST'})).r.status,201);
 assert.equal((await call('/install/download','POST',{code})).r.status,401);
 await call('/users','POST',{name:'Consulta',email:'viewer@example.test',password:'viewerpass',role:'viewer',active:true});
 const v=await call('/login','POST',{email:'viewer@example.test',password:'viewerpass'});cookie=v.r.headers.get('set-cookie').split(';')[0];csrf=v.b.csrf;
 assert.equal((await call('/devices/'+d.id+'/support','POST',{})).r.status,403);
});
import {Enrollments} from '../server/enrollment.mjs';
import {hash,token} from '../server/domain.mjs';
test('reinstall consumes a link once and retains the existing device and credential',async()=>{
 const store=new MemoryStore(),app=await createApp({password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180},store);
 const secret=token(),d=await store.deviceManager.create({name:'spnt109',serial:'SERIE-MANUAL'},hash(secret));
 const enrollments=new Enrollments(store);const link=await enrollments.create({deviceType:'NT'});
 assert.equal(await enrollments.reinstall(link.code,hash('wrong')),null);
 assert.deepEqual(await enrollments.reinstall(link.code,hash(secret)),{id:d.id});
 assert.equal(await enrollments.reinstall(link.code,hash(secret)),null);
 assert.equal((await store.list()).length,1);assert.equal((await store.list())[0].serial,'SERIE-MANUAL');assert.equal((await store.list())[0].tokenHash,hash(secret));
 await store.close();
});
