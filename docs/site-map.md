# Mapa autenticado do Congres

Discovery do frontend em 2026-11-27, limitado a `https://imbituba.congres.com.br/`. A inspeção inicial foi somente de leitura, usando credenciais do ambiente seguro e sem enumeração de IDs ou scanning. Depois, o usuário autorizou uma atualização restrita em um projeto de teste; a Tool MCP confirmou os valores por leituras independentes. Nenhum HTML bruto, ID, cookie, CSRF ou credencial foi salvo.

## Cobertura do frontend

O menu desta conta expôs 30 rotas. Vinte e nove carregaram com HTTP 200. `/performance/model/dashboard` excedeu o limite de leitura de 1,5 MB e ficou sem inspeção de conteúdo.

| Área | Rotas observadas |
|---|---|
| Calendário | `/calendar/config/create-calendar`, `/user/calendar` |
| Referências e escopos | `/client/create-scope`, `/client/list-event-types`, `/client/list-person-roles`, `/client/view-calendars-structure`, `/client/view-panel-structure` |
| Modelos e desempenho | `/mail-template/task`, `/performance/model/dashboard` |
| Projetos | `/project/project/boards`, `/project/project/create`, `/project/project/dashboard`, `/project/project/index` |
| Tags | `/tag/project-index`, `/tag/project-task-index` |
| Rotinas e tarefas | `/task/routine/index`, `/task/routine/view`, `/task/task/boards`, `/task/task/calendar`, `/task/task/create`, `/task/task/create-personal-task`, `/task/task/dashboard`, `/task/task/index`, `/task/task/mine` |
| Usuários | `/user/calendar`, `/user/create`, `/user/index`, `/user/me`, `/user/performance`, `/user/project`, `/user/task` |

Também foram catalogados 46 arquivos JavaScript e 15 CSS. Os scripts JavaScript foram lidos por GET no mesmo domínio, varridos em memória (3.924.373 bytes) e não revelaram literais de rota adicionais além dos candidatos do inventário. Durante as 29 páginas examinadas, houve 849 requisições de rede, todas GET. O carregamento inicial automático de imagens não foi salvo. O HAR temporário que continha cabeçalhos de cookie foi removido depois da extração de metadados sanitizados.

## Leitura de detalhe e APIs adicionais

- Um link de tarefa visível abriu `/task/task/view?id=…` com HTTP 200. A página mostrou formulário POST para anexos (`_csrf`, `Attachment[files][]`) e ações de atualização/seleção. Não foi enviado formulário nem salvo conteúdo da tarefa. A rota consta no inventário, mas não como Tool: o schema de resposta não foi validado nem minimizado.
- Um link de projeto visível abriu `/project/project/view?id=…` com HTTP 200. O detalhe contém nome e texto da descrição; `congres_get_project_details` retorna somente ID, nome e descrição sanitizada como texto. O formulário GET de edição em `/project/project/update?id=…` mostrou os campos do projeto, anexos e grupos dinâmicos de tags. `congres_get_project_tag_fields` lê os grupos e opções; `congres_update_project_tags` envia as atribuições selecionadas por POST no formulário, preserva os grupos omitidos e valida o resultado com GET do formulário e da lista. Uma chamada autorizada atualizou Tipo, Bairro e Projetista no projeto de teste; grupos não solicitados permaneceram iguais. O outro escritor, `congres_update_project`, atualiza somente situação e linhas textuais documentadas da descrição.
- A página GET `/tag/project-index` exibe os grupos e opções para administração da taxonomia global. Atribuições em um projeto específico são enviadas no formulário de edição de projeto (`TagGroup[<groupId>][inputTags]`), não por uma escrita de catálogo. O MCP lê as opções atuais desse formulário e não cria, renomeia ou exclui opções globais.
- O formulário GET de edição em `/task/task/update?id=…` retornou HTTP 200 e mostrou os campos da tarefa. O POST não foi enviado.
- Uma tentativa sem o `id` exigido para `/task/task/view` retornou HTTP 403. Não houve tentativa de descobrir um ID ou contornar o controle.
- O frontend usa `GET /site/search?search=…`. A resposta contém `events`, `projects`, `tasks` e `minutes`. Consultas com resultados confirmaram itens de projeto e tarefa com um único campo `label` HTML e link interno de detalhe; `congres_search_global` retorna apenas ID/título dessas duas categorias. Eventos e atas permaneceram vazios nas consultas, então a Tool mostra somente suas contagens.
- Quatorze rotas autenticadas de referência, quadros, dashboards, tags, rotinas, calendário, tarefas e modelos retornaram HTTP 200 neste ciclo. O HTML recebido não forneceu um contrato de lista estável para novas Tools. `/user/list-permission` não confirmou HTTP 200 e não foi repetida. Outras rotas de usuários/permissões, calendários pessoais e desempenho não foram sondadas novamente devido a dados pessoais ou tamanho; a rota de desempenho já havia excedido o limite de 1,5 MB.
- `/mail-template/create`, `/mail-template/update`, `/mail-template/view`, `/user/managers`, `/task/task/pick` e uma ação `/task/task/email` apareceram como controles ou destinos. Quando o método ou os parâmetros não estavam declarados, permaneceram `unknown` e não foram acionados.

