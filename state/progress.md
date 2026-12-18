# Multiusuário — etapa 3/5: vincular e validar conta Congres — 2026-12-18

## Estado

- Implementado na branch `feat/congres-account-link` para a issue #5. A página autenticada `/account/congres` permite vincular, substituir e desvincular a conta Congres associada ao usuário Google da sessão. O proprietário é derivado exclusivamente do `sub` Auth0 validado no servidor.
- A vinculação instancia `CongresV2Client` com credenciais explícitas do usuário, sem fallback às credenciais globais do servidor. A validação segue `GET /login`, `POST /login` e `GET /dashboard`; somente após sucesso semântico as credenciais são cifradas e salvas no Turso. Erros e status exibidos são genéricos; usuário Congres e senha não são renderizados.
- Tentativas são limitadas atomicamente no Turso a cinco por sujeito por janela de 15 minutos. Server Actions validam `Origin`, `Host` e a origem canônica `APP_BASE_URL`; ações sempre derivam a identidade da sessão e não recebem ID de proprietário. Uma tentativa de substituição inválida ou indisponível preserva o vínculo anterior. Desvincular exclui apenas o registro do sujeito atual.
- A etapa 4 substituiu o cache compartilhado por sessões/cookie jars armazenados no cliente V2 da requisição atual; não há sessão entre requisições nem invalidator global após desvincular.
- Validação: `npm run typecheck`, `npm run test:unit` (200/200), `npm run build` e `git diff --check` passaram. O build inclui `/account/congres`. Smoke em servidor Next de produção local: `/` respondeu 200; `/account` e `/account/congres` responderam 307 para `/` sem sessão Auth0. Grafo Graphify code-only atualizado para 1.276 nós e 3.185 arestas.
- **Bloqueio externo da validação ao vivo:** as variáveis `AUTH0_*`, `APP_BASE_URL`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, a chave `CONGRES_CREDENTIALS_ENCRYPTION_KEY`, a conexão Google habilitada e credenciais Congres não estão disponíveis nesta instância. A V2 real, Google e persistência no Turso foram exercitadas por fixtures/memória, não por contas reais. Nenhuma escrita no Congres/Turso, deployment ou segredo foi usado.
- Concluído: PR #12 foi mergeado em `master` no commit `5bd6e81224f259b011e3695e12c15c66f114f82d`; issue #5 fechada. A etapa 4 foi mergeada pelo PR #13 no commit `0a89899282b16eabace0159da7bd4ffbf7533254`; issue #6 fechada.

---

# Multiusuário — etapa 4/5: roteamento MCP por conta vinculada — 2026-12-18

## Implementação e validação local concluídas

- `authenticateMcpRequest` agora retorna status e somente os claims verificados necessários (`sub`, cliente e scopes). A rota MCP usa essa identidade validada para buscar em Turso o registro que corresponde ao sujeito; não lê `userId` de argumentos ou headers.
- Usuário sem vínculo recebe 403 com instrução para vincular a conta no frontend; erro de Turso/cifra retorna 503 genérico. Ambos ocorrem antes de criar sessão/autenticar no Congres. Em chamada MCP autenticada, a credencial de serviço global nunca é fallback.
- Um `AsyncLocalStorage` propaga o contexto congelado de identidade/credenciais dentro da chamada MCP. Cada instância `CongresV2Client` usa cookie jar e cache de sessão próprios, sem mapa global de sessões; clientes V2 e MCP concorrentes não trocam cookies ou credenciais.
- Testes cobrem claims válidos e inválidos, lookup por sujeito em SQLite em memória, usuário sem vínculo, scopes ausentes, chave de cifra inválida, isolamento async, roteamento paralelo de credenciais/cookies e propagação pelo `mcp-handler` real. A suíte completa passou com 207/207; typecheck, build, inventário de documentação, sintaxe do smoke e `git diff --check` passaram.
- O build confirma as rotas `/api/mcp`, `/account` e `/account/congres`. Graphify CLI não está instalado neste executor; a consulta Graphify anterior ajudou a localizar a rota, autenticação e cliente V2 antes das alterações.
- O smoke HTTP com Auth0/Turso reais não pôde ser executado: `AUTH0_*`, `APP_BASE_URL`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CONGRES_CREDENTIALS_ENCRYPTION_KEY`, conexão Google e `MCP_OAUTH_TEST_TOKEN` não estão disponíveis. Nenhuma chamada upstream ou escrita real foi realizada.
- Nenhuma ferramenta ou schema MCP de negócio foi renomeado. A decisão de conta é exclusivamente pelo `sub` verificado; requisições sem vínculo falham antes de qualquer login no Congres. Contexto e sessões não são compartilhados entre usuários/requisições.
- Concluído: commit `be6d8ec` enviado na PR #13. Typecheck/testes/build passaram e os checks Preview da Vercel concluíram com sucesso; PR #13 foi mergeada em `master` e issue #6 fechada. A etapa 5 está agora na branch `feat/multi-user-e2e-rollout`.

---

# Multiusuário — etapa 5/5: E2E, ambientes e corte controlado — 2026-12-18

## Implementação na branch `feat/multi-user-e2e-rollout`

- Adicionado `tests/multi-user-e2e.test.ts` e `npm run test:e2e:multi-user`. O fluxo fixture cria dois perfis a partir de sessões Auth0 sintéticas, valida as respectivas contas Congres pelo fluxo de login V2, cifra e armazena os vínculos, valida claims OAuth, resolve as contas pelo `sub` e executa leituras MCP paralelas. As respostas contêm o projeto de cada conta sem dados de credencial.
- O E2E também alterna a identidade após logout, recusa credenciais inválidas sem persistir vínculo e confirma que a chamada de usuário sem vínculo retorna 403 antes de qualquer acesso upstream. A conta Congres global legada não é usada.
- Migrações agora têm casos explícitos para schema vazio e banco na versão 1 não vazio: a versão 2 é adicionada sem perder perfil ou ciphertext. Mantive migrações idempotentes e não destrutivas.
- `.env.example` assinala credenciais Congres compartilhadas como legadas. `docs/multi-user-rollout.md` documenta variáveis, Auth0/Google, isolamento de Turso, migrações, Preview, cutover gradual, critérios para retirar secrets antigos e rollback que preserva vínculos/cifras. `README.md`, `docs/auth-google.md`, `docs/coverage.md` e `docs/validation.md` apontam para o procedimento.
- Validação local: `npm run test:unit` passou 210/210; `npm run test:e2e:multi-user` 1/1; `tests/database.test.ts` 11/11; typecheck, build, inventory, sintaxe do smoke e `git diff --check` passaram. Testes Auth0 fixture cobrem início de login PKCE e logout que limpa os cookies; smoke `next start` confirmou health 200 e falha fechada 503 do MCP sem OAuth e do frontend sem Auth0. O servidor local foi encerrado.
- **Bloqueio externo:** `AUTH0_*`, `APP_BASE_URL`, conexão Google, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, chave de cifra e token MCP de usuário vinculado não estão disponíveis neste executor. O E2E e a migração remota/Preview com contas reais não podem ser validados aqui. Nenhuma alteração remota ou Production deployment foi feita.
- Concluído no repositório: PR #14 foi mergeada (commit `a03d7ac`), e o Preview build passou. A issue #3 foi reaberta e permanece pendente do smoke autenticado real com duas identidades; o executor não recebeu Auth0/Google, Turso, chave ou token de teste. O cutover Production continua fora do escopo e não foi realizado.

## Commit pendente de publicação: indicador estratégico nos projetos

- Preservei o commit local autorizado `6e322d3` e o reapliquei na branch `feat/project-strategic-indicator`, em cima do `master` atualizado. O contrato de detalhe exige a chave V2 observada `project.indicator` e devolve o nome do indicador ou `null`; a busca associa detalhes a no máximo 20 projetos por página.
- Após a reaplicação, `npm run test:unit` passou 212/212, `npm run test:e2e:multi-user` 1/1, typecheck e inventário passaram; o build Next também passou. Nenhum GET real foi feito nesta reaplicação.
- A PR será enviada após revisão; ainda não foi mergeada nem publicada em Production.

---

# Multiusuário — etapa 2/5: login Google e frontend — 2026-12-18

## Estado

- Branch da issue #2: `feat/google-login-frontend`, baseada em `master` depois do merge da etapa 1. A aplicação web usa `@auth0/nextjs-auth0` oficial compatível com Next.js 16, com `proxy.ts`, home, página privada de conta e página para configurar conta Congres.
- A conexão `google-oauth2` e o mesmo tenant de `MCP_OAUTH_ISSUER` são fixos no servidor. A URL `APP_BASE_URL` é obrigatória, HTTPS fora de localhost e usada para callback/redirect sem confiar no Host recebido. Sessão e cookie de transação têm `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS. O SDK gerencia state, nonce, PKCE e logout.
- O upsert só recebe `sub`, nome e email da sessão Auth0 obtida no servidor. Nenhum identificador de dono é lido do browser; e-mail/nome ficam como dados de exibição. Sem configuração Auth0, `/account` falha fechado com 503; sem sessão válida, páginas de conta redirecionam para a home.
- A aplicação web deve ser Regular Web Application separada do cliente SPA ChatGPT, com conexão Google habilitada no painel e URLs exatas. Detalhes e variáveis estão em `docs/auth-google.md`; `.env.example` lista só nomes vazios.
- Testes da etapa cobrem opções de cookies e Google, origem fixa, callback ausente/inválido, emissão de code flow com PKCE/state/nonce, rejeição de Host encaminhado, upsert por `user.sub`, ausência de sessão e bloqueio da rota privada sem configuração. `npm run typecheck`, `npm run test:unit` (188/188), `npm run build`, smoke local sem sessão e `git diff --check` passaram. Graphify code-only foi atualizado para 1.250 nós e 3.083 arestas.
- **Bloqueio de validação live:** as variáveis Auth0, a conexão Google do tenant e os secrets Turso não estão disponíveis neste executor. Não foi possível concluir login Google real ou confirmar gravação na base Turso. Nenhum dado externo foi alterado e não houve deployment. A ativação real depende das configurações em `docs/auth-google.md`.

---

# Multiusuário — etapa 1/5: base Turso e cofre Congres — 2026-12-18

## Estado

- Implementado `src/database.ts` com cliente Turso/libSQL server-only, migração idempotente versionada, perfil mínimo indexado pelo `sub` Auth0, um vínculo Congres por identidade e payload de credenciais cifrado AES-256-GCM em formato versionado `v1`.
- Adicionadas operações para criar/atualizar o perfil validado, consultar somente campos seguros, guardar e recuperar credenciais no servidor e remover apenas o vínculo do `sub` selecionado. A escrita de credenciais é uma única instrução UPSERT e a cifra/validação ocorre antes dela; uma substituição inválida preserva a conta anterior.
- Incluídos `@libsql/client` e `server-only`, as variáveis `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` e `CONGRES_CREDENTIALS_ENCRYPTION_KEY` no `.env.example`, e instruções locais sem valores secretos. O modo de testes Node usa a condição `react-server` necessária ao guard `server-only`.
- Oito testes com SQLite local em memória cobrem migrations repetidas e preservação de tabela preexistente, unicidade/upsert de identidade, separação de dois usuários, armazenamento cifrado, chave incorreta, ciphertext adulterado, substituição que falha, unlink por sujeito e configuração ausente. `npm run test:unit`: 181/181; `npm run typecheck`: passou.
- **Não validado ao vivo:** nesta execução `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` e `CONGRES_CREDENTIALS_ENCRYPTION_KEY` não estão disponíveis no ambiente; nenhuma conexão foi feita com a base Turso existente. A persistência foi validada com o cliente libSQL local em memória. Login Google, vínculo frontend e uso da conta por Tools MCP permanecem para as etapas 2–4.
- O Graphify CLI não estava no `PATH`; consulta e atualização incremental code-only foram executadas em ferramenta isolada `uv tool run --from graphifyy`, finalizando com 1.218 nós e 3.000 arestas. A branch é `feat/turso-user-foundation`; não houve deploy.

---

# Congres V2 — investigação das 24 lacunas catalog-only — 2026-12-18

## Atualização: indicador estratégico na busca de projetos — 2026-12-18

