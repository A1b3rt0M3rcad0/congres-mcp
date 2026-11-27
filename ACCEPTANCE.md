# Critérios de aceitação

Estado atualizado em 2026-11-27. Um item só é marcado como completo quando a evidência correspondente foi executada.

| Critério | Estado | Evidência / limite |
|---|---|---|
| Engineering Harness | Completo | Ponytail ULTRA obrigatório, Graphify code-only atualizado e Skills catalogadas no `AGENTS.md`. |
| Engenharia reversa do frontend | Parcial, ampla | 29 de 30 rotas de menu carregaram; 46 scripts e 15 CSS inspecionados; 98 operações/páginas em 87 caminhos. A página de desempenho excedeu 1,5 MB. Consulte `docs/site-map.md` e `docs/api-inventory.md`. |
| Contratos HTTP | Parcial | Login, listas HTML de tarefas/projetos, detalhe minimizado de projeto e busca global para projetos/tarefas têm contratos executados. Detalhe de tarefa, eventos/atas e demais páginas não têm schema de saída aprovado. |
| Organização das operações | Completo para o inventário observado | As 98 entradas estão agrupadas em seis capability groups: work management (36), search (1), identity/access (22), planning/reference (30), communications (7) e analytics (2). `congres_accessible_capabilities` filtra o catálogo por grupo; `capabilityGroup` não executa operações, apenas aponta o domínio funcional. |
| Tools de negócio | Parcial por evidência disponível | Quatro leituras autenticadas implementadas: busca de tarefas, busca de projetos, detalhe de projeto e busca global minimizada. As outras 94 entradas permanecem catalogadas sem execução MCP até contrato e autorização serem validados. |
| Permissões do Congres | Parcial / não é matriz | Leitura HTTP 200 comprova acesso apenas à resposta observada. Não há endpoint oficial validado que revele permissões por usuário, papel, ação e registro. Nenhuma escrita foi testada. |
| Autenticação upstream | Completo para os fluxos de leitura observados | Login normal com CSRF/sessão efêmera e TLS verificado passou; a identidade institucional da conta não foi confirmada. |
| MCP Streamable HTTP | Completo localmente | Handshake, `tools/list`, `tools/call`, autenticação MCP, Origin, body cap e leituras limitadas passaram no smoke local. |
| Segurança das Tools implementadas | Completo para um operador local | Bearer MCP independente do login upstream, allowlist de Origin, schemas estritos, limites, redirects same-origin, minimização e erros sanitizados. OAuth multiusuário não foi configurado. |
| Escritas | Completo como desabilitadas | Nenhuma Tool POST/DELETE/clone está habilitada ou foi chamada. O formulário de edição e anexos foram observados, sem envio. |
| Testes/build | Completo no runtime disponível | Typecheck, 23 testes unitários, `next build` e smoke MCP autenticado passaram no Node 24.22.3. O pacote declara Node 22.x, ainda não disponível para validação. |
| Execução local/Vercel | Preparada | `.env.example` contém as quatro variáveis necessárias; Next.js compila e README documenta Node 22, `/api/mcp` e configuração no provedor. Nenhum deployment foi solicitado ou executado. |
| Publicação GitHub | Baseline anterior publicado | `origin/master` está em `9346923`; as mudanças desta etapa estão apenas no checkout local e não foram enviadas ao GitHub. |

## Resultado desta execução

O MCP dispõe de seis Tools: quatro leituras autenticadas de negócio, status local e catálogo informativo. O catálogo organiza 98 operações/páginas em 87 caminhos por seis capability groups e permite filtrar um domínio; não afirma permissões do backend. As outras 94 entradas permanecem apenas mapeadas; escritas continuam desabilitadas. O código está preparado para instalação por `npm ci` e configuração por variáveis de ambiente. As mudanças desta etapa permanecem locais, sem push ao GitHub e sem deployment Vercel.
