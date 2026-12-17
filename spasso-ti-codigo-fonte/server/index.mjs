import {Quotations} from './quotations.mjs';
import {quotationWorkbook} from './quotation-export.mjs';
import {RemoteRelay} from './remote-relay.mjs';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MemoryStore,PgStore } from './store.mjs';
import { hash,token,inventory,report,publicDevice } from './domain.mjs';
import { MemoryUsers,PgUsers,email,secret,fields as userFields,credentials,verify,publicUser } from './users.mjs';
import {Enrollments,enrollmentFields} from './enrollment.mjs';
import {SupportRequests} from './support.mjs';
import {AddressLookup} from './address.mjs';
import {RemoteAccessVault} from './remote-access.mjs';
import {RemoteSettings,rustdeskClient} from './remote.mjs';
import {DeviceManager} from './devices.mjs';
export async function createApp(config, store) {
  secret(config.password);email(config.email);
  if(!/^https?:\/\//.test(config.origin)) throw Error('PUBLIC_ORIGIN inválida.');
  if(config.production && !config.origin.startsWith('https://')) throw Error('Produção exige HTTPS.');
  const addresses=config.addressLookup??new AddressLookup({endpoint:config.geocoderUrl,enabled:config.geocoderEnabled??true,origin:config.origin});
  const sessions=new Map(), buckets=new Map(), remoteTickets=new Map();
  await store.init();
  const users=store.users??(store.pool?new PgUsers(store.pool):new MemoryUsers());store.users=users;
  await users.init();await users.bootstrap(config.email,config.password);
  const deviceManager=store.deviceManager??new DeviceManager(store);store.deviceManager=deviceManager;await deviceManager.init();
  const quotations=new Quotations(store,config.productLookup);await quotations.init();
  const remote=new RemoteSettings(store,config.remoteDefault);
  const remoteAccess=new RemoteAccessVault(store,config.remoteAccessKey);await remoteAccess.init();
  const relay=new RemoteRelay(async info=>{
    const active=sessions.get(info.sessionKey),u=await users.byId(info.userId),p=await remote.get();
    if(!active||active.expires<Date.now()||!u?.active||u.role!=='admin'||u.version!==info.version||!p.enabled||!p.unattended||p.provider!=='ultravnc'||p.scope!=='internet')return false;
    if(info.deviceTokenHash){const d=await store.connection(info.deviceTokenHash);if(d?.id!==info.deviceId)return false;}
    return remoteAccess.approved(info.deviceId,p,info.revision);
  },{...config.relayOptions,browserAuthorize:async(req,info)=>{
    if(req.headers.origin!==config.origin)return false;const cookie=(req.headers.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith('assettrack='))?.slice(11);
    return !!cookie&&hash(cookie)===info.sessionKey;
  }});
  const enrollments=new Enrollments(store,deviceManager);await enrollments.init();
  const support=new SupportRequests(store);await support.init();
  function limit(key,max) {
    const now=Date.now(); if(buckets.size>10000) for(const [k,v] of buckets) if(v.until<now)buckets.delete(k);
    const b=buckets.get(key); if(!b || b.until<now){buckets.set(key,{n:1,until:now+60000});return true;} return ++b.n<=max;
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self' ${new URL(config.origin).origin.replace(/^http/,'ws')}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`);
    const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));};
    try {
      const path=new URL(req.url,'http://local').pathname, method=req.method;
      const body=async()=>{let data=''; for await(const chunk of req){data+=chunk;if(Buffer.byteLength(data)>16384)throw Error('body');}try{return JSON.parse(data);}catch{throw Error('JSON inválido.');}};
      if(path==='/healthz' && method==='GET')return send(200,{status:'ok'});
      if(path.startsWith('/api/')) {
        if(!limit('all:'+req.socket.remoteAddress,600))return send(429,{error:'Limite de requisições.'});
        if(method!=='GET' && !['/api/remote/redeem','/api/agent/report','/api/agent/enroll','/api/agent/reinstall','/api/install/check','/api/agent/remote-access/provision','/api/agent/remote-access/confirm','/api/agent/remote-access/error'].includes(path) && req.headers.origin!==config.origin)return send(403,{error:'Origem inválida.'});
        if(path==='/api/install/check' && method==='POST'){const b=await body();return await enrollments.inspect(b.code)?send(200,{valid:true}):send(401,{code:'install_link_invalid',error:'O link expirou ou já foi utilizado. Gere um novo link no portal.'});}
        if(path==='/api/agent/connection' && method==='GET'){const auth=req.headers.authorization??'';if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth))return send(401,{error:'Credencial inválida.'});const device=await store.connection(hash(auth.slice(7)));return device?send(200,{device}):send(401,{code:'device_token_invalid',error:'Credencial revogada ou equipamento removido.'});}
        if(path==='/api/install/download' && method==='POST'){
          if(!limit('download:'+req.socket.remoteAddress,6))return send(429,{error:'Aguarde um minuto.'});
          const b=await body();if(!await enrollments.inspect(b.code))return send(401,{error:'Link inválido, expirado ou já utilizado.'});
          if(config.installerEnabled===false)return send(503,{error:'Servidor em modo local. Configure um endereco HTTPS externo antes de instalar agentes.'});
          let binary;try{binary=await readFile(new URL('../downloads/SpassoTI.Setup.exe',import.meta.url));}catch{return send(503,{error:'O instalador desta versão ainda não foi publicado pelo administrador.'});}
          res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="SpassoTI-'+b.code+'.exe"'});res.end(binary);return;
        }
        if(path==='/api/remote/redeem'&&method==='POST'){
          if(!limit('remote-redeem:'+req.socket.remoteAddress,15))return send(429,{error:'Aguarde um minuto.'});
          const b=await body();if(!/^[A-Za-z0-9_-]{43}$/.test(b.ticket??''))return send(401,{error:'Código inválido.'});
          const key=hash(b.ticket),t=remoteTickets.get(key);remoteTickets.delete(key);
          if(!t||t.expires<Date.now()||!sessions.has(t.sessionKey)||sessions.get(t.sessionKey).expires<Date.now())return send(401,{error:'Código expirado ou já utilizado. Clique novamente em Conectar no portal.'});
          const u=await users.byId(t.userId);if(!u?.active||u.role!=='admin'||u.version!==t.version)return send(403,{error:'Acesso administrativo alterado.'});
          const d=(await store.list()).find(d=>d.id===t.deviceId),p=await remote.get();if(!d||!publicDevice(d,config.onlineSeconds).online||!p.enabled||!p.unattended||p.provider!=='ultravnc')return send(409,{error:'Equipamento indisponível.'});
          const value=await remoteAccess.session(d.id,u.id,p,d);if(!value||value.revision!==t.revision)return send(409,{error:'A credencial foi alterada. Clique novamente em Conectar.'});
          const still=await users.byId(t.userId);if(!still?.active||still.role!=='admin'||still.version!==t.version||!sessions.has(t.sessionKey))return send(403,{error:'Acesso administrativo alterado.'});
          let tunnel;if(value.transport==='relay')tunnel=await relay.create({deviceId:d.id,userId:u.id,version:t.version,sessionKey:t.sessionKey,revision:t.revision});
          console.info('audit: ultravnc ticket redeemed',u.id,d.id);return send(200,{...value,name:d.name,...(tunnel?{tunnel}:{})});
        }
        if(path==='/api/agent/remote-tunnels'&&method==='GET'){
          const auth=req.headers.authorization??'';if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth))return send(401,{error:'Credencial inválida.'});
          const tokenHash=hash(auth.slice(7)),d=await store.connection(tokenHash);if(!d)return send(401,{error:'Credencial revogada.'});
          const p=await remote.get();if(!p.enabled||p.provider!=='ultravnc'||p.scope!=='internet')return send(200,{enabled:false,tunnels:[]});
          if(req.headers['x-spasso-agent-version']!=='0.12.0')return send(409,{error:'Atualize o agente para acesso pela internet.'});
          const abort=new AbortController();res.once('close',()=>abort.abort());const jobs=await relay.poll(d.id,tokenHash,abort.signal);if(!res.destroyed)return send(200,{enabled:true,tunnels:jobs});return;
        }
        if(path==='/api/agent/remote-config' && method==='GET'){
          const auth=req.headers.authorization??'';if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth)||!await store.connection(hash(auth.slice(7))))return send(401,{error:'Credencial inválida.'});
          return send(200,{...await remote.get(),client:rustdeskClient});
        }
        if(['/api/agent/remote-access/provision','/api/agent/remote-access/confirm','/api/agent/remote-access/error'].includes(path)&&method==='POST'){
          const auth=req.headers.authorization??'';if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth))return send(401,{error:'Credencial inválida.'});const d=await store.connection(hash(auth.slice(7)));if(!d)return send(401,{error:'Credencial revogada.'});
          const policy=await remote.get();if(!policy.enabled||!policy.unattended)return send(200,{enabled:false,provider:policy.provider??'rustdesk'});if(!remoteAccess.available)return send(503,{error:'Chave de proteção do acesso remoto não configurada.'});
          if(policy.provider==='ultravnc'&&req.headers['x-spasso-remote-provider']!=='ultravnc')return send(200,{enabled:false});
          if(policy.provider==='ultravnc'&&policy.scope==='internet'&&req.headers['x-spasso-agent-version']!=='0.12.0')return send(200,{enabled:false,provider:'ultravnc'});
          if(path.endsWith('/provision'))return send(200,await remoteAccess.provision(d.id,policy));
          const b=await body();if(path.endsWith('/confirm')&&((b.provider==='ultravnc')!==(policy.provider==='ultravnc')||(policy.provider==='ultravnc'&&policy.scope==='internet'&&b.transport!=='relay')))return send(409,{error:'Provedor remoto alterado.'});const ok=path.endsWith('/confirm')?await remoteAccess.confirm(d.id,b):await remoteAccess.failure(d.id,b);return ok?send(200,{ok:true}):send(409,{error:'Configuração de acesso substituída. Tente novamente.'});
        }
        if(path==='/api/agent/capabilities' && method==='GET')return send(200,{version:'0.7',build:'0.13.1',internetRemote:true,ultravnc:true,rustdesk:true,unattended:true,freshEnrollmentWithStaleConfig:true,installerRecovery:true,locationSources:true,backgroundHeartbeat:true,hardware:true,quickAssist:true});
        if(path==='/api/agent/reinstall' && method==='POST'){
          const auth=req.headers.authorization??'';if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth))return send(401,{error:'Credencial inválida.'});
          const b=await body();if(!await enrollments.inspect(b.code))return send(401,{code:'install_link_invalid',error:'O link expirou ou já foi utilizado. Gere um novo link.'});const d=await enrollments.reinstall(b.code,hash(auth.slice(7)));if(!d)return send(409,{code:'existing_binding_invalid',error:'A credencial antiga não é mais aceita. Use Atualizar agente no equipamento do portal.'});
          console.info('audit: agent reinstall',d.id);return send(200,{device:d});
        }
        if(path==='/api/agent/enroll' && method==='POST'){
          if(!limit('enroll:'+req.socket.remoteAddress,15))return send(429,{error:'Aguarde um minuto antes de tentar vincular novamente.'});
          const b=await body();const result=await enrollments.redeem(b.code,b);
          if(!result)return send(401,{error:'Link inválido, expirado ou já utilizado. Gere outro no portal.'});
          console.info('audit: agent enrolled',result.device.id);return send(201,result);
        }
        if(path==='/api/login' && method==='POST') {
          // Global bound also protects the password KDF behind a reverse proxy.
          if(!limit('login',10))return send(429,{error:'Aguarde um minuto.'});
          const b=await body();
          const user=typeof b?.email==='string'?await users.byEmail(b.email.trim().toLowerCase()):null;
          if(!verify(user,b?.password))return send(401,{error:'Credenciais inválidas.'});
          for(const [k,s] of sessions)if(s.expires<Date.now())sessions.delete(k);
          const id=token(),csrf=token();sessions.set(hash(id),{csrf,userId:user.id,version:user.version,expires:Date.now()+28800000});
          res.setHeader('Set-Cookie',`assettrack=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${config.production?'; Secure':''}`);
          console.info('audit: login',user.id);return send(200,{csrf});
        }
        if(path==='/api/agent/report' && method==='POST') {
          const auth=req.headers.authorization??'';
          if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth))return send(401,{error:'Token inválido.'});
          if(!limit('agent:'+hash(auth),30))return send(429,{error:'Aguarde.'});
          const r=report(await body());
          if(!await store.ingest(hash(auth.slice(7)),r))return send(401,{error:'Token revogado ou inválido.'});
          return send(200,{receivedAt:r.receivedAt,supportRequests:await support.deliver(hash(auth.slice(7)))});
        }
        const cookie=(req.headers.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith('assettrack='))?.slice(11);
        const session=cookie && sessions.get(hash(cookie));
        if(!session || session.expires<Date.now())return send(401,{error:'Faça login novamente.'});
        const currentUser=await users.byId(session.userId);
        if(!currentUser?.active || currentUser.version!==session.version){sessions.delete(hash(cookie));return send(401,{error:'Acesso alterado. Faça login novamente.'});}
        if(method!=='GET' && req.headers['x-csrf-token']!==session.csrf)return send(403,{error:'Sessão inválida.'});
        if(path==='/api/session' && method==='GET')return send(200,{csrf:session.csrf,email:currentUser.email,user:publicUser(currentUser),installerReady:config.installerEnabled!==false,store:config.store});
        if(path==='/api/logout' && method==='POST'){sessions.delete(hash(cookie));relay.revokeSession(hash(cookie));res.setHeader('Set-Cookie','assettrack=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return send(200,{ok:true});}
        if(path==='/api/me/password' && method==='POST'){
          const b=await body();if(!verify(currentUser,b.currentPassword))return send(400,{error:'Senha atual incorreta.'});
          await users.password(currentUser.id,credentials(b.password),currentUser.version);await remoteAccess.revokeUser(currentUser.id);
          console.info('audit: own password changed',currentUser.id);return send(200,{ok:true,relogin:true});
        }
        if(path==='/api/quotations'){
          if(method==='GET')return send(200,await quotations.list());
          if(currentUser.role!=='admin')return send(403,{error:'Somente administradores podem alterar cotações.'});
          if(method==='POST')return send(201,await quotations.create(await body(),currentUser));
          return send(405,{error:'Método inválido.'});
        }
        const qm=path.match(/^\/api\/quotations\/([a-f0-9-]{36})(?:\/(items|refresh|excel|duplicate|status)(?:\/([a-f0-9-]{36}))?)?$/);
        if(qm){
          const [,id,action,itemId]=qm;
          if(method==='GET'&&(!action||action==='excel')){
            const q=await quotations.get(id);if(!q)return send(404,{error:'Cotação não encontrada.'});
            if(action==='excel'){const data=await quotationWorkbook(q);res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="SpassoTI-Cotacao-'+id.slice(0,8)+'.xlsx"'});res.end(data);return;}
            return send(200,q);
          }
          if(currentUser.role!=='admin')return send(403,{error:'Somente administradores podem alterar cotações.'});
          if(!['POST','DELETE'].includes(method))return send(405,{error:'Método inválido.'});
          const b=await body();let q;
          if(action==='duplicate'&&method==='POST'){q=await quotations.duplicate(id,currentUser);return q?send(201,q):send(404,{error:'Cotação não encontrada.'});}
          if(action==='status'&&method==='POST')q=await quotations.setStatus(id,b);
          else if(!action&&method==='POST')q=await quotations.update(id,b);
          else if(!action&&method==='DELETE'){const removed=await quotations.remove(id,b.revision);return removed?send(200,{ok:true}):send(404,{error:'Cotação não encontrada.'});}
          else if(action==='items'&&!itemId&&method==='POST'){
            if(!limit('quote-fetch:'+currentUser.id,20))return send(429,{error:'Aguarde um minuto antes de consultar mais lojas.'});
            if(!await quotations.get(id))return send(404,{error:'Cotação não encontrada.'});q=await quotations.add(id,b);
          }
          else if(action==='items'&&itemId)q=method==='DELETE'?await quotations.removeItem(id,itemId,b):await quotations.editItem(id,itemId,b);
          else if(action==='refresh'&&method==='POST'){
            if(!limit('quote-refresh:'+currentUser.id,30))return send(429,{error:'Aguarde um minuto antes de atualizar mais preços.'});
            q=await quotations.refresh(id,b);
          }
          else return send(405,{error:'Método inválido.'});
          return q?send(200,q):send(404,{error:'Cotação não encontrada.'});
        }
        if(path==='/api/devices' && method==='GET')return send(200,(await store.list()).map(d=>publicDevice(d,config.onlineSeconds)));
        const addressMatch=path.match(/^\/api\/devices\/([a-f0-9-]{36})\/address$/);
        if(addressMatch && method==='GET'){
          if(!limit('address:'+currentUser.id,30))return send(429,{error:'Aguarde para consultar outro endereço.'});
          const d=(await store.list()).find(d=>d.id===addressMatch[1]);if(!d)return send(404,{error:'Equipamento não encontrado.'});
          return send(200,{...await addresses.lookup(d.location),position:d.location?{latitude:d.location.latitude,longitude:d.location.longitude,measuredAt:d.location.measuredAt}:null});
        }
        if(currentUser.role!=='admin')return send(403,{error:'Este recurso exige perfil Administrador.'});
        if(path==='/api/settings/remote' && method==='GET')return send(200,await remote.get());
        if(path==='/api/settings/remote' && method==='POST'){const input=await body();if(input.unattended&&!remoteAccess.available)return send(503,{error:'Adicione REMOTE_ACCESS_KEY no ambiente do servidor antes de habilitar este modo.'});const value=await remote.set(input);console.info('audit: remote settings changed',currentUser.id);return send(200,value);}
        const accessMatch=path.match(/^\/api\/devices\/([a-f0-9-]{36})\/(remote-access|remote-session|remote-access-rotate|remote-browser-session)$/);
        if(accessMatch){
          const d=(await store.list()).find(d=>d.id===accessMatch[1]);if(!d)return send(404,{error:'Equipamento não encontrado.'});
          if(accessMatch[2]==='remote-access'&&method==='GET'){const p=await remote.get(),status=await remoteAccess.status(d.id,p);return send(200,{...status,...(p.scope==='internet'?{transport:'relay',relayOnline:relay.ready(d.id)}:{}),agentVersion:d.hardware?.agentVersion??'',online:publicDevice(d,config.onlineSeconds).online,diagnostic:{state:d.hardware?.remoteAccessState??'',error:d.hardware?.remoteAccessError??''}});}
          if(method!=='POST')return send(405,{error:'Método inválido.'});
          const policy=await remote.get();if(!policy.enabled||!policy.unattended)return send(409,{error:'Acesso não supervisionado desativado.'});if(!remoteAccess.available)return send(503,{error:'Chave de proteção não configurada.'});
          if(accessMatch[2]==='remote-access-rotate'){await remoteAccess.rotate(d.id);console.info('audit: remote credential rotation queued',currentUser.id,d.id);return send(200,{state:'pending'});}
          if(!['remote-session','remote-browser-session'].includes(accessMatch[2]))return send(405,{error:'Método inválido.'});
          if(!limit('remote-session:'+currentUser.id,15))return send(429,{error:'Aguarde antes de abrir outra conexão.'});
          if(!publicDevice(d,config.onlineSeconds).online)return send(409,{error:'Equipamento offline. Aguarde o próximo contato.'});
          if(policy.scope==='internet'&&!relay.ready(d.id))return send(409,{error:'O agente ainda não está disponível para acesso pela internet. Atualize para 0.12.0 e aguarde.'});
          const value=await remoteAccess.session(d.id,currentUser.id,policy,d);if(!value)return send(409,{error:'O agente ainda não confirmou o acesso não supervisionado. Atualize o agente e aguarde o próximo contato.'});const still=await users.byId(currentUser.id);if(!still?.active||still.role!=='admin'||still.version!==session.version)return send(403,{error:'Acesso administrativo alterado. Faça login novamente.'});if(accessMatch[2]==='remote-browser-session'){
            if(value.transport!=='relay')return send(409,{error:'Selecione acesso pela internet para usar o atendimento no navegador.'});
            const tunnel=await relay.create({deviceId:d.id,userId:currentUser.id,version:session.version,sessionKey:hash(cookie),revision:value.revision});
            console.info('audit: browser remote requested',currentUser.id,d.id,tunnel.id);return send(200,{id:tunnel.id,password:value.password.slice(0,8),name:d.name});
          }
          if(value.provider==='ultravnc'){
            for(const [k,t]of remoteTickets)if(t.expires<Date.now())remoteTickets.delete(k);
            if(remoteTickets.size>=1000)return send(429,{error:'Muitas conexões pendentes.'});
            const ticket=token();remoteTickets.set(hash(ticket),{deviceId:d.id,userId:currentUser.id,version:session.version,sessionKey:hash(cookie),revision:value.revision,expires:Date.now()+45000});
            console.info('audit: ultravnc ticket issued',currentUser.id,d.id);return send(200,{uri:'spassoti://connect/'+ticket});
          }console.info('audit: unattended credential issued',currentUser.id,d.id);return send(200,value);
        }
        const endRemote=path.match(/^\/api\/remote\/sessions\/([a-f0-9-]{36})\/end$/);
        if(endRemote&&method==='POST'){const active=relay.sessions.get(endRemote[1]);if(active&&(active.userId!==currentUser.id||active.sessionKey!==hash(cookie)))return send(403,{error:'Conexão de outra sessão.'});relay.drop(endRemote[1]);return send(200,{ok:true});}
        const supportMatch=path.match(/^\/api\/devices\/([a-f0-9-]{36})\/support$/);
        if(supportMatch && method==='POST'){
          const d=(await store.list()).find(d=>d.id===supportMatch[1]);if(!d)return send(404,{error:'Equipamento não encontrado.'});
          if(!publicDevice(d,config.onlineSeconds).online)return send(409,{error:'Equipamento offline. Aguarde o próximo contato.'});
          if(!limit('support:'+d.id,2))return send(429,{error:'Uma solicitação já foi enviada. Aguarde um minuto.'});
          const request=await support.create(d.id,currentUser.id,Date.now(),(await remote.get()).enabled?'rustdesk':'quick-assist');console.info('audit: support requested',currentUser.id,d.id,request.id);return send(201,request);
        }
        if(path==='/api/settings/numbering' && method==='GET')return send(200,await deviceManager.getSettings());
        if(path==='/api/settings/numbering' && method==='POST'){await deviceManager.setSettings(await body());return send(200,await deviceManager.getSettings());}
        const deviceMatch=path.match(/^\/api\/devices\/([a-f0-9-]{36})$/);
        if(deviceMatch && method==='POST'){const d=await deviceManager.update(deviceMatch[1],await body());if(!d)return send(404,{error:'Equipamento não encontrado.'});console.info('audit: device updated',currentUser.id,d.id);return send(200,d);}
        if(deviceMatch && method==='DELETE'){if(!await deviceManager.remove(deviceMatch[1]))return send(404,{error:'Equipamento não encontrado.'});await remoteAccess.remove(deviceMatch[1]);console.info('audit: device deleted',currentUser.id,deviceMatch[1]);return send(200,{ok:true});}
        if(path==='/api/enrollments' && method==='POST'){
          const preset=enrollmentFields(await body());if(preset.deviceId&&!(await store.list()).some(d=>d.id===preset.deviceId))return send(404,{error:'Equipamento não encontrado.'});const {code,expiresAt}=await enrollments.create(preset);
          return send(201,{link:new URL('/install#pair='+code,config.origin).toString(),expiresAt});
        }
        if(path==='/api/users' && method==='GET')return send(200,(await users.list()).map(publicUser));
        if(path==='/api/users' && method==='POST'){
          const b=await body();const u=await users.create(userFields(b),credentials(b.password));
          console.info('audit: user created',currentUser.id,u.id);return send(201,publicUser(u));
        }
        const userMatch=path.match(/^\/api\/users\/([a-f0-9-]{36})(\/password)?$/);
        if(userMatch && method==='POST'){
          const target=await users.byId(userMatch[1]);if(!target)return send(404,{error:'Usuário não encontrado.'});
          const b=await body();
          if(userMatch[2]){
            if(target.id===currentUser.id && !verify(currentUser,b.currentPassword))return send(400,{error:'Para trocar sua senha, use Minha senha e informe a senha atual.'});
            await users.password(target.id,credentials(b.password),target.version);await remoteAccess.revokeUser(target.id);
            console.info('audit: password reset',currentUser.id,target.id);return send(200,{ok:true,relogin:target.id===currentUser.id});
          }
          const updated=await users.update(target.id,userFields(b));if(!updated.active||updated.role!=='admin')await remoteAccess.revokeUser(target.id);
          console.info('audit: access updated',currentUser.id,target.id);return send(200,publicUser(updated));
        }
        if(path==='/api/devices' && method==='POST'){
          const fields=await body(),secret=token(); const d=await deviceManager.create(fields,hash(secret));
          console.info('audit: device created',d.id);return send(201,{...publicDevice(d,config.onlineSeconds),token:secret});
        }
        const match=path.match(/^\/api\/devices\/([a-f0-9-]{36})\/token$/);
        if(match && method==='POST'){const secret=token();if(!await store.rotate(match[1],hash(secret)))return send(404,{error:'Equipamento não encontrado.'});console.info('audit: token rotated',match[1]);return send(200,{token:secret});}
        return send(404,{error:'Rota não encontrada.'});
      }
      const novnc=path.match(/^\/vendor\/novnc\/((?:core|vendor)\/[a-zA-Z0-9_./-]+\.js)$/);
      if(method==='GET'&&novnc&&!novnc[1].split('/').includes('..')){try{const data=await readFile(new URL('../node_modules/@novnc/novnc/'+novnc[1],import.meta.url));res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(data);return;}catch{return send(404,{error:'Recurso ausente.'});}}
      const assets={'/quotations.js':['../web/quotations.js','text/javascript'],'/quotations.css':['../web/quotations.css','text/css'],'/quotation-report':['../web/quotation-report.html','text/html'],'/quotation-report.js':['../web/quotation-report.js','text/javascript'],'/remote':['../web/remote.html','text/html'],'/remote.js':['../web/remote.js','text/javascript'],'/remote.css':['../web/remote.css','text/css'],'/report':['../web/report.html','text/html'],'/report.js':['../web/report.js','text/javascript'],'/report.css':['../web/report.css','text/css'],'/installer.js':['../web/installer.js','text/javascript'],'/install':['../web/install.html','text/html'],'/install.js':['../web/install.js','text/javascript'],'/inventory.js':['../web/inventory.js','text/javascript'],'/inventory.css':['../web/inventory.css','text/css'],'/':['../web/index.html','text/html'],'/logo-spasso.png':['../web/logo-spasso.png','image/png'],'/app.js':['../web/app.js','text/javascript'],'/users.js':['../web/users.js','text/javascript'],'/devices.js':['../web/devices.js','text/javascript'],'/style.css':['../web/style.css','text/css'],'/users.css':['../web/users.css','text/css'],'/devices.css':['../web/devices.css','text/css'],'/vendor/leaflet.js':['../node_modules/leaflet/dist/leaflet.js','text/javascript'],'/vendor/leaflet.css':['../node_modules/leaflet/dist/leaflet.css','text/css']};
      if(method!=='GET' || !assets[path])return send(404,{error:'Não encontrado.'});
      const [file,type]=assets[path]; try{const data=await readFile(new URL(file,import.meta.url));res.writeHead(200,{'Content-Type':type+(type.startsWith('image/')?'':'; charset=utf-8')});res.end(data);}catch{return send(404,{error:'Recurso ausente; instale dependências para habilitar mapa.'});}
    }catch(e){
      if(e.status===409)return send(409,{error:e.message});
      if(e.code==='23505' || e.message==='duplicate')return send(409,{error:e.constraint?.includes('app_users')?'E-mail já cadastrado.':e.constraint==='devices_name'?'Nome já cadastrado. Escolha outro ou deixe automático.':'Patrimônio já cadastrado.'});
      if(e.message==='body')return send(413,{error:'Corpo muito grande.'});
      if(!e.code && !e.stack?.includes('node_modules'))return send(400,{error:e.message});
      console.error('request failed',e.code??'internal');return send(500,{error:'Erro interno.'});
    }
  });
  server.on('upgrade',(req,socket,head)=>{if(!limit('ws:'+req.socket.remoteAddress,120)){socket.destroy();return;}void relay.upgrade(req,socket,head);});
  const close=server.close.bind(server);server.close=(callback)=>{relay.close();server.closeIdleConnections();return close(callback);};
  server.requestTimeout=15000;server.headersTimeout=10000;
  return server;
}
if(process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) {
  const e=process.env, production=e.NODE_ENV==='production';
  if(!['memory','postgres'].includes(e.STORE??'postgres'))throw Error('STORE inválido.');
  if(production && e.STORE==='memory')throw Error('Produção exige PostgreSQL.');
  const store=e.STORE==='memory'?new MemoryStore():new PgStore((await import('./db.mjs')).createPool(e));
  const server=await createApp({password:e.ADMIN_PASSWORD,email:e.ADMIN_EMAIL??'admin@empresa.local',origin:e.PUBLIC_ORIGIN??e.RENDER_EXTERNAL_URL??'http://localhost:3000',production,store:e.STORE??'postgres',remoteAccessKey:e.REMOTE_ACCESS_KEY,installerEnabled:e.INSTALLER_ENABLED!=='false',remoteDefault:e.REMOTE_ACCESS_ENABLED==='true'?{enabled:true,provider:'ultravnc',scope:e.REMOTE_SCOPE??'internet',unattended:true}:null,geocoderUrl:e.GEOCODER_URL,geocoderEnabled:e.GEOCODER_ENABLED!=='false',onlineSeconds:Number(e.ONLINE_SECONDS??180)},store);
  server.listen(Number(e.PORT??3000),e.HOST??'127.0.0.1',()=>console.log(`Spasso TI: ${e.PUBLIC_ORIGIN}; armazenamento ${e.STORE??'postgres'}`));
  for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(async()=>{await store.close();process.exit(0);}));
}


