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

## Link gratuito para demonstracao (sem dominio)

1. No painel local, altere a senha do administrador para uma senha exclusiva de pelo menos 16 caracteres. O publicador verifica o login antes de abrir o tunel.
2. Com Docker e servidor local funcionando, abra PUBLICAR-TESTE-GRATIS.cmd. Nao precisa executar como administrador.
3. Informe seu email e senha atuais do portal. A senha nao aparece nem e gravada pelo publicador.
4. Aguarde backup e build. Confirme o login novamente quando solicitado para ativar o modo remoto pela internet.
5. O navegador abrira o endereco HTTPS trycloudflare.com. Ele tambem fica em LINK-TESTE.txt.
6. No celular, desligue Wi-Fi e confira se o login funciona pelo link publico. Depois gere Cadastro rapido nesse endereco e instale em um PC de teste autorizado. Confirme inventario, localizacao disponivel e acesso remoto pelo navegador a partir de outra rede.

Este e um Quick Tunnel gratuito, para testes, sem garantia de disponibilidade. Deixe PC e Docker ligados, sem suspensao. O painel exige login; nao compartilhe senhas nem links de cadastro com terceiros.

O hostname pode mudar se o tunel for recriado/reiniciado. Os agentes instalados guardam o endereco anterior: nesse caso, publique novamente e gere novos links para atualizar o vinculo. O script tenta aproveitar o tunel que ja estiver rodando. Isso nao substitui um dominio estavel para producao.

Depois de publicar, use PUBLICAR-TESTE-GRATIS.cmd para retomar. INICIAR-SERVIDOR.cmd retorna a aplicacao ao modo local; nao serve para retomar a publicacao. Para suspender o acesso externo, pare o servico quick-tunnel no Docker Desktop, sem apagar volumes. O portal e banco continuam locais. A configuracao .env original e os dados do Render nao sao alterados pelo publicador.

Se uma tentativa anterior mostrou SeSecurityPrivilege depois de copiar o backup, execute novamente PUBLICAR-TESTE-GRATIS.cmd atualizado, com seu usuario normal. A protecao do arquivo foi corrigida para modificar apenas as permissoes de acesso, sem alterar proprietario ou auditoria. O backup anterior e os volumes sao preservados.

O publicador considera apenas os logs desde o inicio atual do container quick-tunnel e espera a confirmacao de conexao. Erros transitorios no HTTPS, inclusive 530, sao repetidos por ate tres minutos. Se persistirem, os logs recentes sao salvos em deploy/windows/private/quick-diagnostic.log antes de parar o tunel iniciado na tentativa. O diagnostico ajuda a distinguir falha de rede, DNS ou conexao do conector; nao altere firewall ou Defender sem identificar a causa.

## Fluidez do atendimento remoto

A tela de atendimento permite alternar entre Mais fluido (padrao), Equilibrado e Mais nitido durante a sessao. Mais fluido solicita menor qualidade JPEG para reduzir o volume de imagem, quando o codificador negociado oferece esse recurso. A compressao permanece no nivel moderado para evitar elevar desnecessariamente o uso de CPU. O efeito deve ser comparado no PC real; nao elimina latencia de rede ou sobrecarga de captura.

A alteracao e do portal: execute PUBLICAR-TESTE-GRATIS.cmd para recompilar a aplicacao e depois recarregue a tela de atendimento. Nao e necessario reinstalar o agente para usar esse seletor. Aguarde terminar qualquer atendimento antes de atualizar, pois o build reinicia a aplicacao e encerra sessoes em andamento.

## Hub e cotações (0.13.0)

Depois do login, o portal abre o Hub. Escolha Gestão de equipamentos ou Cotações; o botão Hub retorna à tela inicial. A conta e as permissões existentes são preservadas.

Em Cotações, clique em Nova cotação, informe título e observações e adicione links HTTPS dos produtos com suas quantidades. O portal tenta ler nome e preço em BRL dos dados públicos da loja. Não executa scripts nem contorna CAPTCHA, login ou bloqueios. Se não conseguir confirmar o preço, o item fica pendente e permite edição manual. Ao consultar novamente, uma falha preserva o último preço salvo e indica que ele está antigo.

Cada linha tem frete total próprio, não multiplicado pela quantidade. Totais com preços pendentes são apresentados como parciais. Atualizar preços consulta os itens em lotes; a atualização automática opcional acontece a cada 15 minutos somente enquanto a tela estiver aberta e visível. A loja pode mostrar condições diferentes para PIX, parcelamento ou variantes: confirme na página antes da compra.

Baixar Excel gera um arquivo .xlsx com fórmulas, valores de referência, links e datas. Imprimir / PDF abre o relatório: escolha Salvar como PDF na impressão do navegador. Usuários Consulta visualizam e exportam; Administradores criam e alteram as cotações. A nova tabela ti_quotations é criada automaticamente no PostgreSQL, sem apagar tabelas ou equipamentos existentes.

A atualização é do portal e não exige reinstalar agentes. Para aplicar no Docker, use PUBLICAR-TESTE-GRATIS.cmd após encerrar atendimentos remotos. O iniciador faz backup antes do build. O projeto continua na pasta atual.
