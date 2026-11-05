import { randomBytes,randomUUID } from 'node:crypto';
import { passwordHash,checkPassword } from './domain.mjs';

export function email(value) {
  if(typeof value!=='string' || value.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))throw Error('E-mail inválido.');
  return value.trim().toLowerCase();
}
export function secret(value) {
  if(typeof value!=='string' || value.length<8 || value.length>128)throw Error('A senha precisa ter de 8 a 128 caracteres.');
  return value;
}
export function fields(b) {
  if(typeof b.name!=='string' || !b.name.trim() || b.name.length>160)throw Error('Informe o nome (até 160 caracteres).');
  if(!['admin','viewer'].includes(b.role) || typeof b.active!=='boolean')throw Error('Perfil ou situação inválidos.');
  return {name:b.name.trim(),email:email(b.email),role:b.role,active:b.active};
}
export function credentials(password) {
  const salt=randomBytes(16).toString('hex');
  return {salt,passwordHash:passwordHash(secret(password),salt).toString('hex')};
}
const dummy=credentials('invalid-account-placeholder');
export function verify(user,password) {
  const c=user??dummy;
  const candidate=typeof password==='string' && password.length<=128?password:'';
  const ok=checkPassword(candidate,c.salt,Buffer.from(c.passwordHash,'hex'));
  return !!user?.active && ok;
}
export const publicUser = u => ({id:u.id,name:u.name,email:u.email,role:u.role,active:u.active,createdAt:u.createdAt});
const fresh = (f,c) => ({id:randomUUID(),...f,...c,version:1,createdAt:new Date().toISOString()});
function guard(users,id,next) {
  const old=users.find(u=>u.id===id);if(!old)throw Error('Usuário não encontrado.');
  if(old.active && old.role==='admin' && (!next.active || next.role!=='admin') && users.filter(u=>u.active && u.role==='admin').length<=1)throw Error('Mantenha pelo menos um administrador ativo.');
}
export class MemoryUsers {
  rows=new Map();
  async init() {}
  async bootstrap(address,password) {if(!this.rows.size)await this.create({name:'Administrador TI',email:email(address),role:'admin',active:true},credentials(password));}
  async list(){return [...this.rows.values()].map(u=>structuredClone(u));}
  async byEmail(address){return (await this.list()).find(u=>u.email===address);}
  async byId(id){const u=this.rows.get(id);return u?structuredClone(u):null;}
  async create(f,c){if([...this.rows.values()].some(u=>u.email===f.email))throw Object.assign(Error('E-mail já cadastrado.'),{code:'23505',constraint:'app_users_email_key'});const u=fresh(f,c);this.rows.set(u.id,u);return structuredClone(u);}
  async update(id,f){guard([...this.rows.values()],id,f);if([...this.rows.values()].some(u=>u.id!==id && u.email===f.email))throw Object.assign(Error('E-mail já cadastrado.'),{code:'23505',constraint:'app_users_email_key'});const u=this.rows.get(id);Object.assign(u,f,{version:u.version+1});return structuredClone(u);}
  async password(id,c,expectedVersion){const u=this.rows.get(id);if(!u)throw Error('Usuário não encontrado.');if(expectedVersion!=null && u.version!==expectedVersion)throw Error('A conta mudou. Entre novamente.');Object.assign(u,c,{version:u.version+1});}
}
const row = r => r?({id:r.id,name:r.name,email:r.email,role:r.role,active:r.active,salt:r.password_salt,passwordHash:r.password_hash,version:r.version,createdAt:r.created_at.toISOString()}):null;
export class PgUsers {
  constructor(pool){this.pool=pool;}
  async init(){await this.pool.query(`CREATE TABLE IF NOT EXISTS app_users (
    id uuid PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL,
    role text NOT NULL CHECK(role IN ('admin','viewer')), active boolean NOT NULL DEFAULT true,
    password_salt text NOT NULL, password_hash text NOT NULL,
    version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now());
    ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;`);}
  async transaction(fn){const c=await this.pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(19350701)');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
  async bootstrap(address,password){await this.transaction(async c=>{if((await c.query('SELECT 1 FROM app_users LIMIT 1')).rowCount)return;const u=fresh({name:'Administrador TI',email:email(address),role:'admin',active:true},credentials(password));await this.insert(c,u);});}
  async insert(c,u){await c.query('INSERT INTO app_users(id,name,email,role,active,password_salt,password_hash) VALUES($1,$2,$3,$4,$5,$6,$7)',[u.id,u.name,u.email,u.role,u.active,u.salt,u.passwordHash]);}
  async list(){return (await this.pool.query('SELECT * FROM app_users ORDER BY name,email')).rows.map(row);}
  async byEmail(address){return row((await this.pool.query('SELECT * FROM app_users WHERE email=$1',[address])).rows[0]);}
  async byId(id){return row((await this.pool.query('SELECT * FROM app_users WHERE id=$1',[id])).rows[0]);}
  async create(f,c){const u=fresh(f,c);await this.insert(this.pool,u);return u;}
  async update(id,f){return this.transaction(async c=>{const all=(await c.query('SELECT * FROM app_users FOR UPDATE')).rows.map(row);guard(all,id,f);const r=await c.query('UPDATE app_users SET name=$2,email=$3,role=$4,active=$5,version=version+1 WHERE id=$1 RETURNING *',[id,f.name,f.email,f.role,f.active]);return row(r.rows[0]);});}
  async password(id,credentials,expectedVersion){const r=await this.pool.query('UPDATE app_users SET password_salt=$2,password_hash=$3,version=version+1 WHERE id=$1 AND ($4::integer IS NULL OR version=$4)',[id,credentials.salt,credentials.passwordHash,expectedVersion??null]);if(!r.rowCount)throw Error('A conta mudou ou não existe. Entre novamente.');}
}
