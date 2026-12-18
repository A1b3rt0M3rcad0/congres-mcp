# Congres MCP

**Estado atual (2026-12-18):** o MCP registra 72 Tools de negócio e duas auxiliares; todas as Tools de negócio usam os contratos observados da interface Vue/Inertia (referida localmente como V2). O inventário associa 70 operações a Tools executáveis diretas/equivalentes, 22 a alternativas limitadas e 20 ao catálogo apenas. O fluxo multiusuário valida claims OAuth, resolve o vínculo Congres no Turso pelo `sub` e isola credenciais, cookies e sessões por requisição; requisições MCP nunca usam credenciais globais como fallback. O E2E local com duas identidades sintéticas e as migrações passam. Auth0/Google, Turso e leitura MCP autenticada real ainda exigem secrets e configuração externa. Não houve escrita real nem deployment Production. Não há contrato verificável de uma versão V3.

Servidor MCP privado para consultas e operações autorizadas no Congres de Imbituba, em https://imbituba.congres.com.br/. A integração atual usa contratos observados da interface Inertia; não presume uma API pública nem trata nomes de rota como prova de compatibilidade.

## Ferramentas

### Congres V2 — somente leitura

- `congres_v2_search_projects`: pesquisa projetos com filtros de texto, setor, gerente, situação, prioridade, ano e tag; inclui total da paginação e o nome do indicador estratégico vinculado (ou `null`). Até 20 projetos por página.
- `congres_v2_get_project_details`: lê o detalhe por UUID, inclusive descrição rica, gerente, setor, indicador estratégico (ou `null`), tags e permissões da página.
- `congres_v2_get_project_steps`: lê etapas e a permissão de atualização exposta na página do projeto.
- `congres_v2_get_project_create_fields`: lê campos e opções do formulário, sem tokens.
- `congres_v2_search_tasks`: pesquisa tarefas com situação e total da paginação.
- `congres_v2_get_task_details`: lê detalhe e permissões por UUID.
- `congres_v2_get_task_email_options`: lê opções disponíveis somente se a tarefa expõe `sendEmail`; não envia email.
- `congres_v2_get_task_create_fields`: lê campos/opções do formulário e descarta o draft token.
- `congres_v2_search_users`: pesquisa usuários por texto, setor, situação e inatividade permitida; minimiza dados pessoais.
- `congres_v2_get_user_details`: lê o perfil por UUID e respeita as permissões V2 para identificador e último acesso.
- `congres_v2_get_user_create_fields`: lê campos/opções de setor e cargo, sem segredos.
- `congres_v2_list_scopes`: lista setores paginados e contagens agregadas de projetos, tarefas e usuários.
- `congres_v2_list_person_roles`: lista cargos paginados, estado ativo e contagem agregada de usuários.
- `congres_v2_get_work_queue_summary`: retorna contagens da fila pessoal, sem nomes, IDs ou conteúdo.

Essas 14 Tools são somente leitura e consomem páginas autenticadas V2/Inertia observadas. O cliente V2 mantém a sessão em memória e limita chamadas/respostas. Elas têm validação GET autenticada histórica, com saída do smoke limitada a contagens e estrutura. As Tools de negócio encaminham para contratos do cliente V2; operações legadas sem equivalente completo estão marcadas como alternativa limitada ou somente catalogadas em [docs/tools.md](docs/tools.md).

### Tools de compatibilidade

Os nomes existentes foram preservados. A lista abaixo é um índice histórico de responsabilidades, não uma garantia de disponibilidade na interface atual. As 72 Tools de negócio usam o dispatcher V2; `congres_accessible_capabilities` permanece suspensa como auxiliar local e não chama rotas V1. Os schemas e as descrições apresentados pelo servidor MCP são a referência para cada chamada.

