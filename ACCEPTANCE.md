# Critérios de aceitação

Estado atualizado em 2026-11-27. Um item só é marcado como completo quando a evidência correspondente foi executada.

| Critério | Estado | Evidência / limite |
|---|---|---|
| Engineering Harness | Completo | Ponytail ULTRA obrigatório, Graphify code-only atualizado e Skills catalogadas no `AGENTS.md`. |
| Engenharia reversa do frontend | Parcial, ampla | 29 de 30 rotas de menu carregaram; 46 scripts e 15 CSS inspecionados; 98 operações/páginas em 87 caminhos. A página de desempenho excedeu 1,5 MB. Consulte `docs/site-map.md` e `docs/api-inventory.md`. |
| Contratos HTTP | Parcial | Login e duas listas HTML têm contratos executados; detalhe de tarefa/projeto retornou HTTP 200 para itens já visíveis; busca global tem somente schema vazio parcial. Rotas de detalhe e busca global não viraram Tools. |
| Tools de negócio | Parcial por evidência disponível | Duas Tools de leitura (tarefas e projetos) implementadas e autenticadas. As outras 96 entradas permanecem inventariadas e sem execução MCP até contrato e autorização serem validados. |
| Permissões do Congres | Parcial / não é matriz | Leitura HTTP 200 comprova acesso apenas à resposta observada. Não há endpoint oficial validado que revele permissões por usuário, papel, ação e registro. Nenhuma escrita foi testada. |
| Autenticação upstream | Completo para os fluxos de leitura observados | Login normal com CSRF/sessão efêmera e TLS verificado passou; a identidade institucional da conta não foi confirmada. |
| MCP Streamable HTTP | Completo localmente | Handshake, `tools/list`, `tools/call`, autenticação MCP, Origin, body cap e leituras limitadas passaram no smoke local. |
| Segurança das Tools implementadas | Completo para um operador local | Bearer MCP independente do login upstream, allowlist de Origin, schemas estritos, limites, redirects same-origin, minimização e erros sanitizados. OAuth multiusuário não foi configurado. |
| Escritas | Completo como desabilitadas | Nenhuma Tool POST/DELETE/clone está habilitada ou foi chamada. O formulário de edição e anexos foram observados, sem envio. |
| Testes/build | Completo no runtime disponível | Typecheck, 20 testes unitários, `next build` e smoke MCP autenticado passaram no Node 24.22.3. O pacote declara Node 22.x, ainda não disponível para validação. |
| Execução local/Vercel | Preparada | `.env.example` contém as quatro variáveis necessárias; Next.js compila e README documenta Node 22, `/api/mcp` e configuração no provedor. Nenhum deployment foi solicitado ou executado. |
| Publicação GitHub | Completo | Auditoria do conjunto staged passou; `.env.local`, bytecode e configuração local de aprovadores ficaram fora. Branch `master` publicado em https://github.com/A1b3rt0M3rcad0/congres-mcp. |

## Resultado desta execução

O MCP funcional dispõe de quatro Tools: duas buscas autenticadas de negócio, status local e catálogo informativo. O catálogo detalha as 98 operações/páginas encontradas em 87 caminhos e a evidência de acesso, mas não afirma permissões de backend. Somente as duas buscas foram validadas como operações de negócio; detalhes têm schema incompleto e todas as escritas continuam desabilitadas. O código está preparado para instalação por `npm ci` e configuração por variáveis de ambiente e está publicado no branch `master` do GitHub. Não houve deployment Vercel.