- Estudei as rotas e respostas V2 antes de implementar: a coleção de projetos não inclui indicador; o detalhe `/project/projects/{uuid}/data` fornece `project.indicator` como nome visível ou `null`.
- As buscas `congres_v2_search_projects` e `congres_search_projects` agora preenchem `strategicIndicator` em cada resultado, validam que o detalhe corresponde ao UUID da linha e retornam `null` quando não há vínculo. Páginas limitadas a 20 itens; chamadas internas que não exibem os indicadores mantêm o enriquecimento desligado.
- Fixtures cobrem indicador presente/ausente, quebra de contrato, UUID divergente e limite antes da autenticação. O smoke foi atualizado para exigir o campo nas duas Tools. Nenhum dado real foi alterado.
- Validação concluída: `npm run test:unit` 175/175, `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram.
- Graphify incremental code-only: 1.111 nós e 2.773 arestas. Não publiquei nem fiz push/deploy; as alterações permanecem locais.

## Estado atual

- Analisei as 24 lacunas catalog-only iniciais com as instruções, o inventário e a descoberta V2 já existentes. Quatro operações agora têm Tool direta: `scopes.update`, `projects.create_step`, `projects.update_step` e `projects.reorder_steps`. Permanecem 20 catalog-only, documentadas individualmente em [api-inventory.md](../docs/api-inventory.md), incluindo rota, método, payload, resposta/read-back, permissão e evidência.
- `congres_v2_get_project_steps` lê a estrutura atual; `congres_v2_manage_project_steps` permite criar etapa raiz, renomear e reordenar usando os contratos V2 observados, `permissions.update`, confirmação e GET de read-back. `congres_v2_update_scope` limita alterações a nome ou `can_receive_task_from_all`, exige `permissions.can_update` e confirma por GET. `congres_v2_get_task_email_options` é somente leitura e exige `sendEmail`; envio de email permanece catalog-only porque a resposta do POST não comprova entrega.
- As leituras V2 pertinentes, a autenticação de sessão e as permissões por recurso já tinham sido confirmadas em sondagens autenticadas anteriores. Os contratos de mutação de etapa foram observados no bundle V2 e o schema de setor no frontend/rotas V2. Os testes desta revisão usam fixtures sintéticas; nenhuma escrita real, email, POST/PATCH/DELETE upstream foi enviada.
- Inventário recalculado: 112 operações, 70 executáveis diretas/equivalentes, 22 alternativas limitadas e 20 catalog-only. O servidor registra 72 Tools de negócio e duas auxiliares.
- `npm run typecheck`, `npm run test:unit` (173/173), `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram. O build gerou `/api/health` e `/api/mcp`.
- Graphify incremental code-only atualizado para 1.109 nós e 2.766 arestas; documentação e dados externos foram ignorados.
- O smoke HTTP `npm run test:mcp` não foi executado: o ambiente não possui `MCP_OAUTH_TEST_TOKEN`, então não foi enviado request ao servidor. Nenhuma escrita upstream foi enviada.
- Não publiquei, fiz push ou deploy. O commit será apenas local e criado depois das validações restantes.

## Validação final deste checkpoint

