> A partir da versão 0.11, consulte [UltraVNC na rede interna](ULTRAVNC-REDE-LOCAL.md). Este documento descreve a integração RustDesk anterior.

# Acesso remoto não supervisionado — Spasso TI 0.10

## Comportamento

O administrador autenticado no portal pode abrir o RustDesk para a máquina selecionada sem exigir aceite do funcionário em cada atendimento. Usuários de consulta não recebem a credencial nem podem chamar as rotas de conexão, status de credencial e rotação. O navegador pode pedir autorização para abrir o aplicativo externo RustDesk; isso é separado do aceite na máquina atendida. A sessão e o aplicativo continuam visíveis: não há modo oculto.

Cada PC recebe uma senha aleatória de 32 caracteres, própria e diferente dos demais. O serviço Windows, como SYSTEM, solicita apenas sua configuração autenticada, aplica a senha permanente pelo CLI oficial, configura approve-mode=password e verification-method=use-permanent-password e confirma ID/revisão ao portal. O portal não libera a conexão antes dessa confirmação. Falhas de configuração retornam ao modo de aceite por clique e aparecem como pendentes. O inventário e a localização continuam funcionando se o provisionamento remoto falhar.

## Uma configuração no Render

Adicione REMOTE_ACCESS_KEY como variável de ambiente: chave aleatória de 32 bytes em Base64. Na demonstração foi gerado um arquivo privado CHAVE-ACESSO-REMOTO.env fora do código-fonte para copiar em Environment > Add from .env. Nunca envie esse arquivo ao GitHub. Preserve uma cópia protegida da chave: trocá-la ou perdê-la impede ler as credenciais existentes; não há chave embutida nem fallback em texto aberto.

As credenciais são protegidas por AES-256-GCM, com nonce independente e autenticação vinculada ao ID do equipamento, na tabela remote_access_credentials. A chave de cifragem fica somente no ambiente do servidor. Não aparecem no inventário, relatórios, HTML inicial ou logs do aplicativo.

## Ativação e teste

1. Conclua a instalação administrativa do servidor RustDesk LAN no PC da TI. As portas e conectividade de rede continuam necessárias.
2. Em Configurar RustDesk, mantenha servidor, relay e chave pública existentes e marque Acesso não supervisionado para administradores do portal.
3. No PC do colega, execute o instalador atualizado (Adicionar equipamento para novo PC; Atualizar agente se já existir). Não exclua um cadastro para atualizar.
4. Aguarde o agente 0.10 entrar em contato e confirmar o provisionamento. O diálogo Conectar remotamente deve mostrar Pronto para conectar sem aceite.
5. Clique Conectar sem aceite no PC administrativo, que também precisa do cliente RustDesk configurado para o mesmo servidor. Confirme a abertura do aplicativo pelo navegador se solicitado. Valide o atendimento real em outro PC; conectar ao próprio ID não prova o fluxo.

A conexão por URI é emitida somente por POST autenticado de administrador, com Origin/CSRF e nova validação do perfil antes da resposta. A URI contém a credencial para o aplicativo nativo. Ela não é senha descartável e não deve ser compartilhada. O aplicativo RustDesk e administradores autorizados podem conservá-la após o uso; não se pode prometer que ela é inacessível ao administrador que a recebeu.

## Revogação e limite do RustDesk OSS

O RustDesk OSS autentica o PC pela senha, não pelo perfil do portal em cada pacote ou conexão nativa. A restrição de perfil é aplicada na emissão pelo portal. Uma credencial já obtida continua válida no aplicativo até ser substituída na máquina; o portal não é um proxy de todas as conexões RustDesk.

Trocar credencial deste PC solicita nova senha e bloqueia nova emissão pelo portal até confirmação pelo agente. Ao desativar/rebaixar um administrador ou redefinir sua senha no portal, a rotação dos equipamentos cuja credencial ele obteve é solicitada automaticamente. A efetivação depende do agente online e do próximo ciclo; não é instantânea e não encerra uma sessão nativa já estabelecida. Em uma retirada urgente de acesso, além de bloquear a conta, interrompa as sessões e aplique a rotação/controle de rede com a máquina disponível.

Desmarcar o modo não supervisionado faz os agentes atualizados voltarem ao aceite por clique no próximo contato. Uma falha de internet/portal impede receber uma mudança de política: não há garantia de revogação em máquina desconectada do portal. Excluir o cadastro não desinstala o RustDesk nem troca uma senha já instalada; faça a desativação/rotação e confirme sua aplicação antes de excluir ou retire o cliente da máquina.

Para controle central obrigatório de identidades em toda conexão, será preciso uma solução com autenticação/autorização central própria (ou edição adequada), além deste fluxo OSS. O sistema não afirma oferecer SSO/RBAC nativo do RustDesk OSS.

## Verificações

Testes de API para consulta versus administrador, CSRF, token de outro dispositivo, confirmação por revisão, credencial cifrada, rotação e rebaixamento de perfil; teste PostgreSQL de persistência/concor­rência/cascade; UI desktop/celular sem segredo no DOM e estado pendente/confirmado; compilação Windows/Docker. A aplicação real no RustDesk e o acesso entre dois PCs precisam ser validados no ambiente LAN.

Referências oficiais: https://rustdesk.com/docs/en/self-host/client-configuration/advanced-settings/ e https://rustdesk.com/docs/en/self-host/client-deployment/ .
