function host(value){if(typeof value!=='string'||value.length>253||!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?$/i.test(value)||value.includes('..'))throw Error('Informe IP ou nome DNS, com porta opcional.');const port=value.includes(':')?Number(value.split(':')[1]):null;if(port!==null&&(port<1||port>65535))throw Error('Porta inválida.');return value;}
export function remoteSettings(body){
 if(typeof body?.enabled!=='boolean')throw Error('Configuração remota inválida.');
 if(body.provider==='ultravnc'){if(!body.enabled)return {enabled:false,provider:'ultravnc',scope:'lan',unattended:true,port:5900};if(!['lan','internet'].includes(body.scope??'lan'))throw Error('Rede inválida.');return {enabled:true,provider:'ultravnc',scope:body.scope??'lan',unattended:true,port:5900};}
 if(!body.enabled)return {enabled:false,server:'',relay:'',key:'',scope:'lan'};
 const key=String(body.key??'').trim();if(!/^[A-Za-z0-9+/]{43}=$/.test(key))throw Error('Use a chave pública id_ed25519.pub do servidor RustDesk.');
 if(!['lan','internet'].includes(body.scope??'lan'))throw Error('Rede inválida.');
 if(body.unattended!=null&&typeof body.unattended!=='boolean')throw Error('Modo de acesso inválido.');
 return {...(body.unattended?{unattended:true}:{}),enabled:true,server:host(body.server?.trim()),relay:body.relay?.trim()?host(body.relay.trim()):'',key,scope:body.scope??'lan'};
}
export class RemoteSettings{
 constructor(store,defaults){this.store=store;this.value=defaults?remoteSettings(defaults):{enabled:false,server:'',relay:'',key:'',scope:'lan'};}
 async get(){if(this.store.pool){const r=await this.store.pool.query("SELECT value FROM app_settings WHERE key='rustdesk'");return r.rows[0]?.value??this.value;}return this.value;}
 async set(body){const value=remoteSettings(body);if(this.store.pool)await this.store.pool.query("INSERT INTO app_settings(key,value) VALUES('rustdesk',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",[value]);this.value=value;return value;}
}
export const rustdeskClient={url:'https://github.com/rustdesk/rustdesk/releases/download/1.5.1/rustdesk-1.5.1-x86_64.exe',sha256:'319206042390ebfcba934cf0baa2f612f34de463c78c843b7cb8c22097c4bf7b'};
