# Engineering Harness

## Skills e regras

As nove Skills obrigatórias e seus auxiliares estão no escopo do projeto; caminhos, revisões e versões constam em .agents/skills/SOURCES.md. O plugin Codex Ponytail 5.3.3 está instalado e habilitado. PONYTAIL_DEFAULT_MODE=ultra está ligado no ambiente atual e permanece obrigatório no AGENTS.md. Graphify 0.9.120 atualizou graphify-out/graph.json com extração code-only, sem conteúdo de documentos ou dados reais.

## Ferramentas de aplicação

- Node.js observado: 24.22.3; npm 11.19.1. O package.json declara Node.js 22.x, portanto o runtime alvo precisa de validação final em Node 22.
- Dependências resolvidas em package-lock.json: Next.js 16.4.6, mcp-handler 2.4.0, @modelcontextprotocol/server 2.4.0, Zod 4.6.7, TypeScript 5.9.3 e parse5 7.3.0.
- npm ci reproduziu a instalação pelo lockfile. npm audit --omit=dev --audit-level=high reportou zero vulnerabilidades na árvore de produção.
- Agent Browser 0.45.0 está em .agents/tools/node_modules/.bin; Chromium do sistema em /usr/bin/chromium. A sessão autenticada desta tarefa foi fechada; neste container headless a opção --no-sandbox fica restrita às chamadas isoladas já documentadas no AGENTS.md.
- Vercel CLI 67.0.0 está instalada. Nesta execução, a CLI está deslogada, VERCEL_TOKEN não está ligado e .vercel/project.json não existe.

## Ambiente de execução

O runtime fornece credenciais do Congres por bindings seguros; o cliente aceita `USUARIO_CONGRES`/`PASSWORD_CONGRES` ou os aliases `CONGRES_USERNAME`/`CONGRES_PASSWORD`. Valores não são registrados aqui. A saída ao host autorizado está disponível com proxy HTTPS do ambiente e a verificação TLS continua ativa. A aplicação cria sessões transitórias em cada Tool call e não persiste cookies.

O smoke local usou bearer de teste somente no processo; nenhum token de aplicação ou valor de credencial foi gravado em arquivos versionáveis. O MCP não foi publicado. Consulte docs/discovery.md, docs/auth-upstream.md e docs/validation.md para os limites atuais.
