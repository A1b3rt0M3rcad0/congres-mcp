# Validação

## Indicador estratégico na busca de projetos — 2026-12-18

- Evidência V2: a coleção `GET /project/projects` não contém o indicador por projeto; `GET /project/projects/{uuid}/data` expõe `project.indicator` como nome visível ou `null`. Uma consulta filtrada por um indicador e a leitura do detalhe confirmaram o vínculo usando o UUID selecionado no formulário.
- `congres_v2_search_projects` e `congres_search_projects` enriquecem cada resultado com `strategicIndicator`; a página está limitada a 20 itens, com até cinco leituras de detalhe concorrentes. Busca global, resolução de títulos e visão geral desativam o enriquecimento quando não precisam exibir o campo.
- Fixtures locais cobrem vínculo presente, ausência de vínculo (`null`), campo ausente/contrato alterado, ID divergente e limite de 20 antes de iniciar sessão. O smoke foi atualizado para verificar que os schemas MCP de ambas as buscas exigem o campo.
- Investigação e validação upstream foram somente GET; nenhum dado do Congres foi alterado. O MCP remoto/Production não foi publicado nem testado nesta revisão.
- Validação local: `npm run test:unit` 175/175; `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram. O Graphify incremental code-only atualizou para 1.111 nós e 2.773 arestas.

## Validação das 24 lacunas catalog-only iniciais — 2026-12-18

- O inventário agora tem uma matriz V2 para cada uma das 24 lacunas iniciais, com rota/método, payload, resposta/read-back, permissão e evidência. Quatro têm associação direta nova: update de setor, criação/renomeação/reordenação de etapas. Permanecem 20 catalog-only.
- Foram registradas quatro Tools: `congres_v2_get_project_steps`, `congres_v2_manage_project_steps`, `congres_v2_update_scope` e `congres_v2_get_task_email_options`. A ferramenta de etapas aceita somente create raiz, rename e reorder; edição/exclusão de itens e exclusão de etapas continuam bloqueadas. O email é somente leitura; envio permanece catalog-only.
- As mudanças de setor e estrutura de etapas exigem `confirm: true`, autorização explícita para alvo e valores exatos, permissão atual do registro e read-back independente. Testes sintéticos cobrem payload, confirmação, permissão, correspondência do alvo e estado posterior. Nenhuma mutação real ou email foi enviado ao Congres.
- `npm run typecheck`, `npm run test:unit` (173/173), `npm run build`, `npm run docs:inventory`, `git diff --check` e `node --check scripts/smoke.mjs` passaram. Build gerou `/api/health` e `/api/mcp`.
- Graphify incremental code-only atualizou o grafo para 1.109 nós e 2.766 arestas; ignorou documentação e dados externos.
- O smoke HTTP autenticado `npm run test:mcp` não foi executado porque este ambiente não tem `MCP_OAUTH_TEST_TOKEN`; portanto `initialize`, `tools/list` e chamadas MCP autenticadas não foram validados por HTTP. O script passou em `node --check` e foi atualizado para esperar 74 Tools totais, 72 de negócio, 14 Tools V2 somente de leitura e dois mutadores V2.
- A evidência live upstream usada para as leituras V2 e permissões veio das sondagens autenticadas registradas anteriormente na descoberta; nesta revisão, os testes das novas mutações foram só fixtures. Não foi feito deploy, push ou publicação.

## Checkpoint anterior: 30 lacunas catalog-only — 2026-12-17

- O servidor agora registra 70 Tools: 68 de negócio em `CongresV2Client`, `integration_status` local e `congres_accessible_capabilities` suspensa. Nenhum handler de negócio instancia o cliente V1.
- `congres_get_user_manager_options` agora lê `GET /admin/users/module/{module}`. Uma leitura autenticada sem dados de usuários consultou os quatro módulos (`calendar`, `task`, `project`, `performance`); cada um retornou quatro papéis e suas opções de campos extras. A Tool devolve apenas opções necessárias para administrar permissões; não expõe registros nem identidades candidatas e não simula atribuição em lote da V1.
- `congres_set_scope_filter` agora corresponde ao fluxo observado da V2: `GET /project/dashboard/scope`, `PATCH /account/field` com `dashboard_project_scope_uuid` e GET independente para conferir o valor. A leitura da página e do bundle V2 confirmou o campo e a rota. Fixtures validam mudança, no-op, UUID/rótulo inválido, ausência de confirmação e divergência no read-back. Nenhum PATCH real foi enviado: ele altera uma preferência persistente da conta e não houve autorização para um setor-alvo específico nesta revisão.
- Das 30 operações anteriormente catalog-only, seis agora estão associadas a leituras V2: opções de cópia, estrutura de painéis, desempenho por modelo, formulário de modelo de email, formulário de edição e detalhe de modelo. As 24 restantes continuam catalog-only, com justificativa por operação em `api-inventory.md`.
- As leituras autenticadas já observadas confirmaram `/admin/panel-structure` (exige `canViewList`), `/performance/models`, `/performance/dashboard/{uuid}`, `/admin/mail-templates/task` e `/admin/mail-templates/{uuid}`. `/user/calendar` e `/user/performance` retornaram 404 na inspeção atual. As novas Tools passaram testes locais sintéticos somente GET.
- O contrato V1 completo continua sem equivalência: opções de papéis não fornecem identidades candidatas para gerente, e a preferência V2 afeta somente o painel de projetos, não os sete formulários V1. O inventário de 112 operações classifica 66 como executáveis diretas/equivalentes, 22 como alternativas limitadas e 24 como catalog-only.
- Nenhuma escrita real, deployment, push ou publicação foi feita nesta revisão.
- Validação local final: `npm run test:unit` passou com 168/168; `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram. O build gerou `/api/health` e `/api/mcp`.
- Graphify incremental code-only foi atualizado para 1.085 nós e 2.713 arestas; arquivos de documentação e dados externos foram excluídos.
- `npm run test:mcp` parou antes de qualquer requisição MCP porque `MCP_OAUTH_TEST_TOKEN` não está configurado neste ambiente. Assim, `initialize`, `tools/list` e `tools/call` autenticados não foram validados pelo smoke. As seis novas Tools foram verificadas por fixtures locais; as leituras upstream tiveram contratos confirmados em sondagens autenticadas anteriores, mas não foram repetidas após a sessão expirar.
- O ambiente de validação usa Node.js 24.22.3 enquanto o projeto declara Node.js 22.x; typecheck, testes e build passaram mesmo assim. Commit local `468533a`; nada foi enviado a remoto.

## Checkpoint anterior — migração local para o cliente V2, 2026-12-16

O catálogo tem 66 Tools (64 de negócio e duas auxiliares). `integration_status` informa 60 Tools de negócio com despacho V2 e quatro bloqueadas sem chamar rotas V1; `congresV3ContractConfirmed=false`.

## Migração de Tools restantes — 2026-12-16

- O estado local contém 60/64 Tools de negócio com despacho V2. As quatro restantes continuam fail-closed: opções de gerente para módulos, filtro de escopo persistente, visão de trabalho unificada e criação de configuração de calendário. As rotas e estruturas V2 consultadas oferecem alternativas limitadas, mas não executam essas operações legadas.
- A edição individual de permissões e as ações administrativas de usuário foram validadas com fixtures: permissão do registro, UUID/nome, opções do editor, PATCH observado e read-back, quando disponível. O envio de credenciais só confirma a aceitação upstream; não garante entrega. Nenhuma escrita de negócio real foi enviada.
- `npm run test:unit`: 152/152; `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check`: passaram.
- O Graphify code-only foi atualizado incrementalmente: 803 nós e 2.312 arestas; documentação e dados externos foram excluídos da extração.
- `npm run test:mcp` encerrou na validação de pré-requisito porque `MCP_OAUTH_TEST_TOKEN` não está disponível. Nenhuma chamada HTTP MCP foi feita por esse smoke. A ausência do token bloqueia `initialize`, `tools/list` e `tools/call` autenticados; isso não afeta os testes locais.
- Nenhum POST/PATCH/PUT/DELETE de negócio, alteração de dados, deployment, publicação, commit ou merge foi realizado.

## Prioridade: login do diretório e auditoria — 2026-12-16

