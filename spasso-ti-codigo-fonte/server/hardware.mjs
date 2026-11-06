import {isIP} from 'node:net';
const placeholders=/^(default string|to be filled by o.?e.?m.?|unknown|none|not applicable|system (serial number|product name|manufacturer)|0+)$/i;
function text(v,max=160){if(v==null)return '';if(typeof v!=='string'||v.length>max)throw Error('Texto de inventário inválido.');v=v.trim();return placeholders.test(v)?'':v;}
function number(v){if(v==null)return null;if(!Number.isSafeInteger(v)||v<0)throw Error('Tamanho de hardware inválido.');return v;}
function list(v,max){if(v==null)return [];if(!Array.isArray(v)||v.length>max)throw Error('Lista de inventário inválida.');return v;}
export function hardware(v,now=Date.now()){
 if(v==null)return null;if(typeof v!=='object'||Array.isArray(v))throw Error('Inventário inválido.');
 const measured=Date.parse(v.collectedAt);if(!Number.isFinite(measured)||measured>now+120000||measured<now-86400000)throw Error('Data do inventário inválida.');
 const result={collectedAt:new Date(measured).toISOString()};
 for(const key of ['remoteAccessState','remoteAccessError','rustdeskId','hostname','manufacturer','model','serial','serialSource','serialStatus','systemUuid','baseboardSerial','biosVersion','osName','osVersion','osBuild','cpu','agentVersion'])result[key]=text(v[key]);
 if(result.rustdeskId&&!/^[0-9]{6,16}$/.test(result.rustdeskId))throw Error('ID RustDesk inválido.');
 result.ramBytes=number(v.ramBytes);
 result.disks=list(v.disks,32).map(d=>({name:text(d.name),sizeBytes:number(d.sizeBytes),freeBytes:number(d.freeBytes)}));
 result.network=list(v.network,32).map(n=>({name:text(n.name),mac:text(n.mac,32),addresses:list(n.addresses,32).map(ip=>{if(typeof ip!=='string'||!isIP(ip))throw Error('Endereço de rede inválido.');return ip;})}));
 result.sessions=list(v.sessions,64).map(s=>({user:text(s.user),sessionId:number(s.sessionId),state:text(s.state,32)}));
 result.errors=list(v.errors,16).map(e=>text(e,240));return result;
}