- `npm run test:unit`: 168/168; `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram.
- `npm run test:mcp` foi bloqueado antes de qualquer request por ausência de `MCP_OAUTH_TEST_TOKEN`; o cliente MCP não executou `initialize`, `tools/list` ou `tools/call` autenticados. Nenhum token foi criado ou registrado.
- Node.js da validação: 24.22.3; o projeto declara Node 22.x. Os checks locais passaram sob a versão disponível.
- Revisei o diff e não encontrei credenciais adicionadas. Commit local `468533a`; não publiquei, fiz push ou deploy.

---

# Checkpoint — Tools de CRUD de projetos

Data: 2026-11-27. Escopo: implementar as Tools MCP para consultar opções, criar, editar, copiar e excluir projetos. Sem publicação ou deployment.

## Estado atual

- **Tools MCP:** treze no total: status local, catálogo de capacidades e onze Tools de negócio (seis de leitura e cinco de escrita de projeto).
- **Opções de criação:** `congres_get_project_create_fields` lê o formulário e as opções dinâmicas de escopo por gerente; nomes/labels são expostos, IDs internos ficam no cliente.
- **Criação:** `congres_create_project` preserva campos não alterados, valida título novo, data, gerente, escopo, situação, prioridade e tags atuais, acrescenta a linha `Status` quando ela não foi informada, não envia anexos e confirma o resultado por leituras independentes.
- **Edição:** `congres_update_project` altera situação/linhas documentadas da descrição; `congres_update_project_tags` altera somente atribuições pedidas dos grupos dinâmicos. Ambas resolvem o título exato e preservam campos omitidos.
- **Cópia:** `congres_clone_project` lê o formulário real, força para zero os flags de anexos e tarefas, valida a cópia e confirma que a origem permanece. O Congres redefine a situação da cópia em vez de necessariamente manter a da origem; a Tool retorna a situação observada.
- **Exclusão:** `congres_delete_project` resolve um título único, obtém ação/CSRF da linha correspondente e confirma a remoção por nova busca.
- **Teste autenticado:** via Streamable HTTP local, o fluxo criou um projeto temporário, alterou sua situação, copiou e excluiu ambos os registros temporários. O detalhe do projeto TESTE original foi igual antes e depois.
- **Catálogo:** 100 operações em 87 caminhos; 12 contratos MCP validados, 22 respostas HTTP 200 sem schema aprovado e 66 sem resposta observada. Grupos: work management 38, search 1, identity/access 22, planning/reference 30, communications 7 e analytics 2. O catálogo não é uma matriz de permissões.
- **Validação local:** typecheck, 33 testes unitários, `next build`, MCP smoke autenticado de leituras e cenário CRUD autenticado passaram em Node 24.22.3.
- **Documentação:** README, AGENTS, inventário, cobertura, ferramentas, mapa, discovery, OpenAPI, validação e critérios de aceitação foram atualizados. Nenhum ID, credencial, token, cookie, CSRF ou HTML bruto foi persistido.

## Limites ativos

- Toda escrita exige autorização expressa para o projeto e alteração exatos, `confirm: true`, título único e permissão efetiva no backend. O teste autorizado só valeu para registros temporários; não concede permissão geral.
- O escopo de escrita continua limitado ao CRUD do projeto e às tags dinâmicas atribuídas a um projeto. A administração global em `/tag/project-index` e os demais CRUD permanecem desabilitados.
- A cópia não inclui anexos nem tarefas associadas. A situação pode ser redefinida pelo Congres; use o valor retornado pela Tool.
- O pacote declara Node.js 22.x; esta máquina oferece Node.js 24.22.3. O teste autenticado usou as variáveis seguras existentes e `NODE_OPTIONS=--use-env-proxy`, sem desativar TLS.
- As mudanças permanecem no checkout local. Não houve publicação no GitHub nem deployment na Vercel.

## Expansão para as 88 operações restantes

Data: 2026-11-30. O usuário autorizou ampliar a superfície MCP para as 88 entradas restantes e determinou que todo teste autenticado com escrita precisa de aprovação prévia, plano explícito e reversão confirmada. Nenhuma escrita real foi executada neste ciclo.

- **Nova Tool de leitura:** `congres_get_task_details` localiza uma tarefa por título exato e único; lê a página de detalhe e o formulário GET de edição; retorna só descrição, prazo, prioridade, situação e ID do projeto. Omite comentários, anexos, valor e nomes de responsáveis.
- **Evidência GET:** busca limitada por `TESTE` encontrou itens visíveis. As rotas `/task/task/view?id=…` e `/task/task/update?id=…` retornaram HTTP 200 para um item da busca. `/task/task/create` foi lido sem envio do formulário; quatro estados de tarefa e três prioridades foram observados, sem persistir os valores dos registros.
- **Inventário atualizado:** 14 entradas habilitadas (12 Tools de negócio) e 86 ainda desabilitadas. As duas novas entradas são `tasks.open_detail` e `tasks.open_update_form`, ambas executadas pela mesma Tool de leitura.
- **Testes externos de escrita:** aguardam aprovação específica antes de qualquer POST que altere dados. A Tool só deve chamar objetos encontrados por busca; dados temporários precisam ser apagados/restaurados e verificados. Operações sem reversão garantida não serão testadas.
- **Pendências:** executar typecheck, 35 testes unitários após o novo caso de detalhe, build, smoke MCP, atualizar inventário/OpenAPI e atualizar Graphify. A expansão das demais operações continua em andamento.

## Checkpoint — criação de tarefas (sem escrita real)

Data: 2026-11-30. As regras atuais do usuário exigem aprovação específica antes de qualquer teste que altere dados, com alvo, ação e reversão descritos. Todo teste com escrita deve restaurar os dados e confirmar a restauração. Se a reversão não estiver garantida, o teste real não será iniciado.

- **Estado do inventário:** 100 entradas/87 caminhos; 24 operações habilitadas e 76 ainda sem Tool MCP. O MCP tem 18 Tools: 16 de negócio (9 leitura, 7 escrita), além do status local e do catálogo informativo.
- **Nova operação:** `tasks.create` agora tem GET de campos e Tool `congres_create_task`. O contrato vem do formulário autenticado observado e não inclui anexos. O resultado verifica título, estado, prioridade, descrição e prazo; painel, destinatários e recorrência continuam explicitamente não verificados.
- **Sem teste real de escrita:** nenhum POST de criação de tarefa foi enviado ao Congres. Como nenhuma exclusão de tarefa foi mapeada, não existe reversão segura atualmente; a Tool está disponível, mas o teste real não será feito até existir um método seguro de remover/restaurar e houver aprovação específica do usuário.
- **Validação local:** `npm run docs:inventory`, `npm run typecheck` e 49 testes unitários passaram. O teste de criação usa fixture sintética e limpa seu estado em `finally`. Build e MCP smoke desta atualização ainda pendentes.
- **Documentação sincronizada:** inventário gerado, cobertura, mapa, OpenAPI e critérios de aceitação registram os números atuais e o limite de não testar criação de tarefa ao vivo.
- **Continuidade:** 76 operações observadas ainda estão desabilitadas. Continuar a inspecionar GETs e contratos sem executar ações de escrita; para operações perigosas ou não reversíveis, manter o gate de aprovação e não testar dados reais.

## Checkpoint — edição de tarefas

Data: 2026-11-30. Continuação do pedido de ampliar as operações observadas, com a regra atual de pedir aprovação antes de qualquer teste que altere dados e de comprovar restauração. Nenhuma escrita real foi realizada.

- **Estado:** 25 das 100 operações observadas estão habilitadas e 75 seguem sem Tool. Existem 19 Tools MCP (17 de negócio: nove leitura, oito escrita; mais status e catálogo informativo). No grupo `work_management`, 15 de 38 operações têm execução; `planning_reference` tem nove de 30, `search` uma de uma.
- **Nova Tool:** `congres_update_task` resolve um título completo e único, lê o formulário atual e altera somente situação, prioridade, descrição e/ou prazo; preserva os demais campos, omite anexos e faz no máximo um POST. Cada campo solicitado é comparado em GET independente. O título não é editável por esta Tool.
- **Evidência:** o formulário de edição já tinha sido observado por GET e o contrato da Tool foi exercitado somente com fixture em memória. O estado sintético é restaurado em `finally`; nenhum POST foi enviado ao Congres. Teste real requer aprovação prévia para a tarefa/campos e um plano reversível.
- **Validação:** 51 testes unitários, typecheck, `next build`, smoke MCP local e leitura autenticada GET do formulário de tarefa passaram. O smoke confirmou 19 Tools sem executar operação upstream de escrita. Graphify incremental terminou em 308 nós/701 arestas, code-only; não executar `CONGRES_MCP_CRUD_TEST` sem aprovação atual, exigida pelo script com `CONGRES_MCP_LIVE_WRITE_APPROVED=1`.
- **Documentação:** inventário, mapa, OpenAPI, ferramentas, README, AGENTS e critérios de aceitação atualizados para 25/75 e para a limitação dos POSTs de tarefas.
- **Próximo:** manter a expansão em operações sustentadas por formulários ou respostas reais. Inspecionar primeiro contratos GET e scripts; não inventar schemas, e não testar em dados reais quando a reversão não estiver garantida.

## Checkpoint — criação de tarefa pessoal

Data: 2026-11-30. O pedido segue em expansão. A regra vigente proíbe testes reais de escrita sem aprovação prévia e reversão garantida; nenhum POST ao Congres foi enviado nesta etapa.

- **GET observado:** `/task/task/create-personal-task` respondeu HTTP 200 e contém formulário POST same-origin com `_csrf` e `Task[name]` obrigatório. Nenhum valor de registro foi registrado.
- **Nova Tool:** `congres_create_personal_task` lê o formulário atual, recusa título existente/ambíguo, envia apenas o título e CSRF uma vez e confirma título por busca exata. Ela não informa situação, responsável ou outros campos sem read-back.
- **Limite:** não há operação de exclusão de tarefa mapeada; portanto, criação de tarefa pessoal real não serve para teste até que exista reversão segura. A Tool de produção ainda exige aprovação explícita para título e `confirm: true`.
- **Estado agora:** 26/100 operações com Tool (74 sem execução), 20 Tools MCP totais: 18 de negócio (nove leitura e nove escrita) mais status e catálogo. `work_management` tem 16/38 operações, `planning_reference` 9/30 e `search` 1/1.
- **Validação sintética:** foram exercitados o POST isolado, busca/read-back e limpeza da fixture em `finally`; 53 testes unitários passaram. Build, smoke MCP local (20 Tools) e Graphify incremental code-only também passaram, com 314 nós e 718 arestas. O inventário foi regenerado: 26 operações habilitadas.

## Checkpoint — catálogos de referência (sem POST real)

Data: 2026-11-30. O usuário solicitou ampliar as operações faltantes e definiu que qualquer teste que altere dados precisa de aprovação prévia explícita, efeito descrito, reversão assegurada e read-back confirmando restauração. Nenhum POST de negócio foi enviado ao Congres.

- **Novas Tools:** `congres_get_reference_catalog` lê nomes de tipos de evento e cargos sem IDs/contagens; `congres_manage_reference_catalog` implementa criar/renomear/excluir por nome único, confirmação explícita, CSRF da página autenticada e read-back. A exclusão é recusada quando há uso associado.
- **Operações habilitadas:** duas leituras GET e seis operações POST extraídas do JavaScript observado. POSTs e permissões efetivas não foram validados no Congres. A operação de excluir não será testada ao vivo porque recriar o item não preserva seu identificador original.
- **Evidência GET:** os dois catálogos foram lidos por GET autenticado na mesma sessão e, novamente, pelas Tools via MCP local. Há 21 tipos de evento e 68 cargos; somente contagens foram registradas. Os arrays com nomes, IDs e uso não foram persistidos.
- **Estado do inventário:** 34/100 operações com Tool, 66 ainda sem execução; 20 Tools de negócio (10 leitura, 10 escrita) e 22 Tools totais incluindo status e catálogo informativo. `planning_reference` tem 17/30 operações.
- **Validação:** `npm run docs:inventory`, `npm run typecheck`, `npm run test:unit` (55/55), `npm run build`, MCP smoke local autenticado e parse YAML OpenAPI (32 paths) passaram. As alterações sintéticas de referência foram revertidas em `finally` e confirmadas pela fixture.
- **Graphify:** não disponível neste checkout (skill, CLI e grafo ausentes); nenhuma atualização foi realizada nesta etapa. Os contadores Graphify em checkpoints anteriores são históricos.
- **Continuidade:** mapear as 66 operações restantes por evidência de contrato antes de adicioná-las. Não chamar novas escritas reais sem perguntar ao usuário pelo alvo/ação, descrever efeito e reversão, e verificar que a restauração é possível. Não publicar nem fazer deployment nesta etapa.

## Continuação — GETs e credenciais seguras

Data: 2026-11-30. Nenhuma alteração de dados foi feita.

- O ambiente injeta `CONGRES_USERNAME` e `CONGRES_PASSWORD`; o cliente lia somente `USUARIO_CONGRES` e `PASSWORD_CONGRES`. O leitor de credenciais agora aceita ambos os pares, preserva nomes de usuário válidos e normaliza CPF formatado. Nenhum valor de credencial foi escrito em arquivo.
- Um GET autenticado ao catálogo de tipos de evento passou e retornou 21 itens; somente a quantidade foi anotada.
- Dezoito páginas GET foram verificadas em uma sessão. Foram inspecionados somente nomes de campos, caminhos de ações e estrutura sem texto de registros. `/user/list-permission` permanece sem Tool porque sua página não expôs dados de permissão.
- Scripts inline e 30 arquivos oficiais same-origin confirmaram rotas de rotina, etapas de projeto e templates. Os endpoints de etapas não incluem identificador de projeto na requisição observada; permanecem desabilitados até o contexto ser resolvido. A leitura de rotinas observada veio vazia, então os campos reais dos registros ainda não foram validados.
- Validação: inventário, typecheck, 56 testes unitários e `git diff --check` passaram. Nenhum POST de negócio foi enviado.

## Expansão — visões de trabalho e estruturas de referência

Data: 2026-11-30. Mantida a regra do usuário: antes de qualquer teste que altere dados, pedir aprovação com alvo, operação, efeitos e reversão; se a reversão não puder ser garantida, não enviar a chamada.

- **Novas Tools de leitura:** `congres_get_work_view` atende oito rotas fixas de tarefas/projetos pessoais, quadros, calendários e dashboards. Retorna no máximo dez títulos/status/prioridades quando visíveis e omite IDs, HTML, responsáveis, comentários e anexos. `congres_get_reference_structure` atende as estruturas de calendário e painel e retorna somente título, cabeçalhos, colunas, contagem de linhas e nomes de campos, sem valores, IDs ou CSRF.
- **Cobertura:** 48/100 operações habilitadas e 52 ainda sem Tool. O MCP tem 24 Tools de negócio (13 leitura e 11 escrita) e 26 Tools no total incluindo status/catálogo; `work_management` tem 23/38 e `planning_reference` 23/30.
- **Validação:** 60 testes unitários, typecheck, build e smoke autenticado MCP passaram; 45 paths OpenAPI carregam com PyYAML. O smoke fez GET somente nas oito visões de trabalho e nas duas estruturas, sem POST de negócio e sem registrar títulos retornados.
- **Dados:** nenhum dado do Congres foi alterado, portanto não houve reversão live a executar. Testes sintéticos de estrutura não incluem registros reais.
- **Estado remoto:** nenhum push GitHub ou deployment Vercel. Graphify segue indisponível neste checkout.
- **Continuidade:** faltam 52 operações. Continuar apenas onde método, entradas, contexto e saída puderem ser sustentados por evidência do frontend; mutações reais aguardam aprovação específica e reversão verificável.

## Expansão de páginas de consulta — 2026-11-30

- **Novas operações habilitadas:** quatro GETs autenticados `/user/calendar`, `/user/index`, `/user/performance` e `/task/routine/view` agora usam `congres_get_page_structure`. A Tool retorna metadados de página/campos/colunas e contagem de linhas, sem valores de calendário, usuários, desempenho ou rotinas.
- **Cobertura atual:** 53/100 operações com Tool e 47 sem execução MCP. O MCP mantém 25 Tools de negócio (14 leitura, 11 escrita) e 27 Tools totais incluindo status e catálogo.
- **Evidência:** as quatro rotas responderam HTTP 200 em GET e os filtros de saída passaram por fixtures. Typecheck passou; 61 testes unitários, build, inventário e smoke MCP autenticado passaram após corrigir uma expectativa antiga para `identity_access`.
- **Limites:** não houve chamada de escrita de negócio, alteração no Congres, push ao GitHub ou deployment Vercel. A página de desempenho global de modelos segue sem inspeção por exceder 1,5 MB.

## Expansão limitada do perfil — 2026-11-30

- **Tool adicionada:** `congres_update_own_profile` aceita somente campos descritivos do perfil autenticado. Preserva os demais campos do formulário, remove senha/avatar do POST e verifica por GET. Username, email principal, função e escopo não podem ser alterados.
- **Cobertura:** 54/100 operações têm Tool; 46 permanecem sem execução MCP. São 26 Tools de negócio (14 de leitura e 12 de escrita), 28 Tools no total incluindo status e catálogo.
- **Validação:** typecheck, 63 testes unitários, build, geração do inventário e smoke MCP autenticado passaram. O smoke confirmou 26 Tools e executou apenas leituras GET; chamadas de escrita sem confirmação foram rejeitadas localmente. OpenAPI 3.1.0 foi carregado por PyYAML com 51 paths e anotação da Tool de perfil.
- **Teste real de perfil:** somente o formulário GET foi observado. Nenhum POST de perfil foi enviado; resposta do POST e permissão efetiva seguem desconhecidas. Para testar uma mudança real é necessário pedir aprovação com valores exatos e definir restauração validável por GET independente.
- **Demais pendências:** as 46 operações remanescentes incluem métodos/entradas sem contrato confirmado, rotas que exigem contexto/ID ou ações com possível efeito colateral. Não houve novas tentativas de escrita. Não houve publicação GitHub nem deployment Vercel.

## Filtros de escopo por página — 2026-11-30

- **Tool adicionada:** `congres_set_scope_filter` agrupa sete POSTs observados em formulários fixos. Aceita apenas página enum e rótulo de escopo exato; preserva `_csrf`/campos observados, faz no máximo um POST e verifica por GET independente. A operação altera o filtro da página na sessão, sem editar registros.
- **Cobertura:** 61/100 operações com Tool; 39 seguem sem execução MCP. São 27 Tools de negócio (14 leitura e 13 escrita), 29 Tools totais incluindo status e catálogo informativo.
- **Testes:** typecheck, 65 testes unitários, build, inventário e smoke MCP autenticado passaram. O teste sintético do filtro restaurou o estado em `finally`. O smoke autenticado confirmou as Tools/leituras; chamadas de escrita sem `confirm` foram recusadas localmente.
- **POST live:** nenhum filtro de escopo foi alterado no Congres; resposta e permissões dos sete POSTs permanecem sem validação. Teste ao vivo requer aprovação do usuário antes de mudar o filtro da sessão.
- **Remoto:** nenhum push GitHub, deployment Vercel ou dado de negócio alterado.

## Painel de desempenho do modelo — 2026-12-01

- **Tool reutilizada:** `congres_get_page_structure` agora cobre também `/performance/model/dashboard`; não foi criada Tool adicional.
- **Limite e saída:** teto de 4 MB somente para esse GET fixo; demais respostas continuam limitadas a 1,5 MB. A saída mostra título, colunas/campos e contagem de linhas, sem valores, IDs, CSRF ou HTML.
- **Cobertura:** 62/100 operações habilitadas e 38 restantes; continuam 27 Tools de negócio (14 leitura e 13 escrita).
- **Validação:** typecheck e 66 testes unitários passaram; fixture grande validou o limite específico e a minimização; `npm run build`, inventário e OpenAPI passaram; smoke MCP autenticado leu as sete páginas estruturais; Graphify foi atualizado incrementalmente para 380 nós e 902 arestas.
- **Escritas:** nenhum POST de negócio foi enviado e nenhum dado do Congres foi alterado.

## Integração local e nova leitura de contratos — 2026-12-01

- A branch local `master` contém a integração dos commits `b76e2e5` e `da027ea`, além dos commits anteriores do harness/MCP. Não existe branch de feature pendente para merge. O remoto `origin/master` permanece sem atualização porque a instrução vigente é não publicar.
- `.env.vercel` foi montado a partir das variáveis seguras já disponíveis (`USUARIO_CONGRES`, `PASSWORD_CONGRES`) e inclui `MCP_ACCESS_TOKEN` aleatório e `MCP_ALLOWED_ORIGINS` vazio. Está ignorado pelo Git e com modo `600`; não contém valores registrados em documentação. Não houve vínculo nem deployment Vercel.
- Nova leitura autenticada GET do projeto de teste confirmou detalhe e formulário de edição acessíveis. O detalhe não tem formulários nem controles de etapas/itens; os caminhos `create-step`, `update-step`, `delete-step`, `re-order` e `delete-item` seguem sem contexto/resposta suficiente e desabilitados.
- `/user/managers` respondeu HTTP 200 como JSON que encapsula HTML de opções, mas o contrato semântico dos valores permanece desconhecido. `/user/list-permission` sem `id` retornou HTTP 400; a rota é ligada por `id` no índice, mas não foi possível obter schema de permissões sem selecionar outra conta. Não expor dados de terceiros.
- `/mail-template/create` havia retornado HTTP 403 e sem formulário. A área permanece bloqueada pelo acesso observado.
- Inventário atualizado com os parâmetros `id` de permissões e o método GET do seletor de gerentes. A cobertura não mudou: 62/100 operações, 27 Tools de negócio e 38 operações sem Tool.
- Nenhum POST de negócio, alteração real, push GitHub ou deployment Vercel foi executado. Validações anteriores de typecheck, 66 testes, build e smoke permanecem válidas para o checkpoint funcional; a geração do inventário foi repetida após a correção de metadados.

## Preparação do deploy Vercel — 2026-12-01

- Após autorização do usuário para subir na Vercel, a CLI foi autenticada por fluxo OAuth. A conta só encontrou um escopo Hobby; não havia projeto correspondente. Foi criado `congres-mcp`, configurado como Next.js, sem domínio ou integração Git associados.
- As variáveis `USUARIO_CONGRES`, `PASSWORD_CONGRES` e `MCP_ACCESS_TOKEN` foram armazenadas como secrets somente no ambiente Preview. Nenhum valor foi registrado aqui. `.vercelignore` passou a excluir arquivos `.env*`, harness, documentação e testes. `vercel deploy --dry` detectou Next.js, listou 17 arquivos e confirmou a exclusão do `.env.vercel` e Skills.
- A CLI recusou o primeiro deploy Preview e informou que o primeiro deploy deste projeto é obrigatoriamente Production. Nenhum deployment foi criado; Production ainda não tem variáveis.
- Esse checkpoint foi atualizado após o usuário autorizar Production; o estado final está registrado abaixo.

## Deployment Production Vercel — 2026-12-01

- O usuário autorizou o primeiro deploy Production. As três variáveis (`USUARIO_CONGRES`, `PASSWORD_CONGRES`, `MCP_ACCESS_TOKEN`) foram adicionadas como secrets de Production e o deployment terminou `READY`.
- URL estável: `https://congres-mcp.vercel.app`. URL do deployment: `https://congres-rfj4k7xon-a1b3rt0m3rcad0s-projects.vercel.app`.
- Verificação remota via proxy: health HTTP 200 com `no-store`; chamada ao MCP sem bearer retorna 401; initialize e `tools/list` retornam 200 no protocolo `2025-06-18`, com 29 Tools. `congres_accessible_capabilities` passou por GET autenticado, retornando 30 rotas visíveis, 100 operações e seis grupos. Nenhuma Tool de escrita foi chamada.
- `MCP_ALLOWED_ORIGINS` permanece vazio; clientes MCP que enviem `Origin` precisarão ter a origem autorizada nessa variável. Chamadas sem `Origin` passaram.
- O token não foi copiado para arquivos versionáveis nem para este estado. `.env.vercel` continua ignorado pelo Git e com modo `600`.
- Nenhum push GitHub ou alteração de negócio foi executado.