- O teste de rota confirmou HTTP 404 para `/auth/login` e HTTP 200 para `/login`. `CongresV2Client` usa `GET /login` para obter a sessão/CSRF e `POST /login` com o formato JSON/Inertia observado. Uma consulta autenticada do diretório V2 concluiu a paginação e retornou `meta.total=44`; nenhuma linha de usuário foi impressa.
- As Tools públicas `congres_search_users` e `congres_v2_search_users` encaminham para `CongresV2Client.searchUsers`, portanto a correção da rota já está no código local. O 404 relatado é compatível com a versão anterior ainda servida em Production; este checkout não foi publicado nesta tarefa.
- Foram adicionadas quatro Tools somente leitura de histórico. Validação live: histórico de usuário com 96 registros em cinco páginas, 4 `change` e 92 `event`; histórico de projeto com 13 registros. A rota `/admin/observability/audit` permaneceu indisponível. A resposta de histórico não fornece UUID do autor, então a Tool de verificação compara nomes e marca `identityVerified=false`; a contagem do histórico cadastral não representa todas as ações feitas pelo usuário.
- Suíte unitária: 155/155; `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram. O smoke MCP autenticado não pode prosseguir sem `MCP_OAUTH_TEST_TOKEN`; parou antes de qualquer request.
- O Graphify foi atualizado em modo code-only: 1.125 nós e 2.716 arestas; documentos, segredos e dados externos não entraram no grafo.
- As quatro lacunas anteriores permanecem fail-closed porque não há contrato V2 acessível confirmado: opções de gerentes de módulos, filtro de escopo persistente, visão uniforme de trabalho e criação de configuração de calendário. Nenhuma escrita de negócio, deployment ou push foi realizado.

GETs autenticados de `/task/personal-tasks/create`, `/task/routines`, `/calendar`, `/admin/calendar-structure`, `/project/dashboard`, `/project/projects/boards` e `/task/dashboard` retornaram páginas/componentes reconhecíveis. A resposta do formulário de tarefa pessoal e os bundles oficiais confirmam os campos do POST; o bundle de rotinas confirma criação, clone, update inline e exclusão. `/user/task` e `/user/project` retornaram 404. `/admin/permissions/create` respondeu HTTP 200 sem componente Inertia ou scripts; não há contrato observável de escrita. `/admin/calendar-structure` é somente leitura e o catálogo V2 não tem rota de criação de configuração de calendário. A saída das leituras estruturais foi reduzida a nomes de campos, tipos e contagens; títulos e dados pessoais não foram registrados.

As Tools de tarefa pessoal e rotinas têm cobertura sintética local, incluindo verificação por UUID e read-back; a compatibilidade de calendário delega para a estrutura V2 já existente. Nenhum POST, PUT, PATCH ou DELETE de negócio foi enviado ao Congres; nenhum registro foi alterado. Não houve deployment, publicação, commit ou merge.

Validação local mais recente: `npm run test:unit` passou com 152/152 testes; `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram. Graphify incremental code-only atualizou o grafo para 803 nós e 2.312 arestas; uma consulta confirmou as ligações entre os contratos de usuário V2, handlers e testes. `npm run test:mcp` parou na precondição porque `MCP_OAUTH_TEST_TOKEN` não está configurado; nenhum request MCP foi enviado. As quatro Tools sem contrato confirmado e as alternativas estão em `docs/tools.md`. O bloco histórico abaixo pertence a checkpoints anteriores.

Execução local em 2026-11-27. O projeto declara Node.js 22.x; o ambiente disponível usa Node.js 24.22.3 e npm 11.19.1. Não foi possível testar com Node 22 nesta máquina.

| Verificação | Resultado |
|---|---|
| npm ci com lockfile atualizado para parse5 | Passou |
| npm run typecheck | Passou |
| npm run test:unit | 33 passaram, 0 falharam; inclui parser dos grupos dinâmicos embutidos em `x-data`, busca por título, criação, edição, cópia sem anexos/tarefas, exclusão, CSRF e confirmação obrigatória |
| npm run build | Passou; /api/health e /api/mcp dinâmicos |
| npm run docs:inventory | Passou; gerou `docs/api-inventory.md` com 100 entradas em 87 caminhos e 12 operações habilitadas correspondentes a 11 Tools de negócio, sem IDs nem valores de registros |
| npm audit --omit=dev --audit-level=high | 0 vulnerabilidades na árvore de produção |
| Graphify code-only | Passou após os últimos ajustes; 218 nós e 416 arestas, 22 documentos ignorados e sem extração semântica |
| OpenAPI YAML | OpenAPI 3.1.0 com 14 paths, incluindo opções, criação, edição, cópia e exclusão limitadas de projeto; `/tag/project-index` permanece sem Tool de escrita |
| Vercel CLI | 67.0.0 instalada; apenas a versão foi consultada, sem login, vínculo ou deployment |
| MCP smoke contra next start local | Passou: bearer ausente/inválido, Origin recusada, corpo maior que 65.536 bytes, handshake, tools/list (inclui o catálogo de capacidades), tools/call, schema estrito, grupo de catálogo inválido, busca sem query/status e cabeçalhos de segurança do health |
| MCP smoke real autenticado (leituras) | Passou via Streamable HTTP local: buscas, detalhe GET, campos dinâmicos, busca global, catálogo completo e catálogo filtrado |
| `congres_update_project` via MCP | Passou via Streamable HTTP local com bearer efêmero. Um POST autorizado atualizou campos documentados do projeto de teste; GET de detalhe confirmou a descrição e um GET novo do formulário confirmou a situação. A primeira resposta da Tool não conseguiu inferir situação da badge da lista; o código passou a confirmar pelo formulário e uma chamada idempotente posterior retornou `verified: true` |
| `congres_update_project_tags` via MCP | Passou via Streamable HTTP local com bearer efêmero. GET validou os seis grupos e as opções disponíveis; um POST autorizado alterou Tipo, Bairro e Projetista no projeto de teste. A Tool confirmou por GET do formulário/lista e um segundo GET independente retornou `Edificação`, `Village` e `Amurel` |
| CRUD de projeto via MCP | Passou via Streamable HTTP local: criou um projeto temporário com opções resolvidas no formulário, acrescentou automaticamente a linha Status à descrição, atualizou a situação, copiou pelo POST observado sem anexos/tarefas e excluiu os dois registros temporários. Leituras independentes confirmaram os resultados e o detalhe do projeto TESTE original permaneceu idêntico antes/depois. A situação da cópia foi redefinida pelo Congres e retornada pela Tool |
| Login upstream direto em processo novo | Passou com formulário/CSRF, redirects same-origin e TLS verificado; somente nomes de cookies e status HTTP foram observados |
| /api/health | Liveness local; não acessa dados do Congres |

## Arquivos de projeto e limpeza do teste — 2026-12-01

| Verificação | Resultado |
|---|---|
| Contratos do formulário | GET autenticado observou 24 extensões, 100 arquivos, limite por arquivo de 102400 KB, multipart `Attachment[files][]`, endpoint `/attachment/upload` e download em `/attachment/view`. O JavaScript do componente mostrou remoção por POST em `/attachment/delete?id=…`; a operação permanece sem Tool MCP. |
| Teste vivo autorizado | Criou um projeto descartável e enviou um TXT sintético. `congres_get_project_files` listou o anexo; o download retornou os mesmos bytes do upload. Nenhum arquivo de projeto real foi aberto ou baixado. |
| Limpeza | O projeto descartável foi excluído; busca autenticada final retornou zero correspondências exatas. O POST `/attachment/delete` do arquivo sintético respondeu HTTP 200; o GET autenticado posterior da mesma URL retornou 403 (o arquivo não é mais servido). Não se afirma confirmação semântica no corpo da resposta. |
| Ferramentas locais | Três Tools: listar metadados/limites, baixar um ID anexado e upload de um arquivo com confirmação. Limite por arquivo: 2.500.000 bytes; limite JSON-RPC: 4.000.000 bytes para acomodar Base64. |
| Validação do código | 95/95 testes unitários; typecheck, build Next.js, geração do inventário e `git diff --check` passaram. Fixture de transporte aceita upload Base64 de 2.500.000 bytes sob o limite de request e rejeita corpo acima de 4.000.000 bytes. |
| Inventário | 104 operações/90 caminhos; 65 habilitadas e 39 desabilitadas. O inventário registra `POST /attachment/delete` com HTTP 200, schema desconhecido e sem Tool. |
| Deploy Production | `dpl_7jTfSUmXmNudnEaZc6m6FdvajPH3` READY em `https://congres-mcp.vercel.app`; projeto vinculado conferido antes do deploy. O dry run incluiu a rota MCP e o helper do limite e não encontrou `.env` nos arquivos de origem. |
| Endpoints após deploy | `/api/health` HTTP 200; `/.well-known/oauth-protected-resource` HTTP 200 com resource/issuer/scope atuais; `/api/mcp` sem token HTTP 401 com challenge OAuth esperado. |
| Logs após deploy | Consulta de runtime `level:error` para o deployment nos últimos 15 minutos retornou zero registros. |
| Smoke OAuth | `tools/list` autenticado não executado: o ambiente não contém `MCP_OAUTH_TEST_TOKEN`. As Tools foram compiladas e incluídas no deployment, mas a lista remota autenticada não foi conferida nesta sessão. |
| Mapa autenticado de páginas e frontend | 29 de 30 rotas de menu; 46 arquivos JavaScript (3.924.373 bytes), 15 CSS e 849 requests GET na inspeção inicial; 100 entradas/87 caminhos no catálogo. Quatorze páginas GET responderam HTTP 200. Os grupos do projeto vêm em HTML dentro de `x-data`; as atribuições foram escritas apenas no projeto de teste. `/user/list-permission` não confirmou HTTP 200 e não foi repetido |
| Proxy Cloud no processo Node | O primeiro smoke sem proxy não alcançou o Congres. Repetido com `NODE_OPTIONS=--use-env-proxy` no Node 24.22.3, preservando as variáveis de proxy/CA fornecidas; o smoke local e as leituras autenticadas passaram |

