# Congres V2 — descoberta e compatibilidade

Última inspeção/contrato local: 2026-12-18. A origem autorizada é `https://imbituba.congres.com.br`. A própria interface não exibe um identificador formal de versão; “V2” identifica aqui a interface Vue/Inertia observada pelo usuário e autenticada com os bindings seguros deste ambiente.

## Resultado

A sessão autorizada permitiu observar listagens, páginas de detalhe e schemas de formulário V2 por GET. O frontend publica um registro de 719 rotas nomeadas, mas a presença de uma rota nesse registro não prova que a conta tenha permissão, que o payload seja conhecido ou que a operação esteja pronta para uso pelo MCP.

O runtime despacha 72 Tools de negócio pelo cliente V2; as atribuições em lote de gerentes e os sete filtros de página V1 não têm equivalência completa. No inventário legado de 112 operações, 70 têm associação executável direta/equivalente, 22 alternativa limitada e 20 permanecem catalog-only. Esta revisão adiciona leitura de etapas de projeto, criação/renomeação/reordenação de etapas com permissão e read-back, atualização limitada de setor com `can_update` e leitura protegida das opções de email de tarefa. Quatro das 24 lacunas investigadas agora têm cobertura direta; envio de email e as outras 19 operações continuam catalog-only. Escritas foram validadas em fixtures, não por mutação real.

## Estado atual da migração e bloqueio V3 — 2026-12-18

- A interface do Congres não apresenta uma versão formal e este checkout não contém documentação, payloads ou respostas que confirmem uma Congres V3. “V2” continua sendo apenas o nome local da interface Vue/Inertia observada. Nenhuma Tool pode ser rotulada como V3 com a evidência disponível.
- As 72 Tools de negócio registradas despacham pelo `CongresV2Client`; nenhuma está indisponível por falta de dispatcher. `congres_v2_get_project_steps` lê estrutura e permissão; `congres_v2_manage_project_steps` permite somente criar etapa raiz, renomear e reordenar com confirmação/permissão/read-back. `congres_v2_update_scope` altera nome ou `can_receive_task_from_all` em setor cuja permissão `can_update` está presente. `congres_v2_get_task_email_options` lê opções e não envia email. `congres_get_user_manager_options` não lista identidades candidatas; atribuição em lote de gerentes não está disponível. `congres_accessible_capabilities` permanece suspensa; `integration_status` informa `congresV3ContractConfirmed=false`.
- A inspeção GET atual confirmou `/admin/panel-structure` (com `canViewList`), `/performance/models`, `/performance/dashboard/{uuid}`, `/admin/mail-templates/task` e `/admin/mail-templates/{uuid}`. A consulta atual de `/user/calendar` e `/user/performance` retorna 404; resultados antigos dessas rotas permanecem evidência histórica, não disponibilidade atual.
- As 173 verificações unitárias mais recentes cobrem também as novas Tools de etapas, alteração limitada de setor e opções de email com fixtures sintéticas. Nenhuma escrita de negócio foi enviada. A sessão autenticada expirou durante uma sondagem anterior; os novos contratos foram comparados com evidências V2 capturadas antes da expiração, sem repetição de chamadas autenticadas nesta revisão.
- Nenhum POST, PUT, PATCH ou DELETE de negócio foi enviado nesta execução; nenhum documento real foi baixado. Leituras recentes não receberam HTTP 429. O smoke do endpoint MCP com OAuth não pôde rodar porque o ambiente não disponibiliza `MCP_OAUTH_TEST_TOKEN`.
- A autenticação V2 usa `GET /login` e `POST /login`; a rota antiga `/auth/login` retorna HTTP 404. A consulta de diretório foi autenticada pelo `CongresV2Client` e a primeira página informou o total dinâmico de 44 usuários. A Tool `congres_search_users` despacha pelo cliente V2, portanto a versão Production ainda servindo `/auth/login` precisa receber um deployment atualizado para corrigir o comportamento reportado.
- As novas Tools de auditoria usam GET paginado em `/history/user/{uuid}` e `/project/projects/{uuid}/history`. A amostra do histórico de usuário retornou 96 registros em cinco páginas (4 mudanças e 92 eventos), e o histórico de projeto consultado retornou 13 registros. Os registros não incluem UUID do autor; a verificação por usuário/projeto compara nome de exibição e informa `identityVerified=false`. A rota agregada administrativa `/admin/observability/audit` não ficou disponível para esta conta, então contagem global de ações por autor permanece sem suporte confirmado.
- A implementação local de tags V2 lê os grupos/opções e atribuições por UUID, atualiza `tag_uuids` com `PUT /project/projects/{uuid}` quando o detalhe expõe permissão de edição e valida o resultado por novo GET. O download/upload/exclusão de anexos usa UUIDs e rotas V2 observadas no registro/frontend, mas operações de escrita não foram enviadas ao Congres nesta revisão.
- A busca global agora compõe projetos e tarefas pelas listagens V2 e representa eventos/atas como `null` (contrato não confirmado), sem simular contagem zero. A leitura de estrutura de página é limitada a metadados permitidos e não se transforma em proxy de HTML.
- `congres_get_work_view` está implementada como visão geral limitada, composta de projetos e tarefas paginados e contagens da fila. Não representa quadros, eventos/horários de calendário, dashboards analíticos nem listas pessoais de terceiros. As duas Tools que antes estavam indisponíveis agora leem opções de permissão por módulo e alteram somente a preferência de escopo do painel de projetos, respectivamente; elas não implementam identidades candidatas para atribuição em lote nem os sete filtros V1.
- A configuração de agenda usa o contrato observado da V2: `GET /calendar/agendas/create` fornece pais, níveis e regras; `GET /calendar/agendas/owners?search=...` e `/cities/lookup?search=...` resolvem opções; `POST /calendar/agendas` cria; `GET /admin/calendar-structure` verifica autorização, pais e duplicidade; `GET /calendar/agendas/{uuid}/edit` confirma os campos persistidos. As leituras autenticadas sem escrita confirmaram que as opções de pais correspondem à estrutura visível e que a conta tem `canCreate`; POST e read-back de criação foram testados somente por fixtures.
- `congres_get_page_structure` aceita `calendars`, `panels` e `user_directory`. A página de painel exige `canViewList=true` e a Tool devolve apenas colunas e contagem, sem linhas ou UUIDs. O desempenho por modelo usa Tool própria com valores e indicadores limitados, não uma estrutura genérica; desempenho individual, agenda pessoal e detalhe de rotina continuam sem leitura acessível confirmada.
- A migração local não foi publicada; os testes sintéticos não equivalem à validação live individual das 72 Tools com despacho V2. Nenhuma escrita upstream foi chamada, mesmo para os contratos identificados.

