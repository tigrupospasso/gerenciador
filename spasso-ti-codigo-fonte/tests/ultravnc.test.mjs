import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import {once} from 'node:events';import {createApp} from '../server/index.mjs';import {MemoryStore} from '../server/store.mjs';import {hash,token} from '../server/domain.mjs';import {privateV4} from '../server/remote-access.mjs';import {remoteSettings} from '../server/remote.mjs';
test('UltraVNC supports explicit network modes; direct endpoints remain RFC1918',()=>{
 for(const ip of ['10.1.2.3','172.16.0.2','172.31.2.3','192.168.3.55'])assert.equal(privateV4(ip),true);
 for(const ip of ['8.8.8.8','127.0.0.1','169.254.1.2','172.32.0.1','::1','1.2.3.4;calc','example.test'])assert.equal(privateV4(ip),false);
 assert.equal(remoteSettings({enabled:true,provider:'ultravnc',scope:'internet'}).scope,'internet');assert.equal(remoteSettings({enabled:false,provider:'ultravnc',scope:'internet'}).scope,'internet');assert.throws(()=>remoteSettings({enabled:true,provider:'ultravnc',scope:'invalid'}));
 assert.equal(remoteSettings({enabled:true,provider:'ultravnc',unattended:false}).unattended,true);
});
test('VNC migration, private endpoints, one-use tickets, rotation, logout and administrator revocation',async t=>{
 const store=new MemoryStore(),config={email:'admin@example.test',password:'initpass',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180,remoteAccessKey:randomBytes(32).toString('base64')};
 const app=await createApp(config,store);app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));const base='http://127.0.0.1:'+app.address().port;let cookie='',csrf='';
 async function call(path,method='GET',body,headers={}){const r=await fetch(base+'/api'+path,{method,headers:{Origin:config.origin,'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf,...headers},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')};}
 async function login(email=config.email,password=config.password){const r=await call('/login','POST',{email,password});cookie=r.cookie.split(';')[0];csrf=r.body.csrf;}
 await login();const secret=token(),d=await store.deviceManager.create({name:'spnt109'},hash(secret));const agent={Authorization:'Bearer '+secret,'X-Spasso-Remote-Provider':'ultravnc'};
 await call('/settings/remote','POST',{enabled:true,provider:'ultravnc',unattended:true,scope:'lan'});
 assert.deepEqual((await call('/agent/remote-access/provision','POST',{}, {Authorization:'Bearer '+secret})).body,{enabled:false});
 const a=(await call('/agent/remote-access/provision','POST',{},agent)).body;assert.equal(a.provider,'ultravnc');assert.match(a.password,/^[A-Za-z0-9_-]{32}$/);
 const confirm=addresses=>call('/agent/remote-access/confirm','POST',{revision:a.revision,provider:'ultravnc',encryption:'SecureVNC',addresses},agent);
 assert.equal((await confirm(['8.8.8.8'])).status,400);assert.equal((await confirm(['192.168.3.55'])).status,200);
 await call('/agent/report','POST',{status:'waiting-session',observedAt:new Date().toISOString()},agent);
 assert.equal((await call('/devices/'+d.id+'/remote-session','POST',{}, {'X-CSRF-Token':'bad'})).status,403);
 const issue=async()=>{const r=await call('/devices/'+d.id+'/remote-session','POST',{});assert.equal(r.status,200);assert.match(r.body.uri,/^spassoti:\/\/connect\/[A-Za-z0-9_-]{43}$/);assert.equal(JSON.stringify(r.body).includes(a.password),false);return r.body.uri.split('/').at(-1);};
 const ticket=await issue();const native=await call('/remote/redeem','POST',{ticket},{Origin:''});assert.equal(native.status,200);assert.equal(native.body.password,a.password);assert.deepEqual(native.body.addresses,['192.168.3.55']);assert.equal((await call('/remote/redeem','POST',{ticket})).status,401);
 const rotated=await issue();await call('/devices/'+d.id+'/remote-access-rotate','POST',{});assert.equal((await call('/remote/redeem','POST',{ticket:rotated})).status,409);
 const next=(await call('/agent/remote-access/provision','POST',{},agent)).body;await call('/agent/remote-access/confirm','POST',{revision:next.revision,provider:'ultravnc',encryption:'SecureVNC',addresses:['192.168.3.55']},agent);
 const loggedOut=await issue();await call('/logout','POST',{});assert.equal((await call('/remote/redeem','POST',{ticket:loggedOut})).status,401);
 await login();await call('/users','POST',{name:'TI auxiliar',email:'helper@example.test',password:'helperpass',role:'admin',active:true});await login('helper@example.test','helperpass');const revoked=await issue();
 await login();const helper=(await call('/users')).body.find(u=>u.email==='helper@example.test');await call('/users/'+helper.id,'POST',{name:helper.name,email:helper.email,role:'viewer',active:true});assert.equal((await call('/remote/redeem','POST',{ticket:revoked})).status,403);
 await login('helper@example.test','helperpass');assert.equal((await call('/devices/'+d.id+'/remote-session','POST',{})).status,403);assert.equal(JSON.stringify((await call('/devices')).body).includes(next.password),false);
});
