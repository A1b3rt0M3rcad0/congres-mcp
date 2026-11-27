# Spec 05-validation

Rodar npm ci (após lockfile), npm run test:unit, typecheck e build, smoke MCP local. Acrescentar testes de cada Tool: schemas, erros, paginação, timeout, redirects, isolamento, token inválido/ausente, sessão expirada, limites e resposta inesperada. Fixtures sintéticas, sem gravação de dados reais. Fazer smoke real somente de leitura autorizada, em volume mínimo; validar resultados com UI e evidências sanitizadas. Confirmar que não há credenciais em arquivos, logs, git ou graph. Verificar comportamento serverless e concorrência. Corrigir regressões e repetir. Evidência: docs/validation.md e matriz. Não confundir mocks com integração real.

Critério de saída: evidências registradas, dependências e itens de ACCEPTANCE.md correspondentes verificados; bloqueios explícitos no checkpoint.
