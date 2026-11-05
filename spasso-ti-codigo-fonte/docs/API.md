# API v0.2

Mesmo domínio do painel, HTTPS em implantação. JSON até 16 KiB. Alterações administrativas exigem Origin igual a PUBLIC_ORIGIN e X-CSRF-Token, além do cookie de sessão.

- POST /api/login: email e password. Retorna csrf e cookie HttpOnly. Limite global de dez tentativas/minuto.
- GET /api/session: csrf, usuário atual, perfil e modo de armazenamento.
- POST /api/logout: encerra sessão.
- GET /api/devices: inventário e última posição; Administrador e Consulta.
- POST /api/devices: cadastra notebook; Administrador. Strings name, assetTag, manufacturer, model, serial, owner até 160 caracteres. Nome e patrimônio obrigatórios. Retorna token uma única vez.
- POST /api/devices/{id}/token: revoga e retorna novo token, Administrador.
- GET /api/users: lista de usuários, somente Administrador. Nunca inclui salt/hash.
- POST /api/users: name, email, role (admin/viewer), active (boolean) e password (8 a 128 caracteres).
- POST /api/users/{id}: atualiza name, email, role e active. Preserva senha, incrementa versão e invalida sessões antigas. Não permite remover o último admin ativo.
- POST /api/users/{id}/password: redefine senha, Administrador. Se for a própria conta, exige currentPassword.
- POST /api/me/password: currentPassword e password. Disponível para qualquer conta ativa, com verificação da senha atual.

POST /api/agent/report exige Authorization: Bearer TOKEN_DO_DISPOSITIVO. Sem cookie/CSRF. Com localização: status=available, observedAt, measuredAt, latitude, longitude, accuracyMeters. Sem localização: somente status e observedAt. Estados: denied, disabled, unavailable, timeout, error, paused. Não aceita coordenadas nesses estados.

Datas ISO 8601 com fuso. Latitude [-90,90], longitude [-180,180], precisão positiva até 20.040.000 m. Tentativa até 24h atrasada ou 2min adiantada; medição até 24h antes ou 2min após a tentativa. Último contato usa o relógio do servidor. Posição antiga não substitui mais recente.

O agente só pode enviar para o equipamento do seu token. Credencial revogada: 401. Perfil insuficiente/CSRF: 403. Dados inválidos: 400. Duplicidade: 409. Limite: 429. Erro de banco: 500. Reportes até 30/minuto/token; limite geral de 600/minuto por conexão/IP. GET /healthz verifica o processo HTTP.
