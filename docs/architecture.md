# Arquitetura implementada

- Next.js App Router em Node.js, mcp-handler 2, MCP TypeScript SDK 2 e Zod 4.
- POST, GET e DELETE em /api/mcp passam pelo bearer local antes do handler. Um token ausente/inválido ou menor que 32 caracteres falha fechado. Origin presente precisa corresponder exatamente a MCP_ALLOWED_ORIGINS; Origin ausente é aceito para clientes MCP.
- POST acima de 65.536 bytes recebe 413. A rota é dinâmica, Node.js, sem cache, com duração máxima de 30 segundos e cabeçalhos nosniff, DENY e no-referrer.
- src/congres.ts contém cliente HTTP de origem fixa, autenticação CSRF observada, cookie jar transitório, validação de redirect, timeout, limite de resposta e parser local parse5. As chamadas usam somente caminhos autenticados observados de busca e detalhe.
- Cada chamada MCP instancia seu contexto upstream e usa sessão somente na memória; bearer MCP não é encaminhado ao Congres. Saídas são reduzidas e validadas por schemas Zod. Erros não incluem HTML, cookies ou credenciais.
- /api/health é liveness público e não consulta o Congres nem revela configuração.
- integration_status é local. congres_accessible_capabilities lê a navegação e retorna rotas sanitizadas e operações já observadas, agrupadas em seis domínios via `capabilityGroup`; a chamada pode filtrar um grupo. O grupo não executa ações. As Tools de negócio fazem GET em tarefas, projetos, detalhe de projeto e busca global; essa busca retorna projetos/tarefas minimizados e somente contagens para eventos/atas. Escritas permanecem desabilitadas. Detalhes de tarefas e outros módulos não têm contrato de saída aprovado.

O token bearer estático atende um operador. OAuth e isolamento por identidade são necessários antes de compartilhar o servidor. Não há limite de frequência compartilhado entre instâncias; configure proteção de borda antes de expor o endpoint em produção. Deployment não faz parte do estado validado nesta etapa.
