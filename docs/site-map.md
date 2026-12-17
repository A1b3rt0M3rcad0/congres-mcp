# Mapa autenticado do Congres

Discovery do frontend em 2026-11-27, limitado a `https://imbituba.congres.com.br/`. A inspeção inicial foi somente de leitura, usando credenciais do ambiente seguro e sem enumeração de IDs ou scanning. Depois, o usuário autorizou uma atualização restrita em um projeto de teste; a Tool MCP confirmou os valores por leituras independentes. Nenhum HTML bruto, ID, cookie, CSRF ou credencial foi salvo.

Este mapa descreve a navegação legada V1 e não a interface Vue/Inertia atual. Para rotas V2 observadas em 2026-12-07, consulte `docs/congres-v2-route-catalog.json` e `docs/congres-v2-discovery.md`.

## Cobertura do frontend

O menu desta conta expôs 30 rotas. Na inspeção inicial, 29 carregaram com HTTP 200; `/performance/model/dashboard` excedeu o limite padrão de 1,5 MB. Em 2026-12-01, a rota foi lida com limite específico de 4 MB e saída estrutural sem valores.

| Área | Rotas observadas |
|---|---|
| Calendário | `/calendar/config/create-calendar`, `/user/calendar` |
| Referências e escopos | `/client/create-scope`, `/client/list-event-types`, `/client/list-person-roles`, `/client/view-calendars-structure`, `/client/view-panel-structure` |
| Modelos e desempenho | `/mail-template/task`, `/performance/model/dashboard` |
| Projetos | `/project/project/boards`, `/project/project/create`, `/project/project/dashboard`, `/project/project/index` |
| Tags | `/tag/project-index`, `/tag/project-task-index` |
| Rotinas e tarefas | `/task/routine/index`, `/task/routine/view`, `/task/task/boards`, `/task/task/calendar`, `/task/task/create`, `/task/task/create-personal-task`, `/task/task/dashboard`, `/task/task/index`, `/task/task/mine` |
| Usuários | `/user/calendar`, `/user/create`, `/user/index`, `/user/me`, `/user/performance`, `/user/project`, `/user/task`; ações de detalhe, edição e permissões ficam vinculadas a IDs de registros encontrados |

Também foram catalogados 46 arquivos JavaScript e 15 CSS. Os scripts JavaScript foram lidos por GET no mesmo domínio, varridos em memória (3.924.373 bytes) e não revelaram literais de rota adicionais além dos candidatos do inventário. Durante as 29 páginas examinadas, houve 849 requisições de rede, todas GET. O carregamento inicial automático de imagens não foi salvo. O HAR temporário que continha cabeçalhos de cookie foi removido depois da extração de metadados sanitizados.

## Leitura de detalhe e APIs adicionais

