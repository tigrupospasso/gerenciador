const beforeInstallQuick=$('#quick-enroll').onclick;
function refreshInstallTarget(){
 const form=$('#pair-form'),target=$('#install-target').value;
 for(const label of form.querySelectorAll('label'))if(!label.querySelector('#install-target'))label.hidden=!!target;
 $('#install-target-note').textContent=target?'Recupera o vínculo deste equipamento e preserva nome, informações e última posição. A credencial anterior será substituída se necessário.':'Cria um novo cadastro, inclusive se o anterior foi excluído. Se o equipamento ainda existe no portal, selecione-o acima para atualizar sem duplicar.';
}
$('#quick-enroll').onclick=async event=>{
 const opening=beforeInstallQuick(event);
 const select=$('#install-target');select.replaceChildren(new Option('Novo equipamento',''));
 for(const d of devices)select.add(new Option(d.name+' · '+d.assetTag,d.id));
 select.value=event?.installDeviceId??'';refreshInstallTarget();await opening;
};
$('#install-target').onchange=refreshInstallTarget;
async function openAgentUpdate(d){
 const event=new Event('click');event.installDeviceId=d.id;await $('#quick-enroll').onclick(event);
}
