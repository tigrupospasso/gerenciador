import RFB from '/vendor/novnc/core/rfb.js';
const $=s=>document.querySelector(s),id=new URL(location.href).searchParams.get('device');
let rfb=null,csrf='',sessionId=null,busy=false,connected=false;
const imageProfiles={fluid:{quality:3,label:'Mais fluido'},balanced:{quality:6,label:'Equilibrado'},sharp:{quality:9,label:'Mais nítido'}};
function applyImageProfile(){
 const profile=imageProfiles[$('#performance').value]??imageProfiles.fluid;
 if(rfb){rfb.qualityLevel=profile.quality;rfb.compressionLevel=2;}
 $('#profile-feedback').textContent='Perfil: '+profile.label;
}

async function api(path,method='GET',body){const response=await fetch('/api'+path,{method,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},...(body?{body:JSON.stringify(body)}:{})});const value=await response.json();if(!response.ok)throw Error(value.error||'Não foi possível concluir.');return value;}
function status(text){$('#status').textContent=text;}
function disconnected(){connected=false;for(const key of ['#end','#cad','#fullscreen'])$(key).disabled=true;$('#retry').hidden=false;sessionId=null;}
async function connect(){
 if(busy)return;busy=true;connected=false;$('#retry').hidden=true;
 try{
  if(!/^[a-f0-9-]{36}$/.test(id??''))throw Error('Abra o atendimento a partir de um equipamento no inventário.');
  const user=await api('/session');if(user.user.role!=='admin')throw Error('Atendimento permitido somente para administradores.');csrf=user.csrf;
  status('Conectando ao computador pela internet…');const session=await api('/devices/'+id+'/remote-browser-session','POST',{});sessionId=session.id;$('#device-name').textContent=session.name;
  const url=new URL('/api/remote/tunnel/'+session.id+'/viewer',location.origin);url.protocol=location.protocol==='https:'?'wss:':'ws:';
  const connection=new RFB($('#screen'),url.href,{credentials:{password:session.password},shared:true});session.password='';rfb=connection;$('#end').disabled=false;$('#end').textContent='Cancelar';
  rfb.scaleViewport=true;rfb.resizeSession=false;applyImageProfile();rfb.viewOnly=$('#view-only').checked;
  rfb.addEventListener('connect',()=>{if(rfb!==connection)return;connected=true;$('#end').textContent='Encerrar conexão';status('Conectado · '+($('#view-only').checked?'somente visualização':'controle ativo'));for(const key of ['#end','#cad','#fullscreen'])$(key).disabled=false;});
  rfb.addEventListener('disconnect',event=>{if(rfb!==connection)return;status(event.detail.clean?'Conexão encerrada.':'A conexão foi interrompida. Confira a internet dos dois lados e tente novamente.');disconnected();});
  rfb.addEventListener('securityfailure',()=>{if(rfb!==connection)return;status('A autenticação do computador não foi confirmada. Use Reparar instalação no inventário.');rfb?.disconnect();});
  rfb.addEventListener('credentialsrequired',()=>{if(rfb!==connection)return;status('O agente precisa reaplicar a credencial corporativa. Aguarde a próxima comunicação.');rfb?.disconnect();});
 }catch(error){status(error.message);disconnected();}finally{busy=false;}
}
$('#end').onclick=async()=>{const ending=sessionId;rfb?.disconnect();if(ending)await api('/remote/sessions/'+ending+'/end','POST',{}).catch(()=>{});status('Conexão encerrada.');disconnected();};
$('#performance').onchange=applyImageProfile;
$('#retry').onclick=()=>{rfb?.disconnect();$('#screen').replaceChildren();void connect();};
$('#view-only').onchange=()=>{if(rfb)rfb.viewOnly=$('#view-only').checked;if(connected)status($('#view-only').checked?'Conectado · somente visualização':'Conectado · controle ativo');};
$('#cad').onclick=()=>rfb?.sendCtrlAltDel();$('#fullscreen').onclick=()=>$('#screen').requestFullscreen().catch(()=>{});
window.addEventListener('beforeunload',()=>rfb?.disconnect());void connect();