Os testes unitários usam HTML sintético e cobrem cookies/CSRF, mapeamento de status, paginação, configuração ausente, login rejeitado, sessão expirada, redirect externo, limite de resposta, leitura de opções embutidas em `x-data` e o fluxo CRUD restrito. As escritas reais foram limitadas a registros temporários e ao projeto de teste autorizado.

O MCP smoke utilizou um bearer sintético efêmero apenas no processo local. Nenhum bearer MCP foi persistido. A Tool de catálogo autentica normalmente e lê somente a página home para extrair caminhos sanitizados; formulários/ações e métodos script-only do catálogo nunca são acionados.

As leituras e o CRUD limitado passaram com `NODE_OPTIONS=--use-env-proxy` no Node 24 disponível; nenhum certificado foi desativado. A aplicação não depende de cookies guardados entre chamadas. Deployment Vercel não foi feito: a aplicação continua preparada para receber as quatro variáveis do `.env.example`, sem publicação.

## Validação da expansão de ferramentas de tarefas — 2026-11-30

| Verificação | Resultado |
|---|---|
| `npm run docs:inventory` | Passou; 100 operações, 87 caminhos, 26 entradas habilitadas e 18 Tools de negócio |
| `npm run typecheck` | Passou |
| `npm run test:unit` | 53 passaram, 0 falharam; inclui criação pessoal/normal e edição de tarefa em fixture sintética, aprovação obrigatória, read-back e restauração do estado em `finally` |
| GET autenticado `/task/task/create` | Passou; opções de situação, prioridade, painéis, destinatários e recorrência foram lidas sem expor valores de registros/IDs |
| GET autenticado `/task/task/update` | Passou por busca limitada e título exato; parser validou o detalhe/formulário e a saída mostrou somente flags de presença e enumerações de status/prioridade |
| GET autenticado `/task/task/create-personal-task` | Passou; formulário contém CSRF e título obrigatório; nenhum valor de registro foi exposto |
| POSTs autenticados de criação/edição de tarefa | Não enviados; não há exclusão de tarefa mapeada para garantir reversão de criação, e não houve aprovação para testar edição real |
| `next build` | Passou; `/api/health` e `/api/mcp` dinâmicos |
| MCP smoke local | Passou; auth, Origin, limite de corpo, handshake, `tools/list` com 20 Tools, schema estrito e rejeição de argumentos sem confirmação. Nenhum POST ao Congres |
| Graphify code-only | Passou incrementalmente; 314 nós e 718 arestas, sem extração documental |
| Graphify code-only | Passou; atualização incremental com 308 nós e 701 arestas, sem extração de documentos ou conteúdo externo |
| GitHub/Vercel | Sem publicação ou deployment |

Nenhuma operação de teste alterou dados reais do Congres nesta expansão.

## Validação da expansão de catálogos de referência — 2026-11-30

| Verificação | Resultado |
|---|---|
| `npm run docs:inventory` | Passou; 100 operações/87 caminhos, 34 operações habilitadas e 20 Tools de negócio |
| `npm run typecheck` | Passou |
| `npm run test:unit` | 55 passaram, 0 falharam; inclui leitura de ambos os catálogos, criação/renomeação/exclusão sintéticas, bloqueio de item em uso e restauração da fixture em `finally` |
| `npm run build` | Passou com Next.js; `/api/health` e `/api/mcp` continuam dinâmicos |
| GET autenticado por `congres_get_reference_catalog` | Passou via MCP local/Streamable HTTP para ambos os catálogos. A resposta expõe só nomes; o smoke confirmou listas não vazias sem registrar itens nos logs |
| POSTs de catálogos de referência | Não enviados ao Congres. Oito operações (dois GET, seis POST) estão habilitadas por duas Tools; alterações foram testadas apenas em fixture isolada e restaurada |
| MCP smoke | Passou com endpoint privado, autenticação negativa/positiva, Origin, limite do corpo, schemas, confirmação obrigatória, 22 Tools totais e leituras autenticadas de projeto/tarefa/tags/referências; nenhum POST de negócio foi chamado |
| OpenAPI YAML | PyYAML carregou o documento OpenAPI 3.1.0; 32 paths registrados, incluindo os oito caminhos de referência; o parser é sintático, não valida contra o backend |
| Graphify nesta execução | Não disponível neste checkout: ausência de skill/CLI/grafo local. As contagens históricas anteriores pertencem a outro checkpoint e o grafo não foi atualizado |
| GitHub/Vercel | Sem publicação ou deployment |

O GET autenticado confirmou 21 tipos e 68 cargos na origem; somente as contagens foram anotadas, sem nomes, IDs ou contagens de uso. As ações de escrita permanecem sem validação live. Nenhuma operação real de teste alterou dados do Congres; nenhum arquivo versionável contém credenciais.

## Continuação da expansão — 2026-11-30

| Verificação | Resultado |
|---|---|
| Alinhamento de credenciais | O cliente reconhece os bindings canônicos e os aliases seguros `CONGRES_USERNAME`/`CONGRES_PASSWORD`; um GET autenticado de catálogo retornou HTTP 200 e 21 itens, sem registrar nomes ou IDs |
| Leitura estrutural de páginas | 18 GETs autenticados em uma sessão retornaram HTTP 200. O processo reteve somente campos de formulário, contagens de elementos e caminhos same-origin; nenhum texto de registros foi salvo |
| Permissões do próprio usuário | `/user/list-permission` havia retornado HTTP 200 pelo link próprio, mas a página não trouxe dados/schema de permissão; não foi criada Tool de autorização inferida |
| Scripts oficiais | Scripts inline e 30 arquivos JavaScript same-origin de nove páginas foram inspecionados em memória; foram confirmados contratos de rotina, etapas de projeto e templates. Nenhum POST de negócio foi chamado |
| Validação após aliases | `npm run docs:inventory`, `npm run typecheck`, `npm run test:unit` (56/56) e `git diff --check` passaram |
| Alterações em dados | Nenhuma. Não houve POST ou GET com semântica de ação; não foi necessária reversão live |

O shell atual injeta `CONGRES_USERNAME` e `CONGRES_PASSWORD`; o cliente usa os nomes canônicos quando definidos e recorre aos aliases quando necessário. Um nome formatado como CPF é normalizado para 11 dígitos; outro nome válido é enviado sem transformação. O teste autenticado usou somente GETs.

## Expansão de visões de trabalho e estruturas — 2026-11-30