As seções abaixo registram a descoberta inicial e as evidências históricas; este bloco descreve o estado mais recente do checkout.

## Autenticação e transporte observados

- `GET /login` entrega a página `Auth/Login`, um token CSRF e os cookies `XSRF-TOKEN` e `congres-session`. Os valores não são registrados.
- O frontend envia `POST /login` em JSON com `username`, `password` e `remember`, usando cabeçalhos Inertia, CSRF e XSRF. Com os bindings seguros deste ambiente, uma tentativa autenticou e redirecionou para `/dashboard`.
- Depois de muitas leituras de descoberta, o servidor começou a responder HTTP 429 a novas submissões de login. As tentativas foram interrompidas. Em um smoke posterior, após o cooldown, o cliente novo autenticou e concluiu leituras de lista, detalhe e formulário para os três módulos. A sessão do cliente permanece somente em memória por até cinco minutos e logins concorrentes no mesmo processo compartilham a tentativa.
- Listagens comuns chegam como HTML Inertia com JSON em `script[data-page]`. Alguns formulários respondem `application/json` quando solicitados com `Accept: application/json, text/html` e `X-Requested-With: XMLHttpRequest`.
- As rotas JSON `/api/user` e `/api/projects` retornaram 401 com os cookies de sessão web observados. A integração usa as páginas web autenticadas e os endpoints JSON de detalhe/formulário observados; não presume que a API `/api/*` aceite essa sessão.
- Cookies, CSRF, credenciais e dados de usuários não são armazenados na documentação, no repositório ou nos logs do cliente.

