import {hardware} from './hardware.mjs';
import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
export const hash = value => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const passwordHash = (value, salt) => scryptSync(value, salt, 64);
const timestamp = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
export function checkPassword(value, salt, expected) {
  return timingSafeEqual(passwordHash(value, salt), expected);
}
export function inventory(b) {
  const out = {};
  for (const k of ['name','assetTag','manufacturer','model','serial','owner']) {
    if (typeof b[k] !== 'string' || b[k].length > 160) throw Error('Campos de inventário inválidos.');
    out[k] = b[k].trim();
  }
  if (!out.name || !out.assetTag) throw Error('Nome e patrimônio são obrigatórios.');
  return out;
}
export function report(b, now = Date.now()) {
  if (!['available','denied','disabled','unavailable','timeout','error','paused','waiting-session'].includes(b.status)) throw Error('Status inválido.');
  const observed = timestamp(b.observedAt);
  if (!Number.isFinite(observed) || observed > now + 120000 || observed < now - 86400000) throw Error('Horário inválido (máximo 24h de atraso e 2min no futuro).');
  const result = { status:b.status, observedAt:new Date(observed).toISOString(), receivedAt:new Date(now).toISOString() };
  if (b.status === 'available') {
    const { latitude,longitude,accuracyMeters } = b;
    if (![latitude,longitude,accuracyMeters].every(Number.isFinite) || Math.abs(latitude)>90 || Math.abs(longitude)>180 || accuracyMeters<=0 || accuracyMeters>20040000) throw Error('Coordenadas ou precisão inválidas.');
    const measured = timestamp(b.measuredAt);
    if (!Number.isFinite(measured) || measured>observed+120000 || measured<observed-86400000) throw Error('Horário da medição inválido.');
    const source=b.source??'Legacy';
    if(!['WiFi','Satellite','Cellular','IPAddress','Obfuscated','Legacy'].includes(source))throw Error('Origem de localização não aceita. Posições manuais ou desconhecidas não são medições atuais.');
    result.location = { latitude,longitude,accuracyMeters,measuredAt:new Date(measured).toISOString(),source };
  } else if (['latitude','longitude','accuracyMeters','measuredAt'].some(k=>b[k]!=null)) throw Error('Status sem localização não aceita coordenadas.');
  if(b.hardware!=null)result.hardware=hardware(b.hardware,now);
  return result;
}
export function publicDevice(d, seconds, now=Date.now()) {
  const { tokenHash, ...safe } = d;
  return {...safe, online:!!d.receivedAt && now-Date.parse(d.receivedAt)<seconds*1000};
}
