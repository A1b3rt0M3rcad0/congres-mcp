# Congres MCP

Servidor MCP privado para consultas e operações limitadas de projeto no Congres de Imbituba, em https://imbituba.congres.com.br/. A integração usa as rotas HTML observadas, sem supor uma API pública.

## Ferramentas

- integration_status: informa estado local do servidor e se as credenciais estão configuradas.
- congres_accessible_capabilities: lista rotas visíveis no menu autenticado e operações mapeadas em formulários, links e scripts; não executa essas ações.
- congres_search_tasks: pesquisa tarefas por nome e/ou status, com paginação limitada.
- congres_get_task_details: consulta descrição, prazo, prioridade, situação e projeto de uma tarefa por título único.
- congres_get_task_create_fields: consulta opções atuais do formulário de criação de tarefas.
- congres_create_task: cria uma tarefa somente após aprovação explícita e confirmação; não envia anexos.
- congres_create_personal_task: cria tarefa pessoal com título e CSRF observados, com confirmação explícita.
- congres_update_task: altera somente situação, prioridade, descrição e prazo, preservando os demais campos.
- congres_search_projects: pesquisa projetos por texto, status, ID de tag observado e/ou setor responsável, com 10 itens por página; inclui o rótulo do setor em cada resultado.
- congres_get_project_create_fields: consulta as opções atuais de criação e escopos disponíveis para um gerente.
- congres_create_project: cria projeto com confirmação explícita e opções resolvidas do formulário; aceita descrição simples ou HTML formatado com cores e espaçamentos seguros.
- congres_get_project_details: consulta por GET o nome, a descrição em texto, o HTML formatado sanitizado e o setor de um projeto já visível.
- congres_get_project_files: lista anexos e limites atuais de tamanho, quantidade e extensões aceitas, sem baixar conteúdo.
- congres_download_project_file: baixa um único anexo validado pelo ID do arquivo e do projeto.
- congres_upload_project_file: envia um arquivo por chamada, com limite de 2.500.000 bytes, validação da extensão e comparação byte a byte após o upload.
- congres_search_global: busca projetos e tarefas pela busca global autenticada; para eventos e atas retorna apenas contagens.
- congres_clone_project: copia um projeto por título exato e desativa cópia de anexos e tarefas.
- congres_delete_project: exclui um projeto por título exato e confirmação explícita.
- congres_update_project: atualiza título, situação, campos documentados ou toda a descrição HTML formatada por ID ou título exato; IDs permitem selecionar projetos com títulos duplicados. Exige autorização explícita e `confirm: true`.
- congres_get_project_tag_fields: lê os grupos, opções e seleções dinâmicas do formulário de um projeto.
- congres_get_tag_catalog: lê catálogos globais de tags para projetos e tarefas, incluindo regras e opções de permissão, sem IDs internos.
- congres_get_reference_catalog: lê nomes dos tipos de eventos e cargos de pessoas, omitindo IDs e contagens de uso.
- congres_update_project_tags: atualiza tags atribuídas ao projeto por rótulos válidos; exige autorização explícita e `confirm: true`.
- congres_manage_project_tag_catalog: oferece ações estritas para criar/renomear/excluir/reordenar grupos e opções globais, com confirmação explícita e leitura de retorno.
- congres_manage_reference_catalog: cria, renomeia ou exclui tipos de eventos e cargos, com confirmação, read-back e bloqueio de exclusão para itens em uso.

Há 30 Tools de negócio: dezesseis de leitura e catorze de escrita. Sessenta e cinco entradas das 104 operações mapeadas têm Tool MCP; 39 ainda não têm execução. Os anexos de projeto podem ser consultados por metadados, baixados individualmente ou enviados um por chamada, sempre com o projeto identificado por ID; cada arquivo tem limite de 2.500.000 bytes e o corpo JSON-RPC do MCP tem limite de 4.000.000 bytes para acomodar Base64. O site também expõe um POST de exclusão de anexo, mapeado mas ainda sem Tool MCP. `congres_get_work_view` lê oito visões fixas de tarefas e projetos, retorna no máximo dez títulos com situação/prioridade quando visíveis e omite IDs e HTML. `congres_get_page_structure` lê sete páginas fixas e retorna somente metadados estruturais, sem valores de registros, IDs, CSRF ou HTML; o dashboard de desempenho do modelo tem teto de resposta de 4 MB. `congres_get_mail_templates` lista no máximo 50 nomes de modelos, sem IDs nem conteúdo. `congres_update_own_profile` altera apenas campos descritivos do próprio perfil e confirma por GET; senha, login, email principal, função, escopo e avatar não são aceitos. `congres_set_scope_filter` altera somente o filtro de página em sete formulários fixos, exige rótulo exato e confirmação e não edita registros; seu POST não foi testado ao vivo. As ferramentas de escrita exigem aprovação expressa do usuário e confirmação. As Tools de tarefa, perfil, filtro de escopo, taxonomias e rotinas ainda têm POSTs sem validação ao vivo; não presuma permissões. Não há exclusão de tarefa mapeada, portanto não faça teste real de criação sem primeiro estabelecer reversão segura e obter aprovação do usuário. Consulte [docs/api-inventory.md](docs/api-inventory.md) e [docs/tools.md](docs/tools.md) para contratos e limites.

