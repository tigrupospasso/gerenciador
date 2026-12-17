import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import ExcelJS from 'exceljs';
import {createApp} from '../server/index.mjs';
import {MemoryStore} from '../server/store.mjs';
import {Quotations,QUOTE_STATUSES} from '../server/quotations.mjs';

const fixture=async url=>({name:'Da loja',supplier:'loja.example',url,priceCents:5000,status:'available',message:'Fixture',checkedAt:new Date().toISOString()});

test('items can be added without a link, need a name, and are skipped by price refresh',async()=>{
 let lookups=0;const quotes=new Quotations(new MemoryStore(),async u=>{lookups++;return fixture(u);});
 let q=await quotes.create({title:'Sem link'},{name:'TI'});
 await assert.rejects(quotes.add(q.id,{revision:q.revision,quantity:1}),/nome do produto/);
 q=await quotes.add(q.id,{revision:q.revision,name:'Notebook Ryzen 7',supplier:'Loja local',quantity:2,priceCents:350000});
 assert.equal(lookups,0);assert.equal(q.items[0].url,'');assert.equal(q.items[0].priceSource,'manual');assert.equal(q.totals.totalCents,700000);
 q=await quotes.add(q.id,{revision:q.revision,name:'Mouse',quantity:1});assert.equal(q.items[1].priceCents,null);assert.equal(q.totals.missingPrices,1);
 q=await quotes.refresh(q.id,{revision:q.revision});assert.equal(lookups,0);assert.equal(q.items[0].priceCents,350000);
 q=await quotes.add(q.id,{revision:q.revision,url:'https://example.com/p',quantity:1});assert.equal(lookups,1);assert.equal(q.items[2].priceCents,5000);
 q=await quotes.editItem(q.id,q.items[2].id,{...q.items[2],url:'',revision:q.revision});assert.equal(q.items[2].url,'');assert.equal(q.items[2].lookupStatus,'no-link');
});

test('alternative stores are optional, validated, kept on edits and never added to the total',async()=>{
 const quotes=new Quotations(new MemoryStore(),fixture);let q=await quotes.create({title:'Comparação'},{name:'TI'});
 q=await quotes.add(q.id,{revision:q.revision,name:'Notebook Ryzen 7',supplier:'Mercado Livre',quantity:1,priceCents:350000});
 assert.deepEqual(q.items[0].offers,[]);
 const item=q.items[0];
 q=await quotes.editItem(q.id,item.id,{...item,revision:q.revision,offers:[{supplier:'Kabum',url:'https://www.kabum.com.br/produto',priceCents:354900,freightCents:0}]});
 assert.equal(q.items[0].offers.length,1);assert.equal(q.items[0].offers[0].supplier,'Kabum');assert.ok(q.items[0].offers[0].id);assert.equal(q.totals.totalCents,350000);
 const id=q.items[0].offers[0].id;
 q=await quotes.editItem(q.id,item.id,{name:item.name,quantity:1,priceCents:350000,freightCents:0,revision:q.revision});assert.equal(q.items[0].offers[0].id,id);
 await assert.rejects(quotes.editItem(q.id,item.id,{...q.items[0],revision:q.revision,offers:[{supplier:'x',url:'http://inseguro.example',priceCents:1}]}),/HTTPS/);
 await assert.rejects(quotes.editItem(q.id,item.id,{...q.items[0],revision:q.revision,offers:Array.from({length:11},()=>({supplier:'x',priceCents:1}))}),/no máximo 10/);
 const dup=await quotes.duplicate(q.id,{name:'Outro'});assert.equal(dup.items[0].offers[0].supplier,'Kabum');assert.notEqual(dup.items[0].offers[0].id,id);
});

test('quotation status is manual, validated, defaults for old records and is reset on duplicates',async()=>{
 const quotes=new Quotations(new MemoryStore(),fixture);let q=await quotes.create({title:'Status'},{name:'TI'});
 assert.equal(q.status,'cotacao');assert.equal(q.statusLabel,'Em cotação');
 q=await quotes.setStatus(q.id,{revision:q.revision,status:'boleto_enviado'});assert.equal(q.statusLabel,'Boleto gerado e enviado ao financeiro');assert.ok(q.statusAt);
 await assert.rejects(quotes.setStatus(q.id,{revision:q.revision,status:'inventado'}),/inválida/);
 await assert.rejects(quotes.setStatus(q.id,{revision:q.revision-1,status:'pago'}),e=>e.status===409);
 const legacy=structuredClone(q);delete legacy.status;assert.equal(quotes.expose(legacy).status,'cotacao');
 q=await quotes.setStatus(q.id,{revision:q.revision,status:'cancelada'});assert.equal(Object.keys(QUOTE_STATUSES).includes(q.status),true);
 const copy=await quotes.duplicate(q.id,{name:'Copiador'});assert.equal(copy.status,'cotacao');assert.equal(copy.title,'Cópia de Status');assert.notEqual(copy.id,q.id);assert.equal(copy.revision,1);assert.equal(copy.createdBy,'Copiador');
 assert.equal(await quotes.duplicate('00000000-0000-4000-8000-000000000000',{name:'x'}),null);
});

