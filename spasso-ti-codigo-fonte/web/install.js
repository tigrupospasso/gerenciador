const code=new URLSearchParams(location.hash.slice(1)).get('pair')??'';
history.replaceState(null,'',location.pathname);
const button=document.querySelector('#download-setup'),status=document.querySelector('#install-message');
if(!/^[A-Za-z0-9_-]{43}$/.test(code)){button.disabled=true;status.textContent='Link incompleto. Peça ao TI um novo link de Cadastro rápido.';}
button.onclick=async()=>{button.disabled=true;status.textContent='Preparando o instalador…';try{
 const response=await fetch('/api/install/download',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
 if(!response.ok)throw Error((await response.json()).error);
 const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='SpassoTI-'+code+'.exe';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 status.textContent='Abra o arquivo baixado para continuar. Se o link expirar antes da vinculação, solicite outro.';
}catch(error){status.textContent=error.message;}finally{button.disabled=false;}};