| Verificação | Resultado |
|---|---|
| `npm run typecheck` | Passou |
| `npm run test:unit` | 60/60 passaram, incluindo oito visões fixas e remoção de IDs; parser de estruturas rejeita valores de linhas e CSRF |
| `npm run build` | Passou com Next.js 16.4.6 |
| `npm run docs:inventory` | Passou; 100 operações/87 caminhos, 48 entradas habilitadas e 24 Tools de negócio |
| OpenAPI YAML | PyYAML carregou 45 caminhos; oito visões de trabalho e duas estruturas de referência anotadas para MCP |
| MCP smoke autenticado | Passou via Streamable HTTP local: oito páginas de trabalho, duas estruturas de referência, buscas, catálogos e ferramentas MCP. Retorno validado sem guardar títulos/dados nas saídas do smoke |
| Escritas de negócio | Nenhum POST foi enviado. Nenhum dado real do Congres foi alterado; nenhuma reversão live foi necessária |
| Publicação | Sem push ao GitHub e sem deployment Vercel |

## Expansão de estruturas de consulta — 2026-11-30

| Verificação | Resultado |
|---|---|
| `npm run docs:inventory` | Passou; 100 operações/87 caminhos, 53 entradas habilitadas e 25 Tools de negócio |
| `npm run typecheck` | Passou |
| `npm run test:unit` | 61/61 passaram; inclui os seis tipos fixos de estrutura de página e remoção de conteúdo de células/CSRF |
| `npm run build` | Passou com Next.js 16.4.6 |
| OpenAPI YAML | PyYAML carregou OpenAPI 3.1.0 com 50 paths; quatro rotas estruturais novas anotadas com `congres_get_page_structure` |
| Smoke MCP autenticado | Passou via Streamable HTTP local; validou oito visões de trabalho, seis estruturas, nomes de modelos e catálogos. Sem registros impressos ou retidos |
| Escritas de negócio | Nenhuma chamada de mutação foi enviada. Os POSTs de login são somente o fluxo normal de autenticação; nenhum registro foi alterado |
| Servidor local | Processo da porta 3000 encerrado após o smoke |
| GitHub/Vercel | Sem push e sem deployment |

## Atualização limitada do próprio perfil — 2026-11-30

| Verificação | Resultado |
|---|---|
| `npm run docs:inventory` | Passou; 100 operações em 87 caminhos, 54 operações com Tool e 26 Tools de negócio |
| `npm run typecheck` | Passou |
| `npm run test:unit` | 63/63 passaram; inclui duas fixtures sintéticas de perfil, rejeição sem confirmação, omissão de senha/avatar e restauração da fixture |
| `npm run build` | Passou com Next.js 16.4.6 |
| OpenAPI YAML | PyYAML carregou OpenAPI 3.1.0 com 51 paths e a anotação `congres_update_own_profile` em `/user/me` |
| MCP smoke autenticado | Passou via Streamable HTTP local; confirmou 26 Tools de negócio e leu buscas, catálogos, seis estruturas e oito visões de trabalho |
| Escritas de negócio | Nenhum POST de mutação foi enviado ao Congres. Chamadas locais de escrita sem `confirm` foram recusadas pelo MCP; nenhum dado real foi alterado |
| Servidor local | Encerrado após o smoke; a porta 3000 ficou fechada |
| GitHub/Vercel | Sem push e sem deployment |

## Filtros de escopo por página — 2026-11-30

| Verificação | Resultado |
|---|---|
| `npm run docs:inventory` | Passou; 100 operações em 87 caminhos, 61 operações com Tool e 27 Tools de negócio |
| `npm run typecheck` | Passou |
| `npm run test:unit` | Passou com 65 testes; dois novos testes cobrem POST/read-back sintético, rejeição sem confirmação e restauração da fixture |
| OpenAPI YAML | PyYAML carregou OpenAPI 3.1.0 com 51 paths; sete operações POST de filtro associadas a `congres_set_scope_filter` |
| MCP smoke autenticado | Passou via Streamable HTTP local; 27 Tools de negócio registradas. O smoke executou somente leituras GET no Congres |
| POST de filtro de escopo | Não enviado ao Congres; a mudança altera o filtro da página na sessão. Resposta e permissão efetiva permanecem desconhecidas |
| Escritas sem confirmação | Recusadas pelo schema/handler MCP local; não alcançaram o Congres |
| Dados e publicação | Nenhum dado do Congres foi alterado; sem push GitHub e sem deployment Vercel |

## Painel de desempenho do modelo — 2026-12-01

| Verificação | Resultado |
|---|---|
| `npm run typecheck` | Passou |
| `npm run test:unit` | Passou com 66 testes; inclui fixture maior que 1,5 MB, limite de 4 MB e saída sem valores de linha |
| `npm run build` | Passou com Next.js 16.4.6; endpoints MCP/health dinâmicos |
| `npm run docs:inventory` | Passou; 100 operações em 87 caminhos, 62 habilitadas e 27 Tools de negócio |
| OpenAPI YAML | PyYAML carregou OpenAPI 3.1.0 com 52 paths e `/performance/model/dashboard` mapeado para `congres_get_page_structure` |
| MCP smoke autenticado | Passou; 27 Tools de negócio e sete páginas estruturais; executou apenas leituras GET no Congres |
| Graphify | Atualização incremental local passou; 380 nós e 902 arestas; sem extração semântica de documentos |
| Arquivo de ambiente | `.env.vercel` está ignorado pelo Git com permissão 600; a cópia temporária `.env.local` foi removida |
| Escritas/publicação | Nenhum POST de negócio, alteração de dados, push GitHub ou deployment Vercel |

## Verificação adicional de contratos — 2026-12-01

| Verificação | Resultado |
|---|---|
| GET do projeto TESTE | A busca pelo título exato encontrou um único registro. A página de detalhe não contém formulários nem controles de etapas/itens; o formulário de edição mostra somente os campos de projeto já cobertos. Nenhuma alteração foi enviada |
| Operações de etapas/itens | Os caminhos `create-step`, `update-step`, `delete-step`, `re-order` e `delete-item` permanecem somente como referências POST do frontend; o detalhe não fornece contexto ou contrato de leitura para habilitá-los com segurança |
| GET `/user/managers` | HTTP 200, JSON contendo HTML de opções. O formato e o significado dos valores não foram validados; permanece sem Tool |
| GET `/user/list-permission` | Sem `id`, responde HTTP 400. O índice de usuários mostra que a rota recebe `id`; o schema de permissões continua desconhecido e nenhum outro usuário foi consultado |
| GET `/mail-template/create` | HTTP 403 na verificação anterior, sem formulário; a criação de modelos continua bloqueada por acesso |
| Cobertura do MCP | Continua em 62/100 operações e 27 Tools de negócio; 38 operações sem Tool |
| Segurança e dados | Somente GETs de leitura. Nenhum POST de negócio, alteração real, push ou deployment |
| Ambiente Vercel | `.env.vercel` contém as credenciais existentes do ambiente e uma chave MCP aleatória; está ignorado pelo Git e com modo `600`. Nenhum valor foi impresso ou commitado |

## Preparação da Vercel — 2026-12-01

| Verificação | Resultado |
|---|---|
| Build local | `npm run build` passou com Next.js 16.4.6; rotas `/api/health` e `/api/mcp` dinâmicas |
| Escopo Vercel | Conta autenticada no plano Hobby; criado projeto `congres-mcp` como Next.js, sem domínio ou integração Git |
| Variáveis Preview | `USUARIO_CONGRES`, `PASSWORD_CONGRES` e `MCP_ACCESS_TOKEN` estão armazenadas como secrets; valores não foram lidos de volta nem registrados |
| Arquivos do deployment | `.vercelignore` exclui `.env*`, harness, documentação e testes. `vercel deploy --dry` detectou Next.js e 17 arquivos, sem `.env.vercel` ou Skills |
| Tentativa Preview | A Vercel recusou porque o primeiro deployment do projeto precisa ser Production; nenhum deployment foi criado |
| Production | Após autorização explícita, os mesmos três secrets foram configurados e o primeiro deployment ficou `READY` |
| URL | `https://congres-mcp.vercel.app`; deployment URL `https://congres-rfj4k7xon-a1b3rt0m3rcad0s-projects.vercel.app` |
| Health e autenticação | Health HTTP 200 com `no-store`; MCP sem bearer HTTP 401; inicialização MCP e `tools/list` HTTP 200, protocolo `2025-06-18`, 29 Tools |
| GET autenticado | `congres_accessible_capabilities` passou via MCP; 30 rotas visíveis, 100 operações, seis grupos. Nenhuma Tool de escrita foi chamada |

