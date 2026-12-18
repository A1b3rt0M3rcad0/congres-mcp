# Configuração, cutover e rollback multiusuário

Este documento prepara a implantação do fluxo Google → conta de aplicação → conta Congres validada → Tools MCP. A configuração local ou Preview deve usar um banco Turso separado do Production e contas de teste autorizadas. Não vincule a conta Congres compartilhada do servidor a um usuário Google por suposição.

## Variáveis de ambiente

Configure os valores somente no cofre do ambiente. `.env.example` contém nomes e valores vazios; nunca commite `.env.local`, tokens, senhas ou chaves.

| Variável | Uso |
|---|---|
| `APP_BASE_URL` | Origem HTTPS canônica do frontend, sem caminho. |
| `AUTH0_DOMAIN` | Tenant Auth0 usado pelo login Google e pelo OAuth MCP. |
| `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET` | Cliente Auth0 Regular Web Application dedicado ao frontend. |
| `AUTH0_SECRET` | Chave server-side de sessão, hexadecimal com pelo menos 32 bytes. |
| `MCP_OAUTH_ISSUER` | Issuer OAuth canônico do tenant Auth0. |
| `MCP_OAUTH_CLIENT_ID` | Cliente autorizado para o endpoint MCP. |
| `MCP_RESOURCE_URI` | Audience/resource URI canônica do MCP. |
| `MCP_ALLOWED_ORIGINS` | Allowlist opcional, separada por vírgulas, para origens de navegador. |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Banco libSQL/Turso para perfis, vínculos cifrados e limite de tentativas. |
| `CONGRES_CREDENTIALS_ENCRYPTION_KEY` | Chave Base64 de 32 bytes para AES-256-GCM. |

`USUARIO_CONGRES`, `PASSWORD_CONGRES`, `CONGRES_USERNAME` e `CONGRES_PASSWORD` são legados. Requisições MCP autenticadas nunca os usam como fallback. Não os adicione a novos ambientes; valores existentes só devem ser removidos do Production depois do cutover completo e da confirmação de que não há outro consumidor direto dependente.

Para gerar segredos localmente, use `openssl rand -hex 32` para `AUTH0_SECRET` e `openssl rand -base64 32` para a chave de cifragem. Os valores devem ser diferentes. A chave de cifragem não pode ser trocada enquanto houver credenciais armazenadas sem antes planejar e validar uma rotação que recifre todos os registros.

## Auth0 e Google

Use um **Regular Web Application** Auth0 separado do cliente público usado pelo ChatGPT. Habilite a conexão `google-oauth2` nesse app e mantenha-o no mesmo tenant do OAuth MCP.

Para cada origem fixa de ambiente, cadastre no Auth0:

- Allowed Callback URL: `${APP_BASE_URL}/auth/callback`
- Allowed Logout URL: `${APP_BASE_URL}`
- Allowed Web Origin: `${APP_BASE_URL}`

Não use curingas nem domínios Preview efêmeros. Um Preview que precise autenticar deve ter hostname fixo e autorizado. O login do MCP requer `mcp:access`; um login Google sozinho não concede acesso ao MCP nem associa automaticamente uma conta Congres.

## Turso e migrações

`getApplicationDatabase()` aplica as migrações versionadas ao conectar. A versão 1 cria `app_users` e `congres_accounts`; a versão 2 cria `congres_validation_attempts`. A execução é idempotente e aditiva: não apaga tabelas nem registros existentes. A suíte testa banco limpo, repetição da migração e atualização de uma base já na versão 1 com perfil e ciphertext preservados.

Use uma base Turso independente para Preview/testes. Restrinja o token ao banco e ambiente corretos. Nunca use `DROP`, recrie uma base de Production como teste ou imprima ciphertext/credenciais em logs. Mantenha backups e a chave de cifragem conforme a política operacional antes de qualquer alteração do ambiente real.

## Cutover controlado

1. Configure Auth0, Turso e a chave de cifragem no Preview fixo; confira os nomes em `.env.example` e mantenha os secrets fora do Git.
2. Faça login com duas identidades Google de teste distintas. Confirme que a sessão de cada uma cria/atualiza somente seu próprio `app_users.auth0_sub`.
3. Em cada sessão, vincule uma conta Congres de teste autorizada. A aplicação só grava o vínculo depois do login V2 e da leitura semântica do dashboard. Credenciais inválidas devem preservar qualquer vínculo válido anterior.
4. Com cada usuário, conecte o cliente MCP usando seu token OAuth. Execute apenas uma leitura de negócio aprovada. Repita com ambos em paralelo e confirme que cada resposta vem da conta correspondente; uma identidade sem vínculo deve receber 403 sem iniciar login no Congres.
5. Confirme que nomes de usuário, senhas, bearer tokens, cookies, CSRF e ciphertext não aparecem no browser, saída MCP, logs ou arquivos versionáveis. Rode typecheck, testes, build, migrações e smoke HTTP autenticado no Preview.
6. Antes de Production, cada operador deve entrar com Google e validar sua própria conta Congres. Não transfira automaticamente a antiga conta única para nenhum usuário. Habilite o cliente/grant MCP multiusuário somente depois de validar as duas identidades, isolamento e fluxo de usuário sem vínculo.
7. Remova as variáveis legadas de Production somente após todos os usuários previstos terem concluído o vínculo e a equipe confirmar que nenhum caminho mantido depende delas. Essa etapa exige alteração de ambiente e deployment próprios; não faz parte do merge de código.

O smoke sintético `npm run test:e2e:multi-user` cobre a composição local desde a identidade de sessão Auth0 e o vínculo validado até chamadas MCP de leitura paralelas com sessões Congres distintas. Ele não substitui o smoke de Preview com duas identidades reais.

## Rollback e preservação de dados

- Antes do cutover, mantenha Production na implantação atual. Se o Preview falhar, suspenda a habilitação de novos usuários e corrija o Preview; as migrações aditivas não exigem apagar dados para voltar ao código anterior.
- Depois de habilitar múltiplos usuários, não volte diretamente a um build que usa a conta Congres global: ele pode misturar os dados das contas. Se o roteamento falhar, suspenda o acesso MCP revogando o grant/client de acesso ou desabilitando `MCP_OAUTH_CLIENT_ID` no ambiente e redeployando para que o endpoint falhe fechado; mantenha o login web, as tabelas Turso, os vínculos cifrados e a chave.
- Faça correção em Preview, valide novamente as duas identidades e então reabilite o grant/variável por um deployment controlado. Não reverta migrações apagando tabelas nem troque a chave de cifra sem recifrar os registros.
- Voltar ao deployment de usuário único só é aceitável antes de qualquer onboarding ou autorização multiusuário; após o cutover, mantenha MCP indisponível até que uma versão segura esteja validada.

## Estado desta revisão

As variáveis Auth0/Google, Turso, chave de cifragem e token OAuth MCP de teste não estão disponíveis no executor desta revisão. Por isso, o E2E executa com Auth0/Turso/HTTP do Congres sintéticos e SQLite em memória; nenhum login externo, escrita no Turso remoto, chamada de negócio no Congres ou deployment Production foi realizado.