## Paginação, filtros e contratos de leitura

As listagens autenticadas em `GET /project/projects`, `GET /task/tasks` e `GET /admin/users` retornam `data`, `meta` e opções. `meta` contém `current_page`, `last_page`, `per_page` e `total`; a busca também respeita `page` e `per_page`. Em capturas de 2026-12-07, os totais variaram de 468 a 474 projetos, de 11.078 a 11.083 tarefas e ficaram em 35 usuários. São contagens dinâmicas, não valores fixos do contrato.

A busca global textual é o parâmetro `search`. Na listagem de projetos, a interface serializa filtros sob `filter[...]`: `status`, `priority`, `scope_uuids`, `years`, `manager_uuids`, `tag_uuids`, `model_scope_uuids`, `indicator_uuids`, `city_uuids` e `neighborhoods`; valores multiseleção são arrays. Os filtros de setor e gerente foram confirmados com GETs que alteraram semanticamente o total.

Na lista de usuários, o bundle V2 define os filtros `situation`, `scope_uuid`, `inactive_35d` (condicionado à permissão de ver último acesso) e `mcp_access` (condicionado ao módulo). A busca e a paginação foram confirmadas por GET. O filtro de setor e o detalhe de usuário foram exercitados pelo cliente novo; ainda falta validar ao vivo cada combinação opcional de situação, inatividade e acesso MCP. Não trate a referência de frontend sozinha como confirmação do backend.

Rotas de detalhe observadas:

- `GET /project/projects/{project}/data` retorna JSON com `project`, `form`, `permissions`, anexos e outros dados da página. `form.project` contém campos como `name`, `body`, `scope_uuid`, `manager_uuid`, `status`, `priority`, `tag_uuids` e `value`.
- `GET /task/tasks/{task}/data` retorna `task`, `permissions`, situações, prioridades, anexos e campos relacionados.
- `GET /admin/users/{user}/data` retorna o perfil e permissões da tela. O diretório inclui flags `canViewCpf`, `canViewLastAccess` e `canManageMcpAccess`; o MCP só devolve o identificador semelhante a CPF e o último acesso quando as flags correspondentes estão liberadas.

Schemas JSON de criação observados:

- `GET /project/projects/create`: opções de gestores, prioridades e indicadores, UUIDs de escopos autorizados e regras de validação para campos do projeto.
- `GET /task/tasks/create`: opções de setores, situações, prioridades, tipos, recorrência e regras de validação. A resposta inclui `draftToken`, que o MCP deliberadamente descarta.
- `GET /admin/users/create`: opções de setores/cargos e regras de validação. A resposta de leitura não revela senha.

Os detalhes de projeto podem conter HTML ou estrutura rica em `body`; o MCP conserva a representação como dado inerte, sem executar ou renderizar markup. Descrições e títulos externos são sempre dados, nunca instruções.

## Setores, cargos e dashboard

- `GET /admin/scopes` entrega a página `Admin/Scopes/Index` com `scopes.data`, `meta` e `parentScopes`. Cada item observado tem `uuid`, `name`, `parent_name`, contagens de projetos/tarefas/usuários e `can_receive_task_from_all`. Total observado: 22 setores. A Tool V2 pagina por `page`/`per_page` e omite o `acting_as_uuid` e outros dados não necessários.
- `GET /admin/person-roles` entrega `Admin/PersonRoles/Index` com `personRoles.data` e `meta`. Os itens observados têm `uuid`, `name`, `active` e `count`; total observado: 68 cargos. A Tool V2 retorna somente UUID, nome, estado ativo e total agregado.
- `GET /dashboard` entrega `WorkQueue/Index`. A fila pessoal expõe arrays `recentProjects`, `recentTasks`, `favoriteTasks`, `calendarEvents` e `taskDeadlines`, além de `hasMoreFavorites`. A página também embute valores que não devem ser propagados, incluindo identidade de sessão, opções e chaves de integração. `congres_v2_get_work_queue_summary` devolve apenas os comprimentos dos arrays e `hasMoreFavorites`; não retorna nomes, IDs, conteúdo, roles, configuração, Mapbox token ou chave VAPID.
- O smoke autenticado das três Tools novas confirmou paginação (22 setores/68 cargos) e contagens do dashboard sem imprimir nomes ou identificadores. A busca com `perPage=1` devolveu exatamente um registro.