- Um link de tarefa visível abriu `/task/task/view?id=…` com HTTP 200. A página mostrou formulário POST para anexos (`_csrf`, `Attachment[files][]`) e ações de atualização/seleção. `congres_get_task_details` lê o detalhe e formulário, mas retorna somente descrição, prazo, prioridade, situação e ID do projeto; não envia formulário nem retorna comentário, anexo ou atribuição pessoal.
- Um link de projeto visível abriu `/project/project/view?id=…` com HTTP 200. O detalhe contém nome e texto rico; `congres_get_project_details` retorna ID, nome, texto simples, `descriptionHtml` sanitizado e setor. O formulário GET de edição em `/project/project/update?id=…` mostrou `Project[body]` como textarea, além dos campos e grupos dinâmicos de tags. `congres_get_project_tag_fields` lê os grupos e opções; `congres_update_project_tags` envia as atribuições selecionadas por POST no formulário, preserva os grupos omitidos e valida o resultado com GET do formulário e da lista. `congres_create_project` e `congres_update_project` aceitam HTML formatado seguro e comparam o HTML salvo por GET independente. Uma chamada autorizada anterior atualizou Tipo, Bairro e Projetista no projeto de teste; grupos não solicitados permaneceram iguais. As Tools de criação, cópia e exclusão usam os formulários/ações observados com confirmação explícita.
- A página GET `/tag/project-index` incorpora um catálogo Alpine com seis grupos e 52 opções. `/tag/project-task-index` carregou sem grupos na leitura observada. `congres_get_tag_catalog` retorna os rótulos, regras, níveis de permissão e ordem; IDs internos ficam no servidor. O JavaScript usa sete POSTs JSON com CSRF para criar, atualizar, excluir e reordenar grupos/opções. `congres_manage_project_tag_catalog` implementa essas ações com nomes únicos, confirmação e leitura de retorno. Nenhum POST nem permissão efetiva foi testado ao vivo.
- O formulário GET de edição em `/task/task/update?id=…` retornou HTTP 200 e mostrou os campos da tarefa. O POST não foi enviado.
- Uma tentativa sem o `id` exigido para `/task/task/view` retornou HTTP 403. Não houve tentativa de descobrir um ID ou contornar o controle.
- O frontend usa `GET /site/search?search=…`. A resposta contém `events`, `projects`, `tasks` e `minutes`. Consultas com resultados confirmaram itens de projeto e tarefa com um único campo `label` HTML e link interno de detalhe; `congres_search_global` retorna apenas ID/título dessas duas categorias. Eventos e atas permaneceram vazios nas consultas, então a Tool mostra somente suas contagens.
- Na inspeção inicial, quatorze rotas autenticadas de referência, quadros, dashboards, tags, rotinas, calendário, tarefas e modelos retornaram HTTP 200. Uma releitura em 2026-11-30 consultou 19 rotas GET numa sessão; 18 retornaram HTTP 200 e `/performance/model/dashboard` excedeu o limite padrão. Em 2026-12-01, a rota foi lida com limite específico de 4 MB; `congres_get_page_structure` resume sete páginas fixas sem valores de linha. A lista de rotinas estava vazia; o MCP expõe nome, ativo/compartilhado e contagens. `congres_manage_routines` atende criar/editar/excluir e agora clonar com confirmação; nenhuma mutação de rotina foi enviada ao vivo. Exclusão de itens/atribuições permanece catalog-only por falta de IDs e contrato de retorno.
- Em 2026-12-03, a página `/user/index` foi lida com busca por nome, email, CPF, setor e status, com dez itens por página. O detalhe GET mais formulário de atualização expõem os campos de perfil descritos em [tools.md](tools.md); as Tools de perfil não retornam senha/avatar/CSRF, e CPF/contatos só aparecem quando um perfil específico foi solicitado. `/user/list-permission` e seis preflights GET mostraram opções/valores de permissão; uma Tool de atualização de permissão exige confirmação e read-back. A página `/user/managers` mostrou opções de usuário e módulos, mas o estado/efeito do POST não foi confirmado.
- As ações `/user/delete`, `/user/del-permission`, `/user/send-email` e POST `/user/managers` estão ligadas a `congres_manage_user_admin_action`, com aprovação explícita, alvo exato e uma chamada por ação; nenhuma mutação foi enviada ao vivo. Exportação em massa está bloqueada e tem como alternativa a busca paginada `congres_search_users`. `congres_manage_task_auxiliary_action` cobre anexar, assumir ou enviar email de tarefa; `congres_manage_project_auxiliary_action` cobre compartilhar, materializar e favoritar; ambas ainda não foram exercitadas no Congres. `congres_manage_mail_templates` cobre clone/delete por nome exato. Criar/editar/detalhar modelos e outras operações sem método/schema acessível aparecem como `catalog_only` com motivo no inventário.

`docs/api-inventory.md` e `getObservedOperations()` mantêm o catálogo com 112 entradas em 93 caminhos distintos. A tabela registra `capabilityGroup`, módulo, operação, método, evidências, parâmetros de query, nomes de campos do body e se há Tool MCP correspondente. O marcador `<groupId>` representa os IDs numéricos dinâmicos dos grupos; nenhum ID real de grupo ou registro é incluído.

