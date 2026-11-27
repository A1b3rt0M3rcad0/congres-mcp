# Checkpoint — discovery e extensão segura do MCP

Data: 2026-11-27. Escopo desta etapa: mapear a superfície autenticada do frontend, comparar operações com o MCP e preparar o repositório para execução local ou em provedor. A publicação no GitHub foi autorizada; o deployment Vercel não faz parte desta etapa.

## Fases

- **Harness:** Ponytail ULTRA permanece obrigatório, `PONYTAIL_DEFAULT_MODE=ultra` ativo e Graphify atualizado em code-only. As Skills e os procedimentos de uso seguem registrados em `AGENTS.md`.
- **Discovery:** 29 de 30 rotas de menu retornaram HTTP 200; a tela de desempenho excedeu o limite de 1,5 MB. Foram mapeados 46 scripts, 15 folhas de estilo e 98 operações/páginas em 87 caminhos distintos. O catálogo sanitizado não contém valores de registros ou IDs.
- **Detalhes e APIs:** um detalhe de tarefa e um de projeto, já visíveis nas respectivas listas, retornaram HTTP 200. Formulários de edição GET expuseram nomes de campos; nenhum POST foi enviado. `GET /site/search` foi observado com quatro arrays vazios em uma busca sintética; o schema dos itens não está validado.
- **Permissões:** as buscas de tarefas/projetos e as páginas de detalhe observadas têm evidência HTTP 200 limitada ao conteúdo visível. Isso não revela a matriz de permissões do backend nem garante aceitação de escritas. Escritas e ações com método incerto continuam desabilitadas.
- **Implementação MCP:** quatro Tools estão registradas. As únicas Tools de negócio são `congres_search_tasks` e `congres_search_projects`; `integration_status` é local e `congres_accessible_capabilities` expõe rotas atuais e o inventário de evidências.
- **Validação:** typecheck, 20 testes unitários, build Next.js e smoke MCP Streamable HTTP autenticado passaram. O smoke validou as duas buscas limitadas e o catálogo com 98 entradas/87 caminhos. Graphify foi atualizado em code-only; veja `docs/validation.md`.
- **Configuração de execução:** `.env.example` cobre token MCP, Origin allowlist e credenciais Congres. README documenta Node 22.x e as mesmas variáveis no provedor. Nenhuma dependência de aplicação foi instalada nesta etapa.
- **Publicação GitHub:** concluída após auditoria do staged; branch `master` publicado em https://github.com/A1b3rt0M3rcad0/congres-mcp. `.env.local`, bytecode e configuração local de aprovadores não foram enviados.
- **Vercel:** nenhum deployment foi feito; o pedido atual é construir e deixar pronto para execução.

## Limites ativos

- O checkout declara Node.js 22.x, enquanto esta máquina oferece Node.js 24.22.3. O build e os testes passaram no Node 24; valide Node 22 antes de produção.
- O smoke dentro do Cloud exige `NODE_OPTIONS=--use-env-proxy` no Node 24 para usar a saída HTTPS provisionada. As variáveis de proxy e a validação TLS foram preservadas; o ajuste não foi gravado nas variáveis do projeto.
- A identidade institucional/individual da conta Congres não foi confirmada independentemente. O bearer MCP estático atende um operador; não habilitar compartilhamento sem OAuth e isolamento por identidade.
- O inventário não enumera rotas internas ou permissões por papel/registro. Não se tentou usar links de permissão em IDs de outros usuários.
- Não houve chamada de escrita, upload, clonagem, exclusão, deployment ou criação de infraestrutura paga.

## Próxima ação

Validar com Node 22.x quando esse runtime estiver disponível. Ampliar Tools somente depois de contrato não mutável e permissão por usuário/registro serem comprovados em sandbox autorizada. Não fazer deployment Vercel nesta etapa.