test('API: duplicate, status and delete require admin; Excel lists alternatives but totals only the main option',async t=>{
 const config={email:'admin@example.test',password:'initpass',origin:'http://localhost:3000',production:false,store:'memory',productLookup:fixture};
 const app=await createApp(config,new MemoryStore());app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>{app.closeAllConnections();app.close(r);}));const root='http://127.0.0.1:'+app.address().port;
 const login=await fetch(root+'/api/login',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email:config.email,password:config.password})});const cookie=login.headers.get('set-cookie').split(';')[0],csrf=(await login.json()).csrf;
 const headers={Origin:config.origin,Cookie:cookie,'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const call=(path,method='GET',body)=>fetch(root+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
 let q=await (await call('/api/quotations','POST',{title:'Notebook'})).json();
 let r=await call('/api/quotations/'+q.id+'/items','POST',{revision:q.revision,name:'Notebook Ryzen 7',supplier:'MERCADO LIVRE',quantity:1,priceCents:350000});assert.equal(r.status,200);q=await r.json();
 r=await call('/api/quotations/'+q.id+'/items/'+q.items[0].id,'POST',{...q.items[0],revision:q.revision,offers:[{supplier:'KABUM',priceCents:354900,freightCents:0}]});assert.equal(r.status,200);q=await r.json();
 r=await call('/api/quotations/'+q.id+'/status','POST',{revision:q.revision,status:'aguardando_aprovacao'});assert.equal(r.status,200);q=await r.json();assert.equal(q.status,'aguardando_aprovacao');
 assert.equal((await call('/api/quotations/'+q.id+'/status','POST',{revision:q.revision,status:'xyz'})).status,400);
 const bytes=Buffer.from(await (await call('/api/quotations/'+q.id+'/excel')).arrayBuffer());const wb=new ExcelJS.Workbook();await wb.xlsx.load(bytes);const sheet=wb.getWorksheet('Cotação');
 assert.equal(sheet.getCell('B6').value,'MERCADO LIVRE');assert.equal(sheet.getCell('B7').value,'KABUM');assert.equal(sheet.getCell('F7').value.result,3549);
 const total=sheet.getRow(8);assert.equal(total.getCell('F').value.result,3500);assert.equal(total.getCell('F').value.formula,'SUM(F6)');
 const texts=[];sheet.eachRow(row=>{for(const col of ['A','D'])if(row.getCell(col).text)texts.push(String(row.getCell(col).text));});assert.equal(texts.filter(x=>x==='Aprovação do gestor').length,1);assert.equal(texts.filter(x=>x.startsWith('Data:')).length,1);
 r=await call('/api/quotations/'+q.id+'/duplicate','POST',{});assert.equal(r.status,201);const copy=await r.json();assert.equal(copy.status,'cotacao');assert.equal(copy.items[0].offers[0].supplier,'KABUM');
 assert.equal((await call('/api/quotations/00000000-0000-4000-8000-000000000000/duplicate','POST',{})).status,404);
 assert.equal((await call('/api/quotations/'+copy.id,'DELETE',{revision:copy.revision})).status,200);assert.equal((await call('/api/quotations/'+copy.id)).status,404);
 assert.equal((await call('/api/quotations/'+q.id)).status,200);
 await call('/api/users','POST',{name:'Consulta',email:'viewer@example.test',role:'viewer',active:true,password:'viewerpass'});
 const v=await fetch(root+'/api/login',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email:'viewer@example.test',password:'viewerpass'})});const vh={Origin:config.origin,Cookie:v.headers.get('set-cookie').split(';')[0],'X-CSRF-Token':(await v.json()).csrf,'Content-Type':'application/json'};
 for(const suffix of ['/duplicate','/status'])assert.equal((await fetch(root+'/api/quotations/'+q.id+suffix,{method:'POST',headers:vh,body:JSON.stringify({revision:q.revision,status:'pago'})})).status,403);
});
