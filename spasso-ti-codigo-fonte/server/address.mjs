// Reverse lookup is requested by the portal, never by periodic agent reports.
const clean=v=>typeof v==='string'?v.trim().slice(0,200):'';
export function photonAddress(body){
 const p=body?.features?.[0]?.properties;if(!p||typeof p!=='object')return null;
 const result={city:clean(p.city||p.town||p.village||p.municipality),district:clean(p.district||p.suburb||p.neighbourhood||p.locality),street:clean(p.street||(p.osm_key==='highway'?p.name:'')),postcode:clean(p.postcode),state:clean(p.state),country:clean(p.country)};
 return Object.values(result).some(Boolean)?result:null;
}
export class AddressLookup{
 constructor({endpoint='https://photon.komoot.io/reverse',enabled=true,fetcher=fetch,origin='https://spassogerenciador.onrender.com',interval=1100}={}){
  const url=new URL(endpoint);if(url.protocol!=='https:'||url.username||url.password)throw Error('GEOCODER_URL deve usar HTTPS sem credenciais.');
  this.endpoint=url;this.enabled=enabled;this.fetcher=fetcher;this.origin=origin;this.interval=interval;this.cache=new Map();this.pending=new Map();this.queue=Promise.resolve();this.next=0;this.cooldown=0;
 }
 async lookup(location){
  if(!location)return {status:'no-position'};
  if(!this.enabled)return {status:'disabled'};
  const lat=Number(location.latitude),lon=Number(location.longitude);
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return {status:'no-position'};
  const key=lat.toFixed(5)+','+lon.toFixed(5),cached=this.cache.get(key);
  if(cached?.expires>Date.now())return cached.value;
  if(this.pending.has(key))return this.pending.get(key);
  if(this.pending.size>=24||this.cooldown>Date.now())return {status:'unavailable'};
  const task=this.queue.then(async()=>{
   if(this.cooldown>Date.now())return {status:'unavailable'};
   const delay=this.next-Date.now();if(delay>0)await new Promise(r=>setTimeout(r,delay));this.next=Date.now()+this.interval;
   let value;
   try{
    const url=new URL(this.endpoint);url.searchParams.set('lat',lat.toFixed(5));url.searchParams.set('lon',lon.toFixed(5));url.searchParams.set('limit','1');
    const response=await this.fetcher(url,{headers:{'User-Agent':'SpassoTI/0.8 (corporate inventory; '+this.origin+')','Accept':'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw Error('provider unavailable');
    const chunks=[];let bytes=0;for await(const chunk of response.body){bytes+=chunk.length;if(bytes>65536)throw Error('oversized response');chunks.push(Buffer.from(chunk));}
    const address=photonAddress(JSON.parse(Buffer.concat(chunks).toString('utf8')));value={status:address?'available':'not-found',address,provider:'Photon / OpenStreetMap',queriedAt:new Date().toISOString()};
   }catch{this.cooldown=Date.now()+30000;value={status:'unavailable'};}
   if(this.cache.size>=2000)this.cache.delete(this.cache.keys().next().value);
   this.cache.set(key,{value,expires:Date.now()+(value.status==='available'?86400000:120000)});return value;
  });
  this.queue=task.catch(()=>{});this.pending.set(key,task);try{return await task;}finally{this.pending.delete(key);}
 }
}
