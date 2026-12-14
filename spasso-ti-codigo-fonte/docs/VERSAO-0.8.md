# Spasso TI 0.8 — organização do inventário

O portal mantém as cores e a identidade do Grupo Spasso e organiza cada equipamento em Resumo, Localização, Hardware, Windows, Rede, Discos e Cadastro.

- Adicionar equipamento abre diretamente o cadastro rápido e gera o link temporário do instalador. Os nomes spnt/spdt e os contadores continuam editáveis pelo administrador.
- Editar cadastro permite renomear, corrigir patrimônio e responsável e preencher dados de etiqueta. Alterações manuais não sobrescrevem o inventário automático; o bloco aparece na aba Cadastro apenas quando houver valores preenchidos. Valores antigos sem histórico de edição aparecem como Dados do cadastro.
- Relatório / PDF abre um relatório autenticado do PC. Use Imprimir / Salvar em PDF e selecione o destino da impressora ou Salvar como PDF. Inclui hardware, rede, usuários, discos, localização, precisão e horários.
- O agente 0.8 consulta Win32_BIOS.SerialNumber, Win32_ComputerSystemProduct.IdentifyingNumber e Win32_SystemEnclosure.SerialNumber, nessa ordem. Cada valor informa sua origem. IdentifyingNumber depende do fabricante. Valores genéricos e vazios são descartados. UUID e serial da placa-mãe são identificadores separados, nunca usados como serial da máquina.
- Caso o firmware não ofereça um serial válido, o portal informa a ausência. O administrador pode conferir a etiqueta física e registrar o serial manualmente.
- Atualize agentes existentes pelo botão Atualizar agente do equipamento. Esse vínculo conserva o cadastro e a última posição; não é necessário excluir o PC. É preciso instalar a versão nova para obter os novos campos de firmware.
- Instalador com logo, ícone e identidade visual da empresa; mantém uma autorização e o botão Instalar e conectar. A autorização de administrador do Windows e as permissões de localização continuam necessárias.

A localização permanece baseada nas APIs oficiais do Windows. Conexão por cabo sem Wi-Fi/GPS pode fornecer somente estimativa por IP, com quilômetros de incerteza. Esta versão não aumenta artificialmente a precisão. Localização e círculo ficam na aba Localização, acessível também pelo destaque no Resumo.

Testes: API e validação de inventário; seleção de fontes de serial sem consultar a máquina; compilação Windows do agente, serviço e instalador; teste de interface desktop e celular, navegação por abas e geração real de PDF com dados sintéticos em ambiente local. PostgreSQL/PostGIS e compilação Docker são verificados no CI.

RustDesk e migração para Microsoft SQL Server ficam para uma etapa posterior. O banco de produção continua PostgreSQL/PostGIS nesta versão.
