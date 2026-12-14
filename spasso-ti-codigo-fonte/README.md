> **Usando seu Windows com Docker Desktop:** siga [COMECE-AQUI-WINDOWS.md](COMECE-AQUI-WINDOWS.md) e execute `INICIAR-SERVIDOR.cmd`. Nao precisa instalar Ubuntu nem formatar o computador.

> **Versão 0.12 — servidor Linux e atendimento no navegador:** consulte [COMECE-AQUI-LINUX.md](COMECE-AQUI-LINUX.md). O pacote prepara hospedagem própria e acesso entre unidades; a publicação exige Linux instalado, endereço HTTPS e teste externo.

> **Versão 0.11 — UltraVNC na rede interna:** use o [guia de instalação e teste](docs/ULTRAVNC-REDE-LOCAL.md). O portal permanece no Render; não é necessário configurar IP/ID manualmente. As instruções RustDesk anteriores são históricas.

# Spasso TI — versão 0.7

Projeto completo: painel com a logo do Grupo Spasso, inventário, mapa, gestão de usuários, API, PostgreSQL/PostGIS e agente Windows com consentimento.

## Começar no Windows

1. Instale e abra o Docker Desktop, usando containers Linux.
2. Copie .env.example para .env e defina ADMIN_EMAIL e ADMIN_PASSWORD. O código-fonte público não contém credenciais.
3. Dê dois cliques em **INICIAR.cmd**. Na primeira vez o Docker baixa os componentes e prepara o banco; pode levar alguns minutos.
4. Abra **http://localhost:3000**.

**Acesso inicial:** os valores definidos em ADMIN_EMAIL e ADMIN_PASSWORD no primeiro início do banco.

O acesso acima é criado quando a tabela de usuários está vazia. Os próximos usuários e alterações de senha ficam salvos no banco; reiniciar não restaura a senha inicial. Para parar, use PARAR.cmd. Para abrir novamente, INICIAR.cmd. Os dados persistem nos volumes do Docker.

Se for atualizar a instalação anterior, copie o conteúdo para **a mesma pasta existente**, sem renomeá-la e sem excluir volumes. Preserve seu .env se tiver configuração de banco própria. Para contas já criadas nesta versão, utilize a tela Usuários; o .env não redefine senhas automaticamente. RECUPERAR-ADMIN.cmd é o caminho explícito de recuperação.

## Criar usuários e trocar senhas

- Clique em **Usuários → + Novo usuário**.
- Preencha nome, e-mail, senha inicial (8 a 128 caracteres) e perfil. Salve e informe o acesso à pessoa.
- **Administrador:** cadastra equipamentos, gera credenciais do agente e gerencia contas.
- **Consulta:** visualiza inventário e mapa. Pode alterar sua própria senha.
- Para trocar a senha de alguém: **Usuários → Redefinir senha**, digite e confirme a nova senha.
- Para sua própria senha: **Minha senha**, informe a senha atual e a nova senha duas vezes.
- Para alterar e-mail, nome, perfil ou desativar: **Usuários → Editar acesso**. Desmarque Acesso ativo para bloquear a conta.

Troca de senha ou acesso encerra as sessões anteriores da conta na próxima requisição. O sistema impede remover/desativar o último administrador ativo. Não existe cadastro público de usuários, envio automático de e-mail ou recuperação por e-mail nesta versão.

## Esqueci o acesso administrativo

No computador que hospeda o Docker, abra .env e defina ADMIN_EMAIL e ADMIN_PASSWORD. Execute **RECUPERAR-ADMIN.cmd** e confirme digitando RECUPERAR. Isso recupera/ativa aquela conta como administrador, com a senha do arquivo. O comando preserva inventário e demais contas. Depois faça login novamente. Esse recurso exige acesso local aos arquivos e ao Docker.

## Agente automático no Windows

Use Cadastro rápido no portal e abra o link no navegador do PC. Baixe o único instalador e execute como administrador. Veja docs/VERSAO-0.7.md. O serviço envia status antes do login. O coletor inicia na sessão autorizada e fechar a janela minimiza para o ícone junto ao relógio. Cada perfil Windows exige autorização inicial de localização. Veja **docs/INSTALACAO-AUTOMATICA.md** para atualizar o portal, instalar, validar e remover.

No modo portátil, fechar encerra a coleta. Cadastro rápido vincula sem editar .env.

## Precisão e disponibilidade

A posição é obtida pelas APIs oficiais do Windows, sem alterar permissões. Wi-Fi, celular e satélite são aceitos com consentimento. Estimativas por IP ou precisão reduzida exigem autorização adicional na janela e são identificadas como aproximadas. Posições manuais e de origem desconhecida são descartadas.

