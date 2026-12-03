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
- Nenhuma chamada ao Congres nem escrita de usuário foi feita neste ciclo. A exclusão, remoção de permissão, email, exportação e atribuição de gerentes continuam não executáveis porque método, efeito ou confirmação de read-back não estão suficientemente demonstrados.
- Estado consolidado: 111 operações em 92 caminhos, 75 operações associadas a Tools MCP e 36 sem Tool; 38 Tools de negócio (21 leitura, 17 escrita), mais status e inventário.
- Validação: `npm run docs:inventory`, `npm run typecheck`, `npm run build`, parse OpenAPI 3.1 (58 paths), `node --check scripts/smoke.mjs` e `git diff --check` passaram. A suíte de testes não foi executada. Graphify code-only incremental: 504 nós, 1296 arestas; 22 documentos foram deliberadamente ignorados.
- Vercel Production: deployment `dpl_EN44dUXJKsbvwAzt3Rpki2nrkj3R` está `READY`, alias `https://congres-mcp.vercel.app`. O dry run do projeto `congres-mcp` confirmou 19 arquivos e excluiu `.env.vercel`. Health e Protected Resource Metadata retornaram HTTP 200; `/api/mcp` sem token retornou HTTP 401 com challenge OAuth `mcp:access`. Não foi possível consultar `tools/list` sem token OAuth de teste; atualizar/reconectar o cliente ChatGPT para carregar o novo schema.
