# Spasso TI no seu computador com Linux

Este pacote prepara portal, PostgreSQL/PostGIS e atendimento remoto no navegador. Os computadores atendidos continuam no Windows, com o agente Spasso TI. O computador do administrador pode usar Linux, Windows ou macOS com navegador atualizado.

O software não substitui a instalação física do Linux, a conta de DNS nem o teste entre redes. Só considere o acesso externo pronto depois de concluir o teste do final deste guia. O servidor precisa permanecer ligado, com internet e sem suspensão automática.

## 1. Backup antes de instalar o Linux

A opção **Apagar disco e instalar Ubuntu** remove Windows, programas e arquivos do disco escolhido. Faça backup antes de chegar a essa tela.

Guarde em outro disco ou em armazenamento seguro:

- Documentos, Área de Trabalho, Downloads e arquivos de trabalho.
- Este pacote do projeto.
- O arquivo privado `CHAVE-ACESSO-REMOTO.env`, em `outputs`, e a configuração privada `.env`, se for migrar o banco existente. Essas chaves não são publicadas no GitHub.
- A chave de recuperação do BitLocker, se o computador usar BitLocker e você pretender preservar o Windows.

**Use um local de backup diferente do pendrive do instalador.** Criar o pendrive de instalação também apaga o conteúdo dele. Confirme que o backup abre antes de prosseguir.

## 2. Pendrive do Ubuntu

1. Baixe **Ubuntu Desktop 26.04.1 LTS, Intel/AMD 64-bit** em https://ubuntu.com/download/desktop. A edição Desktop facilita administrar este primeiro servidor pelo próprio PC.
2. Use um pendrive de 16 GB ou maior, preferencialmente vazio.
3. Baixe Rufus somente de https://rufus.ie/pt_BR/.
4. No Rufus, confira o **Dispositivo**: deve ser o pendrive correto. Em **Selecionar**, escolha o arquivo ISO do Ubuntu.
5. Use o destino UEFI adequado ao PC e mantenha as demais opções recomendadas pelo Rufus para a imagem. Clique em **Iniciar** e aguarde terminar. A gravação apaga o pendrive selecionado.

Guia oficial: https://ubuntu.com/tutorials/create-a-usb-stick-on-windows

## 3. Instalação no PC

1. Reinicie com o pendrive conectado. Abra o menu de boot com a tecla informada pelo fabricante e escolha a opção **UEFI** do pendrive. F12 é comum, mas a tecla varia.
2. Escolha **Experimentar Ubuntu** primeiro, para conferir vídeo, teclado, rede e funcionamento básico.
3. Abra **Instalar Ubuntu**, selecione português e o teclado correto, conecte o cabo de rede e siga a instalação interativa padrão.
4. Na escolha do disco, use **Apagar disco e instalar Ubuntu** somente se este PC será dedicado ao Linux e o backup estiver confirmado. Para preservar o Windows, use a opção de instalar ao lado quando disponível ou planeje as partições antes de continuar.
5. Crie seu usuário Linux com uma senha forte. Sugestão de nome do computador: `spasso-ti-servidor`. Use o fuso de São Paulo.
6. Termine a instalação, reinicie e retire o pendrive quando o instalador orientar.
7. No Ubuntu, instale as atualizações oferecidas. Em **Energia**, configure o servidor para não suspender automaticamente enquanto estiver conectado à energia.

Guia oficial: https://ubuntu.com/tutorials/install-ubuntu-desktop

## 4. Abra o projeto e instale Docker

Extraia o pacote para uma pasta como `~/spasso-ti`. Abra um terminal nessa pasta. O terminal deve estar na pasta que contém `Dockerfile` e `SPASSO-LINUX.sh`.

```bash
sudo bash deploy/linux/INSTALAR-DOCKER.sh
```

O script usa o repositório oficial Docker para Ubuntu. Não remove instalações antigas automaticamente. Se houver conflito com outro Docker, mostra o motivo para manutenção. O banco será persistido em volume Docker e não será publicado na rede.

## 5. Endereço fixo e acesso pela internet

O caminho recomendado é **Cloudflare Tunnel com domínio próprio**. Não exige criar um IP público nem liberar portas de entrada no roteador. O túnel precisa de saída de rede permitida no servidor. Um IP público seria contratado/configurado com o provedor, não criado pelo aplicativo.

Você precisará de:

- Conta Cloudflare sob controle da empresa.
- Um domínio que você possa administrar, ou um subdomínio delegado pelo responsável pelo domínio. Um domínio novo costuma ter cobrança anual; o túnel pode usar o plano gratuito compatível com essa configuração.
- Um nome fixo, por exemplo `ti.seudominio.com.br`.

Passos:

1. Adicione o domínio à conta Cloudflare ou coordene um subdomínio com quem administra o DNS. Ao trabalhar com o domínio usado por e-mail ou site da empresa, preserve os registros existentes; não troque servidores DNS sem conferir a zona completa com o responsável.
2. No painel Cloudflare One, crie um **Cloudflare Tunnel**, tipo **cloudflared**, com nome como `spasso-ti-linux`.
3. Escolha a instalação por **Docker** e copie apenas o token de execução. O Compose deste projeto já executará o conector. Guarde o token localmente; ele não deve ir para o GitHub nem para o chat.
4. Adicione uma aplicação publicada com o hostname escolhido, tipo **HTTP**, serviço **`app:3000`**. Esse nome é o serviço Docker na mesma rede do conector.
5. O login do portal protege o acesso administrativo; os agentes usam tokens próprios. Uma camada adicional que exija login interativo em todas as rotas impediria a comunicação dos agentes. Planeje qualquer proteção adicional distinguindo usuários e APIs.

