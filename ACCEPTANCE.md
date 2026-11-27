# Critérios de aceitação

Estado atualizado em 2026-11-27. Um item só é marcado como completo quando a evidência correspondente foi executada.

| Critério | Estado | Evidência / limite |
|---|---|---|
| Engineering Harness | Completo | Ponytail ULTRA obrigatório, Graphify code-only atualizado e Skills catalogadas no `AGENTS.md`. |
| Engenharia reversa do frontend | Parcial, ampla | 29 de 30 rotas de menu carregaram; 46 scripts e 15 CSS inspecionados; 98 operações/páginas em 87 caminhos. A página de desempenho excedeu 1,5 MB. Consulte `docs/site-map.md` e `docs/api-inventory.md`. |
| Contratos HTTP | Parcial | Login, listas HTML de tarefas/projetos, detalhe minimizado de projeto e busca global para projetos/tarefas têm contratos executados. Detalhe de tarefa, eventos/atas e demais páginas não têm schema de saída aprovado. |
| Organização das operações | Completo para o inventário observado | As 98 entradas estão agrupadas em seis capability groups: work management (36), search (1), identity/access (22), planning/reference (30), communications (7) e analytics (2). `congres_accessible_capabilities` filtra o catálogo por grupo; `capabilityGroup` não executa operações, apenas aponta o domínio funcional. |
| Tools de negócio | Parcial por evidência disponível | Cinco leituras autenticadas e duas atualizações limitadas de projeto; outras 92 entradas do inventário não têm Tool MCP. |
| Permissões do Congres | Parcial / não é matriz | As atribuições de campos dinâmicos foram autorizadas para o projeto de teste e confirmadas por GET. Não há endpoint oficial validado que revele permissões por usuário, papel, ação e registro; a evidência não se estende a outros registros ou operações. |
| Autenticação upstream | Completo para os fluxos de leitura observados | Login normal com CSRF/sessão efêmera e TLS verificado passou; a identidade institucional da conta não foi confirmada. |
| MCP Streamable HTTP | Completo localmente | Handshake, `tools/list`, `tools/call`, autenticação MCP, Origin, body cap e leituras limitadas passaram no smoke local. |
| Segurança das Tools implementadas | Completo para um operador local | Bearer MCP independente do login upstream, allowlist de Origin, schemas estritos, limites, redirects same-origin, minimização e erros sanitizados. OAuth multiusuário não foi configurado. |
| Escritas | Parcial; duas atualizações restritas habilitadas | `congres_update_project` altera situação e linhas da descrição; `congres_update_project_tags` altera somente atribuições dinâmicas pedidas. Ambas exigem título único e `confirm: true`, preservam os demais campos e confirmam o resultado por leituras independentes. Outras escritas continuam desabilitadas. |
| Testes/build | Completo no runtime disponível | Typecheck, 32 testes unitários, `next build`, smoke MCP e chamada autenticada da Tool de tags no projeto de teste passaram no Node 24.22.3. O pacote declara Node 22.x, ainda não disponível para validação. |
| Execução local/Vercel | Preparada | `.env.example` contém as quatro variáveis necessárias; Next.js compila e README documenta Node 22, `/api/mcp` e configuração no provedor. Nenhum deployment foi solicitado ou executado. |
| Publicação GitHub | Pendente para esta atualização | A Tool de atualização e as mudanças atuais permanecem no checkout local; não foram publicadas neste ciclo. Nenhum secret foi incluído. Não houve deployment Vercel. |

## Resultado desta execução

O MCP dispõe de nove Tools: sete de negócio (cinco leituras e duas atualizações limitadas), status local e catálogo informativo. O catálogo organiza 98 operações/páginas em 87 caminhos por seis capability groups e permite filtrar um domínio; não afirma permissões gerais do backend. As outras 92 entradas permanecem apenas mapeadas. A aplicação está preparada para instalação por `npm ci` e configuração por variáveis de ambiente. Esta alteração foi integrada localmente; não houve publicação no GitHub nem deployment Vercel.
