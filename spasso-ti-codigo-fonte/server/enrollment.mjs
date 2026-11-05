import {randomUUID} from 'node:crypto';
import {hash,token,inventory} from './domain.mjs';
export function enrollmentFields(body){
  const out={};for(const key of ['assetTag','owner']){const value=body?.[key]??'';if(typeof value!=='string'||value.length>160)throw Error('Patrimônio/responsável inválidos.');out[key]=value.trim();}return out;
}
export function enrolledInventory(body,preset){
  if(!body || typeof body.name!=='string' || !body.name.trim())throw Error('O agente precisa informar o nome real do computador.');
  return inventory({name:body.name,manufacturer:body.manufacturer??'',model:body.model??'',serial:'',owner:preset.owner,
    assetTag:preset.assetTag||'AUTO-'+body.name.trim().replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,90)+'-'+randomUUID().slice(0,8)});
}
export class Enrollments {
  constructor(store){this.store=store;this.pending=new Map();}
  async init(){if(this.store.pool)await this.store.pool.query(`CREATE TABLE IF NOT EXISTS agent_enrollments (
    code_hash text PRIMARY KEY, preset jsonb NOT NULL, expires_at timestamptz NOT NULL, consumed_at timestamptz);
    ALTER TABLE agent_enrollments ENABLE ROW LEVEL SECURITY;`);}
  async create(preset,now=Date.now()){
    const code=token(),expiresAt=new Date(now+15*60000).toISOString();
    if(this.store.pool){await this.store.pool.query('DELETE FROM agent_enrollments WHERE expires_at<now()');await this.store.pool.query('INSERT INTO agent_enrollments(code_hash,preset,expires_at) VALUES($1,$2,$3)',[hash(code),preset,expiresAt]);}
    else{for(const [key,value]of this.pending)if(value.expiresAt<new Date(now).toISOString())this.pending.delete(key);this.pending.set(hash(code),{preset,expiresAt,used:false});}
    return {code,expiresAt};
  }
  async redeem(code,body,now=Date.now()){
    if(typeof code!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(code))return null;
    const secret=token(),codeHash=hash(code),timestamp=new Date(now).toISOString();
    if(this.store.pool){
      const client=await this.store.pool.connect();try{
        await client.query('BEGIN');
        const entry=(await client.query('SELECT preset,expires_at,consumed_at FROM agent_enrollments WHERE code_hash=$1 FOR UPDATE',[codeHash])).rows[0];
        if(!entry||entry.consumed_at||entry.expires_at.getTime()<=now){await client.query('ROLLBACK');return null;}
        const fields=enrolledInventory(body,entry.preset),id=randomUUID();
        await client.query("INSERT INTO devices(id,fields,token_hash,status,received_at) VALUES($1,$2,$3,'registered',$4)",[id,fields,hash(secret),timestamp]);
        await client.query('UPDATE agent_enrollments SET consumed_at=$2 WHERE code_hash=$1',[codeHash,timestamp]);
        await client.query('COMMIT');return {device:{id,...fields},token:secret};
      }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
    }
    const entry=this.pending.get(codeHash);if(!entry||entry.used||entry.expiresAt<=timestamp)return null;
    const fields=enrolledInventory(body,entry.preset);entry.used=true;
    try{const device=await this.store.create(fields,hash(secret));device.status='registered';device.receivedAt=timestamp;return {device:{id:device.id,...fields},token:secret};}
    catch(error){entry.used=false;throw error;}
  }
}
