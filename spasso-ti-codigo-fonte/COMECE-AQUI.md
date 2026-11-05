# Spasso TI — abrir e usar

1. Abra o Docker Desktop.
2. Dê dois cliques em **INICIAR.cmd**.
3. Aguarde a preparação e entre em **http://localhost:3000**.

**Acesso inicial:** consulte ACESSO-INICIAL.txt, incluído no pacote privado.

Já está configurado no pacote completo. Você não precisa editar o banco ou instalar Node.

Para adicionar as três pessoas: entre em **Usuários → + Novo usuário**. Para trocar suas senhas, use **Redefinir senha**. Para sua própria senha, use **Minha senha**.

Para fechar os serviços: **PARAR.cmd**. Para voltar: **INICIAR.cmd**. Os cadastros ficam salvos.

O agente pronto está em **agent/publish**. Cadastre cada notebook no painel, baixe a configuração exclusiva do agente e coloque o .env junto do executável. Execute e autorize a localização. O painel não instala nem autoriza o agente automaticamente.

Ao atualizar uma instalação existente, mantenha o nome e a localização da pasta para preservar a identificação dos volumes. Não apague volumes do Docker. O arquivo .env e o pacote completo são privados.

Detalhes: README.md. Hospedagem grátis: docs/ONLINE-GRATIS.md.
