# Inventário autenticado do frontend

Atualizado em 2026-11-27 a partir de `getObservedOperations()`. O arquivo registra nomes de rotas/campos, nunca valores de registros, IDs, cookies ou credenciais.

**Cobertura:** 98 entradas, 87 caminhos distintos, 6 operações habilitadas, mapeadas para sete Tools de negócio.

`accessEvidence` descreve o que foi visto: `read_http_200` confirma apenas a leitura observada; `route_http_200` confirma carregamento de página; `form_visible`/`control_visible` confirmam controles visíveis; `script_reference` confirma referência estática. `write_readback_verified` registra atualizações limitadas de descrição/situação e tags autorizadas e confirmadas no projeto de teste; não comprova permissão para outros registros ou operações.
`capabilityGroup` agrupa todas as operações em seis domínios funcionais. O grupo organiza o catálogo; apenas os registros com Tool MCP têm execução disponível.
`responseEvidence` classifica a evidência registrada: `mcp_output_contract_validated` para buscas de tarefas/projetos, formulário GET com campos dinâmicos, atualização limitada de projeto, detalhe de projeto e busca global; `http_200_schema_unknown` para leituras/páginas cujo schema não foi aprovado; `not_observed` para operações sem resposta observada. A busca global expõe somente projetos/tarefas e contagens de eventos/atas, pois os schemas dessas duas categorias não foram observados com resultados. O inventário reflete referências preservadas, não promete capturar todo tráfego dinâmico do frontend.

Os campos `TagGroup[<groupId>][inputTags]` representam os grupos numéricos dinâmicos observados no formulário; os IDs reais são resolvidos pelo MCP a cada leitura e não ficam fixos no contrato. A rota `/tag/project-index` administra a taxonomia; atribuir tags a um projeto usa o POST observado `/project/project/update`.

