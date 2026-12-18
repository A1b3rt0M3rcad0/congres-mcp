# Login Google e sessão web

## Aplicação Auth0

O frontend usa `@auth0/nextjs-auth0` numa aplicação Auth0 do tipo **Regular Web Application**, no mesmo tenant usado pelo OAuth do MCP. Use um Client ID e um Client Secret próprios para esta aplicação web; não reutilize o cliente público usado pelo ChatGPT. A identidade persistida é o `sub` verificado da sessão Auth0. No mesmo tenant e para a mesma conta Google, esse identificador é a chave estável compartilhada com a identidade emitida nos tokens OAuth do MCP.

No Auth0, habilite a conexão social Google (`google-oauth2`) na aplicação web e cadastre as credenciais de provedor somente no painel do Auth0. O código fixa essa conexão no início do login. O app não contém segredos Google nem permite escolher outra conexão pelo navegador.

Configure na aplicação web as URLs exatas, sem curingas:

- Allowed Callback URL: `${APP_BASE_URL}/auth/callback`
- Allowed Logout URL: `${APP_BASE_URL}`
- Allowed Web Origin: `${APP_BASE_URL}`

`APP_BASE_URL` deve ser uma origem canônica (`https://host`, sem caminho). O cliente Auth0 recebe essa origem explicitamente e não usa `Host`/`X-Forwarded-Host` da requisição para formar callbacks ou logout. Para ambiente local, use `http://localhost:3000` e cadastre essa origem separadamente no app Auth0. Cada Preview que precise de login deve ter uma origem fixa, autorizada no Auth0 e configurada como `APP_BASE_URL` daquele Preview.

## Variáveis server-side

Configure pelo cofre de secrets do ambiente; nunca use prefixo `NEXT_PUBLIC_`:

- `AUTH0_DOMAIN`: host do tenant Auth0, igual ao host de `MCP_OAUTH_ISSUER`.
- `AUTH0_CLIENT_ID` e `AUTH0_CLIENT_SECRET`: credenciais do Regular Web Application.
- `AUTH0_SECRET`: 32 bytes em hexadecimal, por exemplo gerados com `openssl rand -hex 32`.
- `APP_BASE_URL`: origem pública canônica da aplicação.
- `MCP_OAUTH_ISSUER`: issuer canônico do mesmo tenant Auth0.
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` e `CONGRES_CREDENTIALS_ENCRYPTION_KEY`: necessários para persistir o primeiro login no Turso.

O SDK oficial processa `/auth/login`, `/auth/callback` e `/auth/logout`, valida state/nonce, usa PKCE S256 e mantém transação/sessão em cookies cifrados server-side. As opções do app fixam `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS; `Secure` fica desativado somente para `localhost` HTTP. Nenhum token de sessão é escrito em `localStorage` ou `sessionStorage`.

Enquanto Auth0 não estiver configurado, `/account` e suas rotas respondem 503 sem renderizar dados. Quando a sessão existe, o servidor deriva `sub`, email e nome da sessão validada e faz upsert do usuário no Turso. Identificadores enviados pelo navegador nunca escolhem o usuário proprietário. `email` e `name` são somente dados de exibição.

## Limite da validação

Os testes locais exercitam a geração do redirect, conexão Google, parâmetros PKCE/state/nonce, cookies, rejeição de callbacks sem estado ou com estado não emitido, origem fixa e derivação da identidade a partir da sessão. Não foi possível concluir login Google/Auth0 nem gravar o primeiro perfil no Turso sem as credenciais do Regular Web Application, a conexão Google configurada no tenant e as variáveis seguras da base. A presença dessas configurações precisa ser validada no ambiente antes de anunciar o login ao usuário final.
