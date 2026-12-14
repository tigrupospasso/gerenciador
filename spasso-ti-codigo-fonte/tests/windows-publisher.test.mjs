import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {createApp} from '../server/index.mjs';
import {MemoryStore} from '../server/store.mjs';
const run=promisify(execFile);
const fixture=fileURLToPath(new URL('./fixtures/publisher-login.ps1',import.meta.url));
const script=fileURLToPath(new URL('../scripts/publish-quick-windows.ps1',import.meta.url));
test('Windows publisher authenticates Unicode passwords and Secure cookies through loopback', {skip:process.platform!=='win32',timeout:180000},async t=>{
 const password='Publisher-fixture-\u00e7\u00e3-2026!';
 for(const production of [false,true]) await t.test(production?'production Secure cookie':'local development cookie',async()=>{
  const origin='https://publisher.example.test';
  const app=await createApp({email:'admin@example.test',password,origin,production,store:'memory'},new MemoryStore());
  app.listen(0);await once(app,'listening');
  const local='http://localhost:'+app.address().port;
  const env={...process.env,SPASSO_PUBLISHER_SCRIPT:script,SPASSO_TEST_LOCAL:local,SPASSO_TEST_ORIGIN:origin,SPASSO_TEST_PASSWORD:password};
  try {
   const result=await run('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',fixture],{env,timeout:60000});
   assert.match(result.stdout,/PUBLISHER_AUTH_OK/);
   if(production) await assert.rejects(run('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',fixture],{env:{...env,SPASSO_TEST_PASSWORD:password+'wrong'},timeout:60000}),e=>{
    assert.match(e.stderr,/portal local recusou/);return true;
   });
  } finally {app.closeAllConnections();await new Promise(resolve=>app.close(resolve));}
 });
});

test('Windows private-file ACL changes require no audit or owner privileges', {skip:process.platform!=='win32',timeout:60000},async()=>{
 const aclFixture=fileURLToPath(new URL('./fixtures/private-file-acl.ps1',import.meta.url));
 const project=fileURLToPath(new URL('../',import.meta.url));
 const result=await run('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',aclFixture,'-ProjectRoot',project],{timeout:55000});
 assert.match(result.stdout,/ACL_OK/);
});

test('Windows Quick Tunnel waits for current connector and retries transient HTTP 530', {skip:process.platform!=='win32',timeout:60000},async()=>{
 const readinessFixture=fileURLToPath(new URL('./fixtures/quick-tunnel-readiness.ps1',import.meta.url));
 const project=fileURLToPath(new URL('../',import.meta.url));
 const result=await run('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',readinessFixture,'-ProjectRoot',project],{timeout:55000});
 assert.match(result.stdout,/TUNNEL_READINESS_OK/);
});