## Migração da autenticação MCP para OAuth — 2026-12-01

- O usuário escolheu Auth0 por meio de screenshot do painel. O screenshot exibe um Client Secret legível; ele foi tratado como comprometido e não foi copiado para código, logs ou arquivos. O usuário foi orientado a rotacioná-lo. Como o app mostrado é SPA, o servidor MCP não precisa armazenar esse segredo; o fluxo usa PKCE.
- A descoberta OIDC pública do tenant anuncia authorization/token endpoints, JWKS, clientes públicos (`none`) e PKCE `S256`; não anuncia `registration_endpoint` no estado atual. Portanto, a integração usa um cliente OAuth pré-cadastrado, sem pressupor DCR.
- O checkout substituiu a verificação do token estático pelo gate JWT Auth0 (RS256, issuer, audience igual a `MCP_RESOURCE_URI`, `azp` ou `client_id` igual ao app permitido, expiração e scope `mcp:access`), adicionou `/.well-known/oauth-protected-resource` e atualizou o challenge `WWW-Authenticate` com a URL de metadados.
- A aplicação Auth0 mostrada tem uma API com scope `mcp:access` concedido ao app. O usuário confirmou o **Resource Parameter Compatibility Profile** ativo. O usuário forneceu o Client ID copiado do painel; a primeira transcrição usada havia sido rejeitada pelo Auth0 como `Unknown client`. Limite as conexões/usuários Auth0 ao operador autorizado.
- Após receber o ID corrigido, `MCP_OAUTH_CLIENT_ID` foi atualizado em Production e um deployment novo foi publicado: `dpl_7T6Cg9FTQNjJfigyDdAcznVupbSk`, estado `READY`, alias `https://congres-mcp.vercel.app`. `MCP_OAUTH_ISSUER`, `MCP_OAUTH_CLIENT_ID` e `MCP_RESOURCE_URI` estão em Production; `MCP_ACCESS_TOKEN` foi removido; credenciais upstream foram preservadas.
- Verificação remota: Protected Resource Metadata retorna HTTP 200 e aponta para Auth0, resource `/api/mcp` e scope `mcp:access`; acesso ao MCP sem token retorna HTTP 401 com `WWW-Authenticate` e o endereço dos metadados. Uma requisição de autorização sem credenciais ao endpoint Auth0, usando o ID corrigido, avançou para a página de login HTTP 200 em vez de `Unknown client`; não foi enviado login, consentimento, código ou token. A implantação não publicou código no GitHub.
- `npm run test:unit` passou com 65 testes; `npm run typecheck` passou; o build da Vercel terminou `READY`. Ainda é necessário substituir o Client ID no formulário do ChatGPT pelo ID copiado do painel e concluir o login; nenhum token válido do usuário foi verificado, então a conexão autenticada ainda não está confirmada.
- Pendências de segurança antes de conectar: a captura do painel expôs um Client Secret; ele não foi usado e precisa ser rotacionado/desativado se ainda ativo. Outra captura mostrou acesso amplo do app ao Auth0 Management API; revogue esse grant e mantenha somente o acesso do app ao recurso Congres MCP com `mcp:access`. O Auth0 apenas autentica o acesso ao MCP: as Tools continuam operando com a conta upstream Congres configurada no servidor.
- `jose` 6.2.19 foi adicionado para validar JWT; `npm audit --omit=dev` encontrou 0 vulnerabilidades. Graphify foi atualizado para 391 nós e 928 arestas.

## Atualização de título de projeto por ID — 2026-12-01

- `congres_update_project` aceita `projectId` numérico, `newName` validado como texto simples e mantém `projectName` como forma antiga de identificar um projeto com título único. Se ambos ID e título forem enviados, o MCP confere que apontam para o mesmo registro. `confirm: true` continua obrigatório.
- O método atualiza o campo observado `Project[name]`, preserva os outros campos, evita POST quando a alteração já está aplicada e faz read-back de detalhe/formulário pelo mesmo ID. Título novo pode ser igual ao de outro projeto. A verificação não depende da busca por título depois da renomeação; o ID exibido na página de detalhe também precisa coincidir com o solicitado.
- Fixtures cobrem renomeação por ID com título final já usado por outro registro, repetição idempotente, ID inválido, discordância entre ID/título e detalhe com ID divergente. Nenhuma chamada de escrita foi enviada ao Congres e nenhum projeto real foi alterado.
- Validações: 68/68 testes unitários; `npm run typecheck`; `npm run build`. Graphify incremental code-only atualizado para 393 nós e 922 arestas.
- Após a autorização anterior do usuário para Production, o deployment final `dpl_5TS9j9wGaweYthXBCWrvhexMLZYH` terminou `READY` no alias `https://congres-mcp.vercel.app`. Health e Protected Resource Metadata retornaram HTTP 200; `/api/mcp` sem autenticação retornou 401 com challenge OAuth.
- A chamada MCP `tools/list` com OAuth válido não foi feita nesta etapa. O cliente ChatGPT deve atualizar ou reconectar ao servidor para carregar o schema novo. Nenhum push GitHub foi feito.

## Setor responsável nos projetos — 2026-12-01

- `congres_search_projects` agora aceita o rótulo exato de setor em `sector`, sozinho ou combinado com texto, situação e tag. A Tool resolve o ID no formulário autenticado atual a cada chamada e não expõe esse ID.
- Os resultados de busca, os detalhes e as visões de projeto incluem o rótulo do setor observado na linha ou breadcrumb. Setores ausentes ou ambíguos retornam `null`; tarefas não ganham o campo de setor.
- Fixtures cobrem `GAB`, `Banco de Projetos`, combinação de filtros, setor inexistente e nome ambíguo. GETs autenticados reais confirmaram o setor de Rua João da Matta Souza - TESTE e Rua Adelino Agustinho da Silveira tanto na busca quanto no detalhe. Nenhuma escrita foi feita.
- Validação: 71/71 testes unitários, `npm run typecheck`, `npm run build`, verificação sintática do smoke, `git diff --check` e parse do OpenAPI passaram. Graphify incremental code-only: 399 nós e 957 arestas.
- Após o login Vercel por dispositivo, o projeto correto foi confirmado e `dpl_EcezWURXoBZUX8FQiqWgkRdDx5F7` foi publicado em Production com estado `READY`, alias `https://congres-mcp.vercel.app`.
- Verificações públicas: `/api/health` e Protected Resource Metadata HTTP 200; `/api/mcp` sem token HTTP 401 com challenge OAuth e scope `mcp:access`. `tools/list` autenticado não foi executado por falta de token OAuth de teste; o cliente ChatGPT pode precisar reconectar para atualizar o schema.
- Durante a verificação, três chamadas paralelas de `vercel curl` criaram três Protection Bypass secrets. Todos foram confirmados como criados nesta execução; dois foram revogados pela API. A Vercel recusou revogar a terceira chave (HTTP 400), exigindo que um bypass seja configurado como `VERCEL_AUTOMATION_BYPASS_SECRET` nos deployments. Essa variável não foi adicionada, e o valor da chave restante não foi exibido nem copiado. Revisar em Project Settings → Deployment Protection.

## HTML rico nas descrições de projetos — 2026-12-01

- GET autenticado confirmou `Project[body]` como textarea enviado por URL-encoded e observou marcação real de texto, lista, separadores, cor e realce. Nenhum editor JavaScript é necessário para essa integração.
- `congres_create_project` aceita exatamente um campo de descrição simples ou `descriptionHtml`; `congres_update_project` aceita `descriptionHtml` como substituição completa. `congres_get_project_details` inclui a representação HTML segura para os agentes inspecionarem ou reutilizarem estilos.
- Sanitização allowlist preserva tags de formatação e CSS de cor, fundo, fonte, alinhamento e espaçamento; remove elementos ativos, eventos, URLs e CSS não permitido. O UPDATE verifica a descrição textual e HTML por GET independente; mudança somente de estilo não é tratada como no-op. Alterações apenas de título preservam o HTML existente.
- Fixtures cobrem criação rica, edição rica, cor, fundo, listas, margem, remoção de conteúdo ativo e read-back. Nenhuma escrita real no Congres foi executada nesta etapa, conforme a regra de aprovação prévia.
- Validação nesta etapa: 78/78 testes unitários, `npm run typecheck`, `npm run build`, `node --check scripts/smoke.mjs`, parse do OpenAPI e `git diff --check` passaram. Graphify foi atualizado incrementalmente (412 nós, 992 arestas).
- `tools/list` autenticado não foi executado por ausência de `MCP_OAUTH_TEST_TOKEN`; criação e edição foram verificadas por fixtures e o MCP compila com os schemas atualizados.
- Nenhum POST real foi enviado ao Congres, conforme a regra de aprovação explícita para alterações em projetos reais.
- Production `dpl_C1dFUVKzAYzVsz5GcDojftscqpXP` terminou READY e foi associado ao alias `https://congres-mcp.vercel.app`. Health e metadados OAuth retornaram HTTP 200; o endpoint MCP sem token retorna HTTP 401 com o challenge `mcp:access`. A lista `tools/list` autenticada continua sem smoke por ausência de token OAuth de teste.

## Gerentes de projetos e setor Banco de Projetos — 2026-12-01