- integration_status: informa estado local do servidor e se as credenciais estão configuradas.
- congres_accessible_capabilities: suspensa; retorna `unavailable` porque a fonte de capacidades/permissões V2 não foi confirmada.
- congres_search_tasks: pesquisa tarefas por nome e/ou status, com paginação limitada.
- congres_get_task_details: consulta descrição, prazo, prioridade, situação e projeto de uma tarefa por título único.
- congres_get_task_create_fields: consulta opções atuais do formulário de criação de tarefas.
- congres_create_task: cria uma tarefa somente após aprovação explícita e confirmação; não envia anexos.
- congres_create_personal_task: cria tarefa pessoal com título e CSRF observados, com confirmação explícita.
- congres_update_task: altera somente situação, prioridade, descrição e prazo, preservando os demais campos.
- congres_get_user_manager_options: lê papéis e campos extras por módulo; não lista identidades candidatas nem atribui gerentes em lote.
- congres_set_scope_filter: altera o setor padrão persistente somente no painel de projetos V2, com autorização e leitura de retorno.
- congres_v2_update_scope: altera apenas nome ou recebimento geral de tarefas em setor com `can_update`, confirmação e read-back.
- congres_v2_manage_project_steps: cria etapa raiz, renomeia ou reordena etapas, com autorização por projeto, confirmação e read-back.
- congres_search_projects: pesquisa projetos pela V2, com filtros de texto, status, tag, setor e gerente; retorna o indicador estratégico vinculado (ou `null`) e até 20 itens por página.
- congres_get_project_create_fields: consulta as opções atuais de criação e escopos disponíveis para um gerente.
- congres_create_project: cria projeto com confirmação explícita e opções resolvidas do formulário; aceita descrição simples ou HTML formatado com cores e espaçamentos seguros.
- congres_get_project_details: consulta por GET o nome, a descrição em texto, o HTML formatado sanitizado, setor, gerente e indicador estratégico (ou `null`) de um projeto já visível.
- congres_get_project_files: lista anexos e limites atuais de tamanho, quantidade e extensões aceitas, sem baixar conteúdo.
- congres_download_project_file: baixa um único anexo validado pelo ID do arquivo e do projeto.
- congres_upload_project_file: envia um arquivo por chamada via Base64 (até 2.500.000 bytes) ou busca uma URL HTTPS pública temporária para transmitir em multipart; valida tamanho e SHA-256 após o upload.
- congres_search_global: busca projetos e tarefas pela busca global autenticada; para eventos e atas retorna apenas contagens.
- congres_clone_project: copia um projeto por título exato e desativa cópia de anexos e tarefas.
- congres_delete_project: exclui um projeto por título exato e confirmação explícita.
- congres_update_project: atualiza título, situação, campos documentados ou toda a descrição HTML formatada por ID ou título exato; IDs permitem selecionar projetos com títulos duplicados. Exige autorização explícita e `confirm: true`.
- congres_get_project_tag_fields: lê os grupos, opções e seleções dinâmicas do formulário de um projeto.
- congres_get_tag_catalog: lê catálogos globais de tags para projetos e tarefas, incluindo regras e opções de permissão, sem IDs internos.
- congres_get_reference_catalog: lê nomes dos tipos de eventos e cargos de pessoas, omitindo IDs e contagens de uso.
- congres_update_project_tags: atualiza tags atribuídas ao projeto por rótulos válidos; exige autorização explícita e `confirm: true`.
- congres_manage_project_tag_catalog: oferece ações estritas para criar/renomear/excluir/reordenar grupos e opções globais, com confirmação explícita e leitura de retorno.
- congres_manage_reference_catalog: cria, renomeia ou exclui tipos de eventos e cargos, com confirmação, read-back e bloqueio de exclusão para itens em uso.

O inventário de 112 operações/93 caminhos preserva majoritariamente referências V1; hoje classifica 70 operações como executáveis diretas/equivalentes, 22 como alternativas limitadas e 20 como catalog-only. A matriz está em [docs/coverage.md](docs/coverage.md); contratos históricos V1 e evidências V2 estão em [docs/api-inventory.md](docs/api-inventory.md). Consulte [docs/tools.md](docs/tools.md) para o estado de cada grupo.

## Configuração local

