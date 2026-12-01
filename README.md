# Congres MCP

Servidor MCP privado para consultas e operações limitadas de projeto no Congres de Imbituba, em https://imbituba.congres.com.br/. A integração usa as rotas HTML observadas, sem supor uma API pública.

## Ferramentas

- integration_status: informa estado local do servidor e se as credenciais estão configuradas.
- congres_accessible_capabilities: lista rotas visíveis no menu autenticado e operações mapeadas em formulários, links e scripts; não executa essas ações.
- congres_search_tasks: pesquisa tarefas por nome e/ou status, com paginação limitada.
- congres_get_task_details: consulta descrição, prazo, prioridade, situação e projeto de uma tarefa por título único.
- congres_get_task_create_fields: consulta opções atuais do formulário de criação de tarefas.
- congres_create_task: cria uma tarefa somente após aprovação explícita e confirmação; não envia anexos.
- congres_create_personal_task: cria tarefa pessoal com título e CSRF observados, com confirmação explícita.
- congres_update_task: altera somente situação, prioridade, descrição e prazo, preservando os demais campos.
- congres_search_projects: pesquisa projetos por texto, status e/ou ID de tag observado, com 10 itens por página.
- congres_get_project_create_fields: consulta as opções atuais de criação e escopos disponíveis para um gerente.
- congres_create_project: cria projeto com confirmação explícita e opções resolvidas do formulário.
- congres_get_project_details: consulta por GET o nome e a descrição de um projeto já visível.
- congres_search_global: busca projetos e tarefas pela busca global autenticada; para eventos e atas retorna apenas contagens.
- congres_clone_project: copia um projeto por título exato e desativa cópia de anexos e tarefas.
- congres_delete_project: exclui um projeto por título exato e confirmação explícita.
- congres_update_project: atualiza situação e campos documentados da descrição de um projeto encontrado por título exato; exige autorização explícita e `confirm: true`.
- congres_get_project_tag_fields: lê os grupos, opções e seleções dinâmicas do formulário de um projeto.
- congres_get_tag_catalog: lê catálogos globais de tags para projetos e tarefas, incluindo regras e opções de permissão, sem IDs internos.
- congres_get_reference_catalog: lê nomes dos tipos de eventos e cargos de pessoas, omitindo IDs e contagens de uso.
- congres_update_project_tags: atualiza tags atribuídas ao projeto por rótulos válidos; exige autorização explícita e `confirm: true`.
- congres_manage_project_tag_catalog: oferece ações estritas para criar/renomear/excluir/reordenar grupos e opções globais, com confirmação explícita e leitura de retorno.
- congres_manage_reference_catalog: cria, renomeia ou exclui tipos de eventos e cargos, com confirmação, read-back e bloqueio de exclusão para itens em uso.

Há 27 Tools de negócio: catorze de leitura e treze de escrita. Sessenta e duas entradas das 100 operações mapeadas têm Tool MCP; 38 ainda não têm execução. `congres_get_work_view` lê oito visões fixas de tarefas e projetos, retorna no máximo dez títulos com situação/prioridade quando visíveis e omite IDs e HTML. `congres_get_page_structure` lê sete páginas fixas e retorna somente metadados estruturais, sem valores de registros, IDs, CSRF ou HTML; o dashboard de desempenho do modelo tem teto de resposta de 4 MB. `congres_get_mail_templates` lista no máximo 50 nomes de modelos, sem IDs nem conteúdo. `congres_update_own_profile` altera apenas campos descritivos do próprio perfil e confirma por GET; senha, login, email principal, função, escopo e avatar não são aceitos. `congres_set_scope_filter` altera somente o filtro de página em sete formulários fixos, exige rótulo exato e confirmação e não edita registros; seu POST não foi testado ao vivo. As cinco Tools de escrita de projeto confirmam alterações por leituras independentes. A criação de tarefa exige confirmação e verifica título, situação, prioridade, descrição e prazo; painel, destinatários e recorrência ainda não são conferidos pelo read-back. A criação de tarefa pessoal envia somente título e CSRF e confirma o título por busca. A edição de tarefa limita-se a situação, prioridade, descrição e prazo, preserva outros campos e confirma os solicitados por GET. Nenhum POST de tarefa foi testado ao vivo. Não há exclusão de tarefa mapeada, portanto não faça teste real de criação sem primeiro estabelecer reversão segura e obter aprovação do usuário. As Tools de taxonomia de tags, referências e rotinas usam contratos do frontend com confirmação, mas os POSTs e permissões ainda não foram testados no Congres; cada chamada exige autorização para a ação e valores exatos. A leitura de rotinas omite IDs e nomes de usuários. A leitura de tarefa resolve título único e retorna campos mínimos, sem comentários, anexos, atribuições pessoais ou valor. As 100 operações estão organizadas em seis capability groups; `congres_accessible_capabilities` pode filtrar o inventário por grupo. O grupo é metadado do catálogo, e só operações com `mcpEnabled=true` têm Tool. Consulte [docs/api-inventory.md](docs/api-inventory.md) e [docs/tools.md](docs/tools.md) para os grupos, contratos e limites.

## Configuração local

1. Use Node.js 22, instale com npm ci e copie .env.example para .env.local, ignorado pelo Git.
2. Defina MCP_ACCESS_TOKEN com pelo menos 32 caracteres gerados aleatoriamente. Configure MCP_ALLOWED_ORIGINS apenas quando clientes de navegador precisarem; clientes MCP nativos sem Origin não dependem dessa lista.
3. Ligue USUARIO_CONGRES e PASSWORD_CONGRES pelo armazenamento seguro do ambiente. O cliente também reconhece CONGRES_USERNAME e CONGRES_PASSWORD quando os nomes canônicos não estiverem definidos. Nunca grave valores reais no repositório, chat ou logs.
4. Execute npm run dev e conecte o cliente em http://localhost:3000/api/mcp usando Authorization: Bearer <MCP_ACCESS_TOKEN>.

O bearer estático é para um único operador. Não compartilhe o endpoint com outros usuários sem OAuth e isolamento por identidade.

## Vercel e outros provedores

Use Node.js 22.x e configure as mesmas quatro variáveis de `.env.example` no armazenamento de secrets do provedor: `MCP_ACCESS_TOKEN`, `MCP_ALLOWED_ORIGINS`, `USUARIO_CONGRES` e `PASSWORD_CONGRES`. Os aliases `CONGRES_USERNAME` e `CONGRES_PASSWORD` também são aceitos quando os nomes canônicos não estiverem definidos. No Vercel, configure o runtime do projeto para Node 22 e selecione os ambientes Preview/Production necessários. O endpoint MCP é `/api/mcp`; não há dependência de `.vercel/project.json` nem de variável `VERCEL_TOKEN` em runtime. Esta configuração não significa que tenha ocorrido deployment.

## Verificação

- npm run typecheck
- npm run test:unit
- npm run build
- Com o servidor local iniciado: npm run test:mcp
- Para atualizar a tabela completa de operações após uma mudança no inventário: `npm run docs:inventory`.
- Para uma leitura autenticada de baixo volume no host autorizado, configure as variáveis no processo e use CONGRES_MCP_LIVE=1 npm run test:mcp. Esse smoke não imprime dados de registros.

## Estado

O servidor MCP foi construído e validado localmente, incluindo a Tool de atualização limitada de projeto. As mudanças desta atualização não foram publicadas no GitHub nem na Vercel. O inventário do site continua parcial, e não há deployment Vercel neste resultado. Consulte docs/validation.md, docs/coverage.md e state/progress.md.
