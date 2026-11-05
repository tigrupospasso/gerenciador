# Spasso TI 0.6 — instalação automática

## O que muda

- O serviço SpassoTIMonitor inicia com o Windows e envia status a cada 60 segundos, inclusive na tela de login, quando há internet.
- O coletor de localização inicia na sessão do usuário. Fechar a janela minimiza para o ícone junto ao relógio.
- Cada perfil Windows autoriza a localização uma vez. O serviço não contorna permissões nem coleta localização na sessão de serviço.
- Sem coletor autorizado, o portal mostra “Aguardando coleta na sessão autorizada do Windows” e preserva a última posição, com a data original. Isso não é localização atual.
- Desligado, suspenso ou sem rede: não há envios. Após 180 segundos sem contato, aparece Offline. Indisponibilidade do servidor também pode causar Offline.

## 1. Atualizar o portal primeiro

1. Extraia spasso-ti-portal-atualizacao.zip.
2. No GitHub, abra gerenciador → spasso-ti-codigo-fonte.
3. Em Add file → Upload files, arraste o CONTEÚDO extraído para essa pasta existente. Não crie outra pasta com o mesmo nome dentro dela.
4. Confirme o commit e aguarde o Render terminar o deploy e mostrar Live.
5. Preserve as variáveis do Render e o banco atual. Não substitua suas credenciais.
6. Recarregue o portal com Ctrl+F5. A atualização inclui editar, renomear, excluir e Padrão de nomes. NT inicia em 109 se não houver configuração salva; o administrador pode editar os contadores.

Em /api/agent/capabilities devem aparecer version 0.6 e backgroundHeartbeat true. Esse endpoint não contém credenciais. Cadastros, usuários, tokens e última posição existentes são preservados.

## 2. Instalar uma vez no PC de teste

1. Feche o agente antigo. Na versão instalada, use o ícone junto ao relógio → Sair do agente de localização.
2. Extraia TODO o spasso-ti-instalador.zip. Mantenha a pasta service junto de SpassoTI.Agent.exe.
3. Execute INSTALAR.cmd e aceite a solicitação de administrador. O executável ainda não possui assinatura digital; use somente o pacote de origem confiável e não desative proteções do Windows.
4. No mesmo usuário Windows já vinculado, a configuração anterior é reutilizada. Se pedir vínculo, gere Cadastro rápido no portal, cole o link no agente e conclua o cadastro.
5. Leia e marque a autorização. Para aceitar estimativas regionais por IP, marque também a opção de estimativa aproximada. Isso não equivale a endereço exato.
6. Clique em Instalar serviço automático (administrador). Apenas clicar em Iniciar não instala o serviço.
7. A cópia permanente será aberta para concluir a autorização do Windows em primeiro plano. Autorize quando solicitado.
8. Confira o contato no portal. Fechar a janela minimiza para o ícone e a coleta continua.

Não é preciso instalar .NET nem editar .env na instalação por link. Nunca copie a credencial de um PC para outro.

Se você usar credenciais de uma conta de administrador diferente da conta do colaborador, o consentimento pertence ao administrador. Ao entrar na conta do colaborador, ele deverá autorizar uma vez. Isso também vale para um novo perfil Windows. O serviço já envia status antes dessa autorização.

## 3. Validar antes de distribuir

1. Com o PC ligado e conectado, aguarde até um minuto e confira Online.
2. Feche a janela: o ícone permanece e os envios continuam.
3. Reinicie. Antes de entrar no Windows, consulte o portal pelo celular ou por outro PC: deve haver status se a rede já estiver disponível. Não há nova localização nessa fase.
4. Entre no Windows. O coletor autorizado inicia automaticamente. Confira horário da medição, origem e raio.
5. Desligue e aguarde mais de três minutos: deve aparecer Offline.

Use primeiro uma máquina de teste. A API e a compilação foram verificadas; instalação no gerenciador de serviços, comunicação local e reinício real ainda precisam dessa validação no Windows de destino. A comunicação local por pipe não pôde ser validada neste ambiente de execução restrito.

Se a rede Wi-Fi só conecta depois do login, o serviço não terá contato antes dele. Depende da configuração de rede corporativa.

## Precisão: o limite continua sendo a fonte

IPAddress é uma estimativa de região/operadora e pode errar quilômetros. Instalar o serviço não melhora a precisão. Wi-Fi ativo com fontes reconhecidas pelo Windows ou GPS compatível podem melhorar a medição; não há garantia de endereço, sala ou andar. Default (posição manual) e Unknown não são aceitos. O mapa mantém o raio informado e a data da última medição.

## Pausar, diagnosticar e remover

- Ícone junto ao relógio → Abrir Spasso TI para consultar o estado.
- Pausar localização interrompe coordenadas; o serviço continua enviando status.
- Sair do agente encerra o coletor desta sessão. Depois que o cache expirar (até 150 segundos), o serviço informa que aguarda coleta. A última posição do portal conserva a data.
- Se a localização for bloqueada, abra Permissões do Windows; depois pause e inicie novamente com a janela em primeiro plano.
- Em services.msc procure Spasso TI - Monitoramento corporativo / SpassoTIMonitor. O início deve ser Automático. Não altere a conta do serviço.
- Token revogado ou cadastro excluído impede novos envios. Para outro vínculo, remova a instalação, gere novo link e instale novamente.
- Para remover, execute REMOVER.cmd e confirme. O cadastro no portal é preservado. Feche também o coletor pelo ícone. Arquivos em uso e preferências podem permanecer, sem início automático.

## Segurança e arquivos

Os binários ficam em %ProgramFiles%\SpassoTI com leitura/execução para usuários comuns. O token fica em %ProgramData%\SpassoTI\device.bin, protegido por DPAPI da máquina e permissões de Administradores/SYSTEM. As preferências de consentimento ficam em %LocalAppData%\SpassoTI\session.json.

O coletor usa comunicação local e não recebe o token do serviço. As coordenadas em cache ficam somente em memória. As permissões do Windows continuam obrigatórias. O token antigo do cadastro rápido no perfil da instalação é removido após salvar a configuração protegida. Se havia um .env manual na pasta portátil antiga, apague esse arquivo privado depois de confirmar o funcionamento.

## Recompilar no Windows x64

Requer SDK .NET 10. Na raiz do código-fonte:

```
dotnet publish agent/AssetTrack.Agent -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o agent/installer
dotnet publish agent/SpassoTI.Service -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o agent/installer/service
```

Copie INSTALAR.cmd e REMOVER.cmd de agent/installer-scripts para agent/installer. Não publique tokens nem .env.

Referências oficiais:

- https://learn.microsoft.com/en-us/windows/apps/develop/maps-and-location/get-location
- https://learn.microsoft.com/en-us/uwp/api/windows.devices.geolocation.positionsource?view=winrt-26100
