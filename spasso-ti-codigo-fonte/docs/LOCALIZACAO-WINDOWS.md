# Diagnóstico de localização — versão 0.4

O indicador de uso do Windows confirma uma consulta ao serviço. Não confirma que o provedor tenha fornecido uma posição atual utilizável. O teste pode ser feito no mesmo PC que abre o portal ou o ChatGPT.

O agente agora mostra **origem**, **raio de precisão** e **horário** retornados pelo Windows, inclusive quando descarta a posição.

- WiFi, Satellite e Cellular: aceitos com autorização do aplicativo e do Windows. Todas as posições são estimativas com precisão variável.
- IPAddress e Obfuscated: somente enviados se a pessoa marcar **Também autorizo enviar estimativa aproximada do Windows**. O portal mostra Localização aproximada, origem e raio informado. A opção começa desmarcada a cada abertura.
- Default: localização manual configurada no Windows. Continua rejeitada, pois pode ser um endereço antigo ou cadastrado manualmente.
- Unknown: origem desconhecida. Continua rejeitada, sem criar coordenadas substitutas.

Não consultamos provedores externos de IP, não alteramos permissões/registro e não utilizamos a API de posições sem consentimento. O agente solicita maior precisão quando permitida, mas não consegue garantir que o Windows ou hardware a forneçam.

## Aplicar a correção

1. No GitHub, abra gerenciador → spasso-ti-codigo-fonte. Envie o conteúdo de spasso-ti-localizacao-atualizacao.zip para essa pasta e confirme o commit. Aguarde o Render ficar Live.
2. No navegador do portal, pressione Ctrl+F5.
3. Feche a janela do agente antigo para evitar duas instâncias enviando estados diferentes.
4. Extraia spasso-ti-agente-localizacao.zip e abra o novo SpassoTI.Agent.exe.
5. O vínculo salvo no perfil Windows é reutilizado. Não precisa gerar novo link, alterar vínculo ou cadastrar o PC novamente.
6. Marque a autorização principal. Para aceitar IP/precisão reduzida, marque também a opção de estimativa aproximada. Clique em Iniciar.
7. Confira Origem na janela. Se for IPAddress/Obfuscated e você autorizou, o portal recebe uma estimativa e a identifica como aproximada. Se for Default/Unknown, permanece indisponível com o motivo explícito.

O agente verifica se o portal sabe identificar a origem antes de enviar estimativas: não enviará esses dados para uma versão antiga que possa apresentá-los sem esse contexto. Uma estimativa de IP pode representar uma região, a operadora ou a saída de VPN; não confirma endereço nem presença física no ponto.

A atualização acrescenta uma coluna de origem à última localização. Não apaga usuários, equipamentos, posições ou tokens. Os agentes anteriores continuam aceitos; suas posições aparecem com origem não informada. A opção de estimativa não fica persistida entre aberturas: deve ser autorizada na janela.

Referências oficiais:
- https://learn.microsoft.com/en-us/uwp/api/windows.devices.geolocation.positionsource?view=winrt-26100
- https://support.microsoft.com/en-us/windows/privacy/windows-location-service-and-privacy