## Migração OAuth Auth0 — validação local

| Verificação | Resultado |
|---|---|
| TypeScript | `npm run typecheck` passou |
| Build | `npm run build` passou com Next.js 16.4.6; rota dinâmica `/.well-known/oauth-protected-resource` foi incluída |
| Dependência e grafo | `jose` 6.2.19 instalado; `npm audit --omit=dev` encontrou 0 vulnerabilidades; Graphify atualizado para 391 nós e 928 arestas |
| Protected Resource Metadata | GET local com issuer/client ID sintéticos retornou 200, resource MCP e scope `mcp:access` |
| Descoberta Auth0 | O metadata público do tenant confirmou issuer, JWKS, PKCE `S256` e método de cliente `none`; `registration_endpoint` não está publicado |
| Challenge sem token | POST local sem token retornou 401 e `WWW-Authenticate` com URL RFC 9728 e scope |
| Token malformado | POST local retornou 401, sem expor detalhes |
| Unit tests | `npm run test:unit` passou: 65/65 |
| TypeScript | `npm run typecheck` passou |
| Login OAuth e token válido | Ainda não verificados; dependem de atualizar o Client ID no ChatGPT e concluir o login Auth0. O usuário confirmou o perfil `resource` ativo no tenant |
| Produção | Deployment OAuth atualizado após correção do Client ID; token estático removido de Production |

## OAuth Auth0 — produção — 2026-12-01

| Verificação | Resultado |
|---|---|
| URL MCP | `https://congres-mcp.vercel.app/api/mcp` |
| Deployment final | `dpl_7T6Cg9FTQNjJfigyDdAcznVupbSk`, estado `READY`; alias Production atualizado |
| Protected Resource Metadata | GET `/.well-known/oauth-protected-resource` retornou HTTP 200, recurso MCP, issuer Auth0 e scope `mcp:access` |
| Acesso sem token | GET `/api/mcp` retornou HTTP 401 com `WWW-Authenticate` referenciando os metadados e `scope="mcp:access"` |
| Configuração Vercel | `MCP_OAUTH_ISSUER`, `MCP_OAUTH_CLIENT_ID` e `MCP_RESOURCE_URI` presentes em Production; credenciais upstream preservadas; `MCP_ACCESS_TOKEN` removido de Production |
| Login/token real | Pendente: o usuário precisa criar/conectar o servidor em ChatGPT e concluir o consentimento Auth0. Nenhum token, credencial Auth0 ou dado do Congres foi solicitado nesta validação |
| Auth0 authorize | Com o Client ID copiado do painel, uma requisição sem credenciais recebeu a página de login HTTP 200, em vez do evento `Unknown client`; nenhum login ou consentimento foi concluído |
| GitHub | Sem push; a instrução vigente é manter esta atualização sem publicação no GitHub |

## Renomeação de projeto por ID — 2026-12-01

| Verificação | Resultado |
|---|---|
| Tool `congres_update_project` | Agora aceita `projectId` numérico, `newName` e mantém `projectName` como identificação por título único; retorna o ID do registro |
| Duplicidade de título | Fixture sintética renomeou um registro para título já existente e confirmou somente pelo ID. Repetir a chamada foi idempotente; nenhum POST foi enviado ao Congres |
| Segurança de entrada | ID inválido, título/ID divergente e título novo com markup/controles são rejeitados antes do POST |
| Testes locais | `npm run test:unit` passou (68/68), `npm run typecheck` e `npm run build` passaram |
| Graphify | Atualização incremental code-only: 393 nós, 922 arestas |
| Production | Final deployment `dpl_5TS9j9wGaweYthXBCWrvhexMLZYH` terminou `READY`; `/api/health` e Protected Resource Metadata retornaram 200, e MCP sem token retornou 401 com challenge OAuth |
| Limite de validação | Não foi chamada `tools/list` com token OAuth nesta etapa; o usuário deve atualizar/reconectar o app ChatGPT para carregar o schema novo. Nenhuma alteração de projeto real foi feita |

## Setor responsável em projetos — 2026-12-01

| Verificação | Resultado |
|---|---|
| Busca MCP | `congres_search_projects` aceita `sector`, sozinho ou combinado com texto/status/tag, resolve o ID atual no formulário autenticado e retorna o rótulo; IDs de escopo não aparecem na saída |
| Resultados e detalhes | O setor vem do link da linha; `congres_get_project_details` obtém o rótulo do breadcrumb. `congres_get_work_view` inclui setor nos itens de projeto, sem acrescentar esse campo às tarefas |
| Contratos | Fixtures cobrem GAB, Banco de Projetos, combinação de filtros, rótulo inexistente e rótulo ambíguo; nenhuma busca filtrada é enviada quando a resolução falha |
| GET autenticado ao vivo | Os dois exemplos do usuário foram encontrados e o setor foi confirmado na lista e no detalhe: Rua João da Matta Souza - TESTE → GAB; Rua Adelino Agustinho da Silveira → Banco de Projetos. Foram feitas somente leituras GET; nenhum dado foi alterado |
| Validação local | 71 testes unitários passaram; typecheck, `next build`, `node --check scripts/smoke.mjs`, `git diff --check` e parse/checagem do OpenAPI passaram |
| Graphify | Atualização incremental code-only: 399 nós, 957 arestas |
| MCP remoto | `tools/list` autenticado não foi executado nesta instância por ausência de token OAuth de teste. O schema atualizado está publicado; o cliente ChatGPT pode precisar reconectar para atualizar a lista de Tools |
| Production | Deployment `dpl_EcezWURXoBZUX8FQiqWgkRdDx5F7` terminou `READY`; alias `https://congres-mcp.vercel.app` |
| Rotas publicadas | `/api/health` HTTP 200; `/.well-known/oauth-protected-resource` HTTP 200; `/api/mcp` sem token HTTP 401 com challenge OAuth `mcp:access` |
| Proteção de deployment | `vercel curl` criou três segredos persistentes de Protection Bypass durante três verificações paralelas; todos tinham timestamps da execução atual. Dois foram revogados pela API. A revogação do terceiro foi recusada com HTTP 400: Vercel exige que um bypass seja o valor da variável `VERCEL_AUTOMATION_BYPASS_SECRET` nos deployments. A variável não foi adicionada e o valor do segredo não foi exibido nem copiado. Uma chave de bypass permanece em Project Settings → Deployment Protection para revisão |

## Descrições formatadas de projetos — 2026-12-01

| Verificação | Resultado |
|---|---|
| GET autenticado do frontend | Criação e edição retornaram `Project[body]` em textarea e POST URL-encoded. Uma descrição existente usava parágrafos, `strong`, `br`, `span`, `ol/li`, `hr`, `em` e CSS inline `color`/`background-color`; não foi necessário um editor JavaScript |
| Tool de criação | `congres_create_project` aceita exatamente um de `description` (texto simples) e `descriptionHtml`; linha de situação é inserida ou validada. O HTML read-back do formulário é comparado depois do POST |
| Tool de edição | `congres_update_project.descriptionHtml` substitui a descrição inteira; mudanças somente de cor/espaçamento também são detectadas. O conteúdo salvo é comparado por GET do formulário do mesmo ID, junto da leitura do detalhe |
| Segurança | Allowlist de tags/atributos e valores CSS; remove scripts, elementos ativos, eventos, URLs e estilos fora da lista. A Tool de detalhes retorna apenas HTML sanitizado |
| Testes | 78/78 unitários passaram; typecheck, `next build`, `node --check scripts/smoke.mjs`, parse do OpenAPI e `git diff --check` passaram |
| Graphify | Atualização incremental code-only: 412 nós, 992 arestas |
| MCP remoto | Production `dpl_C1dFUVKzAYzVsz5GcDojftscqpXP` está READY; `/api/health` e `/.well-known/oauth-protected-resource` retornaram HTTP 200; `/api/mcp` sem token retornou HTTP 401 com challenge OAuth `mcp:access`. `tools/list` autenticado não foi executado por falta de token OAuth de teste (`MCP_OAUTH_TEST_TOKEN`) |
| Escritas no Congres | Nenhum POST real foi enviado; criação e atualização foram validadas com fixtures sintéticas e leitura autenticada GET |

## Diretório de usuários, perfis e permissões — 2026-12-03

