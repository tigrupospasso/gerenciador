# Equipamentos e localização — versão 0.6

Para aplicar a atualização unificada siga docs/INSTALACAO-AUTOMATICA.md.

## Nome padrão e controle manual

O padrão sugerido é **sp + tipo + número** com pelo menos três dígitos:

- Notebook: spnt109, spnt110, spnt111...
- Desktop: spdt001, spdt002, spdt003...

Em **Padrão de nomes**, o administrador define separadamente o próximo número de NT e DT. NT começa em 109 conforme solicitado; DT começa em 001 até você definir sua sequência. Esses valores só são iniciais: uma atualização/reinício não desfaz o ajuste feito pelo administrador.

No cadastro manual ou rápido, escolha Notebook ou Desktop. Deixe Nome vazio para usar a sugestão ou informe o nome desejado manualmente. No cadastro rápido, o nome é atribuído quando o PC realmente se vincula, e não quando o link é gerado. A sugestão pode mudar nesse intervalo. Para usar um nome específico, informe-o antes de gerar o link.

Se Patrimônio estiver vazio, o sistema usa o nome como patrimônio inicial. Você pode manter o patrimônio diferente, conforme seu documento de controle.

A sequência evita nomes em uso, inclusive diferenças de maiúsculas/minúsculas, e funciona com cadastros simultâneos. Nomes padrão são normalizados para minúsculas. Você pode usar um nome personalizado diferente do padrão. Excluir não diminui o contador; se quiser reutilizar um número livre, ajuste o contador explicitamente.

Os nomes são os nomes do inventário no portal. O nome Windows identificado pelo agente fica separado e não é alterado no sistema operacional. Nomes de equipamentos existentes permanecem como estão até você editar.

## Editar e renomear

Selecione um equipamento e clique em **Editar equipamento**. Pode alterar nome, tipo, patrimônio, fabricante, modelo, série, responsável/setor e observações. Clique em Salvar alterações.

Editar mantém o mesmo ID, token de comunicação e última localização (coordenadas, origem, raio e horário). Os relatórios do agente não sobrescrevem os campos que você editou. Para registros antigos de cadastro rápido, o nome original reconhecível pelo patrimônio AUTO é preservado como nome Windows na primeira edição.

## Excluir

Selecione o equipamento e clique em **Excluir dispositivo**. A confirmação informa o que será removido. Ao confirmar, o cadastro e a última localização são apagados, e o token antigo deixa de funcionar. O agente não recria esse cadastro automaticamente. Para voltar a cadastrá-lo, gere um novo link e faça uma nova vinculação.

Os recursos de edição/exclusão e configuração são exclusivos de Administrador. O perfil Consulta permanece somente leitura.

## Prioridade: qualidade da localização

Editar nomes ou características não aumenta a precisão geográfica. O agente 0.4 já solicita alta precisão ao Windows. A origem disponível e os sinais/hardware determinam o resultado.

Se a origem é IPAddress, um ponto no centro de uma cidade pode ser apenas referência de região/operadora, deslocada do endereço real. Obfuscated também indica precisão intencionalmente reduzida. O mapa agora representa essas estimativas como áreas pontilhadas, com o raio informado em quilômetros quando apropriado. O centro da área não é um pin de endereço confirmado. O sistema usa o raio devolvido pelo Windows, sem inventar um ponto melhor.

O teste que falta para validar localização útil é feito com uma fonte melhor: Wi-Fi ativo com pontos de acesso reconhecidos pelo serviço do Windows, ou GPS/satélite compatível. Mesmo essas fontes variam e não garantem sala, andar ou endereço exato. Se o PC tiver Wi-Fi disponível, teste ativá-lo com a localização autorizada e confira se a origem/raio melhoram. A internet pode continuar pela rede cabeada. Um PC sem esses sinais pode continuar limitado à estimativa de IP.

Nunca reduza o círculo artificialmente nem utilize um endereço manual como se fosse medição atual. Para diagnosticar, consulte na janela do agente Origem, precisão em metros e horário. Referências oficiais:
- https://learn.microsoft.com/en-us/uwp/api/windows.devices.geolocation.positionsource?view=winrt-26100
- https://support.microsoft.com/en-us/windows/privacy/windows-location-service-and-privacy
