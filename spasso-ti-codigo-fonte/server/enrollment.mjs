import {hash,token} from './domain.mjs';
import {deviceType} from './devices.mjs';
export function enrollmentFields(body){
  const out={deviceType:deviceType(body?.deviceType)};if(body?.deviceId){if(typeof body.deviceId!=='string'||!/^[a-f0-9-]{36}$/.test(body.deviceId))throw Error('Equipamento de destino inválido.');out.deviceId=body.deviceId;}for(const key of ['assetTag','owner','name']){const value=body?.[key]??'';if(typeof value!=='string'||value.length>160)throw Error('Nome, patrimônio ou responsável inválidos.');out[key]=value.trim();}return out;
}
export function enrolledInventory(body,preset){
  if(!body || typeof body.name!=='string' || !body.name.trim())throw Error('O agente precisa informar o nome real do computador.');
  return {name:preset.name??'',manufacturer:body.manufacturer??'',model:body.model??'',serial:'',owner:preset.owner??'',assetTag:preset.assetTag??'',deviceType:deviceType(preset.deviceType)};
}
export class Enrollments {
  constructor(store,manager=store.deviceManager){this.store=store;this.manager=manager;this.pending=new Map();}
  async init(){if(this.store.pool)await this.store.pool.query(`CREATE TABLE IF NOT EXISTS agent_enrollments (
    code_hash text PRIMARY KEY, preset jsonb NOT NULL, expires_at timestamptz NOT NULL, consumed_at timestamptz);
    ALTER TABLE agent_enrollments ENABLE ROW LEVEL SECURITY;`);}
  async create(preset,now=Date.now()){
    const code=token(),expiresAt=new Date(now+15*60000).toISOString();
    if(this.store.pool){await this.store.pool.query('DELETE FROM agent_enrollments WHERE expires_at<now()');await this.store.pool.query('INSERT INTO agent_enrollments(code_hash,preset,expires_at) VALUES($1,$2,$3)',[hash(code),preset,expiresAt]);}
    else{for(const [key,value]of this.pending)if(value.expiresAt<new Date(now).toISOString())this.pending.delete(key);this.pending.set(hash(code),{preset,expiresAt,used:false});}
    return {code,expiresAt};
  }
  async inspect(code,now=Date.now()){
    if(typeof code!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(code))return false;
    if(this.store.pool)return (await this.store.pool.query('SELECT 1 FROM agent_enrollments WHERE code_hash=$1 AND consumed_at IS NULL AND expires_at>$2',[hash(code),new Date(now).toISOString()])).rowCount>0;
    const e=this.pending.get(hash(code));return !!e&&!e.used&&e.expiresAt>new Date(now).toISOString();
  }
  async reinstall(code,tokenHash,now=Date.now()){
    if(typeof code!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(code))return null;
    const timestamp=new Date(now).toISOString(),codeHash=hash(code);
    if(this.store.pool){
      const client=await this.store.pool.connect();try{
        await client.query('BEGIN');
        const entry=(await client.query('SELECT preset,expires_at,consumed_at FROM agent_enrollments WHERE code_hash=$1 FOR UPDATE',[codeHash])).rows[0];
        const d=(await client.query('SELECT id FROM devices WHERE token_hash=$1',[tokenHash])).rows[0];
        if(!entry||entry.consumed_at||entry.expires_at.getTime()<=now||!d||(entry.preset.deviceId&&entry.preset.deviceId!==d.id)){await client.query('ROLLBACK');return null;}
        await client.query('UPDATE agent_enrollments SET consumed_at=$2 WHERE code_hash=$1',[codeHash,timestamp]);await client.query('COMMIT');return {id:d.id};
      }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
    }
    const entry=this.pending.get(codeHash),d=[...this.store.devices.values()].find(d=>d.tokenHash===tokenHash);
    if(!entry||entry.used||entry.expiresAt<=timestamp||!d||(entry.preset.deviceId&&entry.preset.deviceId!==d.id))return null;entry.used=true;return {id:d.id};
  }
  async redeem(code,body,now=Date.now()){
    if(typeof code!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(code))return null;
    const secret=token(),codeHash=hash(code),timestamp=new Date(now).toISOString();
    if(this.store.pool){
      const client=await this.store.pool.connect();try{
        await client.query('BEGIN');
        const entry=(await client.query('SELECT preset,expires_at,consumed_at FROM agent_enrollments WHERE code_hash=$1 FOR UPDATE',[codeHash])).rows[0];
        if(!entry||entry.consumed_at||entry.expires_at.getTime()<=now){await client.query('ROLLBACK');return null;}
        let device;
        if(entry.preset.deviceId){const rows=(await client.query('UPDATE devices SET token_hash=$2 WHERE id=$1 RETURNING id,fields',[entry.preset.deviceId,hash(secret)])).rows;if(!rows.length)throw Error('O equipamento selecionado não existe mais.');device={id:rows[0].id,name:rows[0].fields.name,assetTag:rows[0].fields.assetTag};}
        else{if(body.existingBinding)throw Error('A credencial antiga não é mais válida. No portal, selecione o equipamento e use Atualizar agente.');const fields=enrolledInventory(body,entry.preset);device=await this.manager.createInTransaction(client,fields,hash(secret),{hostname:body.name,registeredAt:timestamp});}
        await client.query('UPDATE agent_enrollments SET consumed_at=$2 WHERE code_hash=$1',[codeHash,timestamp]);
        await client.query('COMMIT');return {device,token:secret};
      }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
    }
    const entry=this.pending.get(codeHash);if(!entry||entry.used||entry.expiresAt<=timestamp)return null;
    if(body.existingBinding&&!entry.preset.deviceId)throw Error('A credencial antiga não é mais válida. No portal, selecione o equipamento e use Atualizar agente.');
    const fields=entry.preset.deviceId?null:enrolledInventory(body,entry.preset);entry.used=true;
    try{let device;if(entry.preset.deviceId){const existing=this.store.devices.get(entry.preset.deviceId);if(!existing)throw Error('O equipamento selecionado não existe mais.');await this.store.rotate(existing.id,hash(secret));device={id:existing.id,name:existing.name,assetTag:existing.assetTag};}else device=await this.manager.create(fields,hash(secret),{hostname:body.name,registeredAt:timestamp});return {device,token:secret};}
    catch(error){entry.used=false;throw error;}
  }
}