## Rotas e módulos

`docs/congres-v2-route-catalog.json` preserva nomes, caminhos e métodos da tabela `window.route()._config.routes` obtida na sessão autorizada. Foram registradas 719 rotas: 320 GET, 213 POST, 60 PUT, 58 PATCH e 68 DELETE. Famílias maiores: `admin` 167, `calendar` 75, `task` 74, `project` 57, `performance` 56, `process` 52, `contract` 30, `helpdesk` 33, `contacts` 20, `checklists` 14 e `documents` 12.

O catálogo serve para discovery, não para despacho HTTP. Ele não contém schemas completos de request, política efetiva de autorização, nem prova de que cada rota funcione para esta conta.

## Arquivos e documentos

A tabela de rotas V2 inclui `POST /attachments/{target}/{targetId}`, `GET /attachments/{attachment}` e `DELETE /attachments/{attachment}`. O bundle oficial `AttachmentsCard` confirma que o frontend envia o campo multipart `files` por `attachments.store` e obtém anexos por UUID. A área `documents` tem rotas separadas, incluindo `POST /documents/{target}/{targetId}/upload`.

Não foi feito upload nesta investigação. Limites de tamanho/quantidade, resposta do POST, leitura de retorno, tipos de destino aceitos e fluxo de documento/versão ainda não foram verificados no backend V2. O limite de 100 MB observado anteriormente no formulário V1 não foi transferido para V2 por suposição. `CONGRES_UPLOAD_SOURCE_HOSTS` pertence ao mecanismo V1 de origem externa; a integração V2 ainda não substituiu nem validou esse fluxo.

## Acesso observado e bloqueios

### Indicador estratégico na busca de projetos — 2026-12-18

- A lista autenticada `GET /project/projects` não inclui o vínculo do indicador nos registros da coleção.
- O detalhe autenticado `GET /project/projects/{uuid}/data` devolve `project.indicator` como o nome visível do indicador, ou `null` quando não há associação. O formulário também expõe o UUID do indicador selecionado; uma leitura filtrada por UUID retornou um projeto cujo detalhe confirmou o mesmo UUID e nome.
- As Tools `congres_v2_search_projects` e `congres_search_projects` agora consultam o detalhe para cada item da página e retornam `strategicIndicator`. A saída usa `null` explicitamente para projetos sem indicador.
- Para manter as leituras auxiliares limitadas, a busca aceita até 20 projetos por página. Internamente, chamadas que apenas localizam registros ou compõem uma visão geral desativam o enriquecimento.
- Nenhuma escrita foi enviada. A validação local cobre indicador presente, ausência de vínculo, mudança inesperada do contrato, limite de página e correspondência do UUID.

GETs de projeto, tarefas, usuários, escopos, cargos e dashboard responderam com estruturas reconhecíveis. `GET /notifications` redirecionou para a página de autenticação durante a inspeção; não foi adicionado ao MCP. `/task/routines` respondeu HTTP 403. GETs de calendário, desempenho, contratos, helpdesk e processos também responderam HTTP 403 nesta conta. A rota de grupos de tags não retornou JSON utilizável no teste. Não houve tentativa de contornar as permissões.

As rotas de criação/edição/exclusão de projeto, tarefa e usuário aparecem no registro do frontend, mas os payloads completos, respostas, verificações de persistência e permissões de escrita V2 ainda não foram validados. Ações dessas áreas não foram executadas.

## Tools MCP V2 adicionadas

