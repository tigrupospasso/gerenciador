import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {WebSocketServer,createWebSocketStream} from 'ws';
const digest=s=>createHash('sha256').update(s).digest('hex');
const secret=()=>randomBytes(32).toString('base64url');
// A bounded, opaque transport for the fixed local UltraVNC service. No arbitrary destination API.
export class RemoteRelay{
 constructor(verify,{maxSessions=4,maxBytes=8589934592,maxDurationMs=7200000,pollMs=20000,browserAuthorize=null}={}){
  this.verify=verify;this.maxSessions=maxSessions;this.maxBytes=maxBytes;this.maxDurationMs=maxDurationMs;this.pollMs=pollMs;
  this.browserAuthorize=browserAuthorize;this.sessions=new Map();this.polls=new Map();this.seen=new Map();this.closed=false;
  this.wss=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:65536,clientTracking:false});
  this.timer=setInterval(()=>void this.sweep(),10000);this.timer.unref();
 }
 ready(id){return !this.closed&&(this.seen.get(id)??0)>Date.now()-45000;}
 async poll(id,tokenHash,signal){
  if(this.closed)return [];
  this.seen.set(id,Date.now());this.polls.get(id)?.finish([]);
  const queued=[...this.sessions.values()].filter(s=>s.deviceId===id&&s.agentGrant&&!s.delivered);
  if(queued.length){return queued.map(s=>this.deliver(s,tokenHash));}
  return new Promise(resolve=>{
   let timer;
   const finish=value=>{clearTimeout(timer);signal?.removeEventListener('abort',aborted);if(this.polls.get(id)?.finish===finish)this.polls.delete(id);resolve(value);};
   const aborted=()=>finish([]);this.polls.set(id,{tokenHash,finish});
   timer=setTimeout(()=>{this.seen.set(id,Date.now());finish([]);},this.pollMs);signal?.addEventListener('abort',aborted,{once:true});if(signal?.aborted)aborted();
  });
 }
 deliver(s,tokenHash){s.delivered=true;s.deviceTokenHash=tokenHash;const grant=s.agentGrant;s.agentGrant=null;return {id:s.id,token:grant,expiresAt:new Date(s.joinDeadline).toISOString()};}
 async create(context){
  if(this.closed||!this.ready(context.deviceId))throw Error('O agente ainda não está conectado ao acesso pela internet. Aguarde ou atualize o agente.');
  if(this.sessions.size>=this.maxSessions)throw Error('Limite de conexões simultâneas atingido. Encerre uma sessão e tente novamente.');
  if([...this.sessions.values()].some(s=>s.deviceId===context.deviceId))throw Error('Este equipamento já tem uma conexão aberta ou sendo preparada. Aguarde ou encerre a sessão anterior.');
  const id=randomUUID(),viewer=secret(),agent=secret();
  const value={...context,id,viewerHash:digest(viewer),agentHash:digest(agent),agentGrant:agent,delivered:false,joinDeadline:Date.now()+60000,expires:Date.now()+this.maxDurationMs,bytes:0,sides:{},claimed:{},alive:{},checking:false};
  this.sessions.set(id,value);const pending=this.polls.get(context.deviceId);if(pending)pending.finish([this.deliver(value,pending.tokenHash)]);
  return {id,token:viewer};
 }
 drop(id){const s=this.sessions.get(id);if(!s)return;this.sessions.delete(id);for(const ws of Object.values(s.sides)){try{ws.terminate();}catch{}}for(const stream of Object.values(s.streams??{}))stream.destroy();}
 revokeSession(key){for(const s of this.sessions.values())if(s.sessionKey===key)this.drop(s.id);}
 revokeUser(id){for(const s of this.sessions.values())if(s.userId===id)this.drop(s.id);}
 async upgrade(req,socket,head){
  const deny=()=>{if(!socket.destroyed)socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');};
  socket.on('error',()=>{});socket.setTimeout(10000,()=>socket.destroy());
  try{
   const match=/^\/api\/remote\/tunnel\/([a-f0-9-]{36})\/(viewer|agent)$/.exec(req.url??'');if(!match)return deny();
   const [,id,side]=match,s=this.sessions.get(id);if(!s||s.joinDeadline<Date.now()||s.claimed[side])return deny();
   if(req.headers.origin){
    if(side!=='viewer'||!this.browserAuthorize||!await this.browserAuthorize(req,s))return deny();
   }else{
    const auth=req.headers.authorization??'',grant=side==='agent'?req.headers['x-spasso-relay-token']:auth.slice(7);
    if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth)||typeof grant!=='string'||!(/^[A-Za-z0-9_-]{43}$/).test(grant)||digest(grant)!==s[side+'Hash'])return deny();
    if(side==='agent'&&digest(auth.slice(7))!==s.deviceTokenHash)return deny();
   }
   if(s.claimed[side])return deny();
   s.claimed[side]=true;
   if(!await this.verify(s)||!this.sessions.has(id)||socket.destroyed){this.drop(id);return deny();}
   socket.setTimeout(0);this.wss.handleUpgrade(req,socket,head,ws=>{
    if(!this.sessions.has(id)){ws.terminate();return;}
    s.sides[side]=ws;s.alive[side]=true;ws.pause();
    ws.on('pong',()=>s.alive[side]=true);ws.on('error',()=>this.drop(id));ws.on('close',()=>this.drop(id));
    ws.on('message',(data,binary)=>{s.bytes+=data.length;if(!binary||s.bytes>this.maxBytes)this.drop(id);});
    if(s.sides.viewer&&s.sides.agent){
     s.streams={viewer:createWebSocketStream(s.sides.viewer,{highWaterMark:65536}),agent:createWebSocketStream(s.sides.agent,{highWaterMark:65536})};
     for(const stream of Object.values(s.streams))stream.on('error',()=>this.drop(id));
     s.streams.viewer.pipe(s.streams.agent);s.streams.agent.pipe(s.streams.viewer);
     for(const peer of Object.values(s.sides))peer.resume();
     console.info('audit: remote relay connected',s.userId,s.deviceId,s.id);
    }
   });
  }catch{deny();}
 }
 async sweep(){
  const now=Date.now();for(const [id,seen]of this.seen)if(seen<now-90000)this.seen.delete(id);
  for(const s of this.sessions.values()){
   if(s.expires<now||(!s.streams&&s.joinDeadline<now)){this.drop(s.id);continue;}
   if(s.checking)continue;s.checking=true;
   try{if(!await this.verify(s)){this.drop(s.id);continue;}
    for(const [side,ws]of Object.entries(s.sides)){if(s.alive[side]===false){this.drop(s.id);break;}s.alive[side]=false;if(ws.readyState===1)ws.ping();}
   }catch{this.drop(s.id);}finally{s.checking=false;}
  }
 }
 close(){this.closed=true;clearInterval(this.timer);for(const id of this.sessions.keys())this.drop(id);for(const poll of this.polls.values())poll.finish([]);this.polls.clear();this.wss.close();}
}
