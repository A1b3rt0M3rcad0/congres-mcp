# Autenticação upstream

Status: validada com o formulário normal de login do host autorizado, em 2026-11-26.

- O processo lê primeiro USUARIO_CONGRES e PASSWORD_CONGRES; quando ausentes, aceita os aliases seguros CONGRES_USERNAME e CONGRES_PASSWORD usados por este ambiente. Um CPF formatado com 11 dígitos é normalizado para dígitos; outros nomes de usuário são enviados como configurados, com limites de tamanho e caracteres de controle. Os valores nunca são escritos no código, Git, saída MCP ou logs.
- Cada chamada de busca inicia um contexto autenticado efêmero, faz GET /auth/login, extrai o CSRF do formulário, envia POST /auth/login com rememberMe=0 e segue somente redirects HTTPS da origem fixa.
- A sessão e o cookie jar existem apenas na memória durante a chamada. Cookies e CSRF não são persistidos, compartilhados entre operadores ou enviados à resposta MCP.
- A consulta autenticada só segue após a cadeia observada terminar em /task/task/mine. Redirect do endpoint de lista de volta para login é tratado como sessão expirada. O cliente não repete login automaticamente após falha.
- A chamada usa timeout de 8 segundos por request, timeout total de 24 segundos e no máximo três redirects same-origin. Respostas HTML/JSON têm teto geral de 1,5 MB; somente `/performance/model/dashboard` tem teto específico de 4 MB para extração estrutural. O corpo da resposta e mensagens do servidor nunca entram em erros públicos.
- TLS permaneceu verificado no replay local. O proxy da execução exigiu a configuração de proxy do runtime Node; não há desativação de validação TLS no cliente.
- MFA, CAPTCHA ou mudança de formulário não são contornados. Se aparecerem, a operação falha e exige atualização autorizada do fluxo.

O usuário forneceu as credenciais por canal seguro e pediu acesso ao Congres. Não foi possível verificar independentemente se a conta é institucional ou individual. Por isso, o endpoint continua limitado a um único operador com bearer MCP; não deve ser compartilhado com terceiros sem autorização institucional, OAuth e isolamento por identidade.

Para atualizar ou revogar acesso, altere/remova o par de credenciais no ambiente seguro. Se os nomes canônicos e aliases estiverem configurados juntos, os canônicos têm precedência. Não use cookies do navegador, copie segredo para `.env` versionável, ou encaminhe o bearer MCP para o Congres. Se o login mudar, atualize a evidência e os testes antes de declarar a integração operacional.
