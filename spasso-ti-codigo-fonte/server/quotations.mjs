import {randomUUID} from 'node:crypto';
import {productUrl,lookupProduct} from './product-lookup.mjs';
const fail=message=>{throw Error(message);};
const text=(v,max=300)=>typeof v==='string'&&v.length<=max?v.trim():fail('Texto inválido ou muito longo.');
export const QUOTE_STATUSES={cotacao:'Em cotação',aguardando_aprovacao:'Aguardando aprovação',aprovada:'Aprovada',boleto_enviado:'Boleto gerado e enviado ao financeiro',pago:'Pagamento realizado',comprado:'Compra realizada',aguardando_entrega:'Aguardando entrega',entregue:'Entregue / concluída',cancelada:'Compra cancelada'};
const money=(v,nullable=false)=>nullable&&v===null?null:Number.isSafeInteger(v)&&v>=0&&v<=1000000000?v:fail('Informe um valor válido em centavos.');
export function quoteTotals(q){let subtotalCents=0,freightCents=0,missingPrices=0;for(const i of q.items){if(i.priceCents===null)missingPrices++;else subtotalCents+=i.priceCents*i.quantity;freightCents+=i.freightCents;}return {subtotalCents,freightCents,totalCents:subtotalCents+freightCents,missingPrices};}
function fields(b,previous={}){const title=text(b.title,160);if(!title)fail('Informe o título da cotação.');const ticketNumber=text(b.ticketNumber??previous.ticketNumber??'',32).replace(/^#/, '');if(ticketNumber&&!/^\d{1,32}$/.test(ticketNumber))fail('Informe apenas os números do chamado.');return {title,ticketNumber,notes:text(b.notes??'',2000)};}
function optionalUrl(v){return typeof v==='string'&&v.trim()?productUrl(v.trim()):'';}
function offerFields(list,previous=[]){
 if(!Array.isArray(list)||list.length>10)fail('Informe no máximo 10 lojas alternativas por item.');
 const known=new Set(previous.map(o=>o.id));
 return list.map(o=>({id:typeof o?.id==='string'&&known.has(o.id)?o.id:randomUUID(),supplier:text(o?.supplier??'',160),url:optionalUrl(o?.url),priceCents:money(o?.priceCents??null,true),freightCents:money(o?.freightCents??0)}));
}
function itemFields(b,previous=[]){
 const quantity=b.quantity??1;if(!Number.isInteger(quantity)||quantity<1||quantity>10000)fail('Quantidade deve ser um inteiro entre 1 e 10.000.');
 return {name:text(b.name??'',300),supplier:text(b.supplier??'',160),url:optionalUrl(b.url),quantity,priceCents:money(b.priceCents??null,true),freightCents:money(b.freightCents??0),notes:text(b.notes??'',1000),...(b.offers!==undefined?{offers:offerFields(b.offers,previous)}:{})};
}
export class Quotations{
 constructor(store,fetchProduct=lookupProduct){this.store=store;this.fetchProduct=fetchProduct;this.rows=new Map();this.queue=Promise.resolve();}
 async init(){if(this.store.pool)await this.store.pool.query(`CREATE TABLE IF NOT EXISTS ti_quotations(id uuid PRIMARY KEY, content jsonb NOT NULL, revision integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now());ALTER TABLE ti_quotations ENABLE ROW LEVEL SECURITY;`);}
 expose(q){const status=QUOTE_STATUSES[q.status]?q.status:'cotacao';return {...q,status,statusLabel:QUOTE_STATUSES[status],totals:quoteTotals(q)};}
 async list(){const rows=this.store.pool?(await this.store.pool.query('SELECT content,revision FROM ti_quotations ORDER BY updated_at DESC LIMIT 500')).rows.map(r=>({...r.content,revision:r.revision})):[...this.rows.values()].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));return rows.map(q=>this.expose({...q,items:q.items}));}
 async get(id){if(this.store.pool){const r=(await this.store.pool.query('SELECT content,revision FROM ti_quotations WHERE id=$1',[id])).rows[0];return r?this.expose({...r.content,revision:r.revision}):null;}const q=this.rows.get(id);return q?this.expose(structuredClone(q)):null;}
 async create(body,user){const now=new Date().toISOString(),q={id:randomUUID(),...fields(body),items:[],status:'cotacao',statusAt:now,revision:1,createdAt:now,updatedAt:now,createdBy:user.name};if(this.store.pool)await this.store.pool.query('INSERT INTO ti_quotations(id,content) VALUES($1,$2)',[q.id,q]);else this.rows.set(q.id,q);return this.expose(q);}
 async mutate(id,revision,change){
  if(!Number.isInteger(revision))fail('Recarregue a cotação antes de salvar.');
  const apply=async q=>{if(!q)return null;if(q.revision!==revision){const e=Error('A cotação foi alterada em outra janela. Reabra para carregar os dados atuais.');e.status=409;throw e;}await change(q);q.revision++;q.updatedAt=new Date().toISOString();return q;};
  if(this.store.pool){const c=await this.store.pool.connect();try{await c.query('BEGIN');const row=(await c.query('SELECT content,revision FROM ti_quotations WHERE id=$1 FOR UPDATE',[id])).rows[0];const q=await apply(row?{...row.content,revision:row.revision}:null);if(q)await c.query('UPDATE ti_quotations SET content=$2,revision=$3,updated_at=$4 WHERE id=$1',[id,q,q.revision,q.updatedAt]);await c.query('COMMIT');return q?this.expose(q):null;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
  const work=this.queue.then(async()=>{const q=await apply(this.rows.has(id)?structuredClone(this.rows.get(id)):null);if(q)this.rows.set(id,q);return q?this.expose(q):null;});this.queue=work.catch(()=>{});return work;
 }
 async update(id,b){return this.mutate(id,b.revision,q=>Object.assign(q,fields(b,q)));}
 async add(id,b){const entry=itemFields(b);if(!entry.url&&!entry.name)fail('Informe o nome do produto ou cole o link.');const observed=entry.url?await this.fetchProduct(entry.url):{name:'',supplier:'',priceCents:null,status:'no-link',message:'',source:'',checkedAt:null};return this.mutate(id,b.revision,q=>{if(q.items.length>=100)fail('Limite de 100 itens por cotação.');const manual=entry.priceCents!==null;q.items.push({...entry,offers:entry.offers??[],id:randomUUID(),name:entry.name||observed.name||'Produto sem nome',supplier:entry.supplier||observed.supplier,priceCents:manual?entry.priceCents:observed.priceCents,checkedAt:observed.checkedAt,priceAt:manual?new Date().toISOString():observed.priceCents!==null?observed.checkedAt:null,priceSource:manual?'manual':'store',lookupStatus:observed.status,lookupMessage:observed.message,lookupSource:observed.source,history:[]});});}
 async editItem(id,itemId,b){return this.mutate(id,b.revision,q=>{const i=q.items.find(x=>x.id===itemId);if(!i)fail('Item não encontrado.');const next=itemFields(b,i.offers??[]);if(next.url!==i.url){i.checkedAt=null;i.lookupStatus=next.url?'manual-required':'no-link';i.lookupMessage=next.url?'Link alterado. Atualize a consulta da loja.':'';i.lookupSource='';}if(next.priceCents!==i.priceCents){i.history=[...i.history,{at:new Date().toISOString(),from:i.priceCents,to:next.priceCents,source:'manual'}].slice(-20);i.priceSource='manual';i.priceAt=next.priceCents===null?null:new Date().toISOString();}Object.assign(i,next);});}
 async removeItem(id,itemId,b){return this.mutate(id,b.revision,q=>{if(!q.items.some(i=>i.id===itemId))fail('Item não encontrado.');q.items=q.items.filter(i=>i.id!==itemId);});}
 async refresh(id,b){
  const current=await this.get(id);if(!current)return null;if(current.revision!==b.revision){const e=Error('A cotação mudou. Reabra antes de atualizar.');e.status=409;throw e;}
  if(b.itemIds&&(!Array.isArray(b.itemIds)||b.itemIds.length>5||!b.itemIds.every(id=>typeof id==='string')))fail('Lote de atualização inválido.');const target=b.itemIds?current.items.filter(i=>b.itemIds.includes(i.id)):b.itemId?current.items.filter(i=>i.id===b.itemId):current.items;if(target.length>5)fail('Atualize no máximo cinco itens por lote.');if(b.itemId&&!target.length)fail('Item não encontrado.');
  const updates=await Promise.all(target.filter(i=>i.url).map(async i=>({id:i.id,...await this.fetchProduct(i.url)})));
  return this.mutate(id,b.revision,q=>{for(const u of updates){const i=q.items.find(i=>i.id===u.id);i.checkedAt=u.checkedAt;i.lookupStatus=u.status;i.lookupMessage=u.message;i.lookupSource=u.source;
   if(u.priceCents!==null){if(i.priceCents!==u.priceCents)i.history=[...i.history,{at:u.checkedAt,from:i.priceCents,to:u.priceCents,source:'store'}].slice(-20);i.priceCents=u.priceCents;i.priceAt=u.checkedAt;i.priceSource='store';}
  }});
 }
 async setStatus(id,b){if(!Object.hasOwn(QUOTE_STATUSES,b.status))fail('Situação inválida.');return this.mutate(id,b.revision,q=>{if((q.status??'cotacao')!==b.status){q.status=b.status;q.statusAt=new Date().toISOString();}});}
 async duplicate(id,user){const source=await this.get(id);if(!source)return null;const now=new Date().toISOString();const {totals,statusLabel,...rest}=source;const copy={...rest,id:randomUUID(),title:('Cópia de '+source.title).slice(0,160),status:'cotacao',statusAt:now,revision:1,createdAt:now,updatedAt:now,createdBy:user.name,items:source.items.map(i=>({...i,id:randomUUID(),offers:(i.offers??[]).map(o=>({...o,id:randomUUID()})),history:[]}))};if(this.store.pool)await this.store.pool.query('INSERT INTO ti_quotations(id,content) VALUES($1,$2)',[copy.id,copy]);else this.rows.set(copy.id,copy);return this.expose(copy);}
 async remove(id,revision){const q=await this.get(id);if(!q)return false;if(q.revision!==revision){const e=Error('A cotação mudou. Reabra antes de excluir.');e.status=409;throw e;}if(this.store.pool)return (await this.store.pool.query('DELETE FROM ti_quotations WHERE id=$1 AND revision=$2',[id,revision])).rowCount>0;return this.rows.delete(id);}
}
