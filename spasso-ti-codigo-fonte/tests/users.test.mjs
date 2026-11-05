import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createApp} from '../server/index.mjs';
import {MemoryStore,PgStore} from '../server/store.mjs';
import {verify} from '../server/users.mjs';

for(const backend of ['memory',...(process.env.TEST_DATABASE_URL?['postgres']:[])])test(`users, roles, password resets and persistent bootstrap (${backend})`,async t=>{
  let store,pool,schema;
  if(backend==='postgres'){
    const pg=(await import('pg')).default;schema='test_users_'+randomUUID().replaceAll('-','');
    const root=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
    await root.query('CREATE SCHEMA '+schema);await root.end();
    pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,options:'-c search_path='+schema+',public'});store=new PgStore(pool);
  }else store=new MemoryStore();
  const config={password:'33091584',email:'admti@spasso.com.br',origin:'http://localhost:3000',production:false,store:backend,onlineSeconds:180};
  const app=await createApp(config,store);app.listen(0,'127.0.0.1');await once(app,'listening');
  t.after(async()=>{await new Promise(r=>app.close(r));if(schema)await pool.query('DROP SCHEMA '+schema+' CASCADE');await store.close();});
  const base=`http://127.0.0.1:${app.address().port}`;
  const session=()=>({cookie:'',csrf:''});const admin=session(),viewer=session();
  async function request(s,path,method='GET',body){const r=await fetch(base+'/api'+path,{method,headers:{Origin:config.origin,Cookie:s.cookie,'X-CSRF-Token':s.csrf,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {r,b:await r.json()};}
  async function login(s,email,password){const response=await request(s,'/login','POST',{email,password});if(response.r.ok){s.cookie=response.r.headers.get('set-cookie').split(';')[0];s.csrf=response.b.csrf;}return response;}
  assert.equal((await login(admin,config.email,config.password)).r.status,200);
  const own=(await request(admin,'/session')).b.user;
  const all=(await request(admin,'/users')).b;assert.equal(all.length,1);assert.equal('passwordHash' in all[0],false);assert.equal('salt' in all[0],false);
  const record={name:'Consulta TI',email:'consulta@example.test',role:'viewer',active:true,password:'initial8'};
  const made=await request(admin,'/users','POST',record);assert.equal(made.r.status,201);const id=made.b.id;
  assert.equal((await request(admin,'/users','POST',record)).r.status,409);
  assert.equal((await request(admin,'/users','POST',{...record,email:'short@example.test',password:'123'})).r.status,400);
  assert.equal((await login(viewer,record.email,record.password)).r.status,200);
  assert.equal((await request(viewer,'/devices')).r.status,200);
  assert.equal((await request(viewer,'/users')).r.status,403);
  assert.equal((await request(viewer,'/devices','POST',{})).r.status,403);
  assert.equal((await request(admin,'/users/'+own.id,'POST',{...own,role:'viewer'})).r.status,400);
  assert.equal((await request(admin,'/users/'+own.id,'POST',{...own,active:false})).r.status,400);
  assert.equal((await request(admin,'/users/'+id+'/password','POST',{password:'changed8'})).r.status,200);
  assert.equal((await request(viewer,'/session')).r.status,401);
  assert.equal((await login(viewer,record.email,record.password)).r.status,401);
  assert.equal((await login(viewer,record.email,'changed8')).r.status,200);
  assert.equal((await request(viewer,'/me/password','POST',{currentPassword:'wrong',password:'personal8'})).r.status,400);
  assert.equal((await request(viewer,'/me/password','POST',{currentPassword:'changed8',password:'personal8'})).r.status,200);
  assert.equal((await request(viewer,'/session')).r.status,401);
  assert.equal((await login(viewer,record.email,'personal8')).r.status,200);
  assert.equal((await request(admin,'/users/'+id,'POST',{...record,active:false})).r.status,200);
  assert.equal((await request(viewer,'/devices')).r.status,401);
  assert.equal((await login(viewer,record.email,'personal8')).r.status,401);
  assert.equal((await request(admin,'/me/password','POST',{currentPassword:config.password,password:'newadmin8'})).r.status,200);
  assert.equal((await request(admin,'/session')).r.status,401);
  // Restart/bootstrap must not restore the original password from .env.
  await store.users.bootstrap(config.email,config.password);
  const updated=await store.users.byEmail(config.email);assert.equal(verify(updated,config.password),false);assert.equal(verify(updated,'newadmin8'),true);
});
