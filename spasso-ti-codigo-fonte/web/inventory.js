const addressCache=new Map(),addressPending=new Map();
async function showMapAddress(device,parent){
 const l=device.location;
 const block=node('section','','info-section map-address');block.append(node('h3','Endereço de referência do ponto no mapa'));
 const content=node('div');block.append(content);parent.append(block);
 if(!l){content.append(node('p','Aguardando coordenadas para consultar o endereço.','muted'));return;}
 block.append(node('p',approximate(l)||l.accuracyMeters>100?'Referência do centro da área estimada. Cidade, bairro, rua e CEP não confirmam o endereço do computador.':'Endereço associado às coordenadas da última medição. Não confirma imóvel, sala ou andar.','section-note'));
 const attribution=node('a','Dados © OpenStreetMap · consulta Photon','address-attribution');attribution.href='https://www.openstreetmap.org/copyright';attribution.target='_blank';attribution.rel='noopener';block.append(attribution);
 content.append(node('p','Consultando endereço do ponto…','muted'));content.setAttribute('aria-live','polite');
 const key=device.id+':'+l.latitude+':'+l.longitude;
 const load=async()=>{let cached=addressCache.get(key);if(cached?.expires>Date.now())return cached.value;
  if(!addressPending.has(key)){const promise=api('/devices/'+device.id+'/address').then(value=>{if(addressCache.size>500)addressCache.clear();addressCache.set(key,{value,expires:Date.now()+(value.status==='available'?86400000:120000)});return value;}).finally(()=>addressPending.delete(key));addressPending.set(key,promise);}return addressPending.get(key);};
 try{const result=await load();if(!block.isConnected)return;content.replaceChildren();
  if(result.position&&(result.position.latitude!==l.latitude||result.position.longitude!==l.longitude)){content.append(node('p','A posição foi atualizada durante a consulta. Selecione novamente Localização para consultar o novo ponto.','muted'));return;}
  if(result.status==='available'){
   const grid=node('dl','','info-grid');for(const [label,key]of [['Cidade','city'],['Bairro','district'],['Rua','street'],['CEP','postcode']]){const cell=node('div','','info-cell');cell.append(node('dt',label),node('dd',result.address?.[key]||'Não informado no mapa'));grid.append(cell);}content.append(grid);
  }else content.append(node('p',result.status==='no-position'?'Sem coordenadas para consulta.':result.status==='disabled'?'Consulta de endereço desativada.':result.status==='not-found'?'O mapa não retornou um endereço para este ponto.':'Consulta de endereço indisponível no momento. As coordenadas e o mapa continuam disponíveis.','muted'));
 }catch{if(block.isConnected)content.replaceChildren(node('p','Não foi possível consultar o endereço agora. Tente novamente mais tarde.','muted'));}
}