O círculo representa o raio horizontal informado pelo Windows. Não garante endereço, sala, andar ou posição exata. A tela distingue horário de medição, tentativa e recebimento pelo servidor. Sem localização, mostra o motivo e mantém a última posição válida com sua data original. Nenhuma coordenada de demonstração é criada.

Online significa relatório recebido dentro de ONLINE_SECONDS (180 segundos por padrão). Sem internet, com o computador desligado/suspenso ou sem serviço/agente ativo não há novos envios. Se mudar INTERVAL_SECONDS no agente, ajuste ONLINE_SECONDS para mais que esse intervalo. Relatórios fora dos limites ou atrasados são validados; amostras antigas não substituem posição mais recente. O protótipo guarda somente a última posição, sem trilha de deslocamentos. Não há fila local de posições offline.

## Hospedar online

Veja **docs/ONLINE-GRATIS.md** para Render + Supabase e **docs/DEPLOY-VPS.md** para servidor próprio. Os três colegas precisam somente de contas do Spasso TI; não precisam de acesso ao GitHub, Docker ou banco.

Qualquer .env configurado é privado e contém credenciais: não envie esse arquivo, o pacote privado ou backups ao GitHub. O .gitignore exclui .env, executáveis gerados e dependências. Publique apenas o código-fonte no repositório privado. Antes da exposição pública, altere a senha inicial pelo painel.

## Desenvolvimento e testes

Node 24 LTS. Para rodar sem Docker, copie .env.example para .env, defina as credenciais e STORE=memory; execute npm ci e npm start. O modo memory perde inventário e usuários ao encerrar e não é aceito em produção.

Execute **npm test**. Para incluir os testes reais de PostGIS, defina TEST_DATABASE_URL para um banco descartável de testes: os testes criam registros e schemas sintéticos e os removem ao final. Nunca use banco de produção. O workflow fornecido valida API, integração PostGIS e compilação Windows quando colocado em .github/workflows na raiz do repositório.

Recompilar o agente: dotnet publish agent/AssetTrack.Agent -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o agent/publish. Requer SDK .NET 10. O código mantém namespaces compatíveis; o executável é SpassoTI.Agent.exe.

## Segurança e escopo

Senhas têm salt aleatório e hash scrypt. O banco não guarda senhas de usuários em texto. Sessões HttpOnly/SameSite, Secure em produção, com expiração de 8 horas e invalidação após alteração da conta; reiniciar o app encerra sessões. Há controle de perfis, CSRF, origem, limite de requisições, validação de dados, consultas parametrizadas e credenciais de agente armazenadas somente como hash.

Tabelas usam Row Level Security sem políticas públicas, bloqueando acesso por roles públicas do Supabase. A API conecta ao banco com o proprietário autorizado. Tokens e coordenadas não aparecem nos logs de acesso. As conexões SQL remotas aceitam TLS com verificação de certificado, incluindo CA fornecida pelo provedor quando necessário.

Esta versão roda em uma instância do app. Ainda não inclui MFA, auditoria persistente, atestação do dispositivo ou instalador corporativo assinado. Um token de agente comprometido pode falsificar relatórios. Na instalação automática o token é protegido por DPAPI e permissões de Administradores/SYSTEM. No modo portátil fica em arquivo privado do perfil ou .env; restrinja o acesso. Faça backups criptografados e teste restauração antes de distribuição ampla. Formalize a finalidade e a ciência dos colaboradores.

O mapa utiliza Leaflet e tiles OpenStreetMap: o navegador envia IP e área consultada ao provedor de tiles. Para uso intenso ou requisitos específicos de privacidade, adote provedor apropriado. Política: https://operations.osmfoundation.org/policies/tiles/ .

## Cadastro rápido pelo AnyDesk

Clique em Cadastro rápido, gere um link temporário e abra no navegador do PC de destino para baixar o instalador simplificado. O nome da máquina é cadastrado automaticamente, sem editar .env. Detalhes: docs/CADASTRO-RAPIDO.md.

## Diagnóstico de localização

O agente 0.4 mostra origem/precisão/horário do Windows e permite autorizar estimativas aproximadas por IP ou precisão reduzida. Posições manuais/desconhecidas continuam bloqueadas. Veja docs/LOCALIZACAO-WINDOWS.md.

## Gerenciar equipamentos

Administradores podem editar, renomear e excluir equipamentos e configurar o próximo número dos padrões spnt/spdt. O próximo notebook começa em spnt109 e a sequência de desktop é ajustável separadamente. Veja docs/GERENCIAR-DISPOSITIVOS.md. Renomear mantém o vínculo e a última posição; não renomeia o Windows.