- `congres_search_projects` aceita `manager` pelo rótulo exato, resolve o ID no filtro atual `ProjectSearch[user_id][]` e combina o gerente com os demais filtros. A lista não passa a expor dados de gerente.
- `congres_get_project_details` faz GET do detalhe e do formulário de edição do mesmo ID e retorna `managerName` da opção selecionada; formulário sem gerente identificável falha fechado.
- `congres_update_project` aceita `manager`, resolve uma opção atual, consulta por GET se o gerente tem acesso ao escopo existente, preserva o escopo e verifica o gerente por read-back do mesmo ID. Para projetos no Banco de Projetos, só permite atribuir Hecson Rodovalho Faria. Criações nesse setor aplicam a mesma regra para todos os tipos e rejeitam Alberto da S. Mercado.
- Fixtures sintéticas cobrem filtros por gerente, leitura do gerente, alteração e read-back, incompatibilidade de escopo e regra de criação por tipo. Nenhuma busca autenticada por gerente nem POST de atualização/criação foi executado no Congres; nenhum projeto ou gerente real foi alterado.
- Validação: 84/84 testes unitários; `npm run typecheck`; `npm run build`; `npm run docs:inventory`; `node --check scripts/smoke.mjs`; parse do OpenAPI e `git diff --check`. Graphify incremental code-only: 416 nós e 1.015 arestas; a consulta do grafo localizou os fluxos search/details/create/update e as funções de parse de formulário.
- Production deploy autorizado anteriormente: `dpl_HS45B5RhnxKsapRuyxNTW9xwQg4B`, estado `READY`, alias `https://congres-mcp.vercel.app`. Health HTTP 200, Protected Resource Metadata HTTP 200 e `/api/mcp` sem autenticação HTTP 401. O smoke autenticado `tools/list` não foi feito porque não há token OAuth de teste nesta sessão; ChatGPT precisa atualizar/reconectar para consultar o schema novo.
- Nenhum push GitHub foi feito. Nenhuma credencial, token ou dado real foi adicionado aos arquivos versionáveis.

## Transferência de setor e gerente de projetos — 2026-12-01

- `congres_update_project` agora aceita `scope` pelo rótulo exato do setor e permite enviar `manager` junto com `scope`. A Tool valida as opções atuais, consulta por GET os setores permitidos ao gerente de destino, exige Hecson Rodovalho Faria para Banco de Projetos e confirma setor e gerente por GET no mesmo ID.
- A edição usa um único POST do formulário existente, preserva os campos e tags atuais que não foram solicitados, exclui anexos e não chama rotas de documentos/tarefas. Nenhuma cópia é criada. Fixtures cobrem transferência combinada, mudança de setor isolada, setor não permitido, gerente não permitido para Banco, campos/tags preservados e read-back.
- Os projetos reais IDs 85, 105, 106, 108, 110, 113 e 117 não foram consultados nem alterados nesta etapa. Nenhum POST foi enviado ao Congres; os testes usaram apenas fixtures sintéticas.
- Validação: 87/87 testes unitários; `npm run typecheck`; `npm run build`; `node --check scripts/smoke.mjs`; parse de `docs/openapi.yaml`; `git diff --check`. Graphify incremental code-only: 416 nós e 1.015 arestas.
- Deploy Production `dpl_2mboGAirHErjXX5Zr93hEdHVwufk` ficou `READY` em `https://congres-mcp.vercel.app`. Health e metadados OAuth retornaram HTTP 200; `/api/mcp` sem token retornou HTTP 401. Não havia token OAuth de teste para consultar `tools/list` autenticado; o ChatGPT pode precisar atualizar ou reconectar para carregar o schema novo.
- Nenhum push GitHub foi feito. Nenhuma credencial foi adicionada a arquivos versionáveis.

## Parser de título e ID zero-padded — 2026-12-01

- A busca de projetos mostrava `#085`, enquanto a rota de detalhe usa `id=85`. O parser tratava esses textos como IDs diferentes, mantendo metadados no título e rejeitando o detalhe apesar de ser o mesmo registro.
- Normalizei IDs numéricos removendo zeros à esquerda na comparação e usei o ID exibido para remover do título o sufixo de listagem/detalhe. A verificação de identidade do detalhe continua falhando de forma segura quando os IDs canônicos divergem.
- Fixture nova cobre busca, leitura de detalhe e resolução pelo título exato com ID `85` exibido como `085`, além da ausência de POST. `docs/coverage.md`, `docs/discovery.md` e `ACCEPTANCE.md` registram a correção e a evidência.
- Leitura autenticada GET em Production: busca por `Pavimentação da Rua Marcelino Jovino Rodrigues — Trecho 1`, detalhe por ID `85` e resolução pelo título exato retornaram o mesmo projeto, o título sem metadados, setor `SEINF` e gerente `Hecson Rodovalho Faria`. Nenhuma escrita foi enviada; o projeto ID 185 não foi consultado nem alterado.
- Validação: 88/88 testes unitários; `npm run typecheck`; `npm run build`; sintaxe do smoke; parse do OpenAPI; `git diff --check`. Graphify incremental code-only: 418 nós e 1.020 arestas.
- Deployment Production `dpl_GeHLi5CCPS9dnmie8UwShBnEEvs1` terminou `READY`, alias `https://congres-mcp.vercel.app`. Health e Protected Resource Metadata HTTP 200; MCP sem bearer HTTP 401 com challenge OAuth esperado. Não houve mudança no schema das Tools, então não é necessário reconectar para esta correção de parser.
- Logs Vercel dos últimos 10 minutos: nenhum registro de erro. A consulta de 1 hora não estava disponível no plano Hobby. Nenhum push GitHub foi feito.

## Upload e download de arquivos de projetos — 2026-12-01

- O formulário autenticado configura `Attachment[files][]`, `POST /attachment/upload`, `Attachment[target_id]`, `Attachment[module]=project` e `Attachment[tmp]=false`. O `fileinput` atual aceita 24 extensões, até 100 anexos e 102400 KB por arquivo. O limite da Tool permanece em 2.500.000 bytes para cada upload ou download.
- O MCP implementa `congres_get_project_files` (metadados/limites, sem seguir links), `congres_download_project_file` (somente ID listado para o projeto consultado) e `congres_upload_project_file` (um arquivo, nome sem duplicidade, extensão permitida e confirmação explícita). Upload e download usam conteúdo Base64/Resource MCP e o upload confirma tamanho e bytes por GET de read-back.
- Teste vivo aprovado pelo usuário: criou o projeto temporário `MCP FILE TESTE 2026-12-01-7F3A`, enviou `mcp-file-probe.txt` com conteúdo sintético, confirmou a listagem e o download byte a byte e excluiu o projeto. A busca autenticada final encontrou zero projetos com esse título. A exclusão do projeto deixou o arquivo acessível; o frontend mostrou `POST /attachment/delete?id=…` e o POST de limpeza do anexo de teste respondeu HTTP 200. O GET autenticado posterior desse arquivo retornou HTTP 403; nenhum arquivo de projeto real foi aberto ou baixado. Nenhuma Tool de exclusão de anexo foi exposta porque a resposta do endpoint não confirmou semanticamente a exclusão.
- O inventário agora contém 104 operações/90 caminhos: 65 com Tool, 39 sem Tool. A exclusão de anexo fica mapeada como POST sem execução MCP; evidência de resposta HTTP 200 tem schema desconhecido.
- O limite do endpoint MCP que antes rejeitava corpos acima de 64 KB foi elevado para 4.000.000 bytes para suportar a Base64 do upload, com teto explícito. Teste unitário confirma payload de arquivo de 3.333.336 caracteres aceito e corpo acima do teto rejeitado.
- Validação final: 95/95 testes unitários, `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs` e `git diff --check` passaram. Graphify code-only foi atualizado incrementalmente (443 nós, 1.084 arestas).
- Deploy Production Vercel autorizado: `dpl_7jTfSUmXmNudnEaZc6m6FdvajPH3` está READY em `https://congres-mcp.vercel.app`. Health e Protected Resource Metadata retornaram HTTP 200; `/api/mcp` sem token retornou HTTP 401 com o challenge OAuth `mcp:access`. O scan de erros runtime dos últimos 15 minutos não encontrou registros. A CLI autenticada e o dry run confirmaram projeto `congres-mcp` e 19 arquivos de origem, incluindo a Tool e o limite de corpo, sem `.env`.
- O smoke autenticado `tools/list` não foi executado porque não há `MCP_OAUTH_TEST_TOKEN` no ambiente. Nenhum token foi solicitado ou copiado; ChatGPT pode precisar atualizar/reconectar ao MCP para recarregar o schema. Nenhum push GitHub foi feito.

## Diretório de usuários, perfis e permissões — 2026-12-03

- O inventário de usuários tem 16 operações em `/user/index`, `/user/create`, `/user/view`, `/user/update`, `/user/list-permission`, `/user/add-permission-preflight`, `/user/del-permission`, `/user/delete`, `/user/send-email` e `/user/managers`. Onze estão habilitadas em oito Tools MCP; cinco ficam documentadas sem execução (exportação, exclusão de conta, remoção de permissão, envio de email e atribuição de gerentes).
- `congres_search_users` lista ou filtra o diretório em páginas de dez: nome, email, CPF, setor e status são filtros opcionais; a resposta contém somente ID, nome, email, setor e status. A exportação em massa continua indisponível.
- `congres_get_user_details` lê o detalhe e o formulário GET de uma conta específica, retornando CPF, email, setor, status, telefones, cargo, cidade, aniversário, dados do assessor e observações. Senha, avatar, token e CSRF não são lidos ou retornados.
- As outras Tools são `congres_get_user_create_fields`, `congres_get_user_permissions`, `congres_update_user_permission`, `congres_get_user_manager_options`, `congres_create_user` e `congres_update_user`. O seletor de gerentes retorna somente a contagem de candidatos e os módulos, sem uma lista nominal.
- Cadastro/edição cobrem campos de perfil exceto senha e avatar. Alteração de permissão seleciona uma combinação observada e confirma os três valores por GET. Escritas exigem `confirm: true` e autorização explícita para a conta/valores exatos; cada fluxo envia no máximo um POST e não repete uma tentativa incerta.
- Nenhuma escrita de usuário foi feita neste ciclo. A exclusão, remoção de permissão, email, exportação e atribuição de gerentes continuam não executáveis porque método, efeito ou confirmação de read-back não estão suficientemente demonstrados.
- Estado consolidado naquele checkpoint: 111 operações em 92 caminhos, 75 operações associadas a Tools MCP e 36 sem Tool; 38 Tools de negócio (21 leitura, 17 escrita), mais status e inventário. A seção seguinte registra o estado atualizado.
- Validação: `npm run docs:inventory`, `npm run typecheck`, `npm run build`, parse OpenAPI 3.1 (58 paths), `node --check scripts/smoke.mjs` e `git diff --check` passaram. A suíte de testes não foi executada. Graphify code-only incremental: 504 nós, 1296 arestas; 22 documentos foram deliberadamente ignorados.
- Vercel Production: deployment `dpl_EN44dUXJKsbvwAzt3Rpki2nrkj3R` está `READY`, alias `https://congres-mcp.vercel.app`. O dry run do projeto `congres-mcp` confirmou 19 arquivos e excluiu `.env.vercel`. Health e Protected Resource Metadata retornaram HTTP 200; `/api/mcp` sem token retornou HTTP 401 com challenge OAuth `mcp:access`. Não foi possível consultar `tools/list` sem token OAuth de teste; atualizar/reconectar o cliente ChatGPT para carregar o novo schema.

## Histórico de primeiro e último acesso — 2026-12-03

- GET autenticado em `/user/index` confirmou que o painel exibe status cadastral e, em uma linha secundária, `Nunca acessou` ou data/hora local no formato `dd/mm/aaaa HH:mm:ss`.
- `congres_search_users` agora separa esses campos em `hasLoggedIn` e `lastAccessAt`; `congres_get_user_details` inclui os mesmos dados ao resolver um perfil específico. Um formato desconhecido resulta em `null`, sem inferir que a conta nunca acessou nem converter o fuso.
- O parser foi conferido em duas páginas lidas por GET. Nomes, CPFs e emails não foram gravados em documentação nem em artefatos; a lista pedida foi montada em memória e reportada ao usuário.
- A Tool existente `congres_create_user` já atende ao cadastro; nenhuma conta foi criada ou alterada neste ciclo.

## Pesquisa remota de cidades no cadastro — 2026-12-03

