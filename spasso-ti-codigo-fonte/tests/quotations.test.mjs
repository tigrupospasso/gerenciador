import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import ExcelJS from 'exceljs';
import {createApp} from '../server/index.mjs';
import {MemoryStore} from '../server/store.mjs';
import {parseProduct,productUrl,publicAddress,publicTarget} from '../server/product-lookup.mjs';
import {Quotations} from '../server/quotations.mjs';

test('product metadata confirms BRL only, ignores aggregate ranges and unavailable prices',()=>{
 const page=value=>'<script type="application/ld+json">'+JSON.stringify({'@type':'Product',name:'Notebook & teste',offers:value})+'</script>';
 const offer={'@type':'Offer',priceCurrency:'BRL',price:'1.234,56',availability:'https://schema.org/InStock'};
 assert.equal(parseProduct(page(offer),'https://example.com/product').priceCents,123456);
 assert.equal(parseProduct(page({...offer,priceCurrency:'USD'}),'https://example.com/product').priceCents,null);
 assert.equal(parseProduct(page({...offer,'@type':'AggregateOffer',lowPrice:100}),'https://example.com/product').priceCents,null);
 assert.equal(parseProduct(page({...offer,availability:'https://schema.org/OutOfStock'}),'https://example.com/product').priceCents,null);
 assert.equal(parseProduct('<title>Produto</title><meta property="product:price:amount" content="99.90"><meta property="product:price:currency" content="BRL">','https://example.com').priceCents,9990);
});
test('product requests reject local targets, mixed DNS, credentials and unsafe ports',async()=>{
 for(const url of ['http://example.com','https://localhost','https://127.0.0.1','https://[::1]','https://user:pass@example.com','https://example.com:5432','https://x.internal'])assert.throws(()=>productUrl(url));
 for(const ip of ['127.0.0.1','10.1.1.1','192.168.1.2','172.16.0.1','169.254.169.254','100.64.1.1','::1','::ffff:127.0.0.1','fc00::1'])assert.equal(publicAddress(ip),false,ip);
 assert.equal(publicAddress('8.8.8.8'),true);
 await assert.rejects(publicTarget('example.com',async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]),/internos/);
});
test('refresh preserves saved prices after failures, quantity, freight and concurrent edits',async()=>{
 let value=10001;const fetchProduct=async url=>({name:'Produto',supplier:'example.com',url,priceCents:value,status:value===null?'manual-required':'available',message:'Fixture',checkedAt:new Date().toISOString()});
 const quotes=new Quotations(new MemoryStore(),fetchProduct);let q=await quotes.create({title:'Equipamentos',notes:''},{name:'TI'});
 q=await quotes.add(q.id,{revision:q.revision,url:'https://example.com/produto',quantity:3,freightCents:1550});
 assert.equal(q.totals.totalCents,31553);
 value=null;q=await quotes.refresh(q.id,{revision:q.revision});assert.equal(q.items[0].priceCents,10001);assert.equal(q.items[0].lookupStatus,'manual-required');assert.equal(q.totals.totalCents,31553);
 const stale=q.revision;q=await quotes.editItem(q.id,q.items[0].id,{...q.items[0],revision:q.revision,quantity:4});assert.equal(q.totals.totalCents,41554);
 await assert.rejects(quotes.update(q.id,{revision:stale,title:'Stale'}),e=>e.status===409);
 value=12000;q=await quotes.refresh(q.id,{revision:q.revision});assert.equal(q.totals.totalCents,49550);assert.equal(q.items[0].history.at(-1).to,12000);
});
test('authenticated quotation API exports a genuine XLSX, enforces roles and keeps text inert',async t=>{
 const config={email:'admin@example.test',password:'initpass',origin:'http://localhost:3000',production:false,store:'memory',productLookup:async url=>({name:'=HYPERLINK("bad")',supplier:'Loja',url,priceCents:12345,status:'available',message:'Fixture',checkedAt:new Date().toISOString()})};
 const app=await createApp(config,new MemoryStore());app.listen(0,'127.0.0.1');await once(app,'listening');t.after(()=>new Promise(r=>{app.closeAllConnections();app.close(r);}));const root='http://127.0.0.1:'+app.address().port;
 const login=await fetch(root+'/api/login',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email:config.email,password:config.password})});const cookie=login.headers.get('set-cookie').split(';')[0],csrf=(await login.json()).csrf;
 const headers={Origin:config.origin,Cookie:cookie,'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const call=(path,method='GET',body)=>fetch(root+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await fetch(root+'/api/quotations')).status,401);
 assert.equal((await fetch(root+'/api/quotations',{method:'POST',headers:{...headers,Origin:'https://evil.example'},body:'{}'})).status,403);
 let response=await call('/api/quotations','POST',{title:'Cotação de teste',notes:'Equipe TI',ticketNumber:'001392'});assert.equal(response.status,201);let q=await response.json();assert.equal(q.ticketNumber,'001392');
 response=await call('/api/quotations/'+q.id+'/items','POST',{revision:q.revision,url:'https://example.com/product',quantity:2});assert.equal(response.status,200);q=await response.json();assert.equal(q.totals.totalCents,24690);
 response=await call('/api/quotations/'+q.id+'/excel');assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/spreadsheetml/);
 const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.subarray(0,2).toString(),'PK');const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes);const sheet=workbook.getWorksheet('Cotação');assert.equal(sheet.getCell('A6').value,'=HYPERLINK("bad")');assert.equal(sheet.getCell('F6').value.result,246.9);assert.equal(sheet.getCell('F7').value.result,246.9);assert.equal(sheet.columnCount,6);assert.equal(sheet.getImages().length,1);assert.match(sheet.getCell('A3').value,/#001392/);assert.deepEqual(sheet.getRow(5).values.slice(1),['Produto','Fornecedor','Quantidade','Valor unitário','Frete','Total']);for(const row of sheet.getRows(1,sheet.rowCount))row.eachCell(c=>{assert.notEqual(c.type,ExcelJS.ValueType.Hyperlink);assert.doesNotMatch(String(c.text),/Última consulta|Link da loja|Condições|moeda BRL/);});
 response=await call('/api/users','POST',{name:'Consulta',email:'viewer@example.test',role:'viewer',active:true,password:'viewerpass'});assert.equal(response.status,201);
 const v=await fetch(root+'/api/login',{method:'POST',headers:{Origin:config.origin,'Content-Type':'application/json'},body:JSON.stringify({email:'viewer@example.test',password:'viewerpass'})});const vc=v.headers.get('set-cookie').split(';')[0],vs=(await v.json()).csrf;
 assert.equal((await fetch(root+'/api/quotations',{headers:{Cookie:vc}})).status,200);
 assert.equal((await fetch(root+'/api/quotations',{method:'POST',headers:{Origin:config.origin,Cookie:vc,'X-CSRF-Token':vs,'Content-Type':'application/json'},body:JSON.stringify({title:'Sem permissão'})})).status,403);
 assert.equal((await call('/api/quotations/'+q.id,'DELETE',{revision:q.revision})).status,200);
 assert.equal((await call('/api/quotations/'+q.id)).status,404);
});

