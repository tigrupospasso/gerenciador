# Endereço de referência no mapa (portal 0.8.1)

A aba Localização mostra Cidade, Bairro, Rua e CEP abaixo do mapa, consultados a partir das coordenadas da última posição cadastrada. Campos ausentes aparecem como Não informado no mapa. O endereço não é lido dos desenhos/tiles do mapa: usa geocodificação reversa Photon com dados OpenStreetMap.

A consulta ocorre ao abrir Localização, somente com login no portal, por ID de um equipamento existente. Não há endpoint público de consulta arbitrária nem consulta periódica pelo agente. O serviço recebe apenas latitude/longitude arredondadas a cinco casas; nome, usuário, serial e token do dispositivo não são enviados. O provedor externo passa a receber essas coordenadas durante a consulta.

Padrão gratuito para o uso pequeno deste portal: https://photon.komoot.io/reverse. Condições: https://photon.komoot.io/ (Terms of Use). Uso moderado, sujeito a limitação e sem garantia de disponibilidade. Atribuição OpenStreetMap aparece abaixo do endereço. Cache por coordenada por até 24h, consultas concorrentes deduplicadas, fila limitada, intervalo mínimo de 1,1s e pausa após falhas. Cache em memória é perdido no reinício. O serviço continua exibindo o mapa e as coordenadas se a consulta de endereço falhar.

Configuração no Render ou .env:
- GEOCODER_URL: endpoint HTTPS /reverse de uma instância Photon compatível. O padrão funciona sem chave.
- GEOCODER_ENABLED=false: desativa envio das coordenadas ao provedor.

Na futura instalação em servidor próprio, a URL pode apontar para Photon próprio, sem alteração do agente nem dos cadastros. Para vários servidores web, use instância própria ou serviço contratado com os limites adequados.

Com localização por IP ou raio amplo, o bloco informa que é o endereço de referência do centro da área estimada, não o endereço confirmado do PC. A consulta não modifica coordenadas, precisão nem horário da medição. Não aumenta a precisão do Windows.

Validação: testes de autenticação, consulta apenas de equipamento existente, cache/concor­rência, campos ausentes, falha do provedor e interface desktop/celular com dados sintéticos. Consulta real de um ponto público de teste retornou os quatro campos. Nenhum dispositivo de produção foi criado ou alterado.
