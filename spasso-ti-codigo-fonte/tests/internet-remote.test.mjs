import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import {once} from 'node:events';import WebSocket from 'ws';
import {createApp} from '../server/index.mjs';import {MemoryStore} from '../server/store.mjs';import {hash,token} from '../server/domain.mjs';
test('internet relay binds browser session, agent token and revision; opaque bytes flow both ways; logout disconnects',async t=>{
 const store=new MemoryStore(),config={email:'admin@example.test',password:'initpass',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180,remoteAccessKey:randomBytes(32).toString('base64')};
 const app=await createApp(config,store);app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));const root='http://127.0.0.1:'+app.address().port;let cookie='',csrf='';
 async function call(path,method='GET',body,extra={}){const response=await fetch(root+'/api'+path,{method,headers:{Origin:config.origin,'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf,...extra},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')};}
 const login=await call('/login','POST',{email:config.email,password:config.password});cookie=login.cookie.split(';')[0];csrf=login.body.csrf;
 await call('/settings/remote','POST',{enabled:true,provider:'ultravnc',scope:'internet',unattended:true});
 const secret=token(),device=await store.deviceManager.create({name:'spnt109'},hash(secret));const agent={Authorization:'Bearer '+secret,'X-Spasso-Remote-Provider':'ultravnc','X-Spasso-Agent-Version':'0.12.0'};
 assert.equal((await call('/agent/remote-tunnels')).status,401);
 assert.equal((await call('/agent/remote-tunnels','GET',null,{Authorization:'Bearer '+secret})).status,409);
 assert.equal((await call('/agent/remote-access/provision','POST',{}, {...agent,'X-Spasso-Agent-Version':'0.11.0'})).body.enabled,false);
 const policy=(await call('/agent/remote-access/provision','POST',{},agent)).body;assert.equal(policy.scope,'internet');
 assert.equal((await call('/agent/remote-access/confirm','POST',{provider:'ultravnc',revision:policy.revision,transport:'relay',encryption:'SecureVNC',addresses:[]},agent)).status,400);
 assert.equal((await call('/agent/remote-access/confirm','POST',{provider:'ultravnc',revision:policy.revision,transport:'relay',encryption:'TLSRelay',addresses:[]},agent)).status,200);
 await call('/agent/report','POST',{status:'waiting-session',observedAt:new Date().toISOString()},agent);
 const polling=call('/agent/remote-tunnels','GET',null,agent);
 for(let i=0;i<30;i++){if((await call('/devices/'+device.id+'/remote-access')).body.relayOnline)break;await new Promise(r=>setTimeout(r,20));}
 assert.equal((await call('/devices/'+device.id+'/remote-browser-session','POST',{}, {'X-CSRF-Token':'wrong'})).status,403);
 const session=await call('/devices/'+device.id+'/remote-browser-session','POST',{});assert.equal(session.status,200);assert.equal(session.body.password,policy.password.slice(0,8));assert.equal(session.body.password.length,8);
 const job=(await polling).body.tunnels[0];assert.equal(job.id,session.body.id);assert.equal(JSON.stringify(session.body).includes(job.token),false);
 const wsRoot=root.replace('http:','ws:')+'/api/remote/tunnel/'+job.id;
 const forbidden=new WebSocket(wsRoot+'/viewer',{headers:{Origin:'https://hostile.example',Cookie:cookie}});forbidden.on('error',()=>{});assert.equal((await once(forbidden,'unexpected-response'))[1].statusCode,403);forbidden.terminate();
 const viewer=new WebSocket(wsRoot+'/viewer',{headers:{Origin:config.origin,Cookie:cookie}});viewer.on('error',()=>{});await once(viewer,'open');
 const peer=new WebSocket(wsRoot+'/agent',{headers:{Authorization:'Bearer '+secret,'X-Spasso-Relay-Token':job.token}});peer.on('error',()=>{});await once(peer,'open');t.after(()=>{viewer.terminate();peer.terminate();});
 const one=randomBytes(32768),two=randomBytes(511);const fromAgent=once(viewer,'message');peer.send(one);assert.deepEqual((await fromAgent)[0],one);const fromViewer=once(peer,'message');viewer.send(two);assert.deepEqual((await fromViewer)[0],two);
 const closeViewer=once(viewer,'close'),closePeer=once(peer,'close');await call('/logout','POST',{});await Promise.all([closeViewer,closePeer]);
});
