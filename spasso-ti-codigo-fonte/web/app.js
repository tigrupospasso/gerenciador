const $=s=>document.querySelector(s);
let csrf='',devices=[],selected=null,map,layers,poll,me=null;
const statuses={'waiting-session':'Aguardando coleta na sessão autorizada do Windows',registered:'Agente vinculado; aguardando localização',never:'Ainda não se comunicou',available:'Localização disponível',denied:'Permissão negada',disabled:'Serviço de localização desativado',unavailable:'Localização indisponível',timeout:'Tempo de localização esgotado',error:'Erro ao consultar localização',paused:'Coleta pausada pelo usuário'};
const sourceLabels={WiFi:'Wi-Fi',Satellite:'Satélite',Cellular:'Rede celular',IPAddress:'IP — estimativa de região',Obfuscated:'Windows — precisão reduzida',Legacy:'Não informada pelo agente anterior'};
const accuracyText=value=>value>=1000?(value/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' km':Math.round(value)+' m';
const approximate=l=>['IPAddress','Obfuscated'].includes(l?.source);
const deviceStatus=d=>d.status==='available'&&approximate(d.location)?'Localização aproximada':statuses[d.status]??d.status;
const time=v=>v?new Date(v).toLocaleString('pt-BR'):'—';
function message(t){$('#message').textContent=t;}
async function api(path,method='GET',body){
  const r=await fetch('/api'+path,{method,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},...(body?{body:JSON.stringify(body)}:{})});
  const b=await r.json();if(!r.ok){if(r.status===401 && path!=='/login')showLogin();throw Error(b.error??'Falha na requisição.');}return b;
}
function showLogin(){clearInterval(poll);$('#dashboard').hidden=true;$('#users-page').hidden=true;$('#main-nav').hidden=true;$('#login').hidden=false;$('#logout').hidden=true;csrf='';me=null;devices=[];selected=null;if(layers)layers.clearLayers();$('#devices').replaceChildren();$('#users-list').replaceChildren();$('#detail').replaceChildren();$('#secret').value='';for(const d of document.querySelectorAll('dialog'))d.close();}
async function enter(){const s=await api('/session');csrf=s.csrf;me=s.user;$('#main-nav').hidden=false;$('#users-page').hidden=true;$('#users-nav').hidden=me.role!=='admin';$('#users-nav').classList.remove('nav-active');$('#equipment-nav').classList.add('nav-active');$('#new').hidden=me.role!=='admin';$('#numbering-settings').hidden=me.role!=='admin';$('#quick-enroll').hidden=me.role!=='admin';$('#login').hidden=true;$('#dashboard').hidden=false;$('#logout').hidden=false;$('#mode').textContent=s.store==='memory'?'Demonstração: dados e usuários voláteis. Reiniciar apaga todos os cadastros.':'';await refresh();clearInterval(poll);poll=setInterval(()=>refresh().catch(e=>message(e.message)),30000);}
function node(tag,text,cls){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
async function refresh(){devices=await api('/devices');if(selected&&!devices.some(d=>d.id===selected))selected=null;render();}
function render(){
  $('#stats').replaceChildren(...[['Cadastrados',devices.length],['Online',devices.filter(d=>d.online).length],['Offline / sem contato',devices.filter(d=>!d.online).length]].map(([label,n])=>{const el=node('div','','stat');el.append(node('b',n),node('span',label));return el;}));
  const q=$('#search').value.toLocaleLowerCase();const filtered=devices.filter(d=>[d.name,d.assetTag,d.owner,d.hostname??''].some(v=>v.toLocaleLowerCase().includes(q)));
  $('#devices').replaceChildren(...filtered.map(d=>{const b=node('button','','device'+(selected===d.id?' selected':''));b.append(node('b',d.name),node('span',d.assetTag+' · '+(d.owner||'Sem responsável')),node('span',d.online?'● Online':'○ Offline / sem contato',d.online?'online':'offline'),node('span',deviceStatus(d)));b.onclick=()=>{selected=d.id;render();};return b;}));
  if(!filtered.length)$('#devices').append(node('p',devices.length?'Nenhum resultado.':'Cadastre o primeiro equipamento para começar.','empty'));
  const d=devices.find(d=>d.id===selected);$('#detail').replaceChildren();
  if(!map && window.L){map=L.map('map').setView([0,0],2);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);layers=L.layerGroup().addTo(map);}
  if(!window.L)$('#map-note').textContent='Mapa indisponível. Instale as dependências; as coordenadas reais continuam disponíveis abaixo.';
  if(layers){layers.clearLayers();for(const x of devices.filter(x=>x.location)){const l=x.location;if(approximate(l)&&x.id===selected)continue;const marker=approximate(l)?L.circle([l.latitude,l.longitude],{radius:l.accuracyMeters,color:'#b07b00',weight:1,dashArray:'6 5',fillOpacity:.07}):L.circleMarker([l.latitude,l.longitude],{radius:7,color:x.online?'#0c3273':'#8a7a56',fillOpacity:1});marker.addTo(layers).bindTooltip(node('span',x.name+(approximate(l)?' · região estimada, raio '+accuracyText(l.accuracyMeters):''))).on('click',()=>{selected=x.id;render();});}}
  if(!d){$('#map-note').textContent='Selecione um equipamento para consultar a última localização e sua precisão.';return;}
  $('#detail').append(node('h2',d.name));
  for(const [label,value] of [['Patrimônio',d.assetTag],['Tipo',d.deviceType==='NT'?'Notebook':d.deviceType==='DT'?'Desktop':'Não informado'],['Nome Windows (identificado no cadastro)',d.hostname],['Responsável',d.owner],['Fabricante / modelo',d.manufacturer+' '+d.model],['Série',d.serial],['Coleta',deviceStatus(d)],['Último contato',time(d.receivedAt)],['Última tentativa no agente',time(d.observedAt)]])$('#detail').append(node('p',label+': '+(value||'—')));
  if(d.notes)$('#detail').append(node('p','Observações: '+d.notes));
  if(d.location){const l=d.location;$('#detail').append(node('p','Origem: '+(sourceLabels[l.source]??sourceLabels.Legacy)),node('p',approximate(l)?'ESTIMATIVA APROXIMADA — pode indicar apenas uma região.':'Precisão e horário fornecidos pelo Windows.'),node('p',`Última posição: ${l.latitude.toFixed(6)}, ${l.longitude.toFixed(6)} · raio informado ±${accuracyText(l.accuracyMeters)}`),node('p','Medição: '+time(l.measuredAt)));if(map){const c=L.circle([l.latitude,l.longitude],{radius:l.accuracyMeters,color:approximate(l)?'#b07b00':'#0c3273',weight:1,dashArray:approximate(l)?'6 5':null,fillOpacity:.12}).addTo(layers);map.invalidateSize();map.fitBounds(c.getBounds(),{maxZoom:approximate(l)?12:16,padding:[30,30]});$('#map-note').textContent=approximate(l)?'Região aproximada: raio informado de '+accuracyText(l.accuracyMeters)+'. O centro da área não indica o endereço do PC.':'Última posição conhecida e raio de precisão informado pelo Windows.';}}
  else $('#map-note').textContent='Este notebook ainda não enviou uma localização. Nenhuma posição foi estimada.';
  if(me?.role==='admin'){
    const actions=node('div','','device-actions');const edit=node('button','Editar equipamento','secondary');edit.onclick=()=>openDeviceEdit(d);const remove=node('button','Excluir dispositivo','danger-button');remove.onclick=()=>deleteDevice(d);actions.append(edit,remove);$('#detail').append(actions);
  }
  if(me?.role==='admin'){const rotate=node('button','Revogar token atual e gerar outro','secondary');rotate.onclick=async()=>{if(!confirm('O agente atual deixará de enviar. Gerar novo token?'))return;try{credentials((await api('/devices/'+d.id+'/token','POST',{})).token);}catch(e){message(e.message);}};$('#detail').append(rotate);}
}
function credentials(token){$('#secret').value=`SERVER_URL=${location.origin}\nDEVICE_TOKEN=${token}\nINTERVAL_SECONDS=60\nALLOW_HTTP_LOOPBACK=${location.protocol==='http:'?'true':'false'}`;$('#credentials').showModal();}
$('#login-form').onsubmit=async e=>{e.preventDefault();try{await api('/login','POST',Object.fromEntries(new FormData(e.target)));e.target.reset();message('');await enter();}catch(e){message(e.message);}};
$('#logout').onclick=async()=>{try{await api('/logout','POST',{});showLogin();}catch(e){message(e.message);}};
$('#new').onclick=()=>{$('#form-error').textContent='';$('#enroll').showModal();};$('#cancel').onclick=()=>$('#enroll').close();$('#search').oninput=render;
$('#device-form').onsubmit=async e=>{e.preventDefault();const submit=e.target.querySelector('button');submit.disabled=true;try{const d=await api('/devices','POST',Object.fromEntries(new FormData(e.target)));$('#enroll').close();e.target.reset();selected=d.id;credentials(d.token);await refresh();}catch(e){$('#form-error').textContent=e.message;}finally{submit.disabled=false;}};
$('#close-secret').onclick=()=>{$('#secret').value='';$('#credentials').close();};$('#credentials').addEventListener('close',()=>$('#secret').value='');
enter().catch(()=>showLogin());

