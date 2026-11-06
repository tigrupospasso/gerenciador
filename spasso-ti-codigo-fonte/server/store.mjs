import { randomUUID } from 'node:crypto';
export class MemoryStore {
  devices = new Map();
  async init() {}
  async list() { return [...this.devices.values()].map(d=>structuredClone(d)); }
  async create(fields, tokenHash) {
    if ([...this.devices.values()].some(d=>d.assetTag===fields.assetTag)) throw Error('duplicate');
    const d={id:randomUUID(),...fields,tokenHash,status:'never',location:null,receivedAt:null,observedAt:null}; this.devices.set(d.id,d); return d;
  }
  async rotate(id, tokenHash) { const d=this.devices.get(id); if(!d)return false; d.tokenHash=tokenHash; return true; }
  async ingest(tokenHash, r) {
    const d=[...this.devices.values()].find(x=>x.tokenHash===tokenHash);
    if (!d) return false;
    d.receivedAt=r.receivedAt;
    if(r.hardware&&(!d.hardware||r.hardware.collectedAt>=d.hardware.collectedAt))d.hardware=r.hardware;
    if(!d.observedAt || r.observedAt>=d.observedAt) { d.status=r.status; d.observedAt=r.observedAt; }
    if(r.location && (!d.location || r.location.measuredAt>=d.location.measuredAt)) d.location=r.location;
    return true;
  }
  async connection(t){const d=[...this.devices.values()].find(d=>d.tokenHash===t);return d?{id:d.id}:null;}
  async close() {}
}
export class PgStore {
  constructor(pool) {this.pool=pool;}
  async init() {
    await this.pool.query('CREATE EXTENSION IF NOT EXISTS postgis');
    const extension=await this.pool.query("SELECT n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='postgis'");
    this.geo='"'+extension.rows[0].nspname.replaceAll('"','""')+'"';
    await this.pool.query(`CREATE TABLE IF NOT EXISTS devices (
        id uuid PRIMARY KEY, fields jsonb NOT NULL, token_hash text UNIQUE,
        status text NOT NULL DEFAULT 'never', observed_at timestamptz, received_at timestamptz,
        position ${this.geo}.geography(Point,4326), accuracy double precision, measured_at timestamptz);
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS position_source text;
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS hardware jsonb;
      CREATE UNIQUE INDEX IF NOT EXISTS devices_asset_tag ON devices ((fields->>'assetTag'));
      CREATE INDEX IF NOT EXISTS devices_position ON devices USING gist(position);
      ALTER TABLE devices ENABLE ROW LEVEL SECURITY;`);
  }
  async list() {
    const {rows}=await this.pool.query(`SELECT id,fields,hardware,status,observed_at,received_at,${this.geo}.ST_Y(position::${this.geo}.geometry) lat,${this.geo}.ST_X(position::${this.geo}.geometry) lon,accuracy,measured_at,position_source FROM devices ORDER BY fields->>'name'`);
    return rows.map(r=>({id:r.id,...r.fields,hardware:r.hardware??null,status:r.status,observedAt:r.observed_at?.toISOString()??null,receivedAt:r.received_at?.toISOString()??null,location:r.measured_at?{latitude:r.lat,longitude:r.lon,accuracyMeters:r.accuracy,measuredAt:r.measured_at.toISOString(),source:r.position_source??'Legacy'}:null}));
  }
  async create(fields, tokenHash) { const id=randomUUID(); await this.pool.query('INSERT INTO devices(id,fields,token_hash) VALUES($1,$2,$3)',[id,fields,tokenHash]); return {id,...fields}; }
  async rotate(id, t) {return (await this.pool.query('UPDATE devices SET token_hash=$2 WHERE id=$1',[id,t])).rowCount>0;}
  async ingest(t,r) {
    // A single row lock/update prevents simultaneous or delayed reports regressing the last fix.
    const l=r.location;
    return (await this.pool.query(`UPDATE devices SET received_at=$2,
      hardware=CASE WHEN $10::jsonb IS NOT NULL AND (hardware IS NULL OR ($10::jsonb->>'collectedAt')>=(hardware->>'collectedAt')) THEN $10::jsonb ELSE hardware END,
      status=CASE WHEN observed_at IS NULL OR $3>=observed_at THEN $4 ELSE status END,
      observed_at=GREATEST(observed_at,$3),
      position=CASE WHEN $5::timestamptz IS NOT NULL AND (measured_at IS NULL OR $5>=measured_at) THEN ${this.geo}.ST_SetSRID(${this.geo}.ST_MakePoint($6,$7),4326)::${this.geo}.geography ELSE position END,
      accuracy=CASE WHEN $5::timestamptz IS NOT NULL AND (measured_at IS NULL OR $5>=measured_at) THEN $8 ELSE accuracy END,
      position_source=CASE WHEN $5::timestamptz IS NOT NULL AND (measured_at IS NULL OR $5>=measured_at) THEN $9 ELSE position_source END,
      measured_at=GREATEST(measured_at,$5)
      WHERE token_hash=$1`,[t,r.receivedAt,r.observedAt,r.status,l?.measuredAt??null,l?.longitude??null,l?.latitude??null,l?.accuracyMeters??null,l?.source??null,r.hardware?JSON.stringify(r.hardware):null])).rowCount>0;
  }
  async connection(t){return (await this.pool.query('SELECT id FROM devices WHERE token_hash=$1',[t])).rows[0]??null;}
  async close(){await this.pool.end();}
}