| Verificação | Resultado |
|---|---|
| Inventário | 112 operações em 93 caminhos; 95 são executáveis, uma tem alternativa limitada e 16 são catalog-only; todas têm associação no MCP. |
| Diretório | `congres_search_users` lista ou pesquisa até dez usuários por chamada e paginação; filtros opcionais: nome, email, CPF, setor e status. Não há exportação em massa; a busca paginada é uma alternativa limitada. |
| Perfil | `congres_get_user_details` retorna CPF, email, setor, status, telefone/celular, cargo/complemento, cidade, aniversário, contatos do assessor e observações para um usuário identificado. Senhas, avatar, tokens e CSRF ficam omitidos. |
| Permissões | `congres_get_user_permissions` lê lista e preflights GET; `congres_update_user_permission` faz POST único com `confirm: true` e read-back. O POST e a permissão efetiva não foram validados ao vivo. |
| Operações de perfil | `congres_get_user_create_fields` lê setores/cargos do formulário e busca cidades por `cityQuery`; `congres_create_user` e `congres_update_user` resolvem a cidade por rótulo exato. Fixtures sintéticas verificam o ID enviado e read-back. Nenhum POST real foi enviado. |
| Gerentes | `congres_get_user_manager_options` retorna contagem de candidatos e módulos sem expor nomes; a atribuição tem ação tipada em `congres_manage_user_admin_action`, mas não há read-back conhecido e nenhum POST foi enviado ao vivo. |
| Outras ações mapeadas | Exportação em massa tem alternativa de busca paginada. Exclusão de conta, remoção de permissão e envio de email estão associados a `congres_manage_user_admin_action`, com confirmação; nenhuma ação foi chamada ao vivo. |
| Validação local | 98/98 testes unitários, typecheck, `next build`, parse OpenAPI 3.1 (59 caminhos), `node --check scripts/smoke.mjs` e `git diff --check` passaram. |
| Graphify | Atualização code-only após as mudanças: 511 nós e 1317 arestas; sem extração semântica de documentos. |
| Congres | Só leituras GET autenticadas; nenhuma conta foi criada, editada ou removida. |
| Production | `dpl_dXZKnUWJSjU8uAtWTbFw6Qt5uVPJ` READY em `https://congres-mcp.vercel.app`. Health e metadados OAuth retornaram HTTP 200; MCP sem token retornou HTTP 401 com challenge `mcp:access`. `tools/list` autenticado não foi consultado porque não há token OAuth de teste. |
| Runtime | Consulta de erros de Production nos últimos 30 minutos retornou zero registros. |
| Secrets | Dry run do projeto `congres-mcp` confirmou 19 arquivos, sem `.env.vercel`; nenhuma credencial foi copiada para documentação ou código versionável. |

## Histórico de primeiro e último acesso — 2026-12-03

| Verificação | Resultado |
|---|---|
| Painel administrativo | GET autenticado em `/user/index` confirmou a linha secundária `Nunca acessou` ou `dd/mm/aaaa HH:mm:ss` sob a situação cadastral. |
| Parser | Duas páginas foram lidas; rótulos de primeiro acesso e timestamps válidos foram reconhecidos. Nenhum nome, CPF ou email foi salvo em arquivo. |
| Escritas | Nenhum usuário criado, editado ou removido; a Tool existente `congres_create_user` segue disponível. |

### Pesquisa remota de cidades no cadastro — 2026-12-03

| Verificação | Resultado |
|---|---|
| Endpoint observado | GET autenticado `/city/find?q=Imbituba` retornou HTTP 200; Select2 exige pelo menos três caracteres e os resultados seguem `results[{text,id}]`. |
| Tool de opções | `congres_get_user_create_fields` agora recebe `cityQuery`; sem consulta retorna setores/cargos e `cities: []`; com consulta retorna somente rótulos, sem IDs. |
| Cadastro/edição | `congres_create_user` e `congres_update_user` resolvem uma cidade pelo rótulo exato antes de um único POST e fazem read-back por pesquisa e perfil. |
| Teste sintético | Fixture confirmou opções dinâmicas, ID correto no multipart POST, criação simulada e leitura independente. Nenhum POST real foi enviado. |

## Ocorrências e exclusão de anexos — 2026-12-03

| Verificação | Resultado |
|---|---|
| GET da ocorrência | `/note/add?module=project&target=…&type=ocurrence` retornou HTTP 200 com formulário POST, `_csrf` e `ProjectNote[body]`. A página de detalhe consultada não apresentou uma lista visível de ocorrências. |
| GET do widget de anexos | A configuração autenticada do widget apresentou um link de remoção `/attachment/delete?id=…` para cada ID da lista e confirmou same-origin. A Tool usa `key=fileId` e planeja validar pelo desaparecimento do mesmo arquivo na leitura da lista. |
| Tools adicionadas | `congres_add_project_occurrence` e `congres_delete_project_file`; ambas exigem `confirm: true` e aprovação explícita por alvo/campos. Nenhum POST foi feito nesta etapa. Os efeitos e os read-backs das novas rotinas continuam sem validação de escrita real. |
| Validação local | `npm run typecheck`, `npm run build`, `npm run docs:inventory`, parse OpenAPI 3.1 com 61 paths, `git diff --check` e Graphify code-only passaram. A suíte de testes não foi executada. |
| Limitações | Operações de etapas/ordenação/remoção de item seguem catalog-only e associadas a `congres_accessible_capabilities`: não foi encontrada leitura GET que forneça IDs e o formato do campo `order` permanece desconhecido. A CLI Vercel não está instalada nesta instância; nada foi publicado. |

## Associação de todas as operações identificadas — 2026-12-03

| Verificação | Resultado |
|---|---|
| Cobertura do catálogo | 112 operações em 93 caminhos; 95 executáveis vinculados a 48 Tools de negócio, uma alternativa limitada para exportação de usuários e 16 associações catalog-only com motivo explícito. Nenhuma operação ficou sem associação. |
| Integridade das associações | `npm run docs:inventory` passou; o gerador agora rejeita associações vazias, nomes que não estejam registrados em `route.ts`, cobertura incompatível com `mcpEnabled` e associações `catalog_only` que não apontem para `congres_accessible_capabilities`. |
| TypeScript | `npm run typecheck` passou. |
| Higiene do diff | `git diff --check` passou. |
| Graphify | Atualização code-only refez incrementalmente o grafo; 569 nós e 1.510 arestas. Documentos não foram processados. |
| Congres e Vercel | Nenhuma chamada de escrita foi enviada ao Congres e nenhum deployment foi feito. |
| Testes de aplicação | Não executados nesta atualização. |

As 16 operações catalog-only não são executáveis por falta de contrato, contexto ou leitura de retorno suficiente, rota com HTTP 403 ou dependência do navegador. A lista e o motivo por operação estão em [api-inventory.md](api-inventory.md). A associação à Tool de capacidades informa a limitação; não executa a rota.

## Transferência de anexos grandes — 2026-12-04