Documentação oficial: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/

**Quick Tunnel não é o endereço definitivo:** o nome temporário muda e não tem garantia de disponibilidade. Use um domínio fixo antes de instalar o agente em várias unidades.

## 6. Configure e inicie

Na pasta do projeto:

```bash
sudo bash SPASSO-LINUX.sh configurar
```

Informe o endereço HTTPS fixo, e-mail do administrador e o token do túnel. O script gera senhas e chave de criptografia, guarda em `deploy/linux/.env` com acesso restrito e não sobrescreve uma configuração existente.

```bash
sudo bash SPASSO-LINUX.sh iniciar
```

A primeira execução baixa imagens e compila o instalador Windows para **o endereço do seu servidor**. Isso pode demorar vários minutos e consumir alguns GB de disco. Não depende de .NET instalado no Ubuntu.

Leia as credenciais iniciais somente no seu terminal:

```bash
sudo cat deploy/linux/CREDENCIAIS-LOCAL.txt
```

Acesse o endereço HTTPS no navegador, entre e troque a senha em **Minha senha**. O modo de acesso pela internet já fica habilitado para uma base nova. Em uma base migrada, confira a opção **Acesso remoto** no painel.

## 7. Instale nos computadores Windows

1. No seu portal, use **Adicionar equipamento** e gere um link.
2. Abra o link no PC Windows do usuário e execute o instalador como administrador.
3. O instalador prepara inventário, serviço e atendimento remoto. A coleta de localização continua dependendo das permissões oficiais do Windows.
4. Aguarde **Agente 0.12.0**, **Online** e a confirmação de acesso remoto.
5. No portal, clique em **Conectar remotamente** e depois **Conectar sem aceite**. No modo Internet, o atendimento abre em outra aba do navegador; o PC do administrador não precisa instalar um visualizador.

Em um PC já vinculado ao portal antigo, o instalador do novo servidor solicita confirmação local de migração. A credencial antiga não é enviada ao novo servidor. Se o banco foi migrado, gere o link por **Atualizar agente** no cadastro correto para preservar o equipamento. Em uma base nova, o novo cadastro é independente.

## 8. Teste externo obrigatório

1. Acesse o portal pelo celular usando dados móveis, com o Wi-Fi desligado, e confirme o login e inventário.
2. Teste um PC Windows em outra conexão, por exemplo em outra unidade ou hotspot autorizado.
3. Abra o atendimento pelo portal no Linux e confirme imagem, teclado, mouse, encerramento e reconexão.
4. Reinicie o PC Windows e confirme que volta a comunicar antes do login.
5. Reinicie o Linux e confirme que o portal e os serviços voltam.
6. Confirme que um usuário de consulta não pode abrir atendimento e que encerrar a sessão administrativa derruba a conexão correspondente.

Só após esses testes faça instalação em escala. Reiniciar serviços ou mudar o endereço pode interromper atendimentos. O endereço deve permanecer estável.

## Operação e backup

```bash
sudo bash SPASSO-LINUX.sh status
sudo bash SPASSO-LINUX.sh logs
sudo bash SPASSO-LINUX.sh backup
sudo bash SPASSO-LINUX.sh atualizar
sudo bash SPASSO-LINUX.sh parar
```

Para atualizar o codigo, obtenha a nova versao do pacote ou repositorio, preservando `deploy/linux/.env` e os volumes; depois execute `atualizar`, que recompila as imagens com os arquivos presentes. O comando nao baixa codigo do GitHub por conta propria.

O backup contém banco e chave privada. Copie para outro disco seguro e teste restauração em ambiente separado. Guardar somente no mesmo PC não protege de defeito no disco.

O pacote cria um banco local novo. Os dados do banco anterior permanecem na hospedagem anterior até uma migração PostgreSQL validada. Migrar para Microsoft SQL Server é uma etapa separada, ainda não implementada. Não apague a base anterior nem substitua a chave de criptografia de uma base já existente sem um plano de migração.

## Transporte e limites

O servidor recebe os atendimentos por HTTPS/WebSocket autenticado e encaminha apenas o serviço VNC local. No modo Internet, a porta VNC escuta somente em loopback; a regra de entrada LAN gerenciada é removida. Nenhum destino de rede arbitrário ou execução de comandos é oferecido pelo túnel.

O navegador usa noVNC e a autenticação RFB de 8 caracteres, dentro do transporte TLS autenticado. Essa é uma diferença do modo LAN com SecureVNC e passphrase completa. A credencial RFB não é a única autorização: a sessão administrativa válida e a autorização individual do agente são obrigatórias. O servidor do Spasso TI e o terminador TLS são fronteiras de confiança; isso não é criptografia ponta a ponta independente do servidor.

Sessões simultâneas e duração têm limites para proteger o servidor. O administrador autorizado pode inspecionar credenciais entregues ao seu próprio navegador. Senhas não são colocadas em links, logs ou HTML. noVNC e UltraVNC são componentes de código aberto; preserve suas licenças. Consulte também `docs/ULTRAVNC-REDE-LOCAL.md` para o modo LAN anterior.