| Grupo | Módulo | Operação | Método | Caminho | Origem | Evidência de acesso | Evidência de resposta | Parâmetros query | Campos body | Tool MCP |
|---|---|---|---|---|---|---|---|---|---|---|
| work_management | tasks | search | GET | `/task/task/index` | form | read_http_200 | mcp_output_contract_validated | `Task[name]`, `Task[search]`, `Task[start]`, `Task[end]`, `Task[panel_id][]`, `Task[to_panel_id][]`, `Task[projectIds][]`, `Task[userAssignments][]`, `Task[status][]`, `Task[priority][]`, `Task[searchTags][]`, `page`, `per-page` | — | congres_search_tasks |
| work_management | tasks | create | POST | `/task/task/create` | form | form_visible | not_observed | — | `_csrf`, `Task[name]`, `Task[description]`, `Task[panel_id]`, `Task[to_panel_id]`, `Task[to_panel_id][]`, `Task[deadline]`, `Task[recurrence]`, `Task[recurrenceDate]`, `Task[priority]`, `Task[status]`, `Attachment[files][]`, `tmpId` | — |
| work_management | tasks | create_personal | POST | `/task/task/create-personal-task` | form | form_visible | not_observed | — | `_csrf`, `Task[name]` | — |
| work_management | tasks | update | POST | `/task/task/update` | form | form_visible | not_observed | `id` | `_csrf`, `Task[name]`, `Task[description]`, `Task[deadline]`, `Task[priority]`, `Task[status]`, `Task[value]`, `Task[dependent_id]`, `Attachment[files][]`, `tmpId` | — |
| work_management | tasks | upload_attachment | POST | `/task/task/view` | form | form_visible | not_observed | `id` | `_csrf`, `Attachment[files][]` | — |
| work_management | projects | search | GET | `/project/project/index` | form | read_http_200 | mcp_output_contract_validated | `ProjectSearch[search]`, `ProjectSearch[onlyFavorites]`, `ProjectSearch[searchTags][]`, `ProjectSearch[scope_id][]`, `ProjectSearch[year][]`, `ProjectSearch[user_id][]`, `ProjectSearch[priority][]`, `ProjectSearch[status][]`, `ProjectSearch[modelIds][]`, `ProjectSearch[indicator_id][]`, `ProjectSearch[city_id][]`, `ProjectSearch[value]`, `page` | — | congres_search_projects |
| work_management | projects | create | POST | `/project/project/create` | form | form_visible | not_observed | — | `_csrf`, `Project[name]`, `Project[priority]`, `Project[start]`, `Project[value]`, `Project[user_id]`, `Project[scope_id]`, `Project[status]`, `Project[address]`, `Project[x]`, `Project[y]`, `Project[city_id]`, `Project[indicator_id]`, `Project[interruptedReason]`, `TagGroup[<groupId>][inputTags]`, `TagGroup[<groupId>][inputTags][]`, `Project[body]` | — |
| work_management | projects | update | POST | `/project/project/update` | form | write_readback_verified | mcp_output_contract_validated | `id` | `_csrf`, `Project[name]`, `Project[priority]`, `Project[start]`, `Project[value]`, `Project[user_id]`, `Project[scope_id]`, `Project[status]`, `Project[address]`, `Project[x]`, `Project[y]`, `Project[city_id]`, `Project[indicator_id]`, `Project[interruptedReason]`, `TagGroup[<groupId>][inputTags]`, `TagGroup[<groupId>][inputTags][]`, `Project[body]`, `Attachment[files][]` | congres_update_project, congres_update_project_tags |
| work_management | projects | delete | unknown | `/project/project/delete` | action | control_visible | not_observed | — | — | — |
| work_management | projects | clone | unknown | `/project/project/clone` | action | control_visible | not_observed | — | — | — |
| work_management | projects | share | unknown | `/project/project/share` | action | control_visible | not_observed | — | — | — |
| work_management | projects | materialize | unknown | `/project/project/materialize` | action | control_visible | not_observed | — | — | — |
| work_management | projects | toggle_favorite | unknown | `/favorite/alternate` | action | control_visible | not_observed | — | — | — |
| work_management | projects | add_note | unknown | `/note/add` | action | control_visible | not_observed | — | — | — |
| identity_access | users | create | POST | `/user/create` | form | form_visible | not_observed | — | `_csrf`, `Person[avatarUpload]`, `User[name]`, `User[scope_id]`, `User[username]`, `User[email]`, `Person[phone]`, `Person[cellphone]`, `Person[role_id]`, `Person[role_extra]`, `Person[city_id]`, `Person[birthday]`, `Person[advisor_name]`, `Person[advisor_email]`, `Person[advisor_cellphone]`, `Person[obs]` | — |
| identity_access | users | update | unknown | `/user/update` | action | control_visible | not_observed | — | — | — |
| identity_access | users | delete | unknown | `/user/delete` | action | control_visible | not_observed | — | — | — |
| identity_access | profile | update_profile_or_password | POST | `/user/me` | form | form_visible | not_observed | — | `_csrf`, `Person[avatarUpload]`, `User[name]`, `User[scope_id]`, `User[username]`, `User[email]`, `Person[phone]`, `Person[cellphone]`, `Person[role_id]`, `Person[role_extra]`, `Person[city_id]`, `Person[birthday]`, `Person[advisor_name]`, `Person[advisor_email]`, `Person[advisor_cellphone]`, `Person[obs]`, `User[password_old]`, `User[password_raw]`, `User[password_confirm]` | — |
| identity_access | scopes | create | POST | `/client/create-scope` | form | form_visible | not_observed | — | `_csrf`, `Scope[name]`, `Scope[parent_id]` | — |
| planning_reference | calendar | create_calendar_configuration | POST | `/calendar/config/create-calendar` | form | form_visible | not_observed | — | `_csrf`, `Scope[name]`, `CalendarConfig[person_id]`, `CalendarConfig[logoUpload]`, `CalendarConfig[header]`, `CalendarConfig[level]`, `CalendarConfig[subject_level]`, `CalendarConfig[participants_level]`, `CalendarConfig[description_level]`, `CalendarConfig[attachments_level]`, `CalendarConfig[city_id]`, `CalendarConfig[see_invites]`, `CalendarConfig[show_blocks]`, `CalendarConfig[see_shared_contacts]`, `CalendarConfig[reply_to]`, `Scope[parent_id]` | — |
| identity_access | session | select_scope | POST | `/` | form | form_visible | not_observed | — | — | — |
| planning_reference | references | list_event_types | GET | `/client/list-event-types` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| planning_reference | references | list_person_roles | GET | `/client/list-person-roles` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| planning_reference | references | view_calendar_structure | GET | `/client/view-calendars-structure` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| planning_reference | references | view_panel_structure | GET | `/client/view-panel-structure` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| identity_access | scopes | update | unknown | `/client/update-scope` | action | control_visible | not_observed | — | — | — |
| identity_access | scopes | delete | unknown | `/client/delete-scope` | action | control_visible | not_observed | — | — | — |
| planning_reference | calendar | manage | unknown | `/calendar/config/manage` | action | control_visible | not_observed | — | — | — |
| work_management | projects | list_data | unknown | `/project/project/list` | action | control_visible | not_observed | — | — | — |
| work_management | projects | open_detail | GET | `/project/project/view` | action | read_http_200 | mcp_output_contract_validated | `id` | — | congres_get_project_details |
| work_management | projects | open_update_form | GET | `/project/project/update` | action | read_http_200 | mcp_output_contract_validated | `id` | — | congres_get_project_tag_fields |
| work_management | tasks | list_data | unknown | `/task/task/list` | action | control_visible | not_observed | — | — | — |
| work_management | tasks | open_detail | GET | `/task/task/view` | action | read_http_200 | http_200_schema_unknown | `id` | — | — |
| identity_access | users | open_detail | GET | `/user/view` | action | control_visible | not_observed | — | — | — |
| identity_access | users | open_update_form | GET | `/user/update` | action | control_visible | not_observed | — | — | — |
| identity_access | users | list_permissions | GET | `/user/list-permission` | action | control_visible | not_observed | — | — | — |
| identity_access | users | delete_permission | unknown | `/user/del-permission` | action | control_visible | not_observed | — | — | — |
| search | search | site_search | GET | `/site/search` | script | read_http_200 | mcp_output_contract_validated | `search` | — | congres_search_global |
| work_management | projects | get_scopes_for_user | GET | `/project/project/get-project-scopes-from-user` | script | script_reference | not_observed | `user_id` | — | — |
| work_management | projects | create_step | POST | `/project/project/create-step` | script | script_reference | not_observed | — | `name`, `parent_id` | — |
| work_management | projects | update_step | POST | `/project/project/update-step` | script | script_reference | not_observed | `id` | `name` | — |
| work_management | projects | delete_step | POST | `/project/project/delete-step` | script | script_reference | not_observed | `id` | — | — |
| work_management | projects | reorder_steps | POST | `/project/project/re-order` | script | script_reference | not_observed | `id` | `order` | — |
| work_management | projects | delete_item | POST | `/project/project/delete-item` | script | script_reference | not_observed | `id` | — | — |
| planning_reference | tags | create | POST | `/tag/create` | script | script_reference | not_observed | `group_id` | `name` | — |
| planning_reference | tags | create_group | POST | `/tag/create-group` | script | script_reference | not_observed | `module`, `scope` | — | — |
| planning_reference | tags | update | POST | `/tag/update` | script | script_reference | not_observed | `id` | `name` | — |
| planning_reference | tags | update_group | POST | `/tag/update-group` | script | script_reference | not_observed | `id` | `name`, `multiple`, `required`, `min_role`, `recursive` | — |
| planning_reference | tags | delete | POST | `/tag/delete` | script | script_reference | not_observed | `id` | — | — |
| planning_reference | tags | delete_group | POST | `/tag/delete-group` | script | script_reference | not_observed | `id` | — | — |
| planning_reference | tags | reorder | POST | `/tag/re-order` | script | script_reference | not_observed | `id` | `order` | — |
| planning_reference | routines | clone | GET | `/task/routine/clone` | script | script_reference | not_observed | `id` | — | — |
| planning_reference | routines | create | POST | `/task/routine/create` | script | script_reference | not_observed | `scope_id` | — | — |
| planning_reference | routines | update | POST | `/task/routine/update` | script | script_reference | not_observed | `id` | `name`, `active`, `shared` | — |
| planning_reference | routines | delete | POST | `/task/routine/delete` | script | script_reference | not_observed | `id` | — | — |
| planning_reference | routines | delete_assignment | POST | `/task/routine/delete-assignment` | script | script_reference | not_observed | `id` | — | — |
| planning_reference | routines | delete_item | POST | `/task/routine/delete-item` | script | script_reference | not_observed | `id` | — | — |
| planning_reference | references | create_event_type | POST | `/client/create-event-type` | script | script_reference | not_observed | — | `name` | — |
| planning_reference | references | update_event_type | POST | `/client/update-event-type` | script | script_reference | not_observed | `id` | `name` | — |
| planning_reference | references | delete_event_type | POST | `/client/delete-event-type` | script | script_reference | not_observed | `id` | — | — |
| planning_reference | references | create_person_role | POST | `/client/create-person-role` | script | script_reference | not_observed | — | `name` | — |
| planning_reference | references | update_person_role | POST | `/client/update-person-role` | script | script_reference | not_observed | `id` | `name` | — |
| planning_reference | references | delete_person_role | POST | `/client/delete-person-role` | script | script_reference | not_observed | `id` | — | — |
| communications | mail_templates | clone | POST | `/mail-template/clone` | script | script_reference | not_observed | `id` | — | — |
| communications | mail_templates | delete | POST | `/mail-template/delete` | script | script_reference | not_observed | `id` | — | — |
| work_management | tasks | alternate_personal_task | POST | `/task/task/alternate-personal-task` | script | script_reference | not_observed | — | — | — |
| communications | notifications | push_subscription | unknown | `/push/subscribe` | script | script_reference | not_observed | — | — | — |
| communications | mail_templates | open_task_templates | GET | `/mail-template/task` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| analytics | performance | open_model_dashboard | GET | `/performance/model/dashboard` | menu | route_visible_uninspected | not_observed | — | — | — |
| work_management | projects | open_boards | GET | `/project/project/boards` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| work_management | projects | open_dashboard | GET | `/project/project/dashboard` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| planning_reference | tags | open_project_tags | GET | `/tag/project-index` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| planning_reference | tags | open_project_task_tags | GET | `/tag/project-task-index` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| planning_reference | routines | open_index | GET | `/task/routine/index` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| planning_reference | routines | open_view | GET | `/task/routine/view` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| work_management | tasks | open_boards | GET | `/task/task/boards` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| work_management | tasks | open_calendar | GET | `/task/task/calendar` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| work_management | tasks | open_dashboard | GET | `/task/task/dashboard` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| identity_access | session | open_home | GET | `/task/task/mine` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| planning_reference | calendar | open_user_calendar | GET | `/user/calendar` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| identity_access | users | open_index | GET | `/user/index` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| analytics | performance | open_user_performance | GET | `/user/performance` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| work_management | projects | open_user_projects | GET | `/user/project` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| work_management | tasks | open_user_tasks | GET | `/user/task` | menu | route_http_200 | http_200_schema_unknown | — | — | — |
| work_management | tasks | open_update_form | GET | `/task/task/update` | action | route_http_200 | http_200_schema_unknown | `id` | — | — |
| work_management | tasks | pick | unknown | `/task/task/pick` | action | control_visible | not_observed | `id` | — | — |
| work_management | tasks | email_action | unknown | `/task/task/email` | action | control_visible | not_observed | — | — | — |
| communications | mail_templates | open_create_form | unknown | `/mail-template/create` | action | control_visible | not_observed | — | — | — |
| communications | mail_templates | open_update_form | unknown | `/mail-template/update` | action | control_visible | not_observed | — | — | — |
| communications | mail_templates | open_detail | unknown | `/mail-template/view` | action | control_visible | not_observed | — | — | — |
| identity_access | users | select_managers | unknown | `/user/managers` | action | control_visible | not_observed | — | — | — |
| identity_access | session | select_scope_filter | POST | `/mail-template/task` | form | form_visible | not_observed | — | `scopeSelected`, `_csrf` | — |
| identity_access | session | select_scope_filter | POST | `/project/project/dashboard` | form | form_visible | not_observed | — | `scopeSelected`, `_csrf` | — |
| identity_access | session | select_scope_filter | POST | `/tag/project-index` | form | form_visible | not_observed | — | `scopeSelected`, `_csrf` | — |
| identity_access | session | select_scope_filter | POST | `/tag/project-task-index` | form | form_visible | not_observed | — | `scopeSelected`, `_csrf` | — |
| identity_access | session | select_scope_filter | POST | `/task/routine/index` | form | form_visible | not_observed | — | `scopeSelected`, `_csrf` | — |
| identity_access | session | select_scope_filter | POST | `/task/routine/view` | form | form_visible | not_observed | — | `scopeSelected`, `_csrf` | — |
| identity_access | session | select_scope_filter | POST | `/task/task/dashboard` | form | form_visible | not_observed | — | `scopeSelected`, `_csrf` | — |

O catálogo não implementa proxy HTTP. `congres_update_project` e `congres_update_project_tags` são as únicas Tools de escrita: atualizam campos limitados de um projeto exato, com confirmação e leitura independente. Não administram a taxonomia global em `/tag/project-index`; outras escritas e ações continuam desabilitadas.
