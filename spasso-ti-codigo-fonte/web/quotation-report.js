const container=document.querySelector('#report'),print=document.querySelector('#print-quote');
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const money=n=>n===null?'Pendente':(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
(async()=>{try{
 const id=new URL(location.href).searchParams.get('id');if(!/^[a-f0-9-]{36}$/.test(id??''))throw Error('Selecione uma cotação no portal.');
 const r=await fetch('/api/quotations/'+id);if(!r.ok)throw Error(r.status===401?'Entre no portal para visualizar esta cotação.':'Cotação não encontrada.');const q=await r.json();
 container.replaceChildren();const logo=el('img');logo.src='/logo-spasso.png';logo.alt='Grupo Spasso';logo.style.width='120px';logo.style.height='90px';logo.style.objectFit='cover';container.append(logo,el('p','SPASSO TI · COTAÇÃO DE EQUIPAMENTOS'),el('h1',q.title),el('p','Gerada em '+new Date().toLocaleString('pt-BR')+' · uso interno'),el('p',q.notes));
 document.title='Cotacao-SpassoTI-'+q.id.slice(0,8);
 const table=el('table');table.className='quote-print-table';const head=el('thead'),hr=el('tr');for(const h of ['Produto / fornecedor','Qtd.','Unitário','Frete¹','Total','Consulta / origem'])hr.append(el('th',h));head.append(hr);table.append(head);const body=el('tbody');
 for(const i of q.items){const row=el('tr'),p=el('td');p.append(el('strong',i.name),el('br'),el('span',i.supplier),el('br'));const a=el('a',i.url);a.href=i.url;p.append(a);if(i.notes)p.append(el('p',i.notes));const state=i.priceCents===null?'Preço pendente':i.priceSource==='manual'?'Preço manual':i.lookupStatus==='available'?'Consultado na loja':'Último preço salvo';row.append(p,el('td',i.quantity),el('td',money(i.priceCents)),el('td',money(i.freightCents)),el('td',i.priceCents===null?'Pendente':money(i.priceCents*i.quantity+i.freightCents)),el('td',state+' · '+(i.checkedAt?new Date(i.checkedAt).toLocaleString('pt-BR'):'Sem consulta')));body.append(row);}
 table.append(body);container.append(table,el('h2',(q.totals.missingPrices?'Total parcial: ':'Total: ')+money(q.totals.totalCents)),el('p','¹ Frete informado por linha, não por unidade. '+q.totals.missingPrices+' item(ns) sem preço.'),el('p','Preços sujeitos a alterações, estoque, variante, forma de pagamento e condições da loja. Valores antigos e manuais estão identificados.'));print.disabled=false;
 }catch(e){container.replaceChildren(el('p',e.message));}})();
print.onclick=()=>window.print();