const sizeText=v=>Number.isFinite(v)?(v/1073741824).toLocaleString('pt-BR',{maximumFractionDigits:1})+' GB':'Não informado';
const serialOrigin=h=>({BIOS:'BIOS / SMBIOS',SystemProduct:'Identificação do fabricante',Chassis:'Serial do chassi'}[h?.serialSource]||'Origem não informada pelo agente');
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
let detailTab='resumo';
function infoGrid(title,entries,parent){
 const section=node('section','','info-section');if(title)section.append(node('h3',title));
 const grid=node('dl','','info-grid');for(const [label,value]of entries){const cell=node('div','','info-cell');cell.append(node('dt',label),node('dd',value||'Não informado'));grid.append(cell);}
 section.append(grid);parent.append(section);return section;
}
function parkLocationMap(){const box=$('#location-map-box');if(box)$('#map-parking').append(box);}
function selectDetailTab(key,focus=false){
 detailTab=key;const tabs=[...document.querySelectorAll('#detail [role=tab]')];
 for(const tab of tabs){const active=tab.dataset.tab===key;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;const panel=document.getElementById(tab.getAttribute('aria-controls'));if(panel)panel.hidden=!active;if(active&&focus)tab.focus();}
 if(key==='localizacao'){const d=devices.find(d=>d.id===selected),host=$('#address-host');if(d&&host&&!host.childElementCount)showMapAddress(d,host);}
 if(key==='localizacao'&&map)requestAnimationFrame(()=>{map.invalidateSize();const d=devices.find(d=>d.id===selected);if(d?.location){const l=d.location;const bounds=L.latLng(l.latitude,l.longitude).toBounds(l.accuracyMeters*2);map.fitBounds(bounds,{maxZoom:approximate(l)?12:16,padding:[30,30]});}});
}
function actionLink(text,href,cls='secondary'){
 const link=node('a',text,cls+' action-link');link.href=href;return link;
}
function emptyInfo(parent,text){parent.append(node('p',text,'tab-empty'));}
function buildManualInfo(d,parent){
 const labels={manufacturer:'Fabricante',model:'Modelo',serial:'Número de série',notes:'Observações'};
 const marked=new Set(d.manualFields??[]),manual=Object.entries(labels).filter(([key])=>marked.has(key)&&nonempty(d[key]));
 if(manual.length){const section=infoGrid('Alterações manuais',manual.map(([key,label])=>[label,d[key]]),parent);section.append(node('p','Informações editadas pelo TI. Os valores identificados pelo agente permanecem separados.','muted'));}
 const legacy=Object.entries(labels).filter(([key])=>!marked.has(key)&&nonempty(d[key]));
 if(legacy.length){const section=infoGrid('Dados do cadastro',legacy.map(([key,label])=>[label,d[key]]),parent);section.append(node('p','Valores anteriores ao controle de alterações ou recebidos no cadastro inicial.','muted'));}
 if(!manual.length&&!legacy.length)emptyInfo(parent,'Nenhuma característica manual foi preenchida.');
}
function appendInventoryDetails(d){
 const h=d.hardware,root=$('#detail');
 const hero=node('header','','equipment-hero');const title=node('div');title.append(node('p','EQUIPAMENTO SELECIONADO','eyebrow'),node('h2',d.name),node('p',(h?.manufacturer||d.manufacturer||'Equipamento corporativo')+(h?.model?' · '+h.model:''),'equipment-subtitle'));
 const badges=node('div','','equipment-badges');badges.append(node('span',d.online?'Online':'Offline',d.online?'status-pill online':'status-pill offline'));if(h?.agentVersion)badges.append(node('span','Agente '+h.agentVersion,'meta-pill'));hero.append(title,badges);root.append(hero);
 const toolbar=node('div','','equipment-toolbar');const report=actionLink('Relatório / PDF','/report?device='+encodeURIComponent(d.id));report.target='_blank';report.rel='noopener';toolbar.append(report);
 if(me?.role==='admin'){
  const connect=node('button','Conectar remotamente');connect.onclick=()=>openRemoteDialog(d);
  const edit=node('button','Editar cadastro','secondary');edit.onclick=()=>openDeviceEdit(d);
  const update=node('button','Atualizar agente','secondary');update.onclick=()=>openAgentUpdate(d);toolbar.append(connect,edit,update);
 }
 root.append(toolbar);
 const list=node('div','','detail-tabs');list.setAttribute('role','tablist');list.setAttribute('aria-label','Categorias do equipamento');
 const panels={};
 for(const [key,label]of [['resumo','Resumo'],['localizacao','Localização'],['hardware','Hardware'],['windows','Windows'],['rede','Rede'],['discos','Discos'],['cadastro','Cadastro']]){
  const button=node('button',label,'detail-tab');button.type='button';button.id='tab-'+key;button.dataset.tab=key;button.setAttribute('role','tab');button.setAttribute('aria-controls','panel-'+key);button.onclick=()=>selectDetailTab(key);
  button.onkeydown=event=>{const all=[...list.children],index=all.indexOf(button);let next=null;if(event.key==='ArrowRight')next=(index+1)%all.length;if(event.key==='ArrowLeft')next=(index+all.length-1)%all.length;if(event.key==='Home')next=0;if(event.key==='End')next=all.length-1;if(next!=null){event.preventDefault();selectDetailTab(all[next].dataset.tab,true);}};
  const panel=node('section','','detail-panel');panel.id='panel-'+key;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);panel.tabIndex=0;panels[key]=panel;list.append(button);
 }
 root.append(list,...Object.values(panels));
 const summary=panels.resumo;
 const primary=node('div','','summary-cards');
 for(const [label,value]of [['Patrimônio',d.assetTag],['Responsável / setor',d.owner||'Não definido'],['Número de série',h?.serial||d.serial||'Pendente de identificação'],['Último contato',time(d.receivedAt)]]){
  const card=node('div','','summary-card');card.append(node('span',label),node('strong',value));if(label==='Número de série')card.append(node('small',h?.serial?serialOrigin(h):d.serial?'Informado no cadastro':'Consulte Hardware para diagnóstico'));primary.append(card);
 }summary.append(primary);
 const location=node('section','','location-summary');location.append(node('h3','Localização e comunicação'),node('p',deviceStatus(d)));
 location.append(node('p',d.location?(approximate(d.location)?'Região estimada · raio de '+accuracyText(d.location.accuracyMeters):'Raio informado de '+accuracyText(d.location.accuracyMeters))+' · medição '+time(d.location.measuredAt):'O Windows ainda não enviou uma posição válida.','muted'));
 const view=node('button','Ver localização no mapa','secondary');view.onclick=()=>selectDetailTab('localizacao');location.append(view);summary.append(location);
 if(h)infoGrid('Configuração principal',[['Windows',h.osName],['Processador',h.cpu],['RAM',sizeText(h.ramBytes)],['Usuário ativo',(h.sessions??[]).filter(s=>s.state==='Ativa').map(s=>s.user).join(', ')||'Nenhuma sessão ativa informada']],summary);
 else emptyInfo(summary,'Aguardando o agente enviar o inventário automático.');
 const locationPanel=panels.localizacao;locationPanel.append($('#location-map-box'));const addressHost=node('div');addressHost.id='address-host';locationPanel.append(addressHost);
 infoGrid('Última posição conhecida',[['Coleta',deviceStatus(d)],['Origem',d.location?(sourceLabels[d.location.source]||sourceLabels.Legacy):'Sem medição'],['Precisão',d.location?'± '+accuracyText(d.location.accuracyMeters):'Sem medição'],['Horário da medição',time(d.location?.measuredAt)],['Latitude',d.location?String(d.location.latitude):'Não disponível'],['Longitude',d.location?String(d.location.longitude):'Não disponível']],locationPanel);
 locationPanel.append(node('p','Uma medição antiga não confirma a posição atual. A precisão é fornecida pelo Windows; estimativas por IP podem abranger quilômetros.','section-note'));
 if(h){
  infoGrid('Identificação e hardware',[['Nome Windows',h.hostname],['Fabricante',h.manufacturer],['Modelo',h.model],['Número de série do equipamento',h.serial||'Não informado nas fontes consultadas'],['Origem do serial',h.serial?serialOrigin(h):'BIOS, identificação do sistema e chassi'],['Processador',h.cpu],['Memória RAM',sizeText(h.ramBytes)],['Versão da BIOS',h.biosVersion],['UUID do sistema',h.systemUuid],['Serial da placa-mãe',h.baseboardSerial]],panels.hardware);
  if(!h.serial){const warning=node('div','','inventory-warning');warning.append(node('b','Identificação pendente'),node('p','O agente não encontrou um serial válido do equipamento. Atualize o agente para consultar as fontes adicionais. Se o firmware não fornecer esse valor, o TI pode informar o número da etiqueta em Editar cadastro. UUID e serial da placa-mãe são identificadores diferentes.'));panels.hardware.append(warning);}
  if(h.errors?.length){const section=node('details','','collection-errors');section.append(node('summary','Diagnóstico da coleta ('+h.errors.length+')'));for(const error of h.errors)section.append(node('p',error));panels.hardware.append(section);}
  infoGrid('Sistema operacional',[['Windows',h.osName],['Versão',h.osVersion],['Build',h.osBuild],['Agente',h.agentVersion],['Inventário coletado em',time(h.collectedAt)]],panels.windows);
  const sessions=node('section','','info-section');sessions.append(node('h3','Sessões no Windows'));if(!h.sessions?.length)emptyInfo(sessions,'Nenhuma sessão de usuário informada nesta coleta.');
  for(const s of h.sessions??[]){const row=node('div','','session-row');row.append(node('b',s.user),node('span',s.state+' · sessão '+s.sessionId,'meta-pill'));sessions.append(row);}panels.windows.append(sessions);
  if(!h.network?.length)emptyInfo(panels.rede,'Nenhum adaptador ativo foi informado.');
  for(const adapter of h.network??[]){const section=infoGrid(adapter.name,[['IP local / VPN',adapter.addresses?.join(' · ')],['Endereço MAC',adapter.mac]],panels.rede);section.classList.add('network-card');}
  panels.rede.append(node('p','Os endereços acima pertencem aos adaptadores do computador. Não são uma estimativa geográfica nem necessariamente o IP público de saída.','section-note'));
  if(!h.disks?.length)emptyInfo(panels.discos,'Nenhum disco foi informado.');
  for(const drive of h.disks??[]){const section=node('section','','disk-card');const used=Number.isFinite(drive.sizeBytes)&&drive.sizeBytes>0?Math.round(100*(drive.sizeBytes-drive.freeBytes)/drive.sizeBytes):null;section.append(node('h3','Unidade '+drive.name),node('p',sizeText(drive.freeBytes)+' livres de '+sizeText(drive.sizeBytes)));const meter=document.createElement('meter');meter.max=drive.sizeBytes||1;meter.value=Math.max(0,(drive.sizeBytes||0)-(drive.freeBytes||0));meter.setAttribute('aria-label','Espaço utilizado em '+drive.name);section.append(meter,node('small',used==null?'Capacidade não informada':used+'% utilizado'));panels.discos.append(section);}
 }else for(const key of ['hardware','windows','rede','discos'])emptyInfo(panels[key],'Aguardando o inventário do agente. Atualize o agente deste PC para coletar os detalhes.');
 infoGrid('Identificação no portal',[['Nome',d.name],['Patrimônio',d.assetTag],['Tipo',d.deviceType==='DT'?'Desktop':'Notebook'],['Responsável',d.owner]],panels.cadastro);
 buildManualInfo(d,panels.cadastro);
 if(me?.role==='admin'){
  const maintenance=node('details','','maintenance-actions');maintenance.append(node('summary','Manutenção do cadastro'));
  const remove=node('button','Excluir dispositivo','danger-button');remove.onclick=()=>deleteDevice(d);
  const rotate=node('button','Revogar token e gerar outro','secondary');rotate.onclick=async()=>{if(!confirm('O agente atual deixará de enviar. Gerar outro token?'))return;try{credentials((await api('/devices/'+d.id+'/token','POST',{})).token);}catch(error){message(error.message);}};
  maintenance.append(node('p','Essas ações podem interromper a comunicação do agente.','muted'),rotate,remove);panels.cadastro.append(maintenance);
 }
 selectDetailTab(detailTab);
}
function openRemoteSettings(){
 let dialog=$('#remote-settings');if(!dialog){dialog=document.createElement('dialog');dialog.id='remote-settings';document.body.append(dialog);}dialog.replaceChildren();
 dialog.append(node('p','SPASSO TI · SUPORTE','eyebrow'),node('h2','Servidor RustDesk'));
 const form=document.createElement('form');const fields={};
 const enabled=document.createElement('input');enabled.type='checkbox';enabled.name='enabled';const enabledLabel=node('label','Habilitar RustDesk corporativo');enabledLabel.append(enabled);form.append(enabledLabel);
 for(const [key,label]of [['server','Servidor de ID (IP ou DNS)'],['relay','Servidor relay (IP:21117)'],['key','Chave pública do servidor (id_ed25519.pub)']]){const wrap=node('label',label),input=document.createElement('input');input.name=key;input.maxLength=key==='key'?44:253;wrap.append(input);form.append(wrap);fields[key]=input;}
 const scope=node('label','Disponibilidade'),select=document.createElement('select');for(const [value,label]of [['lan','Somente rede interna'],['internet','Internet (requer rede configurada)']]){const option=node('option',label);option.value=value;select.append(option);}scope.append(select);form.append(scope);
 const unattended=document.createElement('input');unattended.type='checkbox';unattended.name='unattended';const unattendedLabel=node('label','Acesso não supervisionado para administradores do portal');unattendedLabel.append(unattended);form.append(unattendedLabel,node('p','Cada PC recebe uma senha individual. Administradores podem abrir sem aceite do funcionário; o aplicativo RustDesk pode guardar a credencial após o uso. Ao remover um administrador, a troca das credenciais é solicitada aos agentes.','section-note'));
 const feedback=node('p','','muted'),save=node('button','Salvar configuração');save.type='submit';const close=node('button','Fechar','secondary');close.type='button';close.onclick=()=>dialog.close();form.append(node('p','A chave pública não é uma senha. A chave privada do servidor nunca deve ser colocada no portal. Os clientes novos ou atualizados recebem a configuração durante a instalação.','section-note'),save,close,feedback);dialog.append(form);dialog.showModal();save.disabled=true;enabled.disabled=true;unattended.disabled=true;select.disabled=true;for(const input of Object.values(fields))input.disabled=true;
 api('/settings/remote').then(v=>{enabled.checked=v.enabled;unattended.checked=!!v.unattended;for(const key of Object.keys(fields))fields[key].value=v[key]??'';select.value=v.scope??'lan';save.disabled=false;enabled.disabled=false;unattended.disabled=false;select.disabled=false;for(const input of Object.values(fields))input.disabled=false;}).catch(e=>feedback.textContent=e.message);
 form.onsubmit=async event=>{event.preventDefault();save.disabled=true;try{await api('/settings/remote','POST',{enabled:enabled.checked,unattended:unattended.checked,scope:select.value,...Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value]))});feedback.textContent='Configuração salva. Atualize o agente dos PCs para preparar o RustDesk.';}catch(e){feedback.textContent=e.message;}finally{save.disabled=false;}};
}
async function openRemoteDialog(device){
 let dialog=$('#remote-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='remote-dialog';document.body.append(dialog);}dialog.replaceChildren();dialog.append(node('p','SUPORTE REMOTO · RUSTDESK','eyebrow'),node('h2',device.name));
 const body=node('div'),close=node('button','Fechar','secondary');close.onclick=()=>dialog.close();dialog.append(body,close);body.append(node('p','Consultando configuração…','muted'));dialog.showModal();
 try{const config=await api('/settings/remote');if(!dialog.open)return;body.replaceChildren();
  if(!config.enabled){body.append(node('p','Configure o servidor RustDesk para ativar o suporte remoto corporativo.'));const setup=node('button','Configurar RustDesk');setup.onclick=()=>{dialog.close();openRemoteSettings();};body.append(setup);return;}
  infoGrid('Conexão corporativa',[['Servidor',config.server],['Rede',config.scope==='lan'?'Rede interna (cabo ou Wi-Fi)':'Internet configurada'],['ID RustDesk deste PC',device.hardware?.rustdeskId||'Aguardando o agente atualizado']],body);
  if(config.unattended){
   const state=await api('/devices/'+device.id+'/remote-access');
   const labels={'ready':'Pronto para conectar sem aceite','pending':'Aguardando o agente aplicar a credencial','not-provisioned':'Atualize o agente para preparar o acesso','key-missing':'Configure REMOTE_ACCESS_KEY no Render'};body.append(node('p',labels[state.state]||'Acesso em preparação','inventory-warning'));
   if(state.error)body.append(node('p',state.error==='rustdesk_not_installed'?'RustDesk não instalado neste PC. Execute o instalador atualizado.':'O agente não confirmou a configuração. Verifique o RustDesk no PC atendido.','muted'));
   const feedback=node('p','','muted'),connect=node('button','Conectar sem aceite');connect.disabled=state.state!=='ready';connect.onclick=async()=>{connect.disabled=true;try{const result=await api('/devices/'+device.id+'/remote-session','POST',{});if(me?.role!=='admin'||!dialog.open)return;window.location.href=result.uri;feedback.textContent='Solicitação enviada ao aplicativo RustDesk. A abertura do aplicativo não confirma que a sessão foi conectada.';}catch(e){feedback.textContent=e.message;}finally{connect.disabled=false;}};
   const rotate=node('button','Trocar credencial deste PC','secondary');rotate.onclick=async()=>{rotate.disabled=true;try{await api('/devices/'+device.id+'/remote-access-rotate','POST',{});connect.disabled=true;feedback.textContent='Troca solicitada. A credencial anterior deixa de funcionar quando o agente aplicar a nova. Aguarde o próximo contato.';}catch(e){feedback.textContent=e.message;rotate.disabled=false;}};body.append(connect,rotate,feedback,node('p','Disponível somente para administradores autenticados no portal. Credenciais já guardadas no RustDesk dependem da troca no PC para serem revogadas.','section-note'));return;
  }
  body.append(node('p','O RustDesk deve estar instalado e configurado no seu PC e no computador atendido. O funcionário deve aceitar o compartilhamento e o controle. Não é necessária conta Microsoft.','section-note'));
  if(config.scope==='lan')body.append(node('p','Os dois computadores precisam alcançar o servidor na rede interna. Wi-Fi de convidados ou isolamento de rede pode impedir a conexão.','inventory-warning'));
  const id=device.hardware?.rustdeskId;if(/^[0-9]{6,16}$/.test(id??'')){const link=actionLink('Abrir conexão no RustDesk','rustdesk://connection/new/'+id,'');body.append(link);const copy=node('button','Copiar ID','secondary');copy.onclick=()=>navigator.clipboard.writeText(id).then(()=>copy.textContent='ID copiado').catch(()=>feedback.textContent='ID: '+id);body.append(copy);}
  else body.append(node('p','Clique em Atualizar agente neste equipamento e execute o instalador. Ele prepara o RustDesk e envia o ID automaticamente.','muted'));
  const feedback=node('p','','muted');const request=node('button','Solicitar abertura no PC','secondary');request.onclick=async()=>{request.disabled=true;try{await api('/devices/'+device.id+'/support','POST',{});feedback.textContent='Solicitação enviada. O usuário receberá um convite para abrir o RustDesk no próximo contato do agente.';}catch(e){feedback.textContent=e.message;request.disabled=false;}};body.append(request,feedback);
 }catch(e){body.replaceChildren(node('p',e.message,'muted'));}
}
