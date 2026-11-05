# Spasso TI online — quatro usuários

Opção inicial: **Render Free** para painel/API e **Supabase Free** para PostgreSQL/PostGIS. O link gratuito será um subdomínio onrender.com com HTTPS; spasso-ti.onrender.com é apenas um exemplo, sujeito à disponibilidade. Não precisa comprar domínio. Se a empresa já possui um domínio, pode configurar um subdomínio depois, mediante acesso ao DNS.

Condições consultadas em 05/11/2026: Render Free suspende por inatividade após 15 minutos, leva cerca de um minuto para voltar e tem 750 horas de execução por workspace/mês. Há limites de tráfego e builds. O banco gratuito do próprio Render expira em 30 dias, por isso este guia usa Supabase. Supabase Free tem 500 MB de banco, 5 GB de saída e pausa após uma semana sem atividade; limite de dois projetos ativos. Não há garantia de disponibilidade contínua nesses planos. Quatro usuários não determinam o custo sozinhos: quantidade de notebooks e frequência dos agentes também contam.

## Preparar o repositório

Crie um repositório privado no GitHub com os arquivos-fonte. Não envie .env, backups, tokens, o pacote privado nem a pasta agent/publish. O .gitignore já protege esses caminhos. A publicação não foi executada automaticamente.

## Banco no Supabase

1. Crie um projeto Free no Supabase e guarde a senha do banco.
2. Ative a extensão **postgis** em Database → Extensions, usando o schema sugerido pelo provedor. O código descobre o schema da extensão automaticamente.
3. Em Connect, copie a URL PostgreSQL do **Session pooler** (compatível com IPv4), porta 5432. Substitua o campo da senha e faça percent-encoding de caracteres especiais.
4. Não confunda a conexão do banco com a URL pública da API ou anon key. Não coloque a conexão SQL no navegador.
5. A aplicação cria suas tabelas e ativa RLS sem políticas públicas. Apenas o backend SQL autorizado acessa essas tabelas. As contas dos quatro usuários são cadastradas no Spasso TI, não no Supabase Auth.

## Aplicação no Render

1. Conecte o repositório privado e crie um Blueprint com o render.yaml incluído, ou um Web Service Docker no plano Free usando o Dockerfile.
2. Configure ADMIN_EMAIL e ADMIN_PASSWORD para o primeiro administrador (use uma senha forte no ambiente público). Defina DATABASE_URL com a conexão do Supabase e DATABASE_SSL=true.
3. Se o provedor exigir CA própria, baixe o certificado em seu painel, converta o conteúdo PEM para base64 e salve em DATABASE_CA_BASE64. Não desative a verificação de certificado. Se a cadeia já é confiável, deixe essa variável vazia.
4. Mantenha NODE_ENV=production, HOST=0.0.0.0 e STORE=postgres. A porta é fornecida pelo Render. PUBLIC_ORIGIN deve ser a URL HTTPS exata do serviço; quando não definida, a aplicação usa RENDER_EXTERNAL_URL automaticamente.
5. Após o deploy, abra o link fornecido e entre. Cadastre as três pessoas em Usuários. Cada uma usará seu próprio e-mail e senha no mesmo link.
6. Atualize SERVER_URL nos agentes para esse link HTTPS e ALLOW_HTTP_LOOPBACK=false. Os notebooks fazem conexões de saída; não exigem abrir portas no roteador da empresa.

Se o serviço acordar após inatividade, uma primeira tentativa do agente pode expirar; ele tenta novamente no próximo ciclo. O painel mostra o último contato recebido. Não use chamadas artificiais para contornar os limites do provedor.

## Dados locais e operação

O banco online começa separado do banco Docker local. Para manter o inventário existente, faça exportação e restauração antes da troca. Caso contrário, cadastre novamente os notebooks e use novos tokens. Não apague o banco local antes de verificar a migração.

Mantenha backup independente dos dados, acompanhe cotas e evite habilitar cobrança automática se o objetivo é permanecer gratuito. Se virar ferramenta crítica com disponibilidade 24h, escolha hospedagem com recursos e disponibilidade contratados. Não foi publicada nenhuma instância nem reservado um domínio nesta entrega.

Referências oficiais:
- https://render.com/docs/free
- https://render.com/docs/web-services
- https://supabase.com/pricing
- https://supabase.com/docs/guides/database/connecting-to-postgres
- https://supabase.com/docs/guides/database/extensions/postgis
