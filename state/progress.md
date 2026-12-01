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