`docs/api-inventory.md` e `getObservedOperations()` mantêm o catálogo com 98 entradas em 87 caminhos distintos. A tabela registra `capabilityGroup`, módulo, operação, método, evidências, parâmetros de query, nomes de campos do body e se há Tool MCP correspondente. O marcador `<groupId>` representa os IDs numéricos dinâmicos dos grupos; nenhum ID real de grupo ou registro é incluído.

| Módulo | Entradas | Tools de negócio habilitadas |
|---|---:|---:|
| Calendário | 3 | 0 |
| Modelos de email | 6 | 0 |
| Notificações | 1 | 0 |
| Desempenho | 2 | 0 |
| Perfil | 1 | 0 |
| Projetos | 21 | 5 |
| Referências | 10 | 0 |
| Rotinas | 8 | 0 |
| Escopos | 3 | 0 |
| Busca | 1 | 1 |
| Sessão/escopo | 9 | 0 |
| Tags | 9 | 0 |
| Tarefas | 15 | 1 |
| Usuários e permissões | 9 | 0 |
| **Total** | **98** | **7** |

## Evidência e permissões

O catálogo distingue `read_http_200`, `route_http_200`, `route_visible_uninspected`, `form_visible`, `control_visible` e `script_reference`. Foram validados os contratos de busca de tarefas/projetos, detalhe de projeto, busca global minimizada e campos dinâmicos no formulário do projeto. Detalhe de tarefa continua sem schema de saída aprovado.

Esses sinais não constituem uma matriz de permissões do Congres. As atualizações autorizadas confirmam somente os campos suportados naquele projeto de teste; não comprovam autorização para outros registros, papéis ou operações. A página HTTP 200, link ou formulário visível isoladamente não demonstra autorização do backend. O endpoint `/task/routine/clone` usa GET no frontend e foi mantido desabilitado por poder ter efeito colateral.

## Comparação com o MCP

As nove Tools MCP incluem sete Tools de negócio: cinco leituras autenticadas minimizadas e duas escritas limitadas que exigem autorização explícita e título exato. São `integration_status`, `congres_accessible_capabilities`, `congres_search_tasks`, `congres_search_projects`, `congres_get_project_details`, `congres_search_global`, `congres_get_project_tag_fields`, `congres_update_project` e `congres_update_project_tags`. As 98 operações estão agrupadas em seis capability groups; essa classificação não habilita outras operações. O catálogo dinâmico lista os caminhos de menu visíveis na sessão atual. Não há proxy HTTP genérico.

## Limites

- O mapa cobre o menu, formulários, links e scripts encontrados nessa conta e nessa sessão; não enumera rotas ocultas, permissões por registro nem todos os endpoints internos do servidor.
- A página de desempenho excedeu o teto de 1,5 MB. Detalhes de outros usuários não foram abertos; links de permissões não foram usados para testar outros IDs.
- O schema de busca global para eventos/atas e o schema de detalhe de tarefa não foram validados. Esses dados não são retornados como resultados de negócio.
- A escrita validada permanece limitada às Tools de atualização de projeto e de atribuições dinâmicas, na autorização específica deste projeto de teste. A gestão da taxonomia em `/tag/project-index` continua desabilitada; qualquer outra escrita requer contrato, autorização e validação próprios.
