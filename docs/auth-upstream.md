# Autenticação upstream

Status histórico da integração V1: validada com o formulário normal de login do host autorizado em 2026-11-26. A tentativa inicial de V2 foi incompleta; depois, o login V2 autenticou usando os bindings seguros do ambiente e foi exercitado pelo cliente novo. Consulte `docs/congres-v2-discovery.md` para o fluxo atual. O fluxo descrito abaixo continua sendo exclusivamente V1.

- O processo lê primeiro USUARIO_CONGRES e PASSWORD_CONGRES; quando ausentes, aceita os aliases seguros CONGRES_USERNAME e CONGRES_PASSWORD usados por este ambiente. Um CPF formatado com 11 dígitos é normalizado para dígitos; outros nomes de usuário são enviados como configurados, com limites de tamanho e caracteres de controle. Os valores nunca são escritos no código, Git, saída MCP ou logs.
- Cada chamada de busca inicia um contexto autenticado efêmero, faz GET /auth/login, extrai o CSRF do formulário, envia POST /auth/login com rememberMe=0 e segue somente redirects HTTPS da origem fixa.
- A sessão e o cookie jar existem apenas na memória durante a chamada. Cookies e CSRF não são persistidos, compartilhados entre operadores ou enviados à resposta MCP.
- A consulta autenticada só segue após a cadeia observada terminar em /task/task/mine. Redirect do endpoint de lista de volta para login é tratado como sessão expirada. O cliente não repete login automaticamente após falha.
- A chamada usa timeout de 8 segundos por request, timeout total de 24 segundos e no máximo três redirects same-origin. Respostas HTML/JSON têm teto geral de 1,5 MB; somente `/performance/model/dashboard` tem teto específico de 4 MB para extração estrutural. O corpo da resposta e mensagens do servidor nunca entram em erros públicos.
- TLS permaneceu verificado no replay local. O proxy da execução exigiu a configuração de proxy do runtime Node; não há desativação de validação TLS no cliente.
- MFA, CAPTCHA ou mudança de formulário não são contornados. Se aparecerem, a operação falha e exige atualização autorizada do fluxo.

O usuário forneceu as credenciais Congres por canal seguro. Elas permanecem somente na configuração do servidor e autenticam a conta upstream; não são usadas no login ChatGPT.

## Autenticação MCP por OAuth

O endpoint MCP usa Auth0 como authorization server e valida tokens de acesso RS256 por issuer, audience, `azp` ou `client_id` do Client ID autorizado, validade e scope `mcp:access`. O resource URI deve ser igual ao API Identifier no Auth0. O cliente do MCP e seu scope continuam separados da aplicação web Google; não amplie clientes ou permissões MCP por causa do login web. A aplicação Regular Web Application usa apenas a conexão Google habilitada para ela e grava o `sub` validado no Turso. Até a etapa de roteamento individual, a autenticação web não concede acesso MCP e as Tools continuam operando com a conta upstream configurada no servidor.

O Client Secret exibido no screenshot do Auth0 deve ser considerado comprometido e rotacionado. O app SPA usa PKCE e não precisa armazenar Client Secret no servidor MCP. Não copie qualquer segredo para código, Git, documentação, logs ou chat.

Para atualizar ou revogar o acesso ao Congres, altere/remova o par de credenciais upstream no ambiente seguro. Se os nomes canônicos e aliases estiverem configurados juntos, os canônicos têm precedência. Não use cookies do navegador, copie segredo para `.env` versionável, ou encaminhe o token OAuth MCP para o Congres. Se o login mudar, atualize a evidência antes de declarar a integração operacional.