- A página `/user/create` carrega cidades por Select2 remoto em `GET /city/find?q=…`; o mínimo observado é três caracteres e a resposta é `results[{text,id}]`.
- `congres_get_user_create_fields` aceita `cityQuery` para mostrar rótulos encontrados. Sem termo, retorna `cities: []`, pois o HTML contém apenas um placeholder; IDs internos nunca aparecem na resposta MCP.
- `congres_create_user` e `congres_update_user` resolvem a cidade solicitada por rótulo exato usando a rota observada, antes do POST, e preservam confirmação explícita, tentativa única e read-back independente.
- Teste local sintético exerceu consulta de opções, criação simulada com o ID resolvido e read-back do perfil. Nenhuma conta real foi criada ou alterada.
- Inventário atualizado: 112 operações em 93 caminhos; 76 operações têm Tool, 36 seguem sem Tool. O total de Tools de negócio continua 38.
- Validação: 98/98 testes unitários, typecheck, build, OpenAPI YAML (59 caminhos), sintaxe do smoke e diff check passaram. Graphify code-only: 511 nós, 1317 arestas.
- Vercel Production: deployment `dpl_dXZKnUWJSjU8uAtWTbFw6Qt5uVPJ` `READY` em `https://congres-mcp.vercel.app`. Health e metadados OAuth retornaram 200; `/api/mcp` sem token retornou 401 com challenge `mcp:access`. Erros runtime nos últimos 30 minutos: zero. O smoke autenticado `tools/list` não pôde ser executado sem token OAuth de teste; o cliente ChatGPT pode precisar recarregar os schemas.
- Dry run confirmou projeto `congres-mcp`, 19 arquivos e exclusão de `.env.vercel`. Nenhuma escrita no Congres foi feita.

## Total de projetos na busca — 2026-12-03

- `congres_search_projects` agora retorna `totalCount` separado de `count`. O parser lê o resumo “Exibindo … de … itens” da listagem HTML para os filtros ativos e usa `null` quando esse resumo não estiver presente ou reconhecível; `hasMore` continua indicando páginas seguintes.
- Uma leitura autenticada GET da página 1, sem filtros, retornou `count: 10`, `totalCount: 497` e `hasMore: true`, igual ao total mostrado na tela. Foram inspecionados somente o resumo/paginação; nenhum título foi exibido ou gravado e nenhuma escrita foi executada.
- Schema MCP, `docs/tools.md` e `docs/openapi.yaml` foram atualizados. Typecheck, build e Graphify incremental passaram. A suíte de testes não foi executada.
- Deployment Production `dpl_5hjL348ycXCpN5LUdCYjHtbUMEDt` terminou `READY` e atualizou `https://congres-mcp.vercel.app`; `/api/health` retornou HTTP 200 e `/api/mcp` sem autenticação HTTP 401. Não havia token OAuth de teste para consultar `tools/list` autenticado.

## Tools de ocorrência e exclusão de anexos — 2026-12-03

- GET autenticado do formulário de edição do projeto 189 confirmou no widget os campos existentes e um controle `/attachment/delete?id=<fileId>` por anexo. A remoção envia POST com `key=fileId`; a Tool nova relê a lista e só declara sucesso quando o ID some. A resposta HTTP upstream continua sem schema conhecido; essa nova rotina ainda não foi exercitada com um arquivo descartável.
- GET autenticado `/note/add?module=project&target=<projectId>&type=ocurrence` retornou HTTP 200 e um formulário POST com `_csrf` e `ProjectNote[body]`. `congres_add_project_occurrence` valida a rota e campos, envia no máximo uma vez e tenta encontrar o texto exato numa leitura independente. A página do projeto inspecionada não expõe uma lista de ocorrências; a confirmação real de read-back está pendente e não houve POST.
- O servidor registra agora 40 Tools de negócio (21 leitura, 19 escrita), com 78/112 operações associadas a Tools e 34 sem Tool MCP. As operações de etapas continuam sem Tool: o detalhe GET não revelou uma lista de IDs de etapas nem o formato de `order`/`delete-item`; não foi inferido contrato.
- `docs/api-inventory.md`, `docs/tools.md`, `docs/openapi.yaml`, `docs/discovery.md` e `docs/coverage.md` foram atualizados. `npm run typecheck`, `npm run build`, `npm run docs:inventory`, parse do OpenAPI 3.1 (61 paths), `git diff --check` e Graphify code-only passaram. Nenhum teste foi adicionado ou executado e nenhum POST de negócio foi enviado nesta etapa.
- A CLI da Vercel não está instalada nesta instância; esse código ainda não foi publicado em Production.

## Associação do inventário completo a Tools MCP — 2026-12-03

- Revisei as 112 operações preservadas em 93 caminhos e associei cada entrada a uma Tool MCP com tipo de cobertura explícito: direta, equivalente, alternativa limitada ou somente catálogo.
- As 95 operações executáveis ficam associadas a 48 Tools de negócio. A exportação em massa de usuários tem somente a alternativa limitada `congres_search_users`. As 16 operações sem execução ficam ligadas a `congres_accessible_capabilities`, cada uma com o motivo documentado; nenhuma entrada ficou sem associação.
- O gerador `scripts/export-api-inventory.mjs` agora valida que todas as associações referenciem Tools realmente registradas em `app/api/mcp/route.ts`, que não haja operações sem associação e que o tipo de cobertura concorde com `mcpEnabled`.
- Atualizei `docs/api-inventory.md`, `docs/tools.md`, `docs/coverage.md`, `docs/site-map.md`, `docs/discovery.md`, `docs/validation.md` e a contagem no `AGENTS.md`. Corrigi descrições antigas sobre clone de rotina, ações administrativas de usuário e remoção de anexos.
- Validação: `npm run docs:inventory`, `npm run typecheck` e `git diff --check` passaram. Graphify code-only atualizou o grafo para 569 nós e 1.510 arestas. Nenhuma suíte de testes ou smoke foi executada.
- Nenhuma chamada de escrita foi enviada ao Congres, nenhum deployment foi feito e o ambiente Production não foi atualizado.

## Status de entrega independente da situação do projeto — 2026-12-04

- Removi a validação que exigia que `Status:` dentro da descrição coincidisse com a situação geral cadastrada. A descrição aceita um status de entrega livre e não vazio, incluindo `Status: PENDENTE — Prazo de entrega: 15/01/2027`.
- `congres_update_project.status` agora altera somente a situação geral. Quando a descrição inteira é substituída, uma linha `Status:` explícita é preservada independentemente; se estiver ausente, mantém-se a convenção de inserir a situação atual ou solicitada como padrão. Alterações estruturadas na descrição também preservam essa linha.
- Mantive sanitização de HTML e validação de conteúdo. Atualizei as descrições da Tool, documentação, AGENTS e expectativas existentes do comportamento.
- Não enviei nenhuma requisição ao Congres, não alterei registros nem fiz deployment. `npm run typecheck` e `git diff --check` passaram; Graphify code-only foi atualizado incrementalmente para 570 nós e 1.509 arestas. A suíte de testes não foi executada.

## Publicação do status de entrega desacoplado — 2026-12-04

- Autentiquei a CLI Vercel desta instância e confirmei o projeto `congres-mcp` e o alias `congres-mcp.vercel.app` antes do deploy. O dry run contou 20 arquivos e confirmou que `.env*`, `.agents`, documentação, testes e dados de progresso foram excluídos do upload.
- O build local `npm run build` passou. A implantação Production `dpl_BC9K9zhtr8QU9HjbHDjo739cLdvp` ficou `READY` e foi promovida para `https://congres-mcp.vercel.app`.
- Verificação pública pós-deploy: `/api/health` HTTP 200; `/.well-known/oauth-protected-resource` HTTP 200 com audience e scope MCP esperados; GET não autenticado em `/api/mcp` retorna HTTP 401 com challenge OAuth `mcp:access`, como esperado. `vercel inspect` do alias aponta para o deployment novo. A consulta filtrada de logs do deployment não encontrou erros nos cinco minutos observados.
- Nenhuma chamada foi enviada ao Congres e nenhum registro foi alterado. O deploy partiu do checkout local; o projeto Vercel ainda não tem repositório Git conectado.

## Transferência de anexos grandes via URL temporária — 2026-12-04

- O formulário do Congres reporta dinamicamente o limite atual por arquivo (102400 KB no HTML observado), mas `congres_upload_project_file` rejeitava tudo acima de 2.500.000 bytes e exigia que o binário viesse inline em Base64. O endpoint MCP limita o JSON-RPC a 4.000.000 bytes; aumentar somente o campo Base64 não resolveria PDFs maiores.
- A implementação anterior aceitava exatamente uma origem: Base64 inline até 2.500.000 bytes, ou `sourceUrl` HTTPS temporária cujo hostname exato precisava constar em `CONGRES_UPLOAD_SOURCE_HOSTS`; esse mecanismo foi removido em 2026-12-04. O servidor busca a origem sem cookies/credenciais, bloqueia redirects, respeita o limite atual do formulário, grava em arquivo temporário, envia multipart e compara tamanho/SHA-256 por GET após o upload. O POST não é repetido automaticamente e o arquivo temporário é apagado no `finally`.
- `congres_get_project_files` informa também o tamanho máximo em bytes. A rota MCP permite até 300 segundos, alinhada ao máximo Hobby documentado pela Vercel com Fluid Compute. O limite de download pela resposta MCP permanece separado em 2.500.000 bytes.
- Na versão anterior, `.env.example`, `AGENTS.md` e docs registravam o fluxo com allowlist. Referências locais do ChatGPT/caminhos locais não podem ser lidas por uma função remota; o cliente precisa enviar uma URL temporária pública.
- Nenhum arquivo real foi acessado ou enviado; nenhum POST chegou ao Congres nesta implementação anterior. A variável de allowlist exigida nessa versão foi removida posteriormente. `npm run typecheck`, `npm run build` e `git diff --check` passaram; a suíte de testes não foi executada. Graphify code-only foi atualizado incrementalmente para 578 nós e 1.524 arestas. Não houve deployment.

## Resposta do upload de anexo — 2026-12-04

- A pedido do usuário, enviei um TXT sintético de 63 bytes ao projeto Rua José Salvador Vieira (ID 591), capturando em memória a resposta real de `POST /attachment/upload` sem gravar seu corpo bruto.
- O Congres respondeu HTTP 200 `application/json` com `initialPreview`, `initialPreviewConfig`, `initialPreviewAsData` e `append`. `initialPreview` e `downloadUrl` apontaram para `/attachment/view?id=<fileId>` em `imbituba.congres.com.br`; o GET seguinte do formulário expôs a URL com `id` e `sh`. A resposta também incluiu uma URL de remoção e uma chave; seus valores não foram registrados.
- O `size` no JSON foi 0, embora o read-back autenticado da Tool tenha confirmado os 63 bytes e o SHA-256. A Tool atual descarta o JSON do POST e retorna o ID, nome, tamanho verificado e estado de verificação.
- Removi o anexo pela Tool de exclusão e fiz outro GET independente. O arquivo de prova não consta na lista; o projeto ficou com zero anexos. Nenhum campo do projeto foi alterado e não houve deployment.

## Reprodução XHR do frontend e teste de 100 MB — 2026-12-04

- A captura do usuário mostra `/attachment/upload` como POST XHR com `Accept: application/json, text/javascript, */*; q=0.01` e `X-Requested-With: XMLHttpRequest`, seguido do POST `/project/project/update?id=591` do botão Salvar. Um GET autenticado confirmou que o widget envia `Attachment[target_id]=591`, `Attachment[module]=project` e `Attachment[tmp]=false`; a página atual tem apenas o seletor de arquivos entre os campos Attachment. O upload já aparece na listagem antes de qualquer POST de atualização, portanto não enviei o segundo POST, que poderia regravar outros campos do projeto.
- Ajustei o POST multipart do MCP para reproduzir os cabeçalhos XHR capturados. O teste unitário focado no upload e `npm run typecheck` passaram.
- Os probes autenticados de 63 bytes e 10.000.000 bytes passaram; ambos foram lidos de volta com tamanho/SHA-256 verificados, excluídos e confirmados ausentes. Após cada teste, o projeto ID 591 continha somente o arquivo preexistente ID 81.
- O probe de 100.000.000 bytes, com `Accept`, `X-Requested-With`, sessão PHP, cookie CSRF, `X-CSRF-Token`, `Origin` e `Referer`, recebeu HTTP 401 `text/plain` do Envoy, com mensagem curta de falha de autenticação da integração de saída e sem `x-envoy-upstream-service-time`. Também houve probe de 104.857.600 bytes com HTTP 401. Nenhum probe foi anexado. A rejeição ocorre no caminho de egress do ambiente Cloud; não prova um limite do Congres.
- O `fetch` Node sem proxy falha com `ECONNREFUSED`; `NODE_USE_ENV_PROXY=1` permite GET autenticado 200 e os testes pequenos/médios. A Vercel usa outro caminho de rede, ainda não validado nesta sessão.
- `https://proof.ovh.net/files/100Mb.dat` respondeu HEAD 200 com tamanho declarado de 104.857.600 bytes. É uma origem pública de teste candidata; não foi baixada pelo MCP nem configurada na Vercel.
- A CLI Vercel desta instância não tem sessão ativa; o login por dispositivo está pendente. Nenhuma variável de Vercel ou deployment foi alterado.

