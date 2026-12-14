# Spasso TI 0.7 — inventário, suporte e instalação por link

## Alterações
O inventário automático fica separado do cadastro manual. O serviço lê BIOS/SMBIOS e WMI, IPv4/IPv6 dos adaptadores ativos, sessões Windows, sistema operacional, processador, RAM e discos. Série e modelo são lidos das propriedades próprias; SystemSku não é usado como modelo. Valores genéricos do firmware não são tratados como série. Erros de leitura ficam visíveis; não há valores inventados. Campos manuais são preservados.

IP local/VPN é diferente de IP público. Não é consultado um site externo para descobrir IP público. Sessões ativas e desconectadas são identificadas separadamente.

## Cadastro rápido
Gere Cadastro rápido no portal e abra o link no navegador do PC. Baixe e abra o único .exe. Autorize como administrador, leia a autorização e clique em Instalar e conectar. Não precisa copiar pastas ou .env.

O instalador tem cerca de 7,4 MB nesta compilação. Se faltar .NET Desktop Runtime 10 x64 atualizado, baixa o componente oficial Microsoft, verifica SHA-512 e instala. Esse download adicional só ocorre quando necessário. O arquivo ainda não tem assinatura Authenticode; não desative proteções do Windows.

O código individual fica no fragmento do link e no nome do arquivo baixado. O fragmento é removido da barra do navegador após a leitura. Não renomeie o arquivo; sufixos automáticos (1) são aceitos. O código dura 15 minutos e só vincula uma vez. Baixar o arquivo não consome a vinculação.

Um vínculo existente protegido ou do cadastro rápido do mesmo perfil é validado e atualizado mantendo ID, nome, token, características manuais e última posição. Outro portal não é aceito automaticamente. O instalador fecha a cópia anterior do coletor como administrador antes da substituição. Falhas podem exigir novo link; a configuração temporária fica restrita a Administradores/SYSTEM para diagnóstico.

Se usar uma conta administrativa diferente, a permissão do Windows pertence a ela. Na sessão do colaborador será necessária a autorização inicial da geolocalização. O serviço já envia status antes disso.

## Manutenção pelo administrador
Mesmo iniciada com privilégios elevados após instalar, a janela comum não oferece controles de manutenção. Para manutenção, o TI precisa abrir a cópia instalada como administrador com o argumento --setup.
Usuários comuns não recebem menus para sair, pausar, trocar vínculo ou instalar/remover o serviço. Fechar minimiza para o ícone. Alterar arquivos em Program Files, a configuração protegida por DPAPI, o serviço e a desinstalação exige direitos administrativos. A interface mantém informações do monitoramento e acesso às permissões do Windows.

O coletor da sessão não é um processo impossível de encerrar: o dono da sessão pode finalizar seus próprios processos ou revogar localização no Windows. O serviço SYSTEM continua enviando status e inventário. Sem coletor, o portal informa que aguarda coleta e preserva a data da última posição. Administradores locais sempre podem controlar o software. Não há bloqueio do Gerenciador de Tarefas, alteração de antivírus, ocultação do aplicativo ou bloqueio de privacidade.

## Acompanhar a tela com a Assistência Rápida
Conectar remotamente abre instruções para o atendente e permite solicitar atendimento. O serviço autenticado recebe a solicitação; o usuário vê um aviso e, se aceitar, o agente tenta abrir a Assistência Rápida instalada.

No PC do TI, abra Assistência Rápida (Ctrl + Windows + Q), entre na conta Microsoft e obtenha o código. Informe o código ao funcionário. Ele digita e aceita a tela; você solicita o controle na ferramenta Microsoft.

O portal não mostra “conectado” apenas por enviar a solicitação. Ela expira em cinco minutos, não contém comandos arbitrários e exige Administrador, CSRF e limite de solicitações. Sem agente atualizado/online, sessão ou aplicativo Microsoft instalado, o fluxo não se completa. O atalho manual funciona como alternativa nos dois PCs.

A ferramenta funciona pela internet com os serviços Microsoft e exige confirmação do usuário. Não há acesso silencioso nem visualização dentro do portal. RDP não é usado porque o requisito é acompanhar a tela do funcionário. Não são abertas portas RDP ou alteradas regras de firewall.

## GitHub e publicação
Mudanças são preparadas em branch e pull request. A principal continua sendo produção no Render; fazer merge somente após aprovação. O workflow na raiz testa PostgreSQL/PostGIS, compila Windows e verifica o Docker.

O Dockerfile compila o instalador a partir do código numa etapa .NET. O servidor final Node contém somente o instalador gerado. Não exige binários em repositório público, token GitHub no Render ou cópia manual. O endereço em agent/SpassoTI.Bootstrapper/portal.json deve corresponder ao portal HTTPS e já aponta para spassogerenciador.onrender.com.

## Validar no PC piloto
A compilação e os testes isolados não substituem UAC, instalação real do serviço, reinício antes do login, leitura de série/modelo no hardware e uma sessão real de Assistência Rápida. O ambiente local restringe WMI, sessões e pipes; leituras indisponíveis são reportadas como erro.

A precisão geográfica depende das fontes oficiais do Windows. IP pode errar quilômetros. Inventário e instalador não corrigem esse limite.

## Referências
- https://learn.microsoft.com/en-us/windows/client-management/quick-assist
- https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-bios
- https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/win32-computersystem
- https://learn.microsoft.com/en-us/windows/win32/services/service-security-and-access-rights
- https://learn.microsoft.com/en-us/windows/apps/develop/maps-and-location/get-location