test('concurrent quotation edits reject stale writes and missing prices remain partial',async()=>{
 const quotes=new Quotations(new MemoryStore(),async url=>({name:'Pendente',supplier:'Loja',url,priceCents:null,status:'manual-required',message:'Bloqueado',checkedAt:new Date().toISOString()}));
 let q=await quotes.create({title:'Concorrencia'},{name:'TI'});
 const results=await Promise.allSettled([quotes.update(q.id,{title:'Janela A',revision:q.revision}),quotes.update(q.id,{title:'Janela B',revision:q.revision})]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
 q=await quotes.get(q.id);q=await quotes.add(q.id,{url:'https://example.com/pending',revision:q.revision,quantity:2,freightCents:1200});assert.equal(q.items[0].priceCents,null);assert.equal(q.totals.missingPrices,1);assert.equal(q.totals.totalCents,1200);
});

if(process.env.TEST_DATABASE_URL)test('PostgreSQL persists quotations and serializes concurrent updates',async t=>{
 const pg=await import('pg');const {randomBytes}=await import('node:crypto');const schema='ti_quotes_'+randomBytes(8).toString('hex');const admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});await admin.query('CREATE SCHEMA '+schema);
 const pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,options:'-c search_path='+schema+',public'});
 t.after(async()=>{await pool.query('DROP SCHEMA '+schema+' CASCADE');await pool.end();await admin.end();});
 const fixture=async url=>({name:'Produto PG',supplier:'Loja',url,priceCents:1250,status:'available',message:'Fixture',checkedAt:new Date().toISOString()});
 const quotes=new Quotations({pool},fixture);await quotes.init();let q=await quotes.create({title:'Persistente'},{name:'TI'});q=await quotes.add(q.id,{url:'https://example.com/product',quantity:3,revision:q.revision});
 const reopened=new Quotations({pool},fixture);await reopened.init();assert.equal((await reopened.get(q.id)).totals.totalCents,3750);
 const writes=await Promise.allSettled([quotes.update(q.id,{title:'A',revision:q.revision}),reopened.update(q.id,{title:'B',revision:q.revision})]);assert.equal(writes.filter(r=>r.status==='fulfilled').length,1);assert.equal(writes.find(r=>r.status==='rejected').reason.status,409);
 q=await reopened.get(q.id);assert.equal(await reopened.remove(q.id,q.revision),true);assert.equal(await reopened.get(q.id),null);
});

test('ticket numbers remain optional, retain leading zeros and survive edits',async()=>{
 const quotes=new Quotations(new MemoryStore());let q=await quotes.create({title:'Legada'},{name:'TI'});assert.equal(q.ticketNumber,'');q=await quotes.update(q.id,{title:q.title,revision:q.revision,ticketNumber:'#000109'});assert.equal(q.ticketNumber,'000109');q=await quotes.update(q.id,{title:'Renomeada',revision:q.revision});assert.equal(q.ticketNumber,'000109');await assert.rejects(quotes.update(q.id,{title:q.title,revision:q.revision,ticketNumber:'abc'}),/números/);q=await quotes.update(q.id,{title:q.title,revision:q.revision,ticketNumber:''});assert.equal(q.ticketNumber,'');
});
