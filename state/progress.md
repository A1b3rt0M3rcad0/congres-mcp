# Checkpoint — organização por capacidade e Tools de leitura

Data: 2026-11-27. Escopo: agrupar as operações mapeadas por domínio, permitir filtrar o catálogo e executar somente leituras com contratos validados.

## Estado atual

- **Engineering Harness:** Ponytail ULTRA permanece obrigatório; Graphify code-only foi atualizado para 182 nós e 297 arestas. As Skills continuam registradas em `AGENTS.md`.
- **Tools MCP:** há seis Tools no total: `integration_status`, `congres_accessible_capabilities`, `congres_search_tasks`, `congres_search_projects`, `congres_get_project_details` e `congres_search_global`. Quatro fazem leituras de negócio autenticadas. `congres_accessible_capabilities` aceita filtro opcional por domínio. As 98 operações do catálogo estão agrupadas em seis `capabilityGroup`: work management (36), search (1), identity/access (22), planning/reference (30), communications (7) e analytics (2). O agrupamento não habilita novas ações.
- **Novos contratos:** `congres_get_project_details` lê `/project/project/view?id=…` e retorna somente ID, nome e descrição em texto simples. `congres_search_global` lê `/site/search?search=…`, minimiza itens de projetos/tarefas e retorna apenas contagens para eventos/atas.
- **GET autenticados testados:** detalhe de um projeto visível, detalhe de uma tarefa visível, formulário GET de projeto (campos somente), busca global com resultados e 14 páginas de referência, projetos, tags, rotinas, tarefas e modelos de email (todas HTTP 200). A tentativa de `/user/list-permission` não confirmou HTTP 200 e não foi repetida. Não foram impressos nem salvos nomes ou conteúdo de registros.
- **Escritas:** formulários e 44 operações POST permanecem mapeados. Nenhum POST de negócio foi enviado; o fluxo normal de autenticação continua usando o POST de login. A edição de projeto não tem Tool e não houve criação, edição, exclusão, upload, clonagem ou alteração de sessão.
- **Limites de cobertura:** os schemas de busca global para eventos/atas e de detalhe de tarefa permanecem desconhecidos. Páginas agregadas, rotas pessoais e de usuários/permissões não foram transformadas em Tools sem contrato e revisão de exposição. `/task/routine/clone` não foi chamado por poder ter efeito colateral; o dashboard de desempenho segue acima do limite de 1,5 MB.
- **Validação:** typecheck, 24 testes unitários, build Next.js e smoke MCP local com credencial bearer efêmera passaram. O smoke usou buscas GET, detalhe GET, busca global GET e catálogo filtrado via MCP; não executou POST de negócio.
- **Inventário:** 98 operações em 87 caminhos; 4 contratos de saída MCP validados, 23 respostas HTTP 200 sem schema aprovado e 71 operações sem resposta observada. O inventário foi regenerado em `docs/api-inventory.md`.
- **Publicação:** mudanças desta etapa foram enviadas ao branch `master` do GitHub. Não houve deployment Vercel.

## Limites ativos

- O projeto declara Node.js 22.x; esta máquina oferece Node.js 24.22.3. Typecheck, testes e build passaram em Node 24.
- O smoke Cloud requer `NODE_OPTIONS=--use-env-proxy` no Node 24 e preservou validação TLS.
- `accessEvidence` e rotas visíveis não confirmam uma matriz de permissões por usuário, papel, registro ou ação.
- O bearer MCP estático atende um operador; não compartilhar sem OAuth e isolamento por identidade.

## Próxima etapa segura

Ampliar Tools executáveis quando houver schema de saída aprovado, permissão demonstrada e teste para cada operação. Escritas permanecem desabilitadas até autorização específica e sandbox.

## Validação direcionada — 2026-11-27

- A busca exata do projeto funciona sem ID após normalizar metadados de lista. O detalhe GET agora retorna o mesmo título limpo, e a busca global também corresponde ao registro.
- A busca de tarefas pelo título do projeto não encontrou tarefas na primeira página; essa Tool pesquisa nomes de tarefas e não lista todas as tarefas vinculadas a um projeto.
- O catálogo lista 21 operações de projeto, das quais apenas busca e detalhe GET estão executáveis. Criação/edição continuam desabilitadas; nenhuma escrita foi enviada.