## Configuração local

1. Use Node.js 22, instale com npm ci e copie .env.example para .env.local, ignorado pelo Git.
2. No Auth0, configure uma API com Identifier igual a `MCP_RESOURCE_URI`, algoritmo de assinatura RS256 e permissão `mcp:access`. Autorize nela o app SPA que o ChatGPT usará. Em **Tenant Settings → Advanced**, ative **Resource Parameter Compatibility Profile** para que o Auth0 reconheça o parâmetro `resource` enviado pelo cliente MCP e emita tokens cujo `aud` corresponda ao recurso MCP. Não é necessário alterar o audience padrão do tenant.
3. Configure `MCP_OAUTH_ISSUER` com o valor exato de `issuer` publicado em `/.well-known/openid-configuration`, incluindo a barra final; `MCP_OAUTH_CLIENT_ID` com o Client ID do app SPA; e `MCP_RESOURCE_URI` igual ao Identifier da API e à URL MCP pública.
4. O tenant atual não anuncia DCR; use o Client ID do app pré-cadastrado no ChatGPT. No app Auth0, permita exatamente o callback que o ChatGPT mostrar ao configurar o servidor. Sendo um app SPA, a troca usa PKCE e `token_endpoint_auth_method=none`; não configure Client Secret no MCP. Restrinja as conexões/usuários Auth0 ao operador autorizado; não habilite cadastro público para este MCP.
5. Ligue USUARIO_CONGRES e PASSWORD_CONGRES pelo armazenamento seguro do ambiente. O cliente também reconhece CONGRES_USERNAME e CONGRES_PASSWORD quando os nomes canônicos não estiverem definidos. Nunca grave valores reais no repositório, chat ou logs.
6. Execute `npm run dev`. Para testes MCP locais, use um token de acesso OAuth do Auth0 em `MCP_OAUTH_TEST_TOKEN`; não existe mais token estático MCP. Para conectar o ChatGPT, use o endpoint público HTTPS `/api/mcp`, OAuth com o Client ID do app Auth0 e PKCE.

O MCP valida assinatura RS256, issuer, audience, expiração e a permissão `mcp:access` em cada requisição. O token OAuth usa o cabeçalho HTTP Bearer previsto pelo protocolo; ele substitui o segredo estático compartilhado. A autenticação OAuth identifica o usuário Auth0, enquanto as chamadas ao Congres continuam usando a conta upstream configurada no servidor.

## Vercel e outros provedores

Use Node.js 22.x e configure `MCP_OAUTH_ISSUER`, `MCP_OAUTH_CLIENT_ID`, `MCP_RESOURCE_URI`, `MCP_ALLOWED_ORIGINS`, `USUARIO_CONGRES` e `PASSWORD_CONGRES` no armazenamento do provedor. Não configure `MCP_ACCESS_TOKEN`: a autenticação estática foi removida do checkout. Os aliases `CONGRES_USERNAME` e `CONGRES_PASSWORD` também são aceitos quando os nomes canônicos não estiverem definidos. No Vercel, configure o runtime do projeto para Node 22 e os ambientes Preview/Production necessários. O endpoint MCP é `/api/mcp`; o documento público de recurso fica em `/.well-known/oauth-protected-resource`.

## Verificação

- npm run typecheck
- npm run test:unit
- npm run build
- Com o servidor local iniciado e um access token OAuth de teste em `MCP_OAUTH_TEST_TOKEN`: npm run test:mcp
- Para atualizar a tabela completa de operações após uma mudança no inventário: `npm run docs:inventory`.
- Para uma leitura autenticada de baixo volume no host autorizado, configure as variáveis no processo e use CONGRES_MCP_LIVE=1 npm run test:mcp. Esse smoke não imprime dados de registros.

## Estado

O servidor MCP está publicado na Vercel com OAuth Auth0. Os metadados e o desafio sem token foram verificados em produção; a primeira autenticação válida ainda depende da conexão pelo ChatGPT. Consulte docs/validation.md, docs/coverage.md e state/progress.md para os limites e a evidência atual.