## Validação de 100 MB pelo runtime Vercel — 2026-12-04

- A CLI Vercel foi autenticada pelo dispositivo e confirmou o projeto `congres-mcp`. Foi criada uma rota temporária somente em Preview, com token aleatório armazenado em `/tmp`, alvo fixo no projeto ID 591 e resposta sem conteúdo binário/credenciais.
- Um PDF sintético válido de exatamente 104.857.600 bytes foi gerado em streaming no runtime Preview e passado pelo fluxo de download temporário, arquivo temporário, multipart/XHR e read-back já implementado. O host real do Congres respondeu HTTP 500 `application/json` em `POST /attachment/upload`; o corpo bruto não foi registrado. O MCP não recebeu confirmação de anexo e não repetiu o POST.
- A rotina fez GETs de limpeza/verificação. Uma leitura autenticada independente posterior confirmou `attachmentCount: 1`, anexo ID 81 presente e nenhum arquivo com o marcador do teste. Assim, nenhum anexo de teste permaneceu e nenhum campo do projeto foi salvo ou alterado.
- Uma tentativa separada de obter 100.000.000 bytes em `speed.cloudflare.com` retornou status não 200 no Vercel antes do upload; nenhum POST ao Congres foi enviado nessa tentativa. O arquivo de 104.857.600 bytes de `proof.ovh.net` foi alcançável; o teste válido do limite usa um PDF sintético, sem depender de conteúdo aleatório com extensão PDF.
- O formulário do Congres continua reportando 102.400 KiB, mas o endpoint não aceitou o upload de um PDF válido desse tamanho. Não se pode afirmar que 100 MiB funcionem; a resposta 500 é do Congres e precisa de diagnóstico do lado do serviço (configuração de upload/tamanho ou erro interno). Nenhuma tentativa contornou o endpoint ou os controles de acesso.
- `npm run typecheck`, `npm run build` e `git diff --check` passaram. A rota temporária foi removida do checkout e os seis deployments Preview criados para o diagnóstico foram excluídos. Nenhuma variável Vercel ou deployment Production foi alterado.

## Validação de 100.000.000 bytes e limpeza final — 2026-12-04

- Um PDF sintético válido de exatamente 100.000.000 bytes foi gerado em streaming no runtime Vercel Preview e enviado pelo fluxo de upload ao endpoint real `imbituba.congres.com.br/attachment/upload`. A resposta foi HTTP 200; o read-back autenticado confirmou tamanho e SHA-256; o anexo foi excluído e confirmado ausente.
- Um GET independente final encontrou exatamente um anexo no projeto ID 591: o arquivo preexistente ID 81. Nenhum anexo sintético permaneceu e nenhum POST de atualização do projeto foi enviado.
- O tamanho de 100.000.000 bytes (100 MB decimal) está validado. O teste separado de 104.857.600 bytes (102.400 KiB, 100 MiB) recebeu HTTP 500 do Congres mesmo com PDF sintético; o máximo aceito pelo servidor é inferior ao limite declarado na interface ou depende de outra configuração. A causa exata não foi retornada em formato interpretável e não foi presumida.
- O teste em Preview interceptou uma origem `.invalid` e gerou os bytes localmente; não dependeu de uma URL externa de arquivo. Isso validou o limite binário e o caminho multipart, mas não habilita referências de arquivo reais em Production.
- Naquele momento a Production não tinha `CONGRES_UPLOAD_SOURCE_HOSTS` e a versão implantada ainda exigia a variável. A validação por URL pública foi implementada localmente mais tarde; este registro histórico não representa o código atual.
- Removi a rota e os tokens temporários e excluí os sete deployments Preview criados durante a investigação. `npm run typecheck`, `npm run build` e `git diff --check` passaram; a suíte completa não foi executada.


## URL de origem para upload sem allowlist — 2026-12-04

- Removi `CONGRES_UPLOAD_SOURCE_HOSTS` do `.env.example`, das instruções atuais e do schema/descrição da Tool. A Production já havia sido inspecionada e a variável não estava configurada. Nenhuma variável Vercel foi alterada nesta etapa.
- `congres_upload_project_file` agora valida URL HTTPS pública em cada chamada. O servidor resolve DNS A, bloqueia IPv4 privados/especiais, fixa o socket no primeiro IPv4 público validado (mitiga DNS rebinding), recusa redirects e nunca encaminha cookies ou credenciais à origem. Limites de tamanho, timeout, arquivo temporário, multipart ao Congres e read-back SHA-256 permanecem.
- Testes unitários verificam upload por URL temporária sem variável, bytes recebidos no read-back e bloqueio de IPs privados/literais antes de autenticar. O teste de integração sintético usa um transporte injetado e não envia arquivo real ao Congres.
- URLs que requerem login e referências locais do ChatGPT continuam indisponíveis ao endpoint remoto; o usuário precisa fornecer uma URL temporária HTTPS pública ou bytes pequenos via Base64. O limite de 100.000.000 bytes no Congres foi validado anteriormente; 104.857.600 bytes recebeu HTTP 500.
- Código ainda não foi implantado em Production; não foi realizada nova chamada externa de upload.
- `npm run typecheck`, `npm run build`, Graphify incremental e os quatro testes focados de upload passaram. O downloader novo também processou localmente 100.000.000 bytes sintéticos por streaming e confirmou tamanho/SHA-256 sem upload de negócio. A suíte completa teve duas falhas sem relação com upload: deduplicação de nomes de modelos de email e ordem alfabética esperada para rotas de menu. A tentativa de GET real de `proof.ovh.net` não pôde ser validada neste Cloud porque Node DNS direto retornou `ENOTFOUND`; não foi enviado arquivo ao Congres nem feito deployment.
## Checkpoint inicial — descoberta pública / Congres V2 — 2026-12-07 (histórico)

- O host autorizado imbituba.congres.com.br agora serve uma tela pública SPA com componentes Vue e helper Inertia. GET / redireciona para /login. O componente público usa a rota nomeada login.store e o browser observou POST /login com HTTP 302; a interface terminou novamente em /login. Isso diverge do cliente atual, que usa GET/POST /auth/login e rotas HTML V1.
- O bundle principal referencia 382 assets JavaScript distintos; 351 recursos JavaScript distintos apareceram na captura de rede. Nomes sugerem famílias de projetos, tarefas, usuários, tags, calendários, eventos, painéis, indicadores, contratos, documentos, rotinas, notificações, auditoria, tickets e processos. Esses nomes não confirmam endpoints nem operações.
- Correção da leitura inicial: os primeiros eventos CDP não mostraram os POSTs de login, mas o registro completo do Agent Browser revelou três submissões, todas com 302 para /login. A sessão não autenticou; não fiz novas tentativas após confirmar isso. Limpei e encerrei a sessão. Nenhum token, cookie, credencial, HAR ou dado pessoal foi salvo.
- O checkout contém 48 Tools de negócio V1 e duas auxiliares. Nenhuma foi migrada, removida ou validada contra V2. O inventário anterior de 112 operações/93 caminhos não representa cobertura V2.
- Validação local após manutenção não destrutiva do inventário V1: npm run test:unit passou (101/101), typecheck, build e git diff --check passaram em Node 24.22.3. A correção deduplica rótulos repetidos do catálogo de modelos de email; a expectativa da ação `pick` agora reflete o GET já declarado no inventário. Graphify incremental atualizou o grafo (588 nós, 1.545 arestas). Esses resultados não provam compatibilidade com V2.
- Naquele checkpoint, nenhuma escrita de negócio, alteração real, publicação GitHub ou deployment foi feita. O desktop compartilhado não estava exposto como ferramenta. A conclusão parcial sobre a falta de sessão foi substituída pelo checkpoint autenticado abaixo; não repetir logins rejeitados durante rate limit.

## Cliente de leitura V2 validado — 2026-12-07

- Usei somente `USUARIO_CONGRES`/`PASSWORD_CONGRES` e aliases disponíveis nos bindings seguros do ambiente; não reutilizei nem registrei o valor de senha enviado no chat. Uma autenticação V2 passou e GETs autenticados verificaram os contratos reais. Um HTTP 429 anterior foi respeitado; smokes posteriores de baixo volume passaram após cooldown.
- Adicionei `src/congres-v2.ts`, com login Inertia/CSRF, cookie jar somente em memória, cache de sessão de cinco minutos, origem HTTPS fixa, redirects same-origin, timeout, limite de resposta e erros sanitizados. Registrei 12 Tools somente de leitura em `app/api/mcp/route.ts`: busca/detalhe/opções para projetos, tarefas e usuários; diretórios paginados de setores e cargos; resumo de contagens da fila pessoal.
- As 12 Tools foram exercitadas por GET contra o Congres V2. A captura dinâmica trouxe 474 projetos, 11.083 tarefas e 35 usuários; o filtro de setor de projetos trouxe 106. Os diretórios retornaram 22 setores e 68 cargos, e `perPage=1` trouxe uma linha. O resumo do dashboard retorna apenas contagens, sem registros, nomes, IDs ou chaves. Todos os números são dinâmicos.
- As 48 Tools V1 continuam legadas e sem migração; total do servidor: 60 Tools de negócio (48 V1 + 12 V2 read-only) e duas auxiliares. Nenhuma escrita de negócio V2, publicação ou deployment foi executado. Calendário, performance, contratos, helpdesk, processos e rotinas retornaram 403; `/notifications` redirecionou para login; o endpoint de grupos de tags não ofereceu resposta JSON utilizável. Não contornei bloqueios.
- Validação local: `npm run test:unit` 109/109; `npm run typecheck`; `npm run build`; `node --check scripts/smoke.mjs`; `git diff --check` — todos passaram. `scripts/smoke.mjs` agora espera as 60 Tools de negócio e confere schemas das novas Tools.
- Graphify oficial `graphifyy` foi executado temporariamente sob `/tmp` porque a CLI não estava instalada no runtime; sem dependência adicionada ao projeto. Atualização incremental code-only: 694 nós e 1.811 arestas; query estrutural confirmou ligações entre o cliente, as 12 Tools, a rota MCP e testes.
- Estado efetivo: cliente V2 e schema estão funcionais e validados no checkout local. A Production ainda não recebeu este commit/schema; conectores do ChatGPT só verão as novas Tools após deployment. Limitações, contratos e evidências: `docs/congres-v2-discovery.md`, `docs/coverage.md` e `docs/validation.md`.

## Auditoria das Tools MCP — 2026-12-07

- Catálogo atual: 62 Tools (60 de negócio: 48 legadas V1 + 12 de leitura V2; duas auxiliares). O smoke local confere schema e metadados de todas as Tools e exige `confirm: true` nos 25 contratos de escrita.
- Validação local nesta passagem: suíte unitária 109/109, typecheck, build, smoke MCP não-live, `node --check scripts/smoke.mjs` e `git diff --check` passaram.
- Validação remota: as quatro rotas V1 sondadas sem sessão retornaram 404. `/login` V2 respondeu 200 e três listagens V2 redirecionaram para login sem sessão. A tentativa de leitura autenticada V2 retornou erro genérico de rede sem status upstream; a consulta MCP V1 também falhou na rede. Não repeti login nem chamadas autenticadas depois desse resultado. Os GETs autenticados das 12 Tools V2 têm evidência anterior em `docs/validation.md`, em outra execução.
- Resultado: não é correto afirmar que todas as Tools estão funcionando. As 48 Tools V1 dependem de rotas ausentes na V2 observada. As 12 Tools V2 read-only têm validação live anterior, mas não foram revalidadas nesta execução. Os 25 contratos de escrita foram testados localmente apenas; não há contrato live validado para escritas V2 e os módulos com 403 seguem bloqueados.
- Nenhum POST de negócio, alteração real, deploy, commit ou push foi realizado. O checkout está em `master`, com alterações locais; não há branch separado para merge. Não fazer merge antes da migração/validação upstream e revisão das alterações locais.

