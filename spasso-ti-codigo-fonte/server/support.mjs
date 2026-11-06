import {randomUUID} from 'node:crypto';
export class SupportRequests{
 constructor(store){this.store=store;this.pending=new Map();}
 async init(){if(this.store.pool)await this.store.pool.query(`CREATE TABLE IF NOT EXISTS support_requests(id uuid PRIMARY KEY,device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,requested_by uuid NOT NULL,created_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,delivered_at timestamptz); ALTER TABLE support_requests ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'quick-assist'; ALTER TABLE support_requests ENABLE ROW LEVEL SECURITY;`);}
 async create(deviceId,by,now=Date.now(),kind='quick-assist'){
  if(!['rustdesk','quick-assist'].includes(kind))throw Error('Suporte inválido.');
  const request={kind,id:randomUUID(),deviceId,requestedBy:by,createdAt:new Date(now).toISOString(),expiresAt:new Date(now+5*60000).toISOString()};
  if(this.store.pool){await this.store.pool.query('DELETE FROM support_requests WHERE expires_at<now()');await this.store.pool.query('INSERT INTO support_requests(id,device_id,requested_by,created_at,expires_at,kind) VALUES($1,$2,$3,$4,$5,$6)',[request.id,deviceId,by,request.createdAt,request.expiresAt,kind]);}
  else{for(const [k,r]of this.pending)if(r.expiresAt<request.createdAt)this.pending.delete(k);this.pending.set(request.id,request);}return request;
 }
 async deliver(tokenHash,now=Date.now()){
  if(this.store.pool){const rows=(await this.store.pool.query(`UPDATE support_requests SET delivered_at=$2 WHERE id=(SELECT r.id FROM support_requests r JOIN devices d ON d.id=r.device_id WHERE d.token_hash=$1 AND r.delivered_at IS NULL AND r.expires_at>$2 ORDER BY r.created_at LIMIT 1 FOR UPDATE OF r SKIP LOCKED) RETURNING id,expires_at,kind`,[tokenHash,new Date(now).toISOString()])).rows;return rows.map(r=>({id:r.id,kind:r.kind,expiresAt:r.expires_at.toISOString()}));}
  const d=[...this.store.devices.values()].find(d=>d.tokenHash===tokenHash);if(!d)return [];
  const r=[...this.pending.values()].find(r=>r.deviceId===d.id&&!r.deliveredAt&&r.expiresAt>new Date(now).toISOString());if(!r)return [];r.deliveredAt=new Date(now).toISOString();return [{id:r.id,kind:r.kind,expiresAt:r.expiresAt}];
 }
}
