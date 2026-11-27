# Validação

Execução local em 2026-11-27. O projeto declara Node.js 22.x; o ambiente disponível usa Node.js 24.22.3 e npm 11.19.1. Não foi possível testar com Node 22 nesta máquina.

| Verificação | Resultado |
|---|---|
| npm ci com lockfile atualizado para parse5 | Passou |
| npm run typecheck | Passou |
| npm run test:unit | 32 passaram, 0 falharam; inclui parser dos grupos dinâmicos embutidos em `x-data`, GET, seleção simples/múltipla, preservação de grupos omitidos e rejeição de tags inválidas |
| npm run build | Passou; /api/health e /api/mcp dinâmicos |
| npm run docs:inventory | Passou; gerou `docs/api-inventory.md` com 98 entradas em 87 caminhos e 6 operações habilitadas que correspondem a 7 Tools de negócio, sem IDs nem valores de registros |
| npm audit --omit=dev --audit-level=high | 0 vulnerabilidades na árvore de produção |
| Graphify code-only | Passou após os últimos ajustes; 218 nós e 416 arestas, 22 documentos ignorados e sem extração semântica |
| OpenAPI YAML | Parse válido; OpenAPI 3.1.0, 10 paths, incluindo GET/POST limitados do formulário de projeto e GET administrativo de `/tag/project-index` sem Tool de escrita |
| Vercel CLI | 67.0.0 instalada; apenas a versão foi consultada, sem login, vínculo ou deployment |
| MCP smoke contra next start local | Passou: bearer ausente/inválido, Origin recusada, corpo maior que 65.536 bytes, handshake, tools/list (inclui o catálogo de capacidades), tools/call, schema estrito, grupo de catálogo inválido, busca sem query/status e cabeçalhos de segurança do health |
| MCP smoke real autenticado (leituras) | Passou via Streamable HTTP local: buscas, detalhe GET, campos dinâmicos, busca global, catálogo completo e catálogo filtrado |
| `congres_update_project` via MCP | Passou via Streamable HTTP local com bearer efêmero. Um POST autorizado atualizou campos documentados do projeto de teste; GET de detalhe confirmou a descrição e um GET novo do formulário confirmou a situação. A primeira resposta da Tool não conseguiu inferir situação da badge da lista; o código passou a confirmar pelo formulário e uma chamada idempotente posterior retornou `verified: true` |
| `congres_update_project_tags` via MCP | Passou via Streamable HTTP local com bearer efêmero. GET validou os seis grupos e as opções disponíveis; um POST autorizado alterou Tipo, Bairro e Projetista no projeto de teste. A Tool confirmou por GET do formulário/lista e um segundo GET independente retornou `Edificação`, `Village` e `Amurel` |
| Login upstream direto em processo novo | Passou com formulário/CSRF, redirects same-origin e TLS verificado; somente nomes de cookies e status HTTP foram observados |
| /api/health | Liveness local; não acessa dados do Congres |
| Mapa autenticado de páginas e frontend | 29 de 30 rotas de menu; 46 arquivos JavaScript (3.924.373 bytes), 15 CSS e 849 requests GET na inspeção inicial; 98 entradas/87 caminhos no catálogo. Quatorze páginas GET responderam HTTP 200. Os grupos do projeto vêm em HTML dentro de `x-data`; as atribuições foram escritas apenas no projeto de teste. `/user/list-permission` não confirmou HTTP 200 e não foi repetido |
| Proxy Cloud no processo Node | O primeiro smoke sem proxy não alcançou o Congres. Repetido com `NODE_OPTIONS=--use-env-proxy` no Node 24.22.3, preservando as variáveis de proxy/CA fornecidas; o smoke local e as leituras autenticadas passaram |

Os testes unitários usam HTML sintético e cobrem cookies/CSRF, mapeamento de status, paginação, configuração ausente, login rejeitado, sessão expirada, redirect externo, limite de resposta, leitura de opções embutidas em `x-data` e escritas limitadas. As escritas reais foram restritas ao registro de teste e aos campos expressamente autorizados.

O MCP smoke utilizou um bearer sintético efêmero apenas no processo local. Nenhum bearer MCP foi persistido. A Tool de catálogo autentica normalmente e lê somente a página home para extrair caminhos sanitizados; formulários/ações e métodos script-only do catálogo nunca são acionados.

As leituras e a atualização passaram com `NODE_OPTIONS=--use-env-proxy` no Node 24 disponível; nenhum certificado foi desativado. A aplicação não depende de cookies guardados entre chamadas. Deployment Vercel não foi feito: a aplicação continua preparada para receber as quatro variáveis do `.env.example`, sem publicação.
