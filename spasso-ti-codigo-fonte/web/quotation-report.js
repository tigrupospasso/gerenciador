const container=document.querySelector('#report'),print=document.querySelector('#print-quote');
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const money=n=>n===null?'Pendente':(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
(async()=>{try{
 const id=new URL(location.href).searchParams.get('id');if(!/^[a-f0-9-]{36}$/.test(id??''))throw Error('Selecione uma cotação no portal.');
 const r=await fetch('/api/quotations/'+id);if(!r.ok)throw Error(r.status===401?'Entre no portal para visualizar esta cotação.':'Cotação não encontrada.');const q=await r.json();
 container.replaceChildren();const header=el('header');header.className='quote-report-heading';const logoBox=el('div');logoBox.className='report-logo';const logo=el('img');logo.src='/logo-spasso.png';logo.alt='Grupo Spasso';logoBox.append(logo);const title=el('div');title.append(el('p','COTAÇÃO DE EQUIPAMENTOS'),el('h1',q.title));header.append(logoBox,title);container.append(header);
 const meta=el('p',(q.ticketNumber?'Chamado #'+q.ticketNumber+' · ':'')+'Emitida em '+new Date().toLocaleDateString('pt-BR'));meta.className='quote-report-meta';container.append(meta);document.title='Cotacao-SpassoTI-'+q.id.slice(0,8);
 const table=el('table');table.className='quote-print-table';const head=el('thead'),hr=el('tr');for(const h of ['Produto','Fornecedor','Qtd.','Valor unitário','Frete','Total'])hr.append(el('th',h));head.append(hr);table.append(head);const body=el('tbody');
 for(const i of q.items){
  const others=i.offers??[],options=[{supplier:i.supplier,priceCents:i.priceCents,freightCents:i.freightCents,main:true},...others.map(o=>({...o,main:false}))],span=options.length;
  options.forEach((o,n)=>{const row=el('tr');if(!o.main)row.className='quote-option-row';
   if(n===0){const product=el('td',i.name);product.rowSpan=span;row.append(product);}
   row.append(el('td',o.supplier||'—'));
   if(n===0){const qty=el('td',i.quantity);qty.rowSpan=span;row.append(qty);}
   const total=o.priceCents===null?'Pendente':money(o.priceCents*i.quantity+o.freightCents);
   row.append(el('td',money(o.priceCents)),el('td',money(o.freightCents)),el('td',span>1&&o.main?total+' (usado no total)':total));body.append(row);});
 }
 table.append(body);container.append(table);const total=el('h2',(q.totals.missingPrices?'Total parcial: ':'Total: ')+money(q.totals.totalCents));total.className='quote-report-total';container.append(total);
 if(q.totals.missingPrices){const warning=el('p',q.totals.missingPrices+' item(ns) com preço pendente. Total parcial.');warning.className='quote-report-pending';container.append(warning);}
 if(q.notes){const notes=el('section');notes.className='quote-report-notes';notes.append(el('h3','Observações'),el('p',q.notes));container.append(notes);}
 const signature=el('div');signature.className='quote-signature';const sign=el('div');sign.className='quote-sign-box';const line=el('span','Aprovação do gestor');line.className='quote-sign-line';sign.append(line,el('p','Data: ____ / ____ / ______'));signature.append(sign);container.append(signature);print.disabled=false;
 }catch(e){container.replaceChildren(el('p',e.message));}})();
print.onclick=()=>window.print();