$('#download-agent-config').onclick=()=>{const blob=new Blob([$('#secret').value+'\n'],{type:'application/octet-stream'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='.env';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);};

$('#quick-enroll').onclick=()=>{$('#pair-form').reset();$('#pair-error').textContent='';$('#pair-result').hidden=true;$('#pair-link').value='';$('#pair-dialog').showModal();};
$('#close-pair').onclick=()=>{$('#pair-link').value='';$('#pair-dialog').close();};
$('#pair-dialog').addEventListener('close',()=>{$('#pair-link').value='';$('#pair-result').hidden=true;});
$('#pair-form').onsubmit=async event=>{event.preventDefault();const button=event.target.querySelector('button');button.disabled=true;try{const r=await api('/enrollments','POST',Object.fromEntries(new FormData(event.target)));$('#pair-link').value=r.link;$('#pair-expiry').textContent='Válido até '+new Date(r.expiresAt).toLocaleTimeString('pt-BR');$('#pair-result').hidden=false;$('#pair-error').textContent='';}catch(e){$('#pair-error').textContent=e.message;}finally{button.disabled=false;}};
$('#copy-pair').onclick=async()=>{try{await navigator.clipboard.writeText($('#pair-link').value);$('#copy-pair').textContent='Copiado';}catch{$('#pair-link').select();$('#pair-error').textContent='Copie o link selecionado com Ctrl+C.';}};