| Verificação | Resultado |
|---|---|
| Limite do Congres | `congres_get_project_files` retorna o máximo dinâmico do formulário em KB e bytes; o valor visto na UI é 102400 KB. |
| Base64 inline | Continua limitado a 2.500.000 bytes para caber na chamada MCP JSON de até 4.000.000 bytes. Esse limite não se aplica ao arquivo buscado pelo servidor via URL. |
| Origem URL | Implementada para URL HTTPS temporária pública, sem variável de configuração. Resolve DNS A, rejeita resultados IPv4 privados/especiais e fixa a conexão no primeiro IPv4 público validado; redirects são recusados e nenhum cookie/segredo é encaminhado. Teste unitário usa transporte sintético para verificar o fluxo sem tocar em Production. |
| Stream sintético de 100 MB | O downloader novo processou 100.000.000 bytes em streaming para arquivo temporário e confirmou tamanho e SHA-256, com transporte sintético; não fez POST ao Congres. |
| Exercício com origem externa | Não concluído neste runtime Cloud: a resolução DNS direta de `proof.ovh.net` falhou neste container (o `curl` usa proxy). Não foi feito deployment ou upload live desta revisão; a transferência HTTPS precisa ser confirmada num runtime Vercel após publicação. |
| Transmissão | A função busca o arquivo com teto do formulário atual, escreve em arquivo temporário e envia multipart ao endpoint observado. Confirma tamanho e SHA-256 pelo read-back e remove o temporário ao terminar. O POST de upload nunca é repetido automaticamente. |
| Runtime | `maxDuration` da rota MCP está em 300 segundos; duração máxima documentada da função Vercel Hobby com Fluid Compute. Requests individuais de transferência têm timeout de 180 segundos. |
| Compatibilidade de anexos | Caminhos locais e referências internas do ChatGPT não são acessíveis pela função remota; arquivos grandes ainda precisam de URL HTTPS pública acessível sem autenticação. Download MCP continua com limite independente de 2.500.000 bytes. |
| Operação externa | Em 2026-12-04, um TXT sintético de 63 bytes foi enviado ao projeto ID 591. O POST retornou HTTP 200 `application/json` com `initialPreview`, `initialPreviewConfig`, `initialPreviewAsData` e `append`; as URLs de preview/download apontam para `/attachment/view` no host do Congres. O campo `size` da resposta marcou 0, enquanto o read-back confirmou 63 bytes. O anexo foi excluído e um GET independente confirmou sua ausência. Nenhum arquivo real foi usado; `sourceUrl` ainda não foi validado com um provedor real. |
| Upload sintético e diagnóstico de 100 MB | Os testes autenticados de 63 bytes e 10.000.000 bytes passaram por upload, read-back com SHA-256 e exclusão. Em Vercel Preview, um PDF sintético válido de 100.000.000 bytes foi enviado pelo mesmo fluxo multipart ao host real `imbituba.congres.com.br`; `/attachment/upload` respondeu HTTP 200, a leitura posterior confirmou tamanho e SHA-256, a exclusão passou e um GET independente confirmou que só o arquivo preexistente ID 81 permaneceu. Um PDF válido de 104.857.600 bytes (limite indicado pelo formulário: 102.400 KiB) recebeu HTTP 500 do Congres e não criou anexo. O limite decimal de 100.000.000 bytes está validado; o máximo binário de 100 MiB não está aceito pelo endpoint observado. |
| Fluxo do formulário | O widget envia multipart direto com `Attachment[target_id]`, `Attachment[module]=project` e `Attachment[tmp]=false`. A leitura autenticada encontra o anexo após o POST de upload, antes de qualquer POST da atualização do projeto; o segundo POST de “Salvar” não foi repetido pelo MCP. |
| Build e runtime | `npm run typecheck`, `npm run build` e `git diff --check` passaram durante os diagnósticos. O teste unitário focado no upload multipart já havia passado; a suíte completa não foi executada nesta investigação. |
| Isolamento e limpeza | As rotas temporárias tinham tokens aleatórios de uso único, alvo fixo no projeto 591 e somente permitiam ler estado ou executar os testes. Foram removidas do código e os sete deployments Preview temporários foram excluídos. Nenhuma variável Vercel ou deployment Production foi alterado. |
## Primeira tentativa pública / Congres V2 — 2026-12-07 (histórico)

A primeira passagem só examinou a tela pública e assets estáticos; o POST de login voltou à tela de login, sem sessão. Esse foi um resultado parcial e foi posteriormente substituído pela descoberta autenticada registrada abaixo. Veja `docs/congres-v2-discovery.md` para a evidência mais recente.

## Cliente de leitura / Congres V2 — 2026-12-07

Uma autenticação V2 com os bindings seguros do ambiente redirecionou para `/dashboard`. GETs autenticados confirmaram paginação com total em `/project/projects`, `/task/tasks` e `/admin/users`, além de detalhes por UUID e schemas dos formulários de criação de projeto, tarefa e usuário. O inventário frontend contém 719 rotas; isso não prova permissão ou contrato. Diversos módulos responderam 403 e não foram contornados. As Tools V1 permanecem legadas.

Implementado `src/congres-v2.ts` e registradas 12 Tools MCP V2 de leitura. Oito testes sintéticos cobrem autenticação/sessão mockada, paginação, filtros, dados formatados, omissão de tokens, privacidade condicionada a permissões, recusa de 403, diretórios administrativos e sanitização do dashboard. Smokes de baixo volume exercitaram as 12 operações com leituras autenticadas: projetos 474 itens, tarefas 11.083 e usuários 35; setor filtrado de projetos retornou 106. Os diretórios V2 mostraram 22 setores e 68 cargos e obedeceram `perPage=1`; o painel retornou somente contagens. Esses totais são dinâmicos. Os smokes descartaram os registros e só imprimiram contagens/estrutura, sem títulos, descrições, emails ou identificadores pessoais.

Validação local: `npm run test:unit` passou (109/109), `npm run typecheck` passou, `npm run build` passou, `node --check scripts/smoke.mjs` passou e `git diff --check` passou após atualizar o smoke para 62 Tools totais (60 de negócio e duas auxiliares). Graphify incremental code-only atualizou `graphify-out/graph.json` para 694 nós e 1.811 arestas; a consulta estrutural confirmou a ligação entre cliente, Tools, rota e testes. A CLI foi executada do pacote oficial temporário porque não estava instalada no runtime; nenhuma dependência foi adicionada ao projeto. Nenhuma escrita V2 ou deployment foi feito. Os módulos com GET 403 ou redirect ainda não têm Tools V2; a compatibilidade V1 permanece legada.

## Auditoria de funcionamento de todas as Tools — 2026-12-07

| Verificação | Resultado |
|---|---|
| Catálogo MCP local | 62 Tools listadas: 60 de negócio (48 legadas V1 + 12 de leitura V2) e duas auxiliares. O smoke local verifica schemas, descrições, anotações e confirmação explícita para os 25 contratos de escrita. |
| MCP sem acesso ao upstream | Smoke local passou contra o servidor Streamable HTTP: autenticação, limites, `tools/list` e chamadas de validação. Isso valida transporte e schemas locais, não todas as operações do Congres. |
| Suíte local | `npm run test:unit` passou (109/109), `npm run typecheck` passou e `npm run build` passou. `node --check scripts/smoke.mjs` e `git diff --check` passaram após atualizar o smoke. |
| Rotas V1 | GETs sem autenticação a `/auth/login`, `/task/task/index`, `/project/project/index` e `/user/index` retornaram HTTP 404. As 48 Tools V1 dependem dessa superfície e não podem ser declaradas funcionais no Congres V2. |
| Acesso público V2 | `/login` respondeu HTTP 200; `/project/projects`, `/task/tasks` e `/admin/users` redirecionaram para `/login` sem sessão. |
| Leitura autenticada V2 nesta auditoria | Uma chamada MCP a `congres_search_tasks` na superfície V1 e uma tentativa autenticada de leitura V2 retornaram o erro de rede sanitizado do cliente, sem status upstream nem fase suficiente para diagnóstico. Não repeti autenticação ou chamadas após a falha. As 12 leituras V2 têm validação live anterior registrada em outro runtime; esta execução não reproduziu aquela sessão. |
| Escritas e dados | Nenhum POST de negócio foi enviado nesta auditoria; nenhum registro Congres foi alterado. Os 25 schemas de escrita foram validados localmente, não contra contratos de escrita V2. |
| Merge | O checkout está no branch `master`, alinhado ao `origin/master` no início desta auditoria, com alterações locais não commitadas. Não há branch de feature para mesclar. Como a compatibilidade V2 completa não foi validada, não houve commit, push, merge ou deployment. |

Conclusão: servidor MCP e contratos locais passam pelos testes disponíveis, mas **não há evidência de que todas as Tools funcionem no Congres V2**. As 48 Tools V1 estão incompatíveis com as rotas públicas observadas; módulos V2 com 403, redirecionamentos ou contratos de escrita ainda não têm operações live validadas. Nenhuma alteração foi enviada a registros reais.

## Multiusuário — etapa 2, login Google — 2026-12-18

