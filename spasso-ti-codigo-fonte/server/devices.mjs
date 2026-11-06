import {randomUUID} from 'node:crypto';
import {inventory} from './domain.mjs';
const initial={NT:109,DT:1};
const format=(type,n)=>'sp'+type.toLowerCase()+String(n).padStart(3,'0');
const normalized=name=>/^sp(?:nt|dt)\d+$/i.test(name)?name.toLowerCase():name;
function conflict(field){return Object.assign(Error('Cadastro duplicado.'),{code:'23505',constraint:'devices_'+field});}
export function deviceType(value){if(value==null)return 'NT';if(!['NT','DT'].includes(value))throw Error('Escolha Notebook (NT) ou Desktop (DT).');return value;}
function validSettings(value){const result={};for(const key of ['NT','DT']){if(!Number.isSafeInteger(value?.[key])||value[key]<1||value[key]>999999)throw Error('Os próximos números devem ser inteiros entre 1 e 999999.');result[key]=value[key];}return result;}
function nextFree(type,settings,records){const used=new Set(records.map(d=>d.fields.name.toLowerCase()));let n=settings[type];while(n<=999999&&used.has(format(type,n)))n++;if(n>999999)throw Error('Numeração esgotada. Ajuste o próximo número.');return n;}
function fields(body,name,type,previous={},hostname='',manual=true){
  const base=inventory({name,assetTag:body.assetTag?.trim()||name,manufacturer:body.manufacturer??'',model:body.model??'',serial:body.serial??'',owner:body.owner??''});
  const notes=body.notes??previous.notes??'';if(typeof notes!=='string'||notes.length>2000)throw Error('Observações: máximo de 2000 caracteres.');
  if(typeof hostname!=='string'||hostname.length>160)throw Error('Nome Windows inválido.');
  const value={...previous,...base,deviceType:type,hostname,notes};
  const marked=new Set(previous.manualFields??[]);
  for(const key of ['manufacturer','model','serial','notes']){
    if(!value[key]?.trim())marked.delete(key);
    else if(manual&&value[key]!==previous[key])marked.add(key);
  }
  value.manualFields=[...marked];return value;
}
function unique(records,value,id){
  if(records.some(r=>r.id!==id&&r.fields.name.toLowerCase()===value.name.toLowerCase()))throw conflict('name');
  if(records.some(r=>r.id!==id&&r.fields.assetTag.toLowerCase()===value.assetTag.toLowerCase()))throw conflict('asset_tag');
}
export class DeviceManager {
  constructor(store){this.store=store;this.settings={...initial};this.queue=Promise.resolve();}
  async init(){if(this.store.pool){await this.store.pool.query(`CREATE TABLE IF NOT EXISTS app_settings (key text PRIMARY KEY,value jsonb NOT NULL);ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;`);await this.store.pool.query("INSERT INTO app_settings(key,value) VALUES('device_numbering',$1) ON CONFLICT(key) DO NOTHING",[initial]);}}
  async lock(fn){
    if(this.store.pool){const c=await this.store.pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(19350702)');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
    const previous=this.queue;let done;this.queue=new Promise(r=>done=r);await previous;try{return await fn(null);}finally{done();}
  }
  async records(c){return c?(await c.query('SELECT id,fields FROM devices')).rows:[...this.store.devices.values()].map(d=>({id:d.id,fields:{name:d.name,assetTag:d.assetTag,manufacturer:d.manufacturer,model:d.model,serial:d.serial,owner:d.owner,deviceType:d.deviceType,hostname:d.hostname,notes:d.notes,manualFields:d.manualFields}}));}
  async readSettings(c){return c?(await c.query("SELECT value FROM app_settings WHERE key='device_numbering'")).rows[0].value:{...this.settings};}
  async saveSettings(c,value){if(c)await c.query("UPDATE app_settings SET value=$1 WHERE key='device_numbering'",[value]);else this.settings={...value};}
  async getSettings(){return this.lock(async c=>{const value=await this.readSettings(c),records=await this.records(c);return {...value,previewNT:format('NT',nextFree('NT',value,records)),previewDT:format('DT',nextFree('DT',value,records))};});}
  async setSettings(value){const clean=validSettings(value);return this.lock(async c=>{await this.saveSettings(c,clean);return clean;});}
  async create(body,tokenHash,context={}){return this.lock(c=>this.writeCreate(c,body,tokenHash,context));}
  async createInTransaction(c,body,tokenHash,context={}){await c.query('SELECT pg_advisory_xact_lock(19350702)');return this.writeCreate(c,body,tokenHash,context);}
  async writeCreate(c,body,tokenHash,context){
    const type=deviceType(body.deviceType),records=await this.records(c),settings=await this.readSettings(c);
    if(body.name!=null&&typeof body.name!=='string')throw Error('Nome inválido.');
    const automatic=!body.name?.trim();const number=automatic?nextFree(type,settings,records):null;
    const name=automatic?format(type,number):normalized(body.name.trim());
    const value=fields(body,name,type,{},context.hostname??'',!context.registeredAt);unique(records,value);
    let d;
    if(c){const id=randomUUID();await c.query('INSERT INTO devices(id,fields,token_hash,status,received_at) VALUES($1,$2,$3,$4,$5)',[id,value,tokenHash,context.registeredAt?'registered':'never',context.registeredAt??null]);d={id,...value};}
    else {d=await this.store.create(value,tokenHash);if(context.registeredAt){d.status='registered';d.receivedAt=context.registeredAt;}}
    if(automatic)settings[type]=number+1;
    else if(value.name.toLowerCase()===format(type,settings[type]))settings[type]++;
    await this.saveSettings(c,settings);return {id:d.id,...value};
  }
  async update(id,body){return this.lock(async c=>{
    const records=await this.records(c),old=records.find(r=>r.id===id);if(!old)return null;
    if(typeof body.name!=='string'||!body.name.trim())throw Error('Informe o nome do equipamento.');
    const inheritedHostname=old.fields.hostname??(old.fields.assetTag.startsWith('AUTO-'+old.fields.name+'-')?old.fields.name:'');
    const value=fields(body,normalized(body.name.trim()),deviceType(body.deviceType??old.fields.deviceType),old.fields,inheritedHostname);unique(records,value,id);
    if(c)await c.query('UPDATE devices SET fields=$2 WHERE id=$1',[id,value]);else Object.assign(this.store.devices.get(id),value);
    return {id,...value};
  });}
  async remove(id){return this.lock(async c=>c?(await c.query('DELETE FROM devices WHERE id=$1',[id])).rowCount>0:this.store.devices.delete(id));}
}
