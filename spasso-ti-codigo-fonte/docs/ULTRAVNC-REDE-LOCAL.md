# Spasso TI 0.11 — acesso remoto na rede interna

O portal continua no Render e o banco continua no PostgreSQL. O suporte usa UltraVNC 1.8.3.2 com SecureVNC, diretamente entre os PCs da rede interna. Não precisa de servidor RustDesk, conta Microsoft, ID remoto nem IP digitado. Esta versão não oferece acesso pela internet.

## Primeiro teste

1. No portal, entre com um usuário **Administrador**. Em **Acesso remoto**, habilite o acesso na rede interna e salve. O ambiente do servidor precisa manter `REMOTE_ACCESS_KEY` já configurada; não substitua essa chave sem planejamento.
2. Selecione **o PC da TI** no inventário e use **Atualizar agente**. Abra o link, baixe o instalador e execute com uma conta administradora do Windows. A atualização preserva o cadastro e prepara também o cliente que abre as conexões. Não use um cadastro novo para atualizar um equipamento existente.
3. No PC do colega, faça o mesmo para atualizar um cadastro existente. Para um PC ainda não cadastrado, use **Adicionar equipamento** e abra o link nesse PC. Execute somente o instalador baixado, sem renomear o arquivo. Não precisa passar pastas.
4. Aguarde a conclusão. A primeira instalação baixa cerca de 17 MB do UltraVNC oficial, além do .NET caso esteja ausente. O instalador pode aguardar alguns minutos; o monitoramento continua durante a preparação.
5. Confira **Agente 0.11.0**, status **Online** e, em **Conectar remotamente**, **Pronto para conectar sem aceite**. A janela acompanha a preparação automaticamente.
6. No PC da TI, clique **Conectar sem aceite**. Se o navegador perguntar, permita abrir o **Spasso TI**. O aplicativo escolhe um endereço privado acessível e abre a tela pelo cliente UltraVNC. Teste com outro PC ou uma VM acessível pela rede; o aplicativo recusa abrir a própria tela para evitar o efeito de espelho.

O agente e o servidor remoto iniciam com o Windows, antes do login. Não precisa manter a janela aberta. O UltraVNC não tem ícone próprio na bandeja; o Spasso TI continua identificado e visível. A janela da conexão no PC da TI identifica o componente UltraVNC. O acesso não apaga nem esconde a tela do funcionário.

## Rede e diagnóstico

- Ambos os PCs precisam alcançar a rede interna. A regra criada permite somente TCP 5900, origens da sub-rede local e perfis **Domínio/Privado** do Windows. Não abre portas no roteador nem habilita acesso público. Se a rede estiver como Pública, peça ao TI para conferir o perfil correto; o instalador não muda a classificação da rede.
- Cabo e Wi-Fi funcionam quando a rede permite comunicação entre eles. Rede de convidados, isolamento de clientes, VLANs e regras da empresa podem bloquear. Nesta versão a regra automática usa `LocalSubnet`; redes internas roteadas diferentes exigem ajuste explícito da regra pelo TI.
- O portal consulta a confirmação do serviço, incluindo a oferta do protocolo SecureVNC e a ausência de autenticação RFB sem criptografia. Isso confirma a preparação local; a conexão real também depende do caminho de rede entre os dois PCs.
- **Reparar instalação** gera a atualização vinculada ao mesmo equipamento, sem copiar IP ou senha. O serviço tenta novamente sozinho se o download ou o portal estiverem indisponíveis. Uma instalação UltraVNC de outra origem usando o mesmo serviço não será sobrescrita; o TI deve resolver o conflito.
- Após confirmar o novo servidor criptografado, o Spasso TI desativa o serviço do cliente RustDesk na instalação padrão e encerra os processos desse executável. Não apaga suas configurações nem remove os antigos servidores hbbs/hbbr da demonstração. Uma instalação em caminho diferente é tratada como conflito e exige manutenção do TI.

## Autenticação e proteção

Cada PC recebe uma senha aleatória de 32 caracteres para o SecureVNC. Ela fica criptografada no banco com AES-256-GCM e no Windows é usada em um INI acessível somente a Administradores/SYSTEM. Base64 no INI do plugin não é criptografia; a proteção local depende dessas permissões e da segurança do Windows.

O navegador recebe apenas `spassoti://connect/<código>`, sem senha ou IP. O código expira em 45 segundos, funciona uma única vez e depende da sessão administrativa ainda válida, da revisão da credencial e do equipamento online. A confirmação é reavaliada na entrega. Tickets pendentes são descartados se o servidor do portal reiniciar; clique novamente em Conectar.

Usuários de consulta não recebem códigos nem credenciais. Logout, desativação, alteração de perfil ou senha impedem a entrega de códigos pendentes. Quando alguém que recebeu credenciais perde acesso, o portal solicita uma nova senha aos PCs envolvidos. A troca só passa a valer no serviço após a confirmação do agente; uma sessão já aberta pode ser interrompida pelo reinício do serviço durante a troca. Não promete revogação instantânea de uma senha já entregue.

O cliente nativo recebe a senha em memória e a passa ao cliente UltraVNC no PC do administrador. Um usuário com acesso ao processo local pode inspecioná-la. O administrador autorizado é uma fronteira de confiança; o portal não impede que ele copie uma credencial que já recebeu. Não exponha a porta VNC à internet.

O servidor Windows usa ACL de serviço para permitir parada/remoção somente a Administradores e SYSTEM. Isso não impede um administrador local de remover o software. Desinstale o **Spasso TI** como administrador para remover o serviço de monitoramento, o protocolo do navegador e o serviço UltraVNC gerenciado. Excluir um cadastro no portal revoga o token. Quando o agente recebe a resposta explícita de token revogado, ele solicita a parada do UltraVNC gerenciado; isso depende do próximo contato com o portal e não desinstala programas no Windows.

## Componentes e fontes

UltraVNC é software de terceiros, GPL. É baixado sem modificações do site oficial, com SHA-256 fixado no código. Nenhum executável de terceiros é enviado ao GitHub deste projeto. Preserve os avisos e consulte a licença antes de redistribuir versões modificadas.

- [UltraVNC e downloads oficiais](https://uvnc.com/)
- [Código-fonte e licença](https://github.com/ultravnc/UltraVNC)
- [Serviço e parâmetros oficiais](https://uvnc.com/docs/ultravnc-server/51-ultravnc-server-commandline-parameters.html)
- [INI e DisableTrayIcon](https://uvnc.com/docs/ultravnc-server/69-ultravnc-ini.html)
- [SecureVNC e criptografia](https://uvnc.com/docs/documentation/133-ultravnc-how-to-add-encryption.html)

## Migração futura

Portal/banco e transporte remoto são componentes separados. A migração para um servidor da empresa não exige alterar o inventário ou os identificadores dos equipamentos. A troca futura para Microsoft SQL Server exige implementar e testar outro armazenamento; esta versão mantém PostgreSQL/PostGIS e não declara compatibilidade pronta com SQL Server. Para acessar fora da rede, planeje uma VPN corporativa ou um transporte remoto apropriado. Não reutilize esta configuração LAN abrindo TCP 5900 no roteador.
