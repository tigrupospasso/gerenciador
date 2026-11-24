import ExcelJS from 'exceljs';
export const quoteStatus=i=>i.priceCents===null?'Preço pendente':i.lookupStatus!=='available'&&i.priceSource==='store'?'Último preço salvo':i.priceSource==='manual'?'Preço manual':'Consultado na loja';
export async function quotationWorkbook(q){
 const workbook=new ExcelJS.Workbook();workbook.creator='Grupo Spasso';workbook.created=new Date();workbook.calcProperties.fullCalcOnLoad=true;
 const sheet=workbook.addWorksheet('Cotação',{views:[{state:'frozen',ySplit:5}],pageSetup:{orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0}});
 sheet.columns=[{width:40},{width:24},{width:12},{width:18},{width:18},{width:20},{width:25},{width:24},{width:65}];
 sheet.mergeCells('A1:I1');sheet.getCell('A1').value='SPASSO TI · COTAÇÃO DE EQUIPAMENTOS';sheet.getCell('A1').font={bold:true,size:18,color:{argb:'FF0C3273'}};sheet.getRow(1).height=34;
 sheet.mergeCells('A2:I2');sheet.getCell('A2').value=q.title;sheet.getCell('A2').font={bold:true,size:14};
 sheet.mergeCells('A3:I3');sheet.getCell('A3').value='Exportado em '+new Date().toLocaleString('pt-BR')+' · moeda BRL · '+q.totals.missingPrices+' item(ns) sem preço. Frete por linha, não por unidade.';
 const headings=['Produto','Fornecedor','Quantidade','Preço unitário (R$)','Frete da linha (R$)','Total da linha (R$)','Situação / data do preço','Última consulta','Link da loja'];
 const header=sheet.getRow(5);header.values=headings;header.height=28;header.eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF0C3273'}};});
 for(const item of q.items){const n=sheet.rowCount+1;const total=(item.priceCents===null?0:item.priceCents*item.quantity)+item.freightCents;
  const row=sheet.addRow([item.name,item.supplier,item.quantity,item.priceCents===null?null:item.priceCents/100,item.freightCents/100,{formula:`IF(D${n}="",E${n},C${n}*D${n}+E${n})`,result:total/100},quoteStatus(item)+(item.priceAt?' · '+new Date(item.priceAt).toLocaleString('pt-BR'):''),item.checkedAt?new Date(item.checkedAt).toLocaleString('pt-BR'):'Não consultado',{text:item.url,hyperlink:item.url}]);
  row.alignment={vertical:'top',wrapText:true};row.height=42;for(const column of ['D','E','F'])row.getCell(column).numFmt='"R$" #,##0.00';
  if(item.priceCents===null)row.getCell('G').font={color:{argb:'FF9A6000'},bold:true};
 }
 const first=6,last=sheet.rowCount,totalRow=sheet.addRow(['TOTAL'+(q.totals.missingPrices?' PARCIAL':''),'','','','',{formula:last>=first?`SUM(F${first}:F${last})`:'0',result:q.totals.totalCents/100}]);
 totalRow.font={bold:true,color:{argb:'FF0C3273'}};totalRow.getCell('F').numFmt='"R$" #,##0.00';
 sheet.addRow([]);sheet.addRow(['Observações',q.notes]);sheet.addRow(['Condições','Preços sujeitos a alterações, disponibilidade, variante e forma de pagamento. Valores manuais ou antigos estão identificados.']);sheet.autoFilter={from:'A5',to:'I'+Math.max(5,last)};
 return Buffer.from(await workbook.xlsx.writeBuffer());
}
