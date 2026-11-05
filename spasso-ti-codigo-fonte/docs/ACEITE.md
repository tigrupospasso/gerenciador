# Primeiro piloto — um notebook

Use um equipamento corporativo autorizado e uma conta de TI. Esta lista é um roteiro de aceitação, não um registro de resultados já obtidos.

1. Suba com Compose, entre no painel e cadastre o notebook com seu patrimônio real.
2. Copie o token para o `.env` do agente. Nunca registre o token em captura de tela ou chamado de suporte.
3. Abra o agente, autorize o envio e aceite a solicitação do Windows se desejar. Não altere políticas ou permissões por script.
4. Se houver medição: confirme horário, coordenadas e raio no painel. Compare com a posição conhecida e registre a diferença sem exigir uma precisão que o hardware não oferece.
5. Se não houver medição: confirme status específico e ausência de ponto novo. A existência de conectividade não obriga o Windows a fornecer uma posição.
6. Clique em Parar. Confirme `paused` se o servidor estiver alcançável. Feche o agente; espere mais de 180 segundos e confirme offline. Última localização válida continua datada.
7. Revogue/rotacione o token no painel. O agente com token antigo deve receber HTTP 401. Atualize seu `.env`, feche e abra o agente, autorize novamente e confirme recebimento.
8. Reinicie o app/Compose. Com PostgreSQL, inventário, token e última posição devem persistir; o administrador deve fazer login novamente.
9. Com HTTPS e conexão fora da rede corporativa, repita o envio. Não abra portas no notebook: ele faz somente conexões de saída.

Após esse piloto, planeje empacotamento/assinatura do agente, armazenamento protegido de credenciais, perfis/MFA e operação com backups e auditoria antes de distribuir para a empresa inteira.
