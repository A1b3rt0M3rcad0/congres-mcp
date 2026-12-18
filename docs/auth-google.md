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

## Vincular uma conta Congres

Em `/account/congres`, o usuário pode informar seu login Congres. A ação valida a conexão com o fluxo V2 confirmado (`GET /login`, `POST /login` e leitura autenticada de `/dashboard`) e só persiste as credenciais com AES-256-GCM depois da validação semântica. A substituição mantém o vínculo anterior se a validação falhar. A tela mostra apenas o estado e o horário de validação; não mostra o login Congres completo, senha, cookies ou tokens.

As ações de vincular, substituir e desvincular usam Server Actions do Next.js, que verificam `Origin` contra `Host`; o servidor também exige que ambos correspondam à origem canônica `APP_BASE_URL`. Cada ação deriva o dono da sessão Auth0 validada. O limite durável no Turso permite até cinco tentativas de validação por sujeito Auth0 a cada 15 minutos. As sessões HTTP e cookies Congres existem apenas no objeto cliente da requisição que as usa e não são compartilhados entre requisições ou usuários. Desvincular remove a credencial cifrada daquele sujeito; qualquer sessão V2 ativa fica limitada à requisição em andamento.

## Limite da validação

Os testes locais exercitam redirect, conexão Google, PKCE/state/nonce, cookies, rejeição de callbacks inválidos, origem fixa, identidade da sessão, login V2, tentativas limitadas, armazenamento após validação, preservação em erro, isolamento e unlink. Também cobrem resolução de credenciais MCP pelo `sub` verificado, falha fechada sem vínculo e sessões isoladas por requisição. Não foi possível concluir login Google/Auth0, validar uma conta Congres real ou gravar no Turso sem as credenciais do Regular Web Application, conexão Google configurada, secrets de banco/cifra e credenciais de usuário. A presença dessas configurações precisa ser validada antes de anunciar a integração ao usuário final.

Consulte também [multi-user-rollout.md](multi-user-rollout.md) para configurar Preview/Turso, executar o cutover e preservar dados no rollback.
