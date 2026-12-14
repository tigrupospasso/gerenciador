const target=document.querySelector('#report'),printButton=document.querySelector('#print-report');
function element(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
const date=v=>v?new Date(v).toLocaleString('pt-BR'):'Não informado';
const size=v=>Number.isFinite(v)?(v/1073741824).toLocaleString('pt-BR',{maximumFractionDigits:1})+' GB':'Não informado';
const statuses={available:'Localização disponível',unavailable:'Localização indisponível',denied:'Permissão negada',disabled:'Localização desativada',timeout:'Tempo de coleta esgotado',error:'Erro na coleta',paused:'Coleta pausada',registered:'Aguardando primeira coleta',never:'Ainda não se comunicou','waiting-session':'Aguardando sessão autorizada'};
const serialSources={BIOS:'BIOS / SMBIOS',SystemProduct:'Identificação do fabricante',Chassis:'Serial do chassi'};
const sources={WiFi:'Wi-Fi',Satellite:'Satélite',Cellular:'Celular',IPAddress:'IP — estimativa regional',Obfuscated:'Precisão reduzida',Legacy:'Agente anterior sem origem'};
function section(title,rows){const block=element('section',null,'report-section');block.append(element('h2',title));const grid=element('dl');for(const [label,value]of rows){const item=element('div');item.append(element('dt',label),element('dd',value||'Não informado'));grid.append(item);}block.append(grid);target.append(block);return block;}
async function load(){
 const id=new URLSearchParams(location.search).get('device');if(!/^[a-f0-9-]{36}$/.test(id??''))throw Error('Selecione um equipamento válido no portal.');
 const response=await fetch('/api/devices',{cache:'no-store'});if(response.status===401)throw Error('Entre no portal para visualizar o relatório.');if(!response.ok)throw Error('Não foi possível consultar o inventário.');
 const d=(await response.json()).find(x=>x.id===id);if(!d)throw Error('Equipamento não encontrado ou excluído.');
 const h=d.hardware,l=d.location;document.title='Relatorio-SpassoTI-'+d.name.replace(/[^a-z0-9_-]/gi,'_');
 target.replaceChildren();
 const header=element('header',null,'report-header'),logo=element('div',null,'report-logo'),img=document.createElement('img');img.src='/logo-spasso.png';img.alt='Grupo Spasso';logo.append(img);const heading=element('div');heading.append(element('p','GRUPO SPASSO · TECNOLOGIA DA INFORMAÇÃO'),element('h1','Relatório do equipamento'),element('strong',d.name));header.append(logo,heading);target.append(header);
 target.append(element('p','Gerado em '+date(new Date().toISOString())+' · uso interno','report-generated'));
 section('Identificação',[['Nome no portal',d.name],['Patrimônio',d.assetTag],['Responsável / setor',d.owner],['Tipo',d.deviceType==='DT'?'Desktop':'Notebook'],['Número de série automático',h?.serial||'Não fornecido nas fontes consultadas'],['Número de série no cadastro',d.serial],['Status de comunicação',d.online?'Online':'Offline / sem contato'],['Último contato',date(d.receivedAt)]]);
 if(h){
  section('Hardware',[['Nome Windows',h.hostname],['Fabricante',h.manufacturer],['Modelo',h.model],['Origem do serial',serialSources[h.serialSource]||'Não informada pelo agente'],['UUID do sistema',h.systemUuid],['Serial da placa-mãe (identificador separado)',h.baseboardSerial],['Processador',h.cpu],['Memória RAM',size(h.ramBytes)],['BIOS',h.biosVersion],['Inventário coletado em',date(h.collectedAt)]]);
  section('Windows e agente',[['Sistema',h.osName],['Versão / build',[h.osVersion,h.osBuild].filter(Boolean).join(' / ')],['Versão do agente',h.agentVersion]]);
  section('Sessões Windows',(h.sessions??[]).length?h.sessions.map(s=>[s.user,s.state+' · sessão '+s.sessionId]):[['Sessões','Nenhuma informada']]);
  for(const adapter of h.network??[])section('Rede · '+adapter.name,[['Endereços locais / VPN',adapter.addresses?.join(' · ')],['MAC',adapter.mac]]);
  section('Discos',(h.disks??[]).length?h.disks.map(d=>[d.name,size(d.freeBytes)+' livres de '+size(d.sizeBytes)]):[['Armazenamento','Nenhum disco informado']]);
  if(h.errors?.length){const diagnostics=section('Diagnóstico da coleta',h.errors.map((e,i)=>['Aviso '+(i+1),e]));diagnostics.classList.add('report-warning');}
 }else target.append(element('p','O agente ainda não enviou o inventário automático.','report-warning'));
 section('Última localização',[['Coleta',d.status==='available'&&['IPAddress','Obfuscated'].includes(l?.source)?'Localização aproximada':statuses[d.status]||d.status],['Origem',l?(sources[l.source]||'Não informada'):'Sem posição'],['Latitude',l?String(l.latitude):'Não disponível'],['Longitude',l?String(l.longitude):'Não disponível'],['Raio horizontal informado',l?'± '+l.accuracyMeters.toLocaleString('pt-BR')+' metros':'Não disponível'],['Data da medição',date(l?.measuredAt)],['Última tentativa de coleta',date(d.observedAt)]]);
 target.append(element('p','A localização é a última medição autorizada fornecida pelo Windows. Uma medição antiga não indica a posição atual. Estimativas por IP podem abranger quilômetros; o raio não garante endereço, sala ou andar.','report-note'));
 const manualKeys={manufacturer:'Fabricante',model:'Modelo',serial:'Número de série',notes:'Observações'},manual=Object.entries(manualKeys).filter(([key])=>d.manualFields?.includes(key)&&typeof d[key]==='string'&&d[key].trim()).map(([key,label])=>[label,d[key]]);
 if(manual.length)section('Alterações manuais do TI',manual);
 const legacy=Object.entries(manualKeys).filter(([key])=>!d.manualFields?.includes(key)&&typeof d[key]==='string'&&d[key].trim()).map(([key,label])=>[label,d[key]]);if(legacy.length)section('Dados adicionais do cadastro',legacy);
 target.append(element('footer','Spasso TI · Documento gerado a partir do inventário disponível no portal. Não substitui conferência física das etiquetas.'));printButton.disabled=false;
}
printButton.onclick=()=>window.print();
load().catch(error=>{target.replaceChildren(element('p',error.message,'report-warning'));});