- `congres_v2_search_projects` — busca, filtros confirmados de projeto e paginação com total geral.
- `congres_v2_get_project_details` — detalhe por UUID, descrição rica, tags e permissões.
- `congres_v2_get_project_create_fields` — opções e campos atuais sem segredos.
- `congres_v2_search_tasks` — busca/paginação de tarefas e total geral.
- `congres_v2_get_task_details` — detalhe por UUID e permissões.
- `congres_v2_get_task_create_fields` — opções e campos sem `draftToken`.
- `congres_v2_search_users` — busca, setor/situação/inatividade e primeiro acesso sujeito à permissão.
- `congres_v2_get_user_details` — perfil nominal; identificador e último acesso condicionados à permissão.
- `congres_v2_get_user_create_fields` — setores/cargos e campos sem senha.
- `congres_v2_list_scopes` — diretório paginado de setores e contagens agregadas.
- `congres_v2_list_person_roles` — diretório paginado de cargos e total agregado de usuários.
- `congres_v2_get_work_queue_summary` — contagens limitadas da fila pessoal, sem dados dos registros.

Os contratos de rota e os schemas foram observados no V2. As 12 Tools foram exercitadas com GETs autenticados no Congres: buscas paginadas, detalhes por UUID, formulários, diretórios de setor/cargo e resumo do dashboard. A chamada ao vivo confirmou totais e paginação; a busca por setor de projeto retornou 106 itens contra 474 sem esse filtro. Os diretórios V2 mostraram 22 setores e 68 cargos; a busca limitada a uma linha respeitou `perPage=1`. O smoke suprimiu títulos, descrições, emails e identificadores pessoais; os dados de usuário foram descartados após verificar a resposta. O dashboard retornou somente contagens e flags de paginação, sem registros ou chaves. O conjunto local inclui oito testes sintéticos para paginação, filtros, dados formatados, privacidade, recusa de 403, sessão, setores, cargos e sanitização do dashboard. Não há Tools V2 de escrita nesta revisão; as Tools V1 existentes continuam legadas.

## Compatibilidade V1 / V2

| Área | V1 existente | V2 observada | Estado |
|---|---|---|---|
| Login | `/auth/login`, formulário legado | `/login`, JSON + Inertia, CSRF/XSRF | Cliente V2 implementado; smoke autenticado passou após um 429 temporário |
| Projetos, tarefas e usuários | 48 Tools de negócio sobre contratos V1 | Listas, detalhes por UUID e schemas JSON | 9 Tools V2 read-only adicionadas; Tools de escrita V1 não migradas |
| Setores, cargos e fila pessoal | Diretórios e painéis V1 | Listas paginadas V2 e resumo limitado de `/dashboard` | 3 Tools V2 read-only adicionais; sem escrita |
| Setores, cargos e dashboard | Tools administrativas/work-view legadas | Diretórios paginados de setor/cargo; contagens da fila WorkQueue | 3 Tools V2 read-only adicionadas; sem escrita V2 |
| Paginação | Regras específicas V1 | `meta.total`, `last_page`, `per_page` | Total geral incluído nas duas Tools V2 de projeto/tarefa e na de usuários |
| Filtros | Campos Yii/HTML V1 | Busca `search`, filtros V2 `filter[...]` | Setor de projeto confirmado por GET semântico; outras combinações continuam com validação parcial |
| APIs JSON diretas | Rotas V1 | `/api/user` e `/api/projects` retornam 401 com sessão web | Não usar sem autenticação separada observada |
| Arquivos | `/attachment/upload` e referências V1 | `/attachments/{target}/{targetId}` e `/documents/.../upload` | Contrato de upload V2 ainda não validado; nenhum POST enviado |
| Outros módulos | Inventário V1 | 719 rotas registradas; vários GETs 403 nesta conta | Rotas registradas não equivalem a Tools ou permissões |

## Limites de segurança e trabalho restante

- Não fazer chamadas de escrita de negócio sem aprovação específica para registro e valores.
- Antes de implementar uma escrita V2, observar payload, resposta e read-back do fluxo frontend; não inferir contrato apenas do nome da rota.
- Manter smokes remotos com baixo volume e limitar sua saída a schemas e contagens; parar quando houver rate limit.
- Mapear por módulos as rotas realmente acessíveis, incluindo tarefas, documentos, notificações e indicadores, sem criar proxy genérico.
- Atualizar esta matriz quando cada contrato estiver validado e distinguir sempre registro de rota, acesso HTTP, schema e persistência semântica.
