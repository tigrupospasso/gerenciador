import https from 'node:https';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import ipaddr from 'ipaddr.js';
import {load} from 'cheerio';

export function productUrl(value){
 let u;try{u=new URL(value);}catch{throw Error('Cole um link HTTPS válido do produto.');}
 if(u.protocol!=='https:'||u.username||u.password||(u.port&&u.port!=='443')||value.length>2048||isIP(u.hostname.replace(/^\[|\]$/g,''))||!u.hostname.includes('.')||/\.(local|localhost|internal|test|invalid)$/i.test(u.hostname))throw Error('Use um endereço público HTTPS de uma loja, sem credenciais.');
 u.hash='';return u.href;
}
export function publicAddress(address){try{return ipaddr.process(address).range()==='unicast';}catch{return false;}}
export async function publicTarget(hostname,resolver=lookup){
 const records=await resolver(hostname,{all:true,verbatim:true});
 if(!records.length||records.some(r=>!publicAddress(r.address)))throw Error('A consulta a endereços internos não é permitida.');
 return records.find(r=>r.family===4)??records[0];
}
// DNS is validated and pinned for the TLS request; each redirect is checked again.
async function readPage(address,deadline,redirects=0){
 const url=new URL(productUrl(address));if(redirects>3)throw Error('A loja redirecionou muitas vezes.');
 const target=await publicTarget(url.hostname);
 const remaining=deadline-Date.now();if(remaining<=0)throw Error('A loja demorou para responder.');
 const response=await new Promise((resolve,reject)=>{
  const request=https.get(url,{agent:false,headers:{'User-Agent':'SpassoTI-Quotation/1.0','Accept':'text/html,application/xhtml+xml','Accept-Encoding':'identity'},lookup:(_host,options,callback)=>options?.all?callback(null,[target]):callback(null,target.address,target.family)},resolve);
  const timer=setTimeout(()=>request.destroy(Error('A loja demorou para responder.')),remaining);
  request.on('error',reject);request.on('close',()=>clearTimeout(timer));
 });
 if([301,302,303,307,308].includes(response.statusCode)){response.resume();return readPage(new URL(response.headers.location??'',url).href,deadline,redirects+1);}
 if([403,429,503].includes(response.statusCode)){response.resume();throw Error('A loja bloqueou a consulta automática. Informe o preço manualmente.');}
 if(response.statusCode!==200){response.resume();throw Error('O produto não respondeu normalmente. Confira o link ou informe o preço manualmente.');}
 if(!String(response.headers['content-type']).includes('text/html')){response.destroy();throw Error('O link não retornou uma página de produto.');}
 let bytes=0;const parts=[];
 for await(const chunk of response){bytes+=chunk.length;if(bytes>3*1024*1024){response.destroy();throw Error('A página é grande demais para consulta automática.');}parts.push(chunk);}
 return {html:Buffer.concat(parts).toString('utf8'),url:url.href};
}
function price(value){
 if(typeof value==='number')return Number.isFinite(value)&&value>=0&&value<=10000000?Math.round(value*100):null;
 if(typeof value!=='string'||value.length>40)return null;
 let v=value.replace(/R\$|\s/g,'');if(v.includes(','))v=v.replace(/\./g,'').replace(',','.');
 return /^\d+(\.\d{1,2})?$/.test(v)?price(Number(v)):null;
}
export function parseProduct(html,address){
 const $=load(html),products=[];
 const visit=(v,depth=0)=>{if(!v||depth>12)return;if(Array.isArray(v)){for(const x of v)visit(x,depth+1);return;}if(typeof v!=='object')return;const types=[v['@type']].flat();if(types.some(t=>t==='Product'||t==='https://schema.org/Product'))products.push(v);if(v['@graph'])visit(v['@graph'],depth+1);if(v.mainEntity)visit(v.mainEntity,depth+1);};
 $('script[type="application/ld+json"]').each((_i,e)=>{try{visit(JSON.parse($(e).text()));}catch{}});
 const meta=key=>$(`meta[property="${key}"],meta[name="${key}"]`).first().attr('content');
 const product=products[0];let cents=null,availability='',source='';
 // An aggregate range is not a verified price for a selected product/variant.
 if(product){for(const offer of [product.offers].flat().filter(Boolean)){if(offer['@type']==='AggregateOffer'||String(offer.priceCurrency).toUpperCase()!=='BRL')continue;const p=price(offer.price??offer.priceSpecification?.price);if(p!==null){cents=p;availability=String(offer.availability??'');source='Dados estruturados da loja';break;}}}
 if(cents===null&&String(meta('product:price:currency')??meta('og:price:currency')).toUpperCase()==='BRL'){cents=price(meta('product:price:amount')??meta('og:price:amount'));if(cents!==null)source='Metadados da loja';}
 const outOfStock=/OutOfStock|Discontinued|SoldOut/i.test(availability);
 return {name:String(product?.name??meta('og:title')??$('title').first().text()??'').trim().slice(0,300),supplier:new URL(address).hostname.replace(/^www\./,''),priceCents:outOfStock?null:cents,status:outOfStock?'out-of-stock':cents===null?'manual-required':'available',message:outOfStock?'A loja informa produto indisponível.':cents===null?'Não foi possível confirmar um preço em reais. Informe o valor manualmente.':'Preço consultado; confira condições, variante e forma de pagamento na loja.',source,checkedAt:new Date().toISOString()};
}
export async function lookupProduct(address){
 const url=productUrl(address),deadline=Date.now()+10000;
 try{const {html,url:finalUrl}=await Promise.race([readPage(url,deadline),new Promise((_r,reject)=>{const timer=setTimeout(()=>reject(Error('A loja demorou para responder.')),10000);timer.unref();})]);return {...parseProduct(html,finalUrl),url};}
 catch(error){return {name:'',supplier:new URL(url).hostname.replace(/^www\./,''),url,priceCents:null,status:'manual-required',source:'',message:error.message,checkedAt:new Date().toISOString()};}
}