## Continuação — compatibilidade V2 local e pedido de V3 — 2026-12-07

- Inspecionei o checkout e a documentação disponíveis. A interface observada é referida localmente como Congres V2, mas não apresenta identificação formal de versão; não há contrato, especificação ou resposta V3 registrada no repositório.
- A rota MCP registra 60 Tools de negócio e duas auxiliares. 42 handlers encaminham ao cliente `CongresV2Client`; 18 Tools de negócio falham fechadas com `unavailable` sem chamar rotas V1. `congres_accessible_capabilities` também permanece suspensa. As 12 leituras iniciais têm validação autenticada histórica; handlers V2 adicionados nesta revisão foram verificados com fixtures locais.
- As últimas chamadas autenticadas retornaram HTTP 429. Interrompi novas chamadas; nenhuma escrita de negócio foi enviada, nenhum registro foi alterado e não houve deploy, publicação, commit ou merge.
- Corrigi o estado exposto por `integration_status` para distinguir Tools registradas, despacho V2 implementado, Tools indisponíveis e ausência de confirmação V3.
- A implementação local acrescentada nesta revisão cobre catálogo/grupos e atribuições de tags V2, atualização de tags por UUID com permissão e read-back, composição de busca global de projetos/tarefas, metadados seguros de página e ferramentas de anexos V2. Esses contratos não têm validação autenticada nesta passagem e não devem ser chamados de compatibilidade V3.
- Validação final do checkout: 134/134 testes unitários, typecheck, build Next.js e `git diff --check` passaram. Graphify incremental code-only atualizou o grafo para 767 nós e 2.130 arestas. Não rodei o smoke MCP autenticado porque ele exige token OAuth e consulta o upstream durante o bloqueio 429.
- Bloqueio restante: para migrar/validar V3 são necessários a interface ou documentação V3 identificável e acesso GET autenticado depois que o limite 429 liberar. Não inventar rotas/payloads nem contornar o rate limit. As 18 Tools indisponíveis não devem voltar a chamar V1 sem novo contrato confirmado.

## Continuação de migração e validação V2 — 2026-12-14

- Retomei o checkout existente em `master` e preservei as alterações locais. O frontend continua sem identificador formal de versão; “V2” é a identificação local da interface Vue/Inertia.
- Corrigi o estado declarado por `integration_status`: 43 das 60 Tools de negócio têm despacho V2 e 17 permanecem bloqueadas antes de qualquer chamada legada. `congres_get_mail_templates` foi migrada para o GET V2 observado; saiu da lista de Tools indisponíveis.
- Validei por GET autenticado uma leva delimitada de projetos, tarefas, usuários, setores/cargos, fila pessoal, permissões/estrutura e metadados de anexos. Após correções, leituras de catálogos de tags e modelos passaram; nesta continuação também confirmei a estrutura de calendários (1 tabela, 5 colunas), catálogos de tags de projeto (6 grupos, 53 opções) e nomes de modelos (1 nome distinto). Saídas de registros foram suprimidas. Nenhum documento foi baixado.
- O catálogo estático de rotas V2 contém 719 entradas. A presença de nome/caminho não comprova schema de escrita nem permissão. A página de tarefas pessoais devolveu a listagem genérica, e módulos administrativos/rotinas ainda têm rotas inacessíveis ou sem contrato de resposta confirmado. Mantive esses 17 handlers fail-closed; não inventei payloads nem contornei 403.
- Validação local repetida após as correções: `npm run test:unit` 135/135, `npm run typecheck`, `npm run build`, `npm run docs:inventory`, `node --check scripts/smoke.mjs`, parse de OpenAPI 3.1.0 (61 paths), `git diff --check` e Graphify incremental code-only passaram. O grafo ficou com 768 nós e 2.140 arestas.
- `npm run test:mcp` parou na precondição porque o ambiente não fornece `MCP_OAUTH_TEST_TOKEN`; a assertion aconteceu antes de qualquer request. Não foi possível testar `initialize`, `tools/list` e `tools/call` autenticados por HTTP nesta sessão. A variável não foi solicitada por chat nem gravada no projeto.
- Nenhum POST/PUT/PATCH/DELETE de negócio, download de arquivo real, deployment, publicação, commit ou merge foi feito nesta execução. Para completar a validação externa, continuam necessários o token OAuth de teste ligado como secret do ambiente e contratos V2 acessíveis para as 17 Tools bloqueadas. Não se pode declarar todas as Tools migradas ou individualmente validadas ainda.

## Continuação de migração V2 — 2026-12-16

- Atualizei o checkout de 54/60 para 56/60 Tools de negócio com despacho V2. As duas novas migrações implementam atualização inline de uma permissão individual e ações administrativas de usuário comprovadas pela interface V2. UUIDs, nome exato, permissões por registro, escolhas atuais e read-back são verificados quando disponíveis; envio de credenciais relata somente o aceite da solicitação, não a entrega.
- Quatro Tools permanecem fail-closed e sem equivalente funcional confirmado: opções de gerente para módulos, alteração persistente de filtro de escopo, uma visão unificada de tarefas/projetos/quadros e criação de configuração de calendário. Consultas por setor, resumo da fila e estrutura de calendário são alternativas limitadas, não executam essas quatro operações.
- Testes de contrato com fixtures: 152/152 passaram; typecheck, build, geração do inventário, sintaxe do smoke e `git diff --check` passaram. Graphify incremental code-only atualizou o grafo para 803 nós e 2.312 arestas. Nenhuma chamada de escrita foi enviada ao Congres.
- `npm run test:mcp` parou na precondição por falta de `MCP_OAUTH_TEST_TOKEN`, antes de qualquer request. Não houve validação MCP por HTTP nem escrita live.
- Nenhum deploy, publicação, commit ou merge foi feito.

## Login de usuários prioritário e ferramentas de auditoria — 2026-12-16

- Confirmei a causa da falha reportada: `/auth/login` retorna HTTP 404; a V2 usa `GET/POST /login`, com sessão Inertia/CSRF. O cliente `CongresV2Client` já adota esse fluxo e as Tools públicas `congres_search_users` e `congres_v2_search_users` despacham pelo cliente V2.
- A consulta autenticada ao diretório concluiu e retornou total dinâmico de 44 usuários. O smoke de leitura não expôs nomes, emails ou IDs. A falha vista pelo usuário é compatível com a Production ainda rodando uma versão anterior; não houve deployment nesta tarefa.
- Adicionei quatro Tools de auditoria somente leitura: `congres_get_user_history`, `congres_count_user_changes`, `congres_get_project_history` e `congres_check_user_changed_project`. Elas usam paginação observada, removem valores antes/depois, notas e respostas dos registros.
- Na amostra live, o histórico cadastral continha 96 registros em cinco páginas (4 alterações de campos e 92 eventos); um histórico de projeto continha 13 registros. O endpoint administrativo agregado de auditoria não ficou acessível. O histórico não fornece UUID do autor, então a checagem usuário/projeto compara nome normalizado e sempre sinaliza identidade não verificada. `congres_count_user_changes` conta eventos do histórico do próprio cadastro, não todas as ações feitas por essa pessoa.
- Os quatro handlers anteriormente pendentes continuam bloqueados sem contrato V2 equivalente: opções de gerente de módulos, filtro persistente de escopo, visão unificada e criação de configuração de calendário. Mantive-os fail-closed e documentei a evidência/alternativas limitadas.
- Testes: 155/155 unitários; typecheck, build, inventário, sintaxe do smoke e diff passaram. MCP remoto via HTTP permanece não validado porque falta `MCP_OAUTH_TEST_TOKEN`; precondição falha antes de enviar requests. Não houve escrita de negócio, deploy ou push.
- Graphify code-only atualizado: 1.125 nós e 2.716 arestas. A tentativa de extração semântica de documentos foi interrompida sem resultado porque o runtime não tem o backend Bedrock configurado; o grafo final contém somente a extração estrutural do código.

## Auditoria das lacunas e dos contratos V2 — 2026-12-17

- Implementei `congres_get_work_view` como composição somente de leitura das listagens V2 de projetos/tarefas e totais do dashboard. A saída é limitada e não simula quadros, eventos/horários de calendário, painéis analíticos ou listas pessoais de outras pessoas.
- Auditei as associações das 112 operações: 59 executáveis exatas, 20 alternativas limitadas e 33 catalog-only; cada operação tem uma associação e razão de bloqueio. Corrigi classificações de estruturas de painel, agenda pessoal e desempenho que apontavam para uma Tool V2 incapaz de atender esses tipos.
- Restrinigi `congres_get_page_structure` aos contratos V2 implementados (`calendars` e `user_directory`). O dispatcher das 61 Tools com V2 não instancia `CongresClient`; três Tools mantêm bloqueio explícito antes de chamadas legadas.
- Corrigi a listagem de anexos para não atribuir à V2 o tamanho/quantidade da V1. Limites upstream retornam `null`; o MCP reporta separadamente seu teto de upload (100.000.000 bytes) e seu limite inline (2.500.000 bytes), e não bloqueia com o número V1 de 100 anexos.
- Validação: 156/156 testes unitários; typecheck, build, geração do inventário, sintaxe do smoke e `git diff --check` passaram. Graphify incremental code-only: 1.129 nós e 2.773 arestas.
- Nesta continuação, uma leitura autenticada direta iniciou sessão por `GET/POST /login`, leu o formulário V2 de projeto (16 campos, 32 opções de gerentes de projeto) e a estrutura V2 de calendário (uma tabela, uma linha). Essas opções de projeto não substituem opções de gerente de módulos.
- `npm run test:mcp` parou antes de qualquer request por não haver `.env.local` nem `MCP_OAUTH_TEST_TOKEN`; o smoke do transporte MCP não foi executado com OAuth. As leituras autenticadas diretas listadas acima passaram. Não rodei testes de escrita. Nenhum dado real foi alterado e nenhum deployment foi realizado.
- Commit local `Audit and align Congres MCP V2 contracts` criado após revisão; sem push ou deployment.

## Configuração de agenda V2, fechamento de inventário e revisão — 2026-12-17

- Migrei `congres_get_calendar_configuration_fields` e `congres_create_calendar_configuration` do contrato V1 para o contrato de agenda V2. O formulário observado em `GET /calendar/agendas/create` fornece pais, níveis e regras; buscas de cidade e titular usam `/cities/lookup` e `/calendar/agendas/owners`; a criação envia `POST /calendar/agendas`; a leitura independente verifica `/calendar/agendas/{uuid}/edit`.
- Confirmei em GET autenticado que o formulário exige nome (máximo 255), setor pai, cidade e níveis; o titular é opcional. `canCreate` estava verdadeiro e a opção de pai atual correspondia ao registro de `/admin/calendar-structure`. Nenhuma escrita foi enviada ao Congres.
- A Tool checa permissão, compara a estrutura atual do calendário, rejeita nome repetido no mesmo pai, resolve UUIDs atuais, exige confirmação explícita e falha sem permitir repetição cega quando o resultado do POST/read-back for incerto. Removi os métodos V1 de criação de calendário sem chamadas ativas.
- Revisei o despacho de todas as Tools registradas: 66 no total (64 de negócio e duas auxiliares); 62 Tools de negócio usam `CongresV2Client`, duas lacunas falham fechadas, e nenhum handler instancia `CongresClient`. Das 112 operações mapeadas, 60 estão cobertas diretamente/equivalentemente, 20 têm alternativa limitada e 32 ficam catalog-only. A operação histórica V1 de criação de calendário aponta explicitamente para a implementação V2 equivalente.
- As duas operações sem contrato V2 continuam bloqueadas: descoberta de gerentes para atribuições de módulos e alteração persistente do filtro de setor da sessão. Os filtros de busca V2 são por chamada; os gerentes do formulário de projeto têm outro significado. A UI atual não fornece contrato suficiente para simular essas operações.
- `npm run test:unit`: 160/160; typecheck, build, inventário, sintaxe do smoke e `git diff --check` passaram. Graphify incremental code-only: 1.057 nós e 2.634 arestas; a consulta localiza os schemas, método de criação, parser e testes da nova integração.
- O GET V2 foi validado ao vivo. O POST de agenda foi testado apenas por fixtures para não criar dados reais sem autorização específica. O teste MCP por HTTP não foi executado porque `MCP_OAUTH_TEST_TOKEN` não está disponível. Sem deployment; alterações validadas e prontas para commit local autorizado.
