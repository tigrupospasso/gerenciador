const sizeText=v=>Number.isFinite(v)?(v/1073741824).toLocaleString('pt-BR',{maximumFractionDigits:1})+' GB':'Não informado';
function infoGrid(title,entries,parent=$('#detail')){
 const section=node('section','','info-section');section.append(node('h3',title));
 const grid=node('dl','','info-grid');
 for(const [label,value]of entries){const cell=node('div','','info-cell');cell.append(node('dt',label),node('dd',value||'Não informado'));grid.append(cell);}
 section.append(grid);parent.append(section);return section;
}
function appendInventoryDetails(d){
 const h=d.hardware;
 infoGrid('Identificação do equipamento',[['Nome no portal',d.name],['Patrimônio',d.assetTag],['Tipo',d.deviceType==='DT'?'Desktop':'Notebook'],['Responsável / setor',d.owner]]);
 if(d.notes)$('#detail').append(node('p',d.notes,'device-note'));
 const section=node('section','','info-section');section.append(node('h3','Inventário automático'),node('p',h?'Coletado pelo agente em '+time(h.collectedAt):'Aguardando o agente atualizado enviar as características deste PC.','muted'));$('#detail').append(section);
 if(h){
  infoGrid('Hardware',[['Nome Windows',h.hostname],['Fabricante',h.manufacturer],['Modelo real',h.model],['Número de série / BIOS',h.serial||'Não fornecido pelo fabricante'],['Processador',h.cpu],['Memória RAM',sizeText(h.ramBytes)],['BIOS',h.biosVersion],['Versão do agente',h.agentVersion]],section);
  infoGrid('Sistema operacional',[['Windows',h.osName],['Versão',h.osVersion],['Build',h.osBuild]],section);
  const sessionBlock=node('section','','info-section');sessionBlock.append(node('h3','Usuários no Windows'));
  if(!h.sessions?.length)sessionBlock.append(node('p','Nenhuma sessão de usuário informada nesta coleta.','muted'));
  for(const s of h.sessions??[]){const row=node('div','','session-row');row.append(node('b',s.user),node('span',s.state+' · sessão '+s.sessionId,'tag'));sessionBlock.append(row);}section.append(sessionBlock);
  const network=node('section','','info-section');network.append(node('h3','Rede · endereços locais / VPN'));
  if(!h.network?.length)network.append(node('p','Nenhum adaptador ativo informado.','muted'));
  for(const adapter of h.network??[]){const row=node('div','','network-row');row.append(node('b',adapter.name),node('code',adapter.addresses?.join(' · ')||'Sem IP informado'),node('small','MAC '+(adapter.mac||'indisponível')));network.append(row);}section.append(network);
  const disks=node('section','','info-section');disks.append(node('h3','Armazenamento'));
  for(const drive of h.disks??[]){const row=node('div','','disk-row');row.append(node('b',drive.name),node('span',sizeText(drive.freeBytes)+' livres de '+sizeText(drive.sizeBytes)));const progress=document.createElement('meter');progress.max=drive.sizeBytes||1;progress.value=Math.max(0,(drive.sizeBytes??0)-(drive.freeBytes??0));progress.setAttribute('aria-label','Espaço utilizado em '+drive.name);row.append(progress);disks.append(row);}section.append(disks);
  if(h.errors?.length){const warning=node('div','','inventory-warning');warning.append(node('b','Algumas informações não puderam ser lidas.'));for(const error of h.errors)warning.append(node('p',error));section.append(warning);}
 }
 const manual=infoGrid('Características cadastradas manualmente',[['Fabricante',d.manufacturer],['Modelo',d.model],['Série',d.serial]]);manual.append(node('p','Os dados automáticos são apresentados separadamente para preservar suas edições.','muted'));
 infoGrid('Comunicação e localização',[['Status',d.online?'Online':'Offline / sem contato'],['Coleta',deviceStatus(d)],['Último contato com o portal',time(d.receivedAt)],['Última tentativa de localização',time(d.observedAt)]]);
}
function openRemoteDialog(device){
 let dialog=$('#remote-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='remote-dialog';document.body.append(dialog);}dialog.replaceChildren();
 dialog.append(node('p','SUPORTE REMOTO MICROSOFT','eyebrow'),node('h2','Conectar a '+device.name),node('p','Acompanhe a tela usando a Assistência Rápida. O funcionário precisa aceitar o compartilhamento e o controle. Não há acesso silencioso.'));
 const steps=node('ol');for(const text of ['No seu Windows, pressione Ctrl + Windows + Q e escolha Ajudar alguém. Entre com a conta Microsoft e obtenha o código temporário.','Solicite abaixo a abertura no PC do funcionário. Informe o código para ele inserir na Assistência Rápida.','O funcionário aceita compartilhar a tela. Depois solicite o controle na ferramenta da Microsoft.'])steps.append(node('li',text));dialog.append(steps);
 const feedback=node('p','','muted'),request=node('button','Solicitar abertura no PC');request.onclick=async()=>{request.disabled=true;try{await api('/devices/'+device.id+'/support','POST',{});feedback.textContent='Solicitação enviada. O agente verificará no próximo contato, em até cerca de um minuto. Isso ainda não é uma sessão conectada.';}catch(error){feedback.textContent=error.message;request.disabled=false;}};
 const close=node('button','Fechar','secondary');close.onclick=()=>dialog.close();dialog.append(request,close,feedback,node('p','Se não abrir automaticamente, peça ao funcionário para pressionar Ctrl + Windows + Q. A Assistência Rápida deve estar instalada nos dois PCs.','muted'));dialog.showModal();
}
