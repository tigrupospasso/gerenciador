# Servidor próprio com HTTPS

Use uma VPS Linux com Git, Docker e Compose. Clone o repositório, copie .env.example para .env e defina credenciais exclusivas. Defina DOMAIN, ACME_EMAIL, PUBLIC_ORIGIN=https://seu-dominio, NODE_ENV=production, STORE=postgres e senhas de banco consistentes entre POSTGRES_PASSWORD e DATABASE_URL (host db).

Aponte o DNS para a VPS, libere 80/443 e restrinja SSH. Execute:

~~~bash
docker compose -f compose.yaml -f compose.production.yaml up --build -d
~~~

Caddy obtém e renova o certificado. As portas 3000 e 5432 não devem ser publicadas na internet. O banco está em rede Docker privada; DATABASE_SSL=false é adequado somente para essa conexão interna. Na nuvem, use TLS validado.

O primeiro administrador é criado se a tabela estiver vazia. Depois use Usuários e Minha senha. Para recuperar manualmente: atualize as variáveis administrativas, recrie o app e execute node server/reset-admin.mjs no contêiner. Não é necessário apagar volumes.

Backup: execute pg_dump no contêiner db e copie o arquivo para armazenamento protegido. Teste a restauração separadamente. Alterar POSTGRES_PASSWORD no .env não altera a senha de banco já existente; faça a rotação no PostgreSQL e atualize DATABASE_URL em conjunto.

Para atualizar: backup, git pull e o comando de subida acima. Preserve a pasta/projeto Compose e os volumes.