| Verificação | Resultado |
|---|---|
| SDK | `@auth0/nextjs-auth0` 4.35.x, SDK oficial compatível com o Next.js 16 desta aplicação; configuração em `proxy.ts` e `Auth0Client` server-side |
| Login | Link server-rendered inicia a conexão `google-oauth2` fixa no mesmo tenant da API MCP; a sessão Auth0 usa a mesma identidade `sub` |
| OAuth web | Fixture do documento OIDC confirma redirect canonical, callback fixo, code flow, PKCE S256, state, nonce e cookie de transação cifrado |
| CSRF/state | Callback processa state ausente e state não emitido como falha antes de trocar o código; teste de login sem cookies de transação não permite continuar |
| Cookies | Configuração local confirma `HttpOnly`, `SameSite=Lax` e `Secure` na origem HTTPS; somente localhost usa HTTP sem `Secure` |
| Identidade e banco | Teste com SQLite em memória comprova upsert pela propriedade `user.sub` da sessão e ignora ID alternativo enviado no objeto; os testes da etapa 1 validam unicidade e isolamento por sujeito |
| Páginas privadas | Build reconhece `/account` e `/account/congres`; smoke local com client Auth0 sintético recebeu redirect para `/` sem sessão. Sem Auth0 configurado, a rota privada retorna 503 |
| Suíte local | `npm run typecheck`, `npm run test:unit` (188/188), `npm run build` e `git diff --check` passaram |
| Serviços reais | Não verificados: este executor não tem `AUTH0_*`, `APP_BASE_URL`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` nem chave de cifra. Não houve login Google nem conexão ao Turso |
| Escritas externas | Nenhuma requisição Auth0 de login real, escrita na base Turso, chamada de negócio Congres, deployment ou alteração de dado real |

O código não pode entrar em uso autenticado real até configurar o Regular Web Application/Auth0 Google, callbacks exatos e secrets Turso descritos em [auth-google.md](auth-google.md). O MCP e o cliente SPA do ChatGPT não foram alterados nesta etapa.

## Multiusuário — etapa 3, vínculo validado do Congres — 2026-12-18

| Verificação | Resultado |
|---|---|
| Sessão/identidade | Ações server-side derivam o proprietário da sessão Auth0 validada; nenhum ID de usuário é aceito pelo formulário. |
| Validação de credenciais | Fixture confirma que o cliente V2 recebe somente credenciais explícitas do formulário, autentica e acessa `/dashboard`; override explícito não recai nas credenciais globais. |
| Persistência | Credenciais são cifradas AES-256-GCM e persistidas depois do sucesso semântico. Testes confirmam que senha em texto não aparece no banco. |
| Substituição e remoção | Credenciais inválidas/serviço indisponível preservam o vínculo existente; desvinculação remove apenas a conta do `sub` corrente. Sessões não são mantidas em cache compartilhado. |
| CSRF/origem | Testes aceitam somente `Origin` e `Host` correspondentes à origem canônica; valores ausentes, malformados e de outra origem são negados. Server Actions do Next.js também mantêm a checagem de origem nativa. |
| Limite de validação | Testes confirmam cinco tentativas por sujeito em 15 minutos, isolamento entre sujeitos e rejeição antes de uma sexta chamada ao Congres. A operação de contador é atômica no SQLite/libSQL. |
| UI e rotas | Build inclui `/account/congres`. Smoke local de `next start`: `/` HTTP 200; páginas privadas `/account` e `/account/congres` HTTP 307 para `/` sem sessão. Nenhuma senha ou login Congres aparece no HTML de status. |
| Testes locais | `npm run typecheck`, `npm run test:unit` (200/200), `npm run build`, `git diff --check` e extração Graphify code-only (1.276 nós, 3.185 arestas) passaram. |
| Serviços externos | Não verificados: Auth0/Google, conta Congres e Turso reais, por ausência dos secrets neste executor. Os testes V2 são fixtures; migração/persistência foi executada em SQLite em memória. |
| Escritas/deployment | Nenhuma chamada de escrita de negócio, login externo, gravação Turso, publicação ou deployment foi feita. |

Essa validação não comprova configuração real de Auth0/Turso nem conclui o roteamento do MCP para a conta vinculada; ambos pertencem às próximas etapas do plano multiusuário.

## Multiusuário — etapa 4, roteamento MCP por conta vinculada — 2026-12-18

| Verificação | Resultado |
|---|---|
| Identidade OAuth | `authenticateMcpRequest` valida assinatura, issuer, audience, expiração, cliente e scope antes de disponibilizar `sub`; testes cobrem cliente, scope e sujeito ausentes ou inválidos. |
| Resolução de conta | A chamada MCP procura a conta cifrada pelo `sub` verificado e exige também o registro correspondente em `app_users`. Nenhum ID enviado por Tool ou header seleciona a conta. Fixtures SQLite cobrem vínculo, ausência de vínculo e erro de decifragem. |
| Falha fechada | Sem vínculo o endpoint responde 403 antes de chamar `mcp-handler`; indisponibilidade de Turso/cifra retorna erro 503 sanitizado. `CongresV2Client` em contexto MCP ignora credenciais de construtor e variáveis globais do servidor. |
| Isolamento concorrente | Testes com `AsyncLocalStorage` e o `mcp-handler` real executam chamadas paralelas para duas identidades. Cada chamada usa sua própria credencial, cookie jar e sessão; nenhuma identidade ou sessão fica em mapa global. |
| Compatibilidade MCP | Os nomes, schemas, confirmações e verificações de permissão das 72 Tools de negócio permanecem inalterados. `integration_status` reflete apenas se a chamada autenticada resolveu um vínculo, sem afirmar saúde upstream. |
| Testes locais | `npm run test:unit`: 207/207; `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram. Build inclui `/api/mcp`, `/account` e `/account/congres`. |
| Graphify | Consulta ao grafo antes das alterações identificou rota MCP, verificação OAuth e cliente V2. CLI Graphify não está instalado nesta instância para atualização incremental. |
| Serviços reais | Não verificados: Auth0/Google, Turso, conta Congres e MCP por HTTP autenticado, pois as variáveis necessárias e `MCP_OAUTH_TEST_TOKEN` não estão disponíveis neste executor. Os testes de roteamento usam SQLite em memória e fixtures V2. |
| Escritas/deployment | Nenhuma chamada ao Congres, escrita em Turso, alteração de dados ou deployment foi feita. |

O fluxo multiusuário ainda precisa de credenciais de ambiente e validação Preview da etapa 5. Os testes locais confirmam que a identidade validada seleciona somente o vínculo correspondente e que requisições sem vínculo não iniciam uma sessão upstream.

## Multiusuário — etapa 5, E2E sintético e prontidão de cutover — 2026-12-18

| Verificação | Resultado |
|---|---|
| E2E local | `npm run test:e2e:multi-user` passou: 1/1. O fluxo cobre sessão Auth0 sintética, upsert de dois sujeitos, login V2 fixture, persistência cifrada, autenticação OAuth com claims verificados, lookup por sujeito e leituras MCP paralelas com os projetos corretos. |
| Usuário sem vínculo | Um terceiro sujeito teve credenciais inválidas recusadas e não persistidas; chamada MCP seguinte retornou 403 sem nova requisição upstream. |
| Isolamento/segredos | As chamadas paralelas usaram cookie jars e credenciais distintos; a conta global legada não foi usada. Nenhuma senha, cookie ou ciphertext apareceu na saída MCP. |
| Migrações | Testes cobrem schema limpo, repetição idempotente e upgrade da versão 1 com perfil e ciphertext existentes preservados. `tests/database.test.ts`: 11/11 passou. |
| Suíte e build | `npm run test:unit`: 210/210; `npm run test:e2e:multi-user`: 1/1; `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram. O build inclui `/api/mcp`, `/account` e `/account/congres`. |
| Smoke HTTP local sem secrets | `GET /api/health` respondeu 200; `/api/mcp` sem OAuth configurado e `/account` sem Auth0 responderam 503. O servidor local foi encerrado após o smoke. |
| Segurança do repositório | `.env.local`, `.env` e `.env.vercel` não estão rastreados. `.env.example` contém somente nomes/valores vazios e identifica credenciais Congres globais como legadas. |
| Integrações externas | Bloqueadas para validação nesta instância: login Google/Auth0 real, conexão Turso, conta Congres e token MCP de usuário vinculado não estão disponíveis. O Preview autenticado não foi testado; os testes de integração usam fixtures e SQLite em memória. |
| Escritas e deployment | Nenhuma escrita remota em Turso/Congres/Auth0, alteração de dados ou deployment Production foi realizada. O documento de setup/cutover/rollback está em [multi-user-rollout.md](multi-user-rollout.md). |

O PR #14 foi mergeado após os checks do Vercel Preview passarem; esse check valida o build, não a sessão Auth0 nem o MCP autenticado. A issue #3 permanece aberta para a aceitação live, que depende de configurar os secrets/URLs, habilitar Google no Auth0 e vincular duas contas Congres autorizadas.
