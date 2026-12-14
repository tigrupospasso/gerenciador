import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import {once} from 'node:events';import {RemoteAccessVault} from '../server/remote-access.mjs';import {createApp} from '../server/index.mjs';import {MemoryStore} from '../server/store.mjs';import {hash,token} from '../server/domain.mjs';
const policy={enabled:true,unattended:true,server:'192.168.3.176',relay:'192.168.3.176:21117',scope:'lan',key:Buffer.alloc(32,1).toString('base64')};
test('individual credentials are encrypted, bound to device, pending until acknowledgement and rotated on revocation',async()=>{
 const store=new MemoryStore(),key=randomBytes(32).toString('base64'),v=new RemoteAccessVault(store,key);await v.init();
 const a=await v.provision('device-a',policy),b=await v.provision('device-b',policy);assert.notEqual(a.password,b.password);assert.equal(JSON.stringify([...store.remoteAccessRows]).includes(a.password),false);
 assert.equal(await v.session('device-a','admin',policy,{}),null);assert.equal(await v.confirm('device-b',{revision:a.revision,rustdeskId:'123456789'}),false);
 await v.confirm('device-a',{revision:a.revision,rustdeskId:'123456789'});const session=await v.session('device-a','admin',policy,{});assert.match(session.uri,/^rustdesk:\/\/connection\/new\/123456789\?password=/);
 await v.revokeUser('admin');assert.equal((await v.status('device-a')).state,'pending');const next=await v.provision('device-a',policy);assert.notEqual(next.password,a.password);assert.equal(await v.confirm('device-a',{revision:a.revision,rustdeskId:'123456789'}),false);
 assert.deepEqual(await v.provision('device-a',{enabled:false}),{enabled:false});assert.equal((await new RemoteAccessVault(store).status('device-a')).state,'key-missing');
 const wrong=new RemoteAccessVault(store,randomBytes(32).toString('base64'));await assert.rejects(()=>wrong.status('device-a'));
});
test('unattended credentials never enter viewer inventory; only admins open sessions with valid CSRF; demotion queues credential replacement',async t=>{
 const store=new MemoryStore(),config={password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180,remoteAccessKey:randomBytes(32).toString('base64')};const app=await createApp(config,store);app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));const base='http://127.0.0.1:'+app.address().port;let cookie='',csrf='';
 async function call(path,method='GET',body,headers={}){const r=await fetch(base+'/api'+path,{method,headers:{Origin:config.origin,'Content-Type':'application/json',Cookie:cookie,'X-CSRF-Token':csrf,...headers},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')};}
 async function login(email,password){const r=await call('/login','POST',{email,password});cookie=r.cookie.split(';')[0];csrf=r.body.csrf;}
 await login(config.email,config.password);await call('/settings/remote','POST',policy);
 const secret=token(),d=await store.deviceManager.create({name:'spnt109'},hash(secret));const auth={Authorization:'Bearer '+secret};
 assert.equal((await call('/agent/remote-access/provision','POST',{}, {Authorization:'Bearer '+token()})).status,401);
 const provisioning=(await call('/agent/remote-access/provision','POST',{},auth)).body;assert.match(provisioning.password,/^[A-Za-z0-9_-]{32}$/);
 assert.equal((await call('/devices/'+d.id+'/remote-session','POST',{})).status,409);
 assert.equal((await call('/agent/remote-access/confirm','POST',{revision:provisioning.revision,rustdeskId:'123456789'},auth)).status,200);
 await call('/agent/report','POST',{status:'waiting-session',observedAt:new Date().toISOString()},auth);
 assert.equal((await call('/devices/'+d.id+'/remote-session','POST',{}, {'X-CSRF-Token':'bad'})).status,403);
 assert.equal((await call('/devices/'+d.id+'/remote-session','POST',{})).status,200);
 const helper=(await call('/users','POST',{name:'Outro admin',email:'other@example.test',password:'otherpass',role:'admin',active:true})).body;
 await login('other@example.test','otherpass');assert.equal((await call('/devices/'+d.id+'/remote-session','POST',{})).status,200);
 await login(config.email,config.password);await call('/users/'+helper.id,'POST',{name:helper.name,email:helper.email,role:'viewer',active:true});assert.equal((await call('/devices/'+d.id+'/remote-access')).body.state,'pending');
 await login('other@example.test','otherpass');assert.equal((await call('/devices/'+d.id+'/remote-session','POST',{})).status,403);assert.equal((await call('/devices/'+d.id+'/remote-access')).status,403);assert.equal((await call('/devices/'+d.id+'/remote-access-rotate','POST',{})).status,403);
 const inventory=(await call('/devices')).body;assert.equal(JSON.stringify(inventory).includes(provisioning.password),false);assert.equal(JSON.stringify(inventory).includes('password'),false);
});
if(process.env.TEST_DATABASE_URL)test('PostgreSQL persists encrypted credentials across vault instances, serializes provisioning and cascades deletion',async t=>{
 const pg=await import('pg'),schema='spasso_remote_'+randomBytes(8).toString('hex'),admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});await admin.query('CREATE EXTENSION IF NOT EXISTS postgis');await admin.query('CREATE SCHEMA '+schema);
 const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,options:'-c search_path='+schema+',public'}),store=new (await import('../server/store.mjs')).PgStore(pool),key=randomBytes(32).toString('base64');
 t.after(async()=>{await pool.query('DROP SCHEMA '+schema+' CASCADE');await pool.end();await admin.end();});await createApp({password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'postgres',onlineSeconds:180,remoteAccessKey:key},store);
 const d=await store.deviceManager.create({name:'spnt109'},hash(token())),vault=new RemoteAccessVault(store,key);const [a,b]=await Promise.all([vault.provision(d.id,policy),vault.provision(d.id,policy)]);assert.equal(a.password,b.password);
 const box=(await pool.query('SELECT box FROM remote_access_credentials WHERE device_id=$1',[d.id])).rows[0].box;assert.equal(JSON.stringify(box).includes(a.password),false);
 await vault.confirm(d.id,{revision:a.revision,rustdeskId:'123456789'});assert.equal((await new RemoteAccessVault(store,key).status(d.id)).state,'ready');
 await store.deviceManager.remove(d.id);assert.equal((await vault.status(d.id)).state,'not-provisioned');
});
