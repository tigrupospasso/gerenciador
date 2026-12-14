import test from 'node:test';import assert from 'node:assert/strict';import {once} from 'node:events';
import {AddressLookup,photonAddress} from '../server/address.mjs';import {createApp} from '../server/index.mjs';import {MemoryStore} from '../server/store.mjs';import {hash} from '../server/domain.mjs';
const fixture={features:[{properties:{city:'Cidade teste',district:'Bairro teste',street:'Rua teste',postcode:'00000-000',country:'Brasil'}}]};
test('reverse lookup maps only returned fields; shares concurrent calls and caches coordinates',async()=>{
 let calls=0;const lookup=new AddressLookup({interval:0,fetcher:async url=>{calls++;assert.equal(url.searchParams.get('lat'),'10.00000');return new Response(JSON.stringify(fixture));}});
 const l={latitude:10,longitude:20};const [a,b]=await Promise.all([lookup.lookup(l),lookup.lookup(l)]);assert.equal(calls,1);assert.deepEqual(a,b);assert.equal(a.address.street,'Rua teste');assert.equal((await lookup.lookup(l)).address.city,'Cidade teste');assert.equal(calls,1);
 assert.equal(photonAddress({features:[{properties:{city:'Só cidade',name:'Praça sem rua'}}]}).street,'');
 assert.equal((await lookup.lookup(null)).status,'no-position');
});
test('provider outages and absent addresses remain explicit; queries never fabricate a street',async()=>{
 const offline=new AddressLookup({fetcher:async()=>{throw Error('offline');}});assert.equal((await offline.lookup({latitude:0,longitude:0})).status,'unavailable');
 const empty=new AddressLookup({fetcher:async()=>new Response('{"features":[]}')});assert.equal((await empty.lookup({latitude:0,longitude:0})).status,'not-found');
 assert.throws(()=>new AddressLookup({endpoint:'http://insecure.test'}));
});
test('address endpoint requires portal login and only resolves a registered device position',async t=>{
 const store=new MemoryStore();let calls=0;const config={password:'initpass',email:'admin@example.test',origin:'http://localhost:3000',production:false,store:'memory',onlineSeconds:180,addressLookup:{lookup:async l=>{calls++;return {status:l?'available':'no-position',address:l?{city:'Cidade teste'}:null};}}};
 const app=await createApp(config,store);app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>app.close(r)));const base='http://127.0.0.1:'+app.address().port;
 const d=await store.deviceManager.create({name:'spnt109'},hash('test'));const path='/api/devices/'+d.id+'/address';
 assert.equal((await fetch(base+path)).status,401);assert.equal(calls,0);
 const login=await fetch(base+'/api/login',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email:config.email,password:config.password})});const cookie=login.headers.get('set-cookie').split(';')[0];
 let r=await fetch(base+path,{headers:{Cookie:cookie}});assert.equal((await r.json()).status,'no-position');
 const actual=store.devices.get(d.id);actual.location={latitude:10,longitude:20,accuracyMeters:50000,source:'IPAddress',measuredAt:new Date().toISOString()};
 r=await fetch(base+path,{headers:{Cookie:cookie}});const b=await r.json();assert.equal(b.address.city,'Cidade teste');assert.equal(b.position.latitude,10);assert.equal(actual.location.accuracyMeters,50000);
 assert.equal((await fetch(base+'/api/devices/00000000-0000-0000-0000-000000000000/address',{headers:{Cookie:cookie}})).status,404);
});
