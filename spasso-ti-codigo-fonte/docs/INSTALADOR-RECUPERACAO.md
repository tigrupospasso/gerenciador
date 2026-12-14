# Correção do instalador — 0.7.2
O instalador anterior bloqueava a instalação quando encontrava uma credencial antiga rejeitada pelo portal. A mensagem também misturava credencial revogada com link expirado.

Agora o administrador seleciona o equipamento no portal e clica em Atualizar agente. O link fica vinculado explicitamente àquele cadastro. Ele permite substituir a credencial antiga mantendo ID, nome, campos, última localização e contador. Não há busca por hostname nem reativação automática de um cadastro por credencial inválida. Somente o administrador gera esse vínculo de recuperação.

Cadastro rápido também permite escolher entre Novo equipamento e um equipamento existente. Ao escolher Novo equipamento e gerar um link novo, o administrador autoriza criar um novo cadastro mesmo que o PC ainda tenha configuração antiga. Isso permite recadastrar equipamentos excluídos. Para um equipamento que ainda existe, escolha Atualizar agente para preservar seu ID. A credencial antiga permanece inválida e um link usado/expirado não permite recriar o cadastro.

O instalador verifica o link antes de baixar o runtime e mostra a mensagem real do servidor. Após provisionar, salva a credencial pendente com DPAPI da máquina e permissões Administradores/SYSTEM. Assim, uma nova tentativa no mesmo computador pode retomar a instalação com o mesmo arquivo, mesmo que a vinculação já tenha sido consumida. A credencial pendente é validada no servidor antes de ser usada, não contorna revogação e é apagada ao concluir ou desinstalar.

Para atualizar:
1. Feche o instalador anterior.
2. No portal, recarregue com Ctrl+F5, selecione o equipamento e clique em Atualizar agente.
3. Gere e abra o novo link no navegador do PC. Baixe o novo instalador e execute.
4. O runtime já instalado é reaproveitado; não exclua cadastros ou pastas de configuração manualmente.

A vinculação de recuperação invalida a credencial anterior. Validar em um PC piloto. Não altera permissões de geolocalização ou de acesso remoto.
