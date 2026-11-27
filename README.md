# Congres MCP

Servidor MCP privado para consultas e atualização limitada do Congres de Imbituba, em https://imbituba.congres.com.br/. A integração usa as rotas HTML observadas, sem supor uma API pública.

## Ferramentas

- integration_status: informa estado local do servidor e se as credenciais estão configuradas.
- congres_accessible_capabilities: lista rotas visíveis no menu autenticado e operações mapeadas em formulários, links e scripts; não executa essas ações.
- congres_search_tasks: pesquisa tarefas por nome e/ou status, com paginação limitada.
- congres_search_projects: pesquisa projetos por texto, status e/ou ID de tag observado, com 10 itens por página.
- congres_get_project_details: consulta por GET o nome e a descrição de um projeto já visível.
- congres_search_global: busca projetos e tarefas pela busca global autenticada; para eventos e atas retorna apenas contagens.
- congres_update_project: atualiza situação e campos documentados da descrição de um projeto encontrado por título exato; exige autorização explícita e `confirm: true`.
- congres_get_project_tag_fields: lê os grupos, opções e seleções dinâmicas do formulário de um projeto.
- congres_update_project_tags: atualiza tags atribuídas ao projeto por rótulos válidos; exige autorização explícita e `confirm: true`.

Há sete Tools de negócio: cinco leituras e duas atualizações restritas de projeto. A leitura de tags usa GET no formulário do projeto; a atualização usa POST no mesmo formulário e altera somente as atribuições solicitadas, preservando grupos omitidos. `/tag/project-index` continua sendo a interface de administração da taxonomia global e não recebe escritas do MCP. As 98 operações estão organizadas em seis capability groups; `congres_accessible_capabilities` pode filtrar o inventário por grupo. O grupo é metadado do catálogo, e só operações com `mcpEnabled=true` são executáveis. Criação, exclusão e demais escritas continuam apenas mapeadas. Consulte [docs/api-inventory.md](docs/api-inventory.md) e [docs/tools.md](docs/tools.md) para os grupos, contratos e limites.

## Configuração local

1. Use Node.js 22, instale com npm ci e copie .env.example para .env.local, ignorado pelo Git.
2. Defina MCP_ACCESS_TOKEN com pelo menos 32 caracteres gerados aleatoriamente. Configure MCP_ALLOWED_ORIGINS apenas quando clientes de navegador precisarem; clientes MCP nativos sem Origin não dependem dessa lista.
3. Ligue USUARIO_CONGRES e PASSWORD_CONGRES pelo armazenamento seguro do ambiente. Nunca grave valores reais no repositório, chat ou logs.
4. Execute npm run dev e conecte o cliente em http://localhost:3000/api/mcp usando Authorization: Bearer <MCP_ACCESS_TOKEN>.

O bearer estático é para um único operador. Não compartilhe o endpoint com outros usuários sem OAuth e isolamento por identidade.

## Vercel e outros provedores

Use Node.js 22.x e configure as mesmas quatro variáveis de `.env.example` no armazenamento de secrets do provedor: `MCP_ACCESS_TOKEN`, `MCP_ALLOWED_ORIGINS`, `USUARIO_CONGRES` e `PASSWORD_CONGRES`. No Vercel, configure o runtime do projeto para Node 22 e selecione os ambientes Preview/Production necessários. O endpoint MCP é `/api/mcp`; não há dependência de `.vercel/project.json` nem de variável `VERCEL_TOKEN` em runtime. Esta configuração não significa que tenha ocorrido deployment.

## Verificação

- npm run typecheck
- npm run test:unit
- npm run build
- Com o servidor local iniciado: npm run test:mcp
- Para atualizar a tabela completa de operações após uma mudança no inventário: `npm run docs:inventory`.
- Para uma leitura autenticada de baixo volume no host autorizado, configure as variáveis no processo e use CONGRES_MCP_LIVE=1 npm run test:mcp. Esse smoke não imprime dados de registros.

## Estado

O servidor MCP foi construído e validado localmente, incluindo a Tool de atualização limitada de projeto. As mudanças desta atualização não foram publicadas no GitHub nem na Vercel. O inventário do site continua parcial, e não há deployment Vercel neste resultado. Consulte docs/validation.md, docs/coverage.md e state/progress.md.
