import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryStore} from '../server/store.mjs';
import {DeviceManager} from '../server/devices.mjs';
import {hardware} from '../server/hardware.mjs';
test('manual changes are tracked only when populated and changed; agent fields remain separate',async()=>{
 const store=new MemoryStore(),manager=new DeviceManager(store);
 const d=await manager.create({name:'spnt109',model:'Modelo inicial'},'test-hash',{registeredAt:new Date().toISOString()});
 assert.deepEqual(d.manualFields,[]);
 let changed=await manager.update(d.id,{name:d.name,model:'Modelo inicial'});assert.deepEqual(changed.manualFields,[]);
 changed=await manager.update(d.id,{name:d.name,model:'Modelo editado',serial:'ETIQUETA109'});assert.deepEqual(changed.manualFields,['model','serial']);
 changed=await manager.update(d.id,{name:d.name,model:'Modelo editado',serial:'ETIQUETA109',owner:'TI'});assert.deepEqual(changed.manualFields,['model','serial']);
 changed=await manager.update(d.id,{name:d.name,model:'',serial:''});assert.deepEqual(changed.manualFields,[]);
});
test('serial provenance and separate firmware identifiers survive inventory validation',()=>{
 const h=hardware({collectedAt:new Date().toISOString(),serial:'SN109',serialSource:'Chassis',serialStatus:'available',systemUuid:'8df86d1b-bd0b-42f2-84be-27481574d554',baseboardSerial:'BOARD-109'});
 assert.equal(h.serial,'SN109');assert.equal(h.serialSource,'Chassis');assert.equal(h.baseboardSerial,'BOARD-109');assert.equal(h.systemUuid,'8df86d1b-bd0b-42f2-84be-27481574d554');
});
