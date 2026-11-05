# Cadastro rápido pelo AnyDesk

O portal precisa receber os arquivos desta atualização uma vez. Depois, cada novo PC exige apenas o agente portátil e um link temporário.

## Atualizar o portal no GitHub/Render

Extraia spasso-ti-cadastro-rapido-atualizacao.zip. No GitHub, abra o repositório gerenciador e entre na pasta **spasso-ti-codigo-fonte**, onde estão server, web e agent. Use Add file → Upload files, arraste as pastas/arquivos extraídos para essa pasta e faça o commit. Preserve os nomes e a hierarquia. O Render publicará a nova versão se a publicação automática estiver habilitada; caso contrário, use Manual Deploy → Deploy latest commit. Não altere nem apague dados no Supabase.

A atualização cria somente a tabela de links temporários. Equipamentos, usuários e posições existentes são preservados. O agente antigo e o fluxo por .env continuam compatíveis.

## Cadastrar um novo PC

1. Entre no portal como administrador e clique em **Cadastro rápido**.
2. Responsável/setor é opcional. Patrimônio vazio gera uma identificação AUTO; se você já tiver patrimônio, pode informar ali.
3. Clique em **Gerar link de vinculação** e copie o link. Ele vale por 15 minutos e pode cadastrar um único PC.
4. Pelo AnyDesk, copie/abra **SpassoTI.Agent.exe** no computador que deseja cadastrar. Não precisa Docker, SDK .NET, PowerShell ou acesso administrativo ao portal nesse PC.
5. O agente mostra o nome real deste computador. Cole o link, leia e marque a autorização e clique em **Vincular e iniciar**.
6. O portal cadastra o nome automaticamente e, quando o Windows fornece, fabricante/modelo. Número de série não é coletado neste fluxo. Dados indisponíveis ficam em branco.
7. O contato de vinculação aparece como online e a coleta como aguardando localização. Um ponto só aparece se a API do Windows fornecer posição autorizada; não há localização simulada.

A configuração é salva em **%LOCALAPPDATA%\\SpassoTI\\agent.env** do usuário Windows, com token exclusivo. Assim, não precisa copiar .env manualmente. A pasta é do usuário; não copie seu conteúdo para outros PCs. Reabrir o agente reutiliza esse vínculo, mas exige a autorização na janela para iniciar a coleta.

Você pode encerrar a conexão AnyDesk e manter o agente aberto. Fechar o agente encerra os envios. Não há serviço oculto, inicialização automática ou alteração de permissões/políticas do Windows. Se a localização estiver negada ou indisponível, o motivo é exibido.

O link e o token são credenciais: não envie em capturas ou publique. Apenas administradores podem gerar links; usuários Consulta não podem. O servidor guarda somente o hash do link e controla uso único/expiração. Depois da vinculação, o agente recebe um token que só permite relatórios do próprio cadastro.

Este fluxo cria um novo equipamento. Para um cadastro já existente, utilize sua credencial .env anterior em vez de gerar outro cadastro. Em caso de perda da resposta após o servidor ter cadastrado, confira o inventário antes de gerar outro link; pode recuperar o token pelo fluxo anterior de rotação.