| Módulo | Entradas | Operações executáveis |
|---|---:|---:|
| Calendário | 3 | 2 |
| Modelos de email | 6 | 3 |
| Notificações | 1 | 0 |
| Desempenho | 2 | 1 |
| Perfil | 1 | 1 |
| Projetos | 27 | 22 |
| Referências | 10 | 10 |
| Rotinas | 8 | 6 |
| Escopos | 3 | 1 |
| Busca | 1 | 1 |
| Sessão/escopo | 9 | 8 |
| Tags | 9 | 9 |
| Tarefas | 15 | 14 |
| Usuários e permissões | 17 | 16 |
| **Total** | **112** | **95** |

## Evidência e permissões

O catálogo distingue `read_http_200`, `route_http_200`, `route_visible_uninspected`, `form_visible`, `control_visible`, `script_reference`, `write_http_200` e `write_readback_verified`. Foram validados os contratos de busca e detalhe de tarefas/projetos, formulário de criação, cópia, exclusão, busca global minimizada, campos dinâmicos, catálogos de tags/referências, oito visões de trabalho e sete páginas resumidas por estrutura, incluindo o painel de desempenho do modelo com teto de resposta de 4 MB. As sete ações POST na taxonomia de tags e as seis ações POST dos catálogos de referência foram mapeadas do JavaScript do frontend e testadas somente com transporte sintético; respostas e permissões ainda não foram validadas ao vivo. A remoção de anexo agora está associada a `congres_delete_project_file`, que exige confirmação e tenta verificar a ausência do mesmo ID por GET; não foi exercitada ao vivo.

Esses sinais não constituem uma matriz de permissões do Congres. As operações de criação, edição, cópia e exclusão foram validadas em registros sintéticos autorizados; não comprovam autorização para outros registros, papéis ou operações. A página HTTP 200, link ou formulário visível isoladamente não demonstra autorização do backend. A clonagem de rotina usa GET no frontend e está associada a `congres_manage_routines`, com confirmação explícita e sem execução ao vivo por poder ter efeito colateral.

## Comparação com o MCP

O MCP tem 50 Tools: 48 de negócio (23 de leitura e 25 de escrita), status local e catálogo informativo. `congres_get_work_view` atende oito páginas fixas de tarefas/projetos, retornando até dez títulos com situação/prioridade e sem IDs. `congres_get_page_structure` lê sete páginas fixas e expõe somente metadados estruturais, sem valores de registros, IDs, CSRF ou HTML. `congres_update_own_profile` é limitada aos campos descritivos do próprio perfil; não altera credenciais, função, escopo ou avatar. `congres_set_scope_filter` cobre sete formulários e altera somente o filtro da página na sessão. As novas Tools administrativas usam ações tipadas e confirmação explícita; seus POSTs não foram enviados ao vivo. Das 112 entradas, 95 são executáveis, uma tem alternativa limitada e 16 são apenas catalogadas com razão explícita. As 112 operações estão agrupadas em seis capability groups; a lista de cada entrada e sua associação fica em [api-inventory.md](api-inventory.md). O catálogo dinâmico lista os caminhos de menu visíveis na sessão atual. Não há proxy HTTP genérico.

## Limites

- O mapa cobre o menu, formulários, links e scripts encontrados nessa conta e nessa sessão; não enumera rotas ocultas, permissões por registro nem todos os endpoints internos do servidor.
- O painel de desempenho do modelo excedeu o teto geral de 1,5 MB; agora é lido com limite específico de 4 MB e saída estrutural sem valores. Detalhes de outros usuários não foram abertos; links de permissões não foram usados para testar outros IDs.
- Os schemas dos itens da busca global para eventos/atas não foram validados; a Tool retorna apenas suas contagens.
- As escritas de projetos limitam-se à criação, atualização, cópia, exclusão e atribuições dinâmicas. Taxonomias globais de tags e referências têm Tools tipadas com ações mapeadas do frontend; seus POSTs e a permissão efetiva não foram testados ao vivo. Toda alteração de teste exige aprovação prévia, reversão definida e leitura independente que confirme a restauração.