1. Use Node.js 22, instale com npm ci e copie .env.example para .env.local, ignorado pelo Git.
2. No Auth0, configure uma API com Identifier igual a `MCP_RESOURCE_URI`, algoritmo de assinatura RS256 e permissão `mcp:access`. Autorize nela o app SPA que o ChatGPT usará. Em **Tenant Settings → Advanced**, ative **Resource Parameter Compatibility Profile** para que o Auth0 reconheça o parâmetro `resource` enviado pelo cliente MCP e emita tokens cujo `aud` corresponda ao recurso MCP. Não é necessário alterar o audience padrão do tenant.
3. Configure `MCP_OAUTH_ISSUER` com o valor exato de `issuer` publicado em `/.well-known/openid-configuration`, incluindo a barra final; `MCP_OAUTH_CLIENT_ID` com o Client ID do app SPA; e `MCP_RESOURCE_URI` igual ao Identifier da API e à URL MCP pública.
4. O tenant atual não anuncia DCR; use o Client ID do app pré-cadastrado no ChatGPT. No app Auth0, permita exatamente o callback que o ChatGPT mostrar ao configurar o servidor. Sendo um app SPA, a troca usa PKCE e `token_endpoint_auth_method=none`; não configure Client Secret no MCP. O app de login Google descrito em [docs/auth-google.md](docs/auth-google.md) é uma **aplicação web separada**, com segredo próprio no servidor; não reutilize o cliente SPA.
5. Configure `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN` para uma base Turso do ambiente. Gere `CONGRES_CREDENTIALS_ENCRYPTION_KEY` com `openssl rand -base64 32`; ela cifra credenciais Congres em repouso e precisa permanecer estável e server-only. Não use valores reais de produção em testes locais. Consulte [docs/multi-user-rollout.md](docs/multi-user-rollout.md) para Preview separado, migrações e cutover seguro.
6. Cada usuário vincula e valida a própria conta em `/account/congres`. Credenciais globais `USUARIO_CONGRES`/`PASSWORD_CONGRES` e aliases `CONGRES_USERNAME`/`CONGRES_PASSWORD` não são usadas nem servem de fallback em requisições MCP autenticadas; podem permanecer somente para chamadas diretas locais/compatibilidade fora do endpoint MCP.
7. Execute `npm run dev`. Para testes MCP locais, use um token de acesso OAuth do Auth0 em `MCP_OAUTH_TEST_TOKEN` cuja identidade já tenha vínculo Congres validado; não existe token estático MCP. Para conectar o ChatGPT, use o endpoint público HTTPS `/api/mcp`, OAuth com o Client ID do app Auth0 e PKCE.

O MCP valida assinatura RS256, issuer, audience, expiração, cliente permitido, scope `mcp:access` e `sub` em cada requisição. O `sub` verificado resolve a própria conta Congres do usuário no Turso; sem vínculo validado a rota falha fechada antes de qualquer login upstream. Credenciais, cookies e CSRF ficam no contexto e na sessão em memória da requisição. O login web Google usa o mesmo tenant Auth0 e permite validar/vincular uma conta Congres própria. Consulte [docs/auth-google.md](docs/auth-google.md) para a configuração segura do frontend e da conta.

## Login web Google

Crie uma aplicação Auth0 do tipo Regular Web Application separada do cliente SPA do ChatGPT, habilite nela a conexão Google e configure `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET` e `APP_BASE_URL` somente no ambiente server-side. Cadastre URLs exatas de callback, logout e web origin no Auth0. Também são necessários os secrets Turso e a chave de cifra para persistir perfis e vínculos. Sem a configuração, as páginas privadas falham fechadas com HTTP 503. A implementação do fluxo e a checklist estão em [docs/auth-google.md](docs/auth-google.md).

## Vercel e outros provedores

Use Node.js 22.x e configure `MCP_OAUTH_ISSUER`, `MCP_OAUTH_CLIENT_ID`, `MCP_RESOURCE_URI`, `MCP_ALLOWED_ORIGINS`, `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`, `APP_BASE_URL`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` e `CONGRES_CREDENTIALS_ENCRYPTION_KEY` no armazenamento do provedor. Cada usuário vincula sua conta pelo frontend; o MCP busca esse vínculo em cada requisição e não usa credenciais upstream globais como fallback. Não existe configuração de host para upload; a URL temporária HTTPS é validada em cada chamada e deve ser pública e acessível sem autenticação. Não configure `MCP_ACCESS_TOKEN`: a autenticação estática foi removida do checkout. No Vercel, configure o runtime do projeto para Node 22 e os ambientes Preview/Production necessários. O endpoint MCP é `/api/mcp`; o documento público de recurso fica em `/.well-known/oauth-protected-resource`.

## Verificação

- npm run typecheck
- npm run test:unit
- npm run test:e2e:multi-user
- npm run build
- Com o servidor local iniciado, Turso configurado e um access token OAuth de teste em `MCP_OAUTH_TEST_TOKEN` cuja identidade já tenha vínculo Congres validado: npm run test:mcp
- Para atualizar a tabela completa de operações após uma mudança no inventário: `npm run docs:inventory`.
- Para uma leitura autenticada de baixo volume no host autorizado, configure as variáveis no processo e use CONGRES_MCP_LIVE=1 npm run test:mcp. Esse smoke não imprime dados de registros.

## Estado

As etapas de conta por usuário e roteamento MCP estão mergeadas em `master`; o Preview de build passou, mas Production e o smoke autenticado real ainda não foram validados. Nenhum POST/PATCH/DELETE de negócio ou download de documento real foi enviado. As 72 Tools de negócio usam o dispatcher V2; operações históricas sem equivalente completo permanecem limitadas ou catalog-only. Consulte [docs/validation.md](docs/validation.md), [docs/coverage.md](docs/coverage.md) e [state/progress.md](state/progress.md) para evidências e limites.
