# Validação

Execução local em 2026-11-27. O projeto declara Node.js 22.x; o ambiente disponível usa Node.js 24.22.3 e npm 11.19.1. Não foi possível testar com Node 22 nesta máquina.

| Verificação | Resultado |
|---|---|
| npm ci com lockfile atualizado para parse5 | Passou |
| npm run typecheck | Passou |
| npm run test:unit | 23 passaram, 0 falharam; inclui detalhes de projeto minimizados, busca global, validação de IDs e prova de chamadas GET |
| npm run build | Passou; /api/health e /api/mcp dinâmicos |
| npm run docs:inventory | Passou; gerou `docs/api-inventory.md` com 98 entradas em 87 caminhos e 4 operações habilitadas, sem valores de registros |
| npm audit --omit=dev --audit-level=high | 0 vulnerabilidades na árvore de produção |
| Graphify code-only | Passou após os últimos ajustes; 180 nós e 290 arestas; 22 documentos, dados pessoais e secrets excluídos da extração |
| OpenAPI YAML | Parse válido; OpenAPI 3.1.0, 9 paths, discovery parcial |
| Vercel CLI | 67.0.0 instalada; apenas a versão foi consultada, sem login, vínculo ou deployment |
| MCP smoke contra next start local | Passou: bearer ausente/inválido, Origin recusada, corpo maior que 65.536 bytes, handshake, tools/list (inclui o catálogo de capacidades), tools/call, schema estrito, grupo de catálogo inválido, busca sem query/status e cabeçalhos de segurança do health |
| MCP smoke real autenticado | Passou via Streamable HTTP local: busca de tarefas limitada a 1 item, projetos até 10, detalhe de um projeto retornado pela busca, busca global com resultados, catálogo completo e catálogo filtrado por `planning_reference`. Validou seis Tools no total, quatro de negócio, 98 entradas/87 caminhos e `writesEnabled=false`. Nenhum título ou descrição de registro foi impresso |
| Login upstream direto em processo novo | Passou com formulário/CSRF, redirects same-origin e TLS verificado; somente nomes de cookies e status HTTP foram observados |
| /api/health | Liveness local; não acessa dados do Congres |
| Mapa autenticado de páginas e frontend | 29 de 30 rotas de menu; 46 arquivos JavaScript (3.924.373 bytes), 15 CSS e 849 requests GET; 98 entradas/87 caminhos no catálogo. Quatorze páginas GET de referência, projeto, tags, rotina, tarefa e modelos responderam HTTP 200 neste ciclo. Detalhes de projeto e tarefa e formulários de atualização foram inspecionados sem registrar valores; nenhum POST de negócio foi enviado. `/user/list-permission` não confirmou HTTP 200 e não foi repetido. O painel de desempenho excedeu 1,5 MB; veja `docs/site-map.md` e `docs/api-inventory.md` |
| Proxy Cloud no processo Node | O primeiro smoke sem proxy não alcançou o Congres. Repetido com `NODE_OPTIONS=--use-env-proxy` no Node 24.22.3, preservando as variáveis de proxy/CA fornecidas; o smoke local e as leituras autenticadas passaram |

Os testes unitários usam HTML sintético e cobrem cookies/CSRF, mapeamento de status, paginação, configuração ausente, login rejeitado, sessão expirada, redirect externo e limite de resposta. O smoke real testa somente leituras autorizadas e de baixo volume. Nenhuma escrita foi executada.

O MCP smoke utilizou um bearer sintético efêmero apenas no processo local. Nenhum bearer MCP foi persistido. A Tool de catálogo autentica normalmente e lê somente a página home para extrair caminhos sanitizados; formulários/ações e métodos script-only do catálogo nunca são acionados.

O smoke real passou com `NODE_OPTIONS=--use-env-proxy` no Node 24 disponível; nenhum certificado foi desativado. A aplicação não depende de cookies guardados entre chamadas. Nenhuma escrita foi executada. Deployment Vercel não foi feito: esta etapa preparou e validou a aplicação para receber as quatro variáveis do `.env.example`; não se publicou no Vercel.
