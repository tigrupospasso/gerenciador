import test from 'node:test';import assert from 'node:assert/strict';import {once} from 'node:events';import {createApp} from '../server/index.mjs';import {MemoryStore} from '../server/store.mjs';
test('local server disables agent download until its public HTTPS origin is configured',async t=>{
 const config={email:'admin@example.test',password:'initpass',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180,installerEnabled:false};
 const app=await createApp(config,new MemoryStore());app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));const root='http://127.0.0.1:'+app.address().port;
 const login=await fetch(root+'/api/login',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email:config.email,password:config.password})});const cookie=login.headers.get('set-cookie').split(';')[0],csrf=(await login.json()).csrf;
 const headers={Origin:config.origin,Cookie:cookie,'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const session=await fetch(root+'/api/session',{headers}).then(r=>r.json());assert.equal(session.installerReady,false);
 const enrollment=await fetch(root+'/api/enrollments',{method:'POST',headers,body:JSON.stringify({deviceType:'NT'})}).then(r=>r.json());const code=new URL(enrollment.link).hash.slice(6);
 const download=await fetch(root+'/api/install/download',{method:'POST',headers,body:JSON.stringify({code})});assert.equal(download.status,503);assert.match((await download.json()).error,/modo local/);
});
