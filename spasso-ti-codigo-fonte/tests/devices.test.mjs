import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../server/index.mjs';
import {MemoryStore} from '../server/store.mjs';

test('admin controls naming, editing keeps location/token, deletion revokes reporting',async t=>{
  const store=new MemoryStore();const app=await createApp({password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180},store);app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));
  const base=`http://127.0.0.1:${app.address().port}`;let cookie='',csrf='';
  async function call(path,method='GET',body,extra={}){const r=await fetch(base+'/api'+path,{method,headers:{Origin:'http://localhost:3000','Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf,...extra},...(body?{body:JSON.stringify(body)}:{})});return {r,b:await r.json()};}
  const login=await call('/login','POST',{email:'admin@example.test',password:'initpass'});cookie=login.r.headers.get('set-cookie').split(';')[0];csrf=login.b.csrf;
  assert.equal((await call('/settings/numbering')).b.previewNT,'spnt109');
  assert.equal((await call('/settings/numbering','POST',{NT:-1,DT:1})).r.status,400);
  assert.equal((await call('/settings/numbering','POST',{NT:109,DT:9})).r.status,200);
  const results=await Promise.all([call('/devices','POST',{deviceType:'NT'}),call('/devices','POST',{deviceType:'NT'})]);assert.deepEqual(results.map(r=>r.b.name).sort(),['spnt109','spnt110']);
  const d=results.find(r=>r.b.name==='spnt109').b;assert.equal(d.assetTag,'spnt109');
  const desktop=await call('/devices','POST',{deviceType:'DT'});assert.equal(desktop.b.name,'spdt009');
  const time=new Date().toISOString();const fix={status:'available',observedAt:time,measuredAt:time,latitude:0,longitude:0,accuracyMeters:100,source:'WiFi'};
  assert.equal((await call('/agent/report','POST',fix,{Authorization:'Bearer '+d.token})).r.status,200);
  const update={name:'SPNT068',assetTag:'PATRIMONIO-REAL',deviceType:'NT',manufacturer:'Fabricante editado',model:'Modelo editado',serial:'SERIE-REAL',owner:'Financeiro',notes:'Equipamento revisado'};
  assert.equal((await call('/devices/'+d.id,'POST',update,{'X-CSRF-Token':'bad'})).r.status,403);
  const edited=await call('/devices/'+d.id,'POST',update);assert.equal(edited.r.status,200);assert.equal(edited.b.name,'spnt068');
  let current=(await call('/devices')).b.find(r=>r.id===d.id);assert.equal(current.location.latitude,0);assert.equal(current.location.source,'WiFi');assert.equal(current.location.measuredAt,time);assert.equal(current.serial,'SERIE-REAL');assert.equal(current.notes,'Equipamento revisado');
  assert.equal((await call('/agent/report','POST',{status:'unavailable',observedAt:new Date().toISOString()},{Authorization:'Bearer '+d.token})).r.status,200);
  assert.equal((await call('/devices','POST',{name:'SPNT068',assetTag:'OTHER'})).r.status,409);
  const legacy=await store.create({name:'DESKTOP-LEGACY',assetTag:'AUTO-DESKTOP-LEGACY-12345678',manufacturer:'',model:'',serial:'',owner:''},'legacy-fixture-hash');
  assert.equal((await call('/devices/'+legacy.id,'POST',{...update,name:'spdt077',assetTag:'LEGACY-77',deviceType:'DT'})).r.status,200);
  assert.equal((await call('/devices')).b.find(r=>r.id===legacy.id).hostname,'DESKTOP-LEGACY');
  assert.equal((await call('/settings/numbering')).b.previewNT,'spnt111');
  const pair=await call('/enrollments','POST',{deviceType:'DT',owner:'TI'});const code=new URL(pair.b.link).hash.slice(6);
  const paired=await call('/agent/enroll','POST',{code,name:'WINDOWS-NAME',manufacturer:'',model:''});assert.equal(paired.b.device.name,'spdt010');assert.equal(paired.b.device.hostname,'WINDOWS-NAME');
  await call('/settings/numbering','POST',{NT:109,DT:9});assert.equal((await call('/settings/numbering')).b.previewNT,'spnt109'); // The renamed record freed 109; explicit admin reset controls reuse.
  const viewer=await call('/users','POST',{name:'Consulta',email:'viewer@example.test',password:'viewerpass',role:'viewer',active:true});assert.equal(viewer.r.status,201);
  const adminCookie=cookie,adminCsrf=csrf;const vl=await call('/login','POST',{email:'viewer@example.test',password:'viewerpass'});cookie=vl.r.headers.get('set-cookie').split(';')[0];csrf=vl.b.csrf;
  assert.equal((await call('/devices/'+d.id,'DELETE')).r.status,403);assert.equal((await call('/devices/'+d.id,'POST',update)).r.status,403);assert.equal((await call('/settings/numbering')).r.status,403);
  cookie=adminCookie;csrf=adminCsrf;assert.equal((await call('/devices/'+d.id,'DELETE')).r.status,200);assert.equal((await call('/agent/report','POST',fix,{Authorization:'Bearer '+d.token})).r.status,401);assert.equal((await call('/devices')).b.some(x=>x.id===d.id),false);
  assert.equal((await call('/devices/'+d.id,'DELETE')).r.status,404);
});
