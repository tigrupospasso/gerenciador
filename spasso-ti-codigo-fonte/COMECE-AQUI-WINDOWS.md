# Spasso TI pelo Docker no Windows

Use seu Windows normalmente. Docker Desktop/WSL2 executam os servicos Linux em segundo plano. Nao precisa formatar o PC nem instalar Ubuntu em uma VM separada.

1. Abra Docker Desktop e aguarde **Engine running**.
2. Nesta pasta, de duplo clique em **INICIAR-SERVIDOR.cmd**.
3. Mantenha a janela aberta durante o primeiro build. O iniciador usa o banco existente, faz um backup e depois atualiza o aplicativo.
4. Ao terminar, o navegador abre o endereco configurado, normalmente **http://localhost:3000**. O acesso inicial esta no arquivo privado **ACESSO-INICIAL.txt**. Contas existentes mantem suas senhas atuais.
5. A janela de comandos pode ser fechada depois de aparecer **PAINEL PRONTO**. Docker precisa continuar aberto e o PC ligado, sem suspensao, para servir o sistema.

O iniciador nao apaga volumes nem redefine senhas de contas existentes. Os backups ficam em `backups`, com acesso restrito; copie-os periodicamente para outro disco seguro.

## Acesso de outras unidades

Esta primeira inicializacao publica o painel somente no proprio PC. O cadastro de agentes fica desabilitado em modo local para evitar gerar um instalador com endereco incorreto.

Para atender outras unidades, configure um endereco HTTPS fixo, por exemplo usando o Cloudflare Tunnel descrito em `COMECE-AQUI-LINUX.md`. O servidor continua no Docker do Windows; as partes de formatacao e instalacao do Linux desse guia nao se aplicam aqui. A etapa publica exige configurar o dominio/tunel e compilar o instalador para esse endereco.

## Se houver erro

Mantenha a mensagem da janela para diagnostico. **Docker instalado** e **Engine running** sao coisas diferentes; confirme o estado do aplicativo. Uma restricao de acesso da sessao do assistente ao canal interno do Docker nao significa que o atalho, executado pelo usuario no Windows, esteja sem acesso.

Nao use **Delete**, **Reset to factory defaults** nem remova volumes para tentar resolver a inicializacao: isso pode apagar dados. O iniciador nao depende dessas acoes.
