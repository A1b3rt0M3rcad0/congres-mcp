# Validação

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
| Inventário | 111 operações em 92 caminhos, 75 habilitadas e 36 sem Tool; oito Tools MCP cobrem 11 operações de usuários. |
| Diretório | `congres_search_users` lista ou pesquisa até dez usuários por chamada e paginação; filtros opcionais: nome, email, CPF, setor e status. A exportação em massa segue sem Tool. |
| Perfil | `congres_get_user_details` retorna CPF, email, setor, status, telefone/celular, cargo/complemento, cidade, aniversário, contatos do assessor e observações para um usuário identificado. Senhas, avatar, tokens e CSRF ficam omitidos. |
| Permissões | `congres_get_user_permissions` lê lista e preflights GET; `congres_update_user_permission` faz POST único com `confirm: true` e read-back. O POST e a permissão efetiva não foram validados ao vivo. |
| Operações de perfil | `congres_get_user_create_fields`, `congres_create_user` e `congres_update_user` usam formulário real, rótulos de opções atuais, confirmação obrigatória, omissão de senha/avatar e tentativa única. Nenhum POST real foi enviado. |
| Gerentes | `congres_get_user_manager_options` retorna contagem de candidatos e módulos sem expor nomes; atribuição POST não tem read-back conhecido e segue sem Tool. |
| Outras ações mapeadas | Exportação, exclusão de conta, remoção de permissão e envio de email seguem sem Tool executável por privacidade, método desconhecido ou efeito externo sem confirmação. |
| Validação local | Inventário, typecheck, `next build`, parse OpenAPI 3.1 (58 paths), sintaxe do smoke e `git diff --check` passaram. A suíte de testes não foi executada. Graphify code-only: 504 nós e 1296 arestas. |
| Congres | Nenhuma chamada ou alteração de usuário foi feita neste ciclo. |
| Production | `dpl_EN44dUXJKsbvwAzt3Rpki2nrkj3R` READY em `https://congres-mcp.vercel.app`. Health e metadados OAuth HTTP 200; MCP sem token HTTP 401 com `mcp:access`. `tools/list` autenticado não foi consultado por ausência de token OAuth de teste; reconectar/atualizar o cliente ChatGPT para recarregar as Tools. |
| Secrets | Dry run do projeto `congres-mcp` confirmou 19 arquivos e exclusão de `.env.vercel`; nenhuma credencial foi copiada para documentação ou código versionável. |
