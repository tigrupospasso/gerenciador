const qsel=s=>document.querySelector(s);
let currentQuote=null,quoteList=[],quoteBusy=false,quoteGeneration=0;
const brl=v=>v===null?'Pendente':(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const qdate=v=>v?new Date(v).toLocaleString('pt-BR'):'Ainda não consultado';
const QUOTE_STATUS={cotacao:'Em cotação',aguardando_aprovacao:'Aguardando aprovação',aprovada:'Aprovada',boleto_enviado:'Boleto gerado e enviado ao financeiro',pago:'Pagamento realizado',comprado:'Compra realizada',aguardando_entrega:'Aguardando entrega',entregue:'Entregue / concluída',cancelada:'Compra cancelada'};
for(const sel of [qsel('#quote-status'),qsel('#quote-status-filter')])for(const [k,v] of Object.entries(QUOTE_STATUS)){const o=document.createElement('option');o.value=k;o.textContent=v;sel.append(o);}
const quoteBadge=q=>node('span',QUOTE_STATUS[q.status]??QUOTE_STATUS.cotacao,'quote-status-badge st-'+(q.status??'cotacao'));
const qstatus=i=>i.priceCents===null?'Preço pendente':i.lookupStatus!=='available'&&i.priceSource==='store'?'Último preço salvo':i.priceSource==='manual'?'Preço manual':'Consultado na loja';
function showModule(name){
 for(const [key,id]of Object.entries({hub:'hub-page',equipment:'dashboard',quotes:'quotations-page',users:'users-page'}))qsel('#'+id).hidden=key!==name;
 for(const [key,id]of Object.entries({hub:'hub-nav',equipment:'equipment-nav',quotes:'quotations-nav',users:'users-nav'}))qsel('#'+id).classList.toggle('nav-active',key===name);
 qsel('#settings-menu').open=false;message('');if(name==='equipment')map?.invalidateSize();
}
function quoteError(error){qsel('#quote-message').textContent=error.message??error;}
function moneyInput(value){if(value.trim()==='')return null;const n=Number(value.replace(',','.'));if(!Number.isFinite(n)||n<0)throw Error('Informe um preço válido.');return Math.round(n*100);}
async function quotationTask(task){if(quoteBusy)return;quoteBusy=true;const generation=quoteGeneration;setQuoteControls();try{await task(generation);}catch(e){if(generation===quoteGeneration)quoteError(e);}finally{quoteBusy=false;if(generation===quoteGeneration)setQuoteControls();}}
function setQuoteControls(){
 const writable=me?.role==='admin';
 qsel('#new-quote').hidden=!writable;
 for(const id of ['quote-add-form','quote-auto-label','quote-edit-meta','quote-delete','quote-duplicate','quote-status-label'])qsel('#'+id).hidden=!writable||!currentQuote;
 for(const b of qsel('#quotations-page').querySelectorAll('button,input,select'))b.disabled=quoteBusy;
 qsel('#quote-refresh').hidden=!writable||!currentQuote;
 qsel('#quote-refresh').disabled=quoteBusy||!currentQuote?.items.some(i=>i.url);
}
async function loadQuotations(){quoteList=await api('/quotations');renderQuoteList();}
function renderQuoteList(){
 const root=qsel('#quote-list');root.replaceChildren();
 const search=qsel('#quote-search').value.toLocaleLowerCase();
 const wanted=qsel('#quote-status-filter').value;
 for(const q of quoteList.filter(q=>q.title.toLocaleLowerCase().includes(search)&&(!wanted||q.status===wanted))){const b=node('button','','quote-list-item'+(q.id===currentQuote?.id?' selected':''));b.append(node('strong',q.title),node('span',q.items.length+' itens · '+brl(q.totals.totalCents)+(q.totals.missingPrices?' (parcial)':'')),quoteBadge(q),node('small','Atualizada em '+qdate(q.updatedAt)));b.onclick=()=>quotationTask(async generation=>{const result=await api('/quotations/'+q.id);if(generation!==quoteGeneration)return;currentQuote=result;renderQuote();});root.append(b);}
 if(!root.children.length)root.append(node('p',quoteList.length?'Nenhuma cotação encontrada.':'Suas cotações aparecerão aqui.','quote-empty'));
}
async function acceptQuote(result,generation){if(generation!==quoteGeneration)return;currentQuote=result;await loadQuotations();if(generation===quoteGeneration)renderQuote();}
function renderQuote(){
 const q=currentQuote;qsel('#quote-empty-state').hidden=!!q;qsel('#quote-content').hidden=!q;renderQuoteList();setQuoteControls();if(!q)return;
 qsel('#quote-title').textContent=q.title;qsel('#quote-notes').textContent=q.notes||'';qsel('#quote-notes').hidden=!q.notes;qsel('#quote-ticket').textContent=q.ticketNumber?'Chamado #'+q.ticketNumber:'';qsel('#quote-ticket').hidden=!q.ticketNumber;
 qsel('#quote-status').value=q.status??'cotacao';const badge=qsel('#quote-status-badge');badge.textContent=QUOTE_STATUS[q.status]??QUOTE_STATUS.cotacao;badge.className='quote-status-badge st-'+(q.status??'cotacao');qsel('#quote-status-at').textContent=q.statusAt?'Situação alterada em '+qdate(q.statusAt):'';
 qsel('#quote-updated').textContent='Atualizada em '+qdate(q.updatedAt)+' · '+q.items.length+' itens';
 qsel('#quote-total').textContent=brl(q.totals.totalCents);qsel('#quote-total-label').textContent=q.totals.missingPrices?'Total parcial':'Total da cotação';
 qsel('#quote-missing').textContent=q.totals.missingPrices?q.totals.missingPrices+' item(ns) sem preço. O total ainda está incompleto.':'';qsel('#quote-missing').hidden=!q.totals.missingPrices;
 qsel('#quote-subtotal').textContent=brl(q.totals.subtotalCents);qsel('#quote-freight').textContent=brl(q.totals.freightCents);
 qsel('#quote-excel').href='/api/quotations/'+q.id+'/excel';qsel('#quote-pdf').href='/quotation-report?id='+q.id;
 const body=qsel('#quote-items');body.replaceChildren();
 for(const i of q.items){
  const tr=document.createElement('tr'),product=node('td');if(i.url){const a=node('a',i.name);a.href=i.url;a.target='_blank';a.rel='noopener noreferrer';product.append(a);}else product.append(node('strong',i.name));product.append(node('small',i.supplier||'Loja não informada'));
  if(i.notes)product.append(node('small',i.notes));
  if(i.offers?.length){const list=node('ul','','quote-offers');for(const o of i.offers){const li=document.createElement('li');li.append(node('span',(o.supplier||'Loja não informada')+' — '+brl(o.priceCents)+(o.freightCents?' + frete '+brl(o.freightCents):'')));if(me?.role==='admin'){const use=node('button','Usar como principal','secondary');use.onclick=()=>makeMainOffer(i,o);li.append(use);}list.append(li);}product.append(node('small','Comparação entre lojas:'),list);}
  const state=node('td'),badge=node('span',qstatus(i),'quote-badge'+(i.priceCents===null||(i.url&&i.lookupStatus!=='available')?' attention':''));state.append(badge,node('small',i.url?qdate(i.checkedAt):'Sem link: preço informado manualmente'),node('small',i.lookupMessage??''));
  if(i.priceAt&&i.lookupStatus!=='available')state.append(node('small','Valor salvo em '+qdate(i.priceAt)));
  if(i.history?.length){const latest=i.history.at(-1);state.append(node('small','Última alteração: '+brl(latest.from)+' para '+brl(latest.to)));}
  const actions=node('td');if(me?.role==='admin'){
   const edit=node('button','Editar','secondary');edit.onclick=()=>openQuoteItem(i);const update=node('button','Atualizar preço','secondary');update.onclick=()=>refreshQuotePrices([i.id]);
   const remove=node('button','Remover','secondary');remove.onclick=()=>{if(confirm('Remover este item da cotação?'))quotationTask(async g=>acceptQuote(await api('/quotations/'+q.id+'/items/'+i.id,'DELETE',{revision:currentQuote.revision}),g));};actions.append(edit);if(i.url)actions.append(update);actions.append(remove);
  }
  tr.append(product,node('td',i.quantity),node('td',brl(i.priceCents)),node('td',brl(i.freightCents)),node('td',i.priceCents===null?'Pendente':brl(i.priceCents*i.quantity+i.freightCents)),state,actions);body.append(tr);
 }
 qsel('#quote-table-empty').hidden=!!q.items.length;
}
async function openQuotations(){showModule('quotes');qsel('#quote-message').textContent='';await quotationTask(async()=>{await loadQuotations();renderQuote();});}
function openQuoteMeta(create=false){
 const form=qsel('#quote-meta-form');form.reset();form.elements.title.value=create?'':currentQuote.title;form.elements.notes.value=create?'':currentQuote.notes;form.elements.ticketNumber.value=create?'':currentQuote.ticketNumber??'';form.dataset.create=String(create);form.dataset.revision=currentQuote?.revision??'';qsel('#quote-meta-title').textContent=create?'Nova cotação':'Editar cotação';qsel('#quote-meta-error').textContent='';qsel('#quote-meta-dialog').showModal();
}
function addOfferRow(o={}){
 const row=node('div','','quote-offer-edit');row.dataset.id=o.id??'';
 const field=(label,name,attrs)=>{const l=node('label',label),input=document.createElement('input');input.dataset.f=name;for(const [k,v] of Object.entries(attrs))input.setAttribute(k,v);l.append(input);row.append(l);return input;};
 field('Loja','supplier',{maxlength:160,placeholder:'Ex.: Kabum'}).value=o.supplier??'';field('Link (opcional)','url',{type:'url',maxlength:2048}).value=o.url??'';
 field('Preço (R$)','price',{type:'number',min:0,max:10000000,step:'0.01'}).value=o.priceCents==null?'':(o.priceCents/100).toFixed(2);field('Frete (R$)','freight',{type:'number',min:0,max:10000000,step:'0.01'}).value=((o.freightCents??0)/100).toFixed(2);
 const remove=node('button','Remover','secondary');remove.type='button';remove.onclick=()=>row.remove();row.append(remove);qsel('#quote-offers-edit').append(row);
}
function collectOffers(){return [...qsel('#quote-offers-edit').children].map(r=>{const v=n=>r.querySelector('[data-f='+n+']').value;return {id:r.dataset.id||undefined,supplier:v('supplier'),url:v('url'),priceCents:moneyInput(v('price')),freightCents:moneyInput(v('freight'))??0};}).filter(o=>o.supplier.trim()||o.url.trim()||o.priceCents!==null);}
function makeMainOffer(i,o){
 if(!confirm('Usar “'+(o.supplier||'esta loja')+'” como opção principal deste item? Ela passa a valer no total da cotação e a loja atual vira alternativa.'))return;
 quotationTask(async g=>{const old={supplier:i.supplier,url:i.url,priceCents:i.priceCents,freightCents:i.freightCents};const b={name:i.name,quantity:i.quantity,notes:i.notes,supplier:o.supplier,url:o.url,priceCents:o.priceCents,freightCents:o.freightCents,offers:[...i.offers.filter(x=>x.id!==o.id),old],revision:currentQuote.revision};await acceptQuote(await api('/quotations/'+currentQuote.id+'/items/'+i.id,'POST',b),g);});
}
function openQuoteItem(i){const f=qsel('#quote-item-form');f.reset();qsel('#quote-offers-edit').replaceChildren();for(const o of i.offers??[])addOfferRow(o);f.dataset.item=i.id;f.dataset.revision=currentQuote.revision;for(const key of ['name','supplier','url','quantity','notes'])f.elements[key].value=i[key]??'';f.elements.price.value=i.priceCents===null?'':(i.priceCents/100).toFixed(2);f.elements.freight.value=(i.freightCents/100).toFixed(2);qsel('#quote-item-error').textContent='';qsel('#quote-item-dialog').showModal();}
async function refreshQuotePrices(ids=currentQuote?.items.filter(i=>i.url).map(i=>i.id)){
 if(!ids?.length)return;
 await quotationTask(async g=>{for(let n=0;n<ids.length;n+=5){qsel('#quote-message').textContent='Consultando lojas: '+Math.min(n+5,ids.length)+' de '+ids.length+' itens…';const result=await api('/quotations/'+currentQuote.id+'/refresh','POST',{revision:currentQuote.revision,itemIds:ids.slice(n,n+5)});if(g!==quoteGeneration)return;currentQuote=result;}
 await loadQuotations();renderQuote();qsel('#quote-message').textContent='Consulta concluída. Lojas indisponíveis mantêm o último preço salvo, identificado na tabela.';
 });
}
qsel('#brand-home').onclick=event=>{if(me){event.preventDefault();showModule('hub');}};
qsel('#own-password').onclick=()=>{qsel('#settings-menu').open=false;openPassword();};
document.addEventListener('click',event=>{if(!qsel('#settings-menu').contains(event.target))qsel('#settings-menu').open=false;});
document.addEventListener('keydown',event=>{if(event.key==='Escape')qsel('#settings-menu').open=false;});
qsel('#hub-nav').onclick=()=>showModule('hub');qsel('#equipment-nav').onclick=()=>showModule('equipment');qsel('#quotations-nav').onclick=openQuotations;
qsel('#users-nav').onclick=async()=>{try{await loadUsers();showModule('users');}catch(e){message(e.message);}};
qsel('#hub-equipment').onclick=()=>showModule('equipment');qsel('#hub-quotes').onclick=openQuotations;
qsel('#new-quote').onclick=()=>openQuoteMeta(true);qsel('#quote-edit-meta').onclick=()=>openQuoteMeta();qsel('#quote-search').oninput=renderQuoteList;
qsel('#quote-refresh').onclick=()=>refreshQuotePrices();
for(const id of ['quote-meta','quote-item'])qsel('#'+id+'-cancel').onclick=()=>qsel('#'+id+'-dialog').close();
qsel('#quote-meta-form').onsubmit=async event=>{event.preventDefault();const form=event.target;const button=form.querySelector('button');button.disabled=true;try{const b={title:form.elements.title.value,notes:form.elements.notes.value,ticketNumber:form.elements.ticketNumber.value,revision:Number(form.dataset.revision)};const result=await api(form.dataset.create==='true'?'/quotations':'/quotations/'+currentQuote.id,'POST',b);qsel('#quote-meta-dialog').close();await acceptQuote(result,quoteGeneration);}catch(e){qsel('#quote-meta-error').textContent=e.message;}finally{button.disabled=false;}};
qsel('#quote-add-form').onsubmit=async event=>{event.preventDefault();const form=event.target;await quotationTask(async g=>{qsel('#quote-message').textContent=form.elements.url.value.trim()?'Consultando o produto na loja…':'Adicionando produto…';const result=await api('/quotations/'+currentQuote.id+'/items','POST',{revision:currentQuote.revision,url:form.elements.url.value,name:form.elements.name.value,supplier:form.elements.supplier.value,priceCents:moneyInput(form.elements.price.value),quantity:Number(form.elements.quantity.value)});if(g!==quoteGeneration)return;form.reset();form.elements.quantity.value=1;await acceptQuote(result,g);qsel('#quote-message').textContent='Item adicionado. Se o preço estiver pendente, use Editar para informar o valor ou incluir outras lojas.';});};
qsel('#quote-item-form').onsubmit=async event=>{event.preventDefault();const f=event.target,button=f.querySelector('button');button.disabled=true;try{const b=Object.fromEntries(new FormData(f));b.quantity=Number(b.quantity);b.priceCents=moneyInput(b.price);b.freightCents=moneyInput(b.freight)??0;b.offers=collectOffers();b.revision=Number(f.dataset.revision);const result=await api('/quotations/'+currentQuote.id+'/items/'+f.dataset.item,'POST',b);qsel('#quote-item-dialog').close();await acceptQuote(result,quoteGeneration);}catch(e){qsel('#quote-item-error').textContent=e.message;}finally{button.disabled=false;}};
qsel('#quote-offer-add').onclick=()=>addOfferRow();
qsel('#quote-status-filter').onchange=renderQuoteList;
qsel('#quote-status').onchange=event=>{const status=event.target.value;quotationTask(async g=>{const result=await api('/quotations/'+currentQuote.id+'/status','POST',{revision:currentQuote.revision,status});await acceptQuote(result,g);qsel('#quote-message').textContent='Situação atualizada: '+QUOTE_STATUS[status]+'.';});};
qsel('#quote-duplicate').onclick=()=>quotationTask(async g=>{const result=await api('/quotations/'+currentQuote.id+'/duplicate','POST',{});await acceptQuote(result,g);qsel('#quote-message').textContent='Cotação duplicada. Você está vendo a cópia, que começa em “Em cotação”.';});
qsel('#quote-delete').onclick=()=>{if(confirm('Excluir a cotação “'+currentQuote.title+'” e todos os seus itens? Esta ação não pode ser desfeita.'))quotationTask(async()=>{await api('/quotations/'+currentQuote.id,'DELETE',{revision:currentQuote.revision});currentQuote=null;await loadQuotations();renderQuote();});};
document.addEventListener('spasso:entered',()=>{showModule('hub');setQuoteControls();});
document.addEventListener('spasso:logout',()=>{quoteGeneration++;currentQuote=null;quoteList=[];qsel('#hub-page').hidden=true;qsel('#quotations-page').hidden=true;qsel('#quote-auto').checked=false;qsel('#quote-items').replaceChildren();qsel('#quote-list').replaceChildren();});
setInterval(()=>{if(me?.role==='admin'&&!document.hidden&&!qsel('#quotations-page').hidden&&qsel('#quote-auto').checked&&!quoteBusy&&!qsel('#quote-item-dialog').open&&!qsel('#quote-meta-dialog').open&&currentQuote?.items.length)void refreshQuotePrices();},15*60000);
if(typeof me!=='undefined'&&me){showModule('hub');setQuoteControls();}
