import ExcelJS from 'exceljs';
import fs from 'node:fs';
export async function quotationWorkbook(q){
 const workbook=new ExcelJS.Workbook();workbook.creator='Grupo Spasso';workbook.created=new Date();workbook.calcProperties.fullCalcOnLoad=true;
 const sheet=workbook.addWorksheet('Cotação',{views:[{state:'frozen',ySplit:5}],pageSetup:{orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,horizontalCentered:true,margins:{left:.3,right:.3,top:.4,bottom:.4,header:.2,footer:.2},printTitlesRow:'1:5'}});
 sheet.columns=[{width:55},{width:23},{width:12},{width:20},{width:18},{width:22}];
 const navy='FF0C3273',pale='FFF0F4FA',line='FFDCE3ED';
 const image=workbook.addImage({buffer:fs.readFileSync(new URL('../web/logo-spasso.png',import.meta.url)),extension:'png'});
 sheet.addImage(image,{tl:{col:0,row:0},ext:{width:82,height:82},editAs:'oneCell'});
 sheet.mergeCells('A1:F1');sheet.getCell('A1').value='COTAÇÃO DE EQUIPAMENTOS';sheet.getCell('A1').font={bold:true,size:11,color:{argb:navy}};sheet.getRow(1).height=22;
 sheet.mergeCells('A2:F2');sheet.getCell('A2').value=q.title;sheet.getCell('A2').font={bold:true,size:18,color:{argb:navy}};sheet.getCell('A2').alignment={wrapText:true,vertical:'middle'};sheet.getRow(2).height=36;
 sheet.mergeCells('A3:F3');sheet.getCell('A3').value=(q.ticketNumber?'Chamado #'+q.ticketNumber+'  ·  ':'')+'Emitida em '+new Date().toLocaleDateString('pt-BR');sheet.getCell('A3').font={size:11,color:{argb:'FF53647B'}};sheet.getRow(3).height=20;for(const n of [1,2,3])sheet.getCell('A'+n).alignment={...sheet.getCell('A'+n).alignment,indent:5,vertical:'middle'};
 const headings=['Produto','Fornecedor','Quantidade','Valor unitário','Frete','Total'];
 const header=sheet.getRow(5);header.values=headings;header.height=28;header.eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'},size:11};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:navy}};c.alignment={vertical:'middle',wrapText:true};});
 for(const item of q.items){const n=sheet.rowCount+1,total=(item.priceCents===null?0:item.priceCents*item.quantity)+item.freightCents;
  const row=sheet.addRow([item.name,item.supplier,item.quantity,item.priceCents===null?null:item.priceCents/100,item.freightCents/100,{formula:'IF(ISNUMBER(D'+n+'),C'+n+'*D'+n+'+E'+n+',E'+n+')',result:total/100}]);
  row.height=Math.max(38,Math.ceil(item.name.length/50)*15+12);row.alignment={vertical:'middle',wrapText:true};
  row.eachCell({includeEmpty:true},c=>{c.font={size:11};c.border={bottom:{style:'hair',color:{argb:line}}};if(n%2===0)c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF7F9FC'}};});
  row.getCell('C').alignment={horizontal:'center',vertical:'middle'};for(const col of ['D','E','F']){row.getCell(col).numFmt='"R$" #,##0.00';row.getCell(col).alignment={horizontal:'right',vertical:'middle'};}
  if(item.priceCents===null){row.getCell('D').value='Pendente';row.getCell('D').font={bold:true,color:{argb:'FF805B00'}};}
 }
 const first=6,last=sheet.rowCount,totalRow=sheet.addRow(['TOTAL'+(q.totals.missingPrices?' PARCIAL':''),'','','','',{formula:last>=first?'SUM(F'+first+':F'+last+')':'0',result:q.totals.totalCents/100}]);
 totalRow.height=32;totalRow.eachCell({includeEmpty:true},c=>{c.font={bold:true,size:13,color:{argb:navy}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:pale}};c.alignment={vertical:'middle'};});totalRow.getCell('F').numFmt='"R$" #,##0.00';totalRow.getCell('F').alignment={horizontal:'right',vertical:'middle'};
 function fullRow(value){const row=sheet.addRow([value]);sheet.mergeCells(row.number,1,row.number,6);row.alignment={wrapText:true,vertical:'middle'};row.font={size:11,color:{argb:'FF53647B'}};return row;}
 if(q.totals.missingPrices)fullRow(q.totals.missingPrices+' item(ns) com preço pendente. Total parcial.').height=25;
 if(q.notes){sheet.addRow([]);fullRow('OBSERVAÇÕES').font={bold:true,size:10,color:{argb:navy}};fullRow(q.notes).height=Math.max(30,(q.notes.split('\n').length+Math.ceil(q.notes.length/140))*15);}
 sheet.addRow([]);sheet.addRow([]);const signature=sheet.addRow(['Aprovação do gestor','','','Data: ____ / ____ / ______']);sheet.mergeCells(signature.number,1,signature.number,3);sheet.mergeCells(signature.number,4,signature.number,6);signature.height=28;signature.font={size:11};for(const col of ['A','D'])signature.getCell(col).border={top:{style:'thin',color:{argb:'FF53647B'}}};
 sheet.pageSetup.printArea='A1:F'+sheet.rowCount;sheet.headerFooter.oddFooter='&R Página &P de &N';
 return Buffer.from(await workbook.xlsx.writeBuffer());
}

