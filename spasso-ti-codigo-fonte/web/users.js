let editingUser=null;
function openPassword(user=null){
  const own=!user || user.id===me.id, form=$('#password-form');form.reset();
  form.elements.id.value=user?.id??'';
  $('#password-title').textContent=own?'Minha senha':'Redefinir senha de '+user.name;
  $('#current-password-label').hidden=!own;form.elements.currentPassword.required=own;
  $('#password-error').textContent='';$('#password-dialog').showModal();
}
function openUser(user=null){
  editingUser=user;const form=$('#user-form');form.reset();
  form.elements.id.value=user?.id??'';form.elements.name.value=user?.name??'';
  form.elements.email.value=user?.email??'';form.elements.role.value=user?.role??'viewer';form.elements.active.checked=user?.active??true;
  $('#user-form-title').textContent=user?'Editar usuário':'Novo usuário';
  $('#new-user-password-label').hidden=!!user;form.elements.password.required=!user;
  $('#user-error').textContent='';$('#user-dialog').showModal();
}
async function loadUsers(){
  const all=await api('/users');$('#users-list').replaceChildren();
  for(const user of all){
    const card=node('article','','user-card');const info=node('div','','user-info');
    info.append(node('h2',user.name+(user.id===me.id?' (você)':'')),node('p',user.email),node('span',(user.role==='admin'?'Administrador':'Consulta')+' · '+(user.active?'Ativo':'Desativado'),user.active?'user-status':'user-status inactive'));
    const actions=node('div','','user-actions');
    const edit=node('button','Editar acesso','secondary');edit.onclick=()=>openUser(user);
    const password=node('button',user.id===me.id?'Minha senha':'Redefinir senha','secondary');password.onclick=()=>openPassword(user);
    actions.append(edit,password);card.append(info,actions);$('#users-list').append(card);
  }
}
$('#equipment-nav').onclick=()=>{$('#users-page').hidden=true;$('#dashboard').hidden=false;$('#equipment-nav').classList.add('nav-active');$('#users-nav').classList.remove('nav-active');map?.invalidateSize();};
$('#users-nav').onclick=async()=>{try{await loadUsers();$('#dashboard').hidden=true;$('#users-page').hidden=false;$('#users-nav').classList.add('nav-active');$('#equipment-nav').classList.remove('nav-active');message('');}catch(e){message(e.message);}};
$('#own-password').onclick=()=>openPassword();$('#new-user').onclick=()=>openUser();
document.querySelector('.close-user-dialog').onclick=()=>$('#user-dialog').close();document.querySelector('.close-password-dialog').onclick=()=>$('#password-dialog').close();
for(const id of ['user-dialog','password-dialog'])$('#'+id).addEventListener('close',()=>$('#'+id+' form').reset());
$('#user-form').onsubmit=async event=>{
  event.preventDefault();const form=event.target, button=form.querySelector('button');button.disabled=true;
  try{
    const body={name:form.elements.name.value,email:form.elements.email.value,role:form.elements.role.value,active:form.elements.active.checked};
    const id=form.elements.id.value;if(!id)body.password=form.elements.password.value;
    await api(id?'/users/'+id:'/users','POST',body);$('#user-dialog').close();
    if(id===me.id){showLogin();message('Seu acesso foi atualizado. Entre novamente.');return;}
    await loadUsers();message(id?'Acesso atualizado. As sessões anteriores foram encerradas.':'Usuário criado. Informe o e-mail e a senha inicial à pessoa.');
  }catch(e){$('#user-error').textContent=e.message;}finally{button.disabled=false;}
};
$('#password-form').onsubmit=async event=>{
  event.preventDefault();const form=event.target, button=form.querySelector('button');
  if(form.elements.password.value!==form.elements.confirmation.value){$('#password-error').textContent='As senhas não conferem.';return;}
  button.disabled=true;
  try{
    const id=form.elements.id.value,own=!id || id===me.id;
    await api(own?'/me/password':'/users/'+id+'/password','POST',{password:form.elements.password.value,currentPassword:form.elements.currentPassword.value});
    $('#password-dialog').close();
    if(own){showLogin();message('Senha alterada. Entre com a nova senha.');}
    else message('Senha redefinida. As sessões anteriores dessa conta foram encerradas.');
  }catch(e){$('#password-error').textContent=e.message;}finally{button.disabled=false;}
};
