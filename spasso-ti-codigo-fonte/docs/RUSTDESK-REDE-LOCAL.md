# RustDesk corporativo — demonstração em LAN (0.9)

O portal continua no Render e o inventário permanece PostgreSQL/PostGIS. Somente os serviços de identificação (hbbs) e relay (hbbr) RustDesk ficam no PC da empresa. O atendimento exige o cliente RustDesk nos dois PCs. A partir da versão 0.10, o modo não supervisionado para administradores pode ser habilitado conforme ACESSO-NAO-SUPERVISIONADO.md; o fluxo padrão continua com aceite do funcionário; não exige conta Microsoft nem usa servidor público RustDesk.

## Neste PC

Os pacotes oficiais foram baixados e seus SHA256 conferidos contra os releases oficiais listados em releases.json. Não há instalador de servidor gráfico desatualizado. Install-LanHost.ps1 instala os componentes em Program Files/SpassoTIHost, protege dados/chave privada em ProgramData/SpassoTIHost e cria a tarefa SpassoTI-RustDeskServer para iniciar antes do login. O supervisor reinicia hbbs/hbbr se um deles encerrar.

Execute outputs/INSTALAR-RUSTDESK-REDE.cmd como administrador (arquivo preparado no ambiente desta demonstração). A elevação do Windows é necessária para serviço do cliente, firewall e inicialização automática. A instalação usa downloads já preparados na pasta privada work/rustdesk-host. Em outro servidor Windows, execute PowerShell como administrador e rode deploy/rustdesk/Prepare-LanHost.ps1 -ServerIP IP_PRIVADO_DO_SERVIDOR. O script baixa os pacotes oficiais, verifica os hashes e chama a instalação.

O endereço desta demonstração é 192.168.3.176. Reserve esse IP no DHCP quando possível. Se ele mudar, ajuste o servidor e os clientes; um nome DNS interno estável é preferível para a instalação definitiva.

Firewall: somente TCP 21115/21116 para hbbs, UDP 21116 para hbbs e TCP 21117 para hbbr; origem LocalSubnet. Não há liberação no roteador nem acesso pela internet. Wi-Fi de convidados/isolamento entre clientes ou VLANs pode impedir o teste; o administrador da rede precisa permitir comunicação entre os segmentos aprovados.

## Portal

Em Configurar RustDesk, habilite, selecione Rede interna e salve ID server, relay e a chave PUBLICA id_ed25519.pub. Nunca coloque a chave privada no portal ou no GitHub. As configurações são armazenadas no banco e só administradores podem alterá-las. A chave pública não substitui a autorização de uma sessão remota.

No PC administrativo, o instalador LAN instala o cliente oficial e configura o servidor e a exigência de aceite (approve-mode=click). No PC atendido, use Adicionar equipamento ou Atualizar agente: o instalador 0.9 consulta a configuração autenticada do portal, baixa o RustDesk oficial com hash fixado, instala/configura e verifica servidor, chave e modo de aprovação. O agente instalado envia automaticamente o ID RustDesk no próximo inventário.

Conectar remotamente abre um diálogo com ID e link para o aplicativo RustDesk. O navegador pode pedir confirmação para abrir o aplicativo. O botão não demonstra que a sessão foi estabelecida; o funcionário deve aceitar no RustDesk. Solicitar abertura no PC envia somente um comando tipado, temporário, de abertura do aplicativo; não aceita a sessão e não executa comandos arbitrários. Nenhuma senha permanente é criada ou enviada ao portal.

Para um teste completo, use outro PC da rede. Conectar o RustDesk ao próprio ID não é um teste válido de atendimento entre máquinas. Até o cliente e o agente novo serem instalados, o portal informa que está aguardando o ID.

## Migração futura

1. Instale hbbs/hbbr em um servidor com IP/DNS estável.
2. Transfira a pasta de dados do servidor de forma protegida para preservar id_ed25519 e id_ed25519.pub; não envie a chave privada ao repositório. Pare o servidor antigo antes de iniciar a cópia definitiva.
3. Configure apenas as portas necessárias na rede aprovada e, para internet, conectividade externa/NAT/DNS adequados.
4. Altere ID server/relay no painel e atualize a configuração dos clientes pelo instalador. A chave pública permanece igual se a chave privada do servidor foi preservada.
5. Teste uma sessão a partir de outra rede antes de declarar acesso externo pronto.

A migração do RustDesk não migra o banco do portal. Microsoft SQL Server continua uma etapa separada.

Fontes: https://rustdesk.com/docs/en/self-host/rustdesk-server-oss/windows/ e https://rustdesk.com/docs/en/self-host/client-deployment/ . Software RustDesk upstream, sem alteração de marca/binaries: https://github.com/rustdesk/rustdesk e https://github.com/rustdesk/rustdesk-server (licenças disponíveis nesses repositórios).

Verificações desta versão: testes de autorização/configuração/entrega única de comando, interface com ID e URI, compilação agente/serviço/instalador, hashes oficiais e inicialização nativa hbbs/hbbr. Instalação elevada, firewall, reboot e sessão entre dois PCs precisam ser confirmados no ambiente real; não equivalem aos testes de código.

O iniciador usa o Windows PowerShell pelo caminho completo e RemoteSigned somente no processo de instalação; a tarefa de inicialização faz o mesmo. Não altera as políticas globais nem as definidas por GPO. Scripts locais podem executar; scripts de origem da internet continuam exigindo assinatura conforme a política. Se a empresa impuser bloqueio por GPO, é necessário o ajuste aprovado pelo administrador da política.

Versão 0.10: consulte ACESSO-NAO-SUPERVISIONADO.md para o modo sem aceite por sessão, chave de proteção no Render, credenciais individuais e limites/revogação do RustDesk OSS.
