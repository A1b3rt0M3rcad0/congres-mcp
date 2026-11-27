# Inventário autenticado do frontend

Atualizado em 2026-11-27 a partir de `getObservedOperations()`. O arquivo registra nomes de rotas/campos, nunca valores de registros, IDs, cookies ou credenciais.

**Cobertura:** 98 entradas, 87 caminhos distintos, 2 operações de negócio expostas como Tools.

`accessEvidence` descreve o que foi visto: `read_http_200` confirma apenas a leitura observada; `route_http_200` confirma carregamento de página; `form_visible`/`control_visible` confirmam controles visíveis; `script_reference` confirma referência estática. Nenhum desses últimos estados prova autorização do backend por ação ou registro.

Os campos com `index` ou `*` representam nomes repetidos em controles dinâmicos; os valores numéricos observados foram substituídos por marcadores.

| Módulo | Operação | Método | Caminho | Origem | Evidência de acesso | Parâmetros query | Campos body | Tool MCP |
|---|---|---|---|---|---|---|---|---|
| tasks | search | GET | `/task/task/index` | form | read_http_200 | `Task[name]`, `Task[search]`, `Task[start]`, `Task[end]`, `Task[panel_id][]`, `Task[to_panel_id][]`, `Task[projectIds][]`, `Task[userAssignments][]`, `Task[status][]`, `Task[priority][]`, `Task[searchTags][]`, `page`, `per-page` | — | congres_search_tasks |
| tasks | create | POST | `/task/task/create` | form | form_visible | — | `_csrf`, `Task[name]`, `Task[description]`, `Task[panel_id]`, `Task[to_panel_id]`, `Task[to_panel_id][]`, `Task[deadline]`, `Task[recurrence]`, `Task[recurrenceDate]`, `Task[priority]`, `Task[status]`, `Attachment[files][]`, `tmpId` | — |
| tasks | create_personal | POST | `/task/task/create-personal-task` | form | form_visible | — | `_csrf`, `Task[name]` | — |
| tasks | update | POST | `/task/task/update` | form | form_visible | `id` | `_csrf`, `Task[name]`, `Task[description]`, `Task[deadline]`, `Task[priority]`, `Task[status]`, `Task[value]`, `Task[dependent_id]`, `Attachment[files][]`, `tmpId` | — |
| tasks | upload_attachment | POST | `/task/task/view` | form | form_visible | `id` | `_csrf`, `Attachment[files][]` | — |
| projects | search | GET | `/project/project/index` | form | read_http_200 | `ProjectSearch[search]`, `ProjectSearch[onlyFavorites]`, `ProjectSearch[searchTags][]`, `ProjectSearch[scope_id][]`, `ProjectSearch[year][]`, `ProjectSearch[user_id][]`, `ProjectSearch[priority][]`, `ProjectSearch[status][]`, `ProjectSearch[modelIds][]`, `ProjectSearch[indicator_id][]`, `ProjectSearch[city_id][]`, `ProjectSearch[value]`, `page` | — | congres_search_projects |
| projects | create | POST | `/project/project/create` | form | form_visible | — | `_csrf`, `Project[name]`, `Project[priority]`, `Project[start]`, `Project[value]`, `Project[user_id]`, `Project[scope_id]`, `Project[status]`, `Project[address]`, `Project[x]`, `Project[y]`, `Project[city_id]`, `Project[indicator_id]`, `Project[interruptedReason]`, `TagGroup[index][inputTags]`, `TagGroup[index][inputTags][]`, `Project[body]` | — |
| projects | update | POST | `/project/project/update` | form | form_visible | `id` | `_csrf`, `Project[name]`, `Project[priority]`, `Project[start]`, `Project[value]`, `Project[user_id]`, `Project[scope_id]`, `Project[status]`, `Project[address]`, `Project[x]`, `Project[y]`, `Project[city_id]`, `Project[indicator_id]`, `Project[interruptedReason]`, `TagGroup[index][inputTags]`, `TagGroup[index][inputTags][]`, `Project[body]`, `Attachment[files][]` | — |
| projects | delete | unknown | `/project/project/delete` | action | control_visible | — | — | — |
| projects | clone | unknown | `/project/project/clone` | action | control_visible | — | — | — |
| projects | share | unknown | `/project/project/share` | action | control_visible | — | — | — |
| projects | materialize | unknown | `/project/project/materialize` | action | control_visible | — | — | — |
| projects | toggle_favorite | unknown | `/favorite/alternate` | action | control_visible | — | — | — |
| projects | add_note | unknown | `/note/add` | action | control_visible | — | — | — |
| users | create | POST | `/user/create` | form | form_visible | — | `_csrf`, `Person[avatarUpload]`, `User[name]`, `User[scope_id]`, `User[username]`, `User[email]`, `Person[phone]`, `Person[cellphone]`, `Person[role_id]`, `Person[role_extra]`, `Person[city_id]`, `Person[birthday]`, `Person[advisor_name]`, `Person[advisor_email]`, `Person[advisor_cellphone]`, `Person[obs]` | — |
| users | update | unknown | `/user/update` | action | control_visible | — | — | — |
| users | delete | unknown | `/user/delete` | action | control_visible | — | — | — |
| profile | update_profile_or_password | POST | `/user/me` | form | form_visible | — | `_csrf`, `Person[avatarUpload]`, `User[name]`, `User[scope_id]`, `User[username]`, `User[email]`, `Person[phone]`, `Person[cellphone]`, `Person[role_id]`, `Person[role_extra]`, `Person[city_id]`, `Person[birthday]`, `Person[advisor_name]`, `Person[advisor_email]`, `Person[advisor_cellphone]`, `Person[obs]`, `User[password_old]`, `User[password_raw]`, `User[password_confirm]` | — |
| scopes | create | POST | `/client/create-scope` | form | form_visible | — | `_csrf`, `Scope[name]`, `Scope[parent_id]` | — |
| calendar | create_calendar_configuration | POST | `/calendar/config/create-calendar` | form | form_visible | — | `_csrf`, `Scope[name]`, `CalendarConfig[person_id]`, `CalendarConfig[logoUpload]`, `CalendarConfig[header]`, `CalendarConfig[level]`, `CalendarConfig[subject_level]`, `CalendarConfig[participants_level]`, `CalendarConfig[description_level]`, `CalendarConfig[attachments_level]`, `CalendarConfig[city_id]`, `CalendarConfig[see_invites]`, `CalendarConfig[show_blocks]`, `CalendarConfig[see_shared_contacts]`, `CalendarConfig[reply_to]`, `Scope[parent_id]` | — |
| session | select_scope | POST | `/` | form | form_visible | — | — | — |
| references | list_event_types | GET | `/client/list-event-types` | menu | route_http_200 | — | — | — |
| references | list_person_roles | GET | `/client/list-person-roles` | menu | route_http_200 | — | — | — |
| references | view_calendar_structure | GET | `/client/view-calendars-structure` | menu | route_http_200 | — | — | — |
| references | view_panel_structure | GET | `/client/view-panel-structure` | menu | route_http_200 | — | — | — |
| scopes | update | unknown | `/client/update-scope` | action | control_visible | — | — | — |
| scopes | delete | unknown | `/client/delete-scope` | action | control_visible | — | — | — |
| calendar | manage | unknown | `/calendar/config/manage` | action | control_visible | — | — | — |
| projects | list_data | unknown | `/project/project/list` | action | control_visible | — | — | — |
| projects | open_detail | GET | `/project/project/view` | action | read_http_200 | `id` | — | — |
| projects | open_update_form | GET | `/project/project/update` | action | route_http_200 | `id` | — | — |
| tasks | list_data | unknown | `/task/task/list` | action | control_visible | — | — | — |
| tasks | open_detail | GET | `/task/task/view` | action | read_http_200 | `id` | — | — |
| users | open_detail | GET | `/user/view` | action | control_visible | — | — | — |
| users | open_update_form | GET | `/user/update` | action | control_visible | — | — | — |
| users | list_permissions | GET | `/user/list-permission` | action | control_visible | — | — | — |
| users | delete_permission | unknown | `/user/del-permission` | action | control_visible | — | — | — |
| search | site_search | GET | `/site/search` | script | script_reference | `search` | — | — |
| projects | get_scopes_for_user | GET | `/project/project/get-project-scopes-from-user` | script | script_reference | `user_id` | — | — |
| projects | create_step | POST | `/project/project/create-step` | script | script_reference | — | `name`, `parent_id` | — |
| projects | update_step | POST | `/project/project/update-step` | script | script_reference | `id` | `name` | — |
| projects | delete_step | POST | `/project/project/delete-step` | script | script_reference | `id` | — | — |
| projects | reorder_steps | POST | `/project/project/re-order` | script | script_reference | `id` | `order` | — |
| projects | delete_item | POST | `/project/project/delete-item` | script | script_reference | `id` | — | — |
| tags | create | POST | `/tag/create` | script | script_reference | `group_id` | `name` | — |
| tags | create_group | POST | `/tag/create-group` | script | script_reference | `module`, `scope` | — | — |
| tags | update | POST | `/tag/update` | script | script_reference | `id` | `name` | — |
| tags | update_group | POST | `/tag/update-group` | script | script_reference | `id` | `name`, `multiple`, `required`, `min_role`, `recursive` | — |
| tags | delete | POST | `/tag/delete` | script | script_reference | `id` | — | — |
| tags | delete_group | POST | `/tag/delete-group` | script | script_reference | `id` | — | — |
| tags | reorder | POST | `/tag/re-order` | script | script_reference | `id` | `order` | — |
| routines | clone | GET | `/task/routine/clone` | script | script_reference | `id` | — | — |
| routines | create | POST | `/task/routine/create` | script | script_reference | `scope_id` | — | — |
| routines | update | POST | `/task/routine/update` | script | script_reference | `id` | `name`, `active`, `shared` | — |
| routines | delete | POST | `/task/routine/delete` | script | script_reference | `id` | — | — |
| routines | delete_assignment | POST | `/task/routine/delete-assignment` | script | script_reference | `id` | — | — |
| routines | delete_item | POST | `/task/routine/delete-item` | script | script_reference | `id` | — | — |
| references | create_event_type | POST | `/client/create-event-type` | script | script_reference | — | `name` | — |
| references | update_event_type | POST | `/client/update-event-type` | script | script_reference | `id` | `name` | — |
| references | delete_event_type | POST | `/client/delete-event-type` | script | script_reference | `id` | — | — |
| references | create_person_role | POST | `/client/create-person-role` | script | script_reference | — | `name` | — |
| references | update_person_role | POST | `/client/update-person-role` | script | script_reference | `id` | `name` | — |
| references | delete_person_role | POST | `/client/delete-person-role` | script | script_reference | `id` | — | — |
| mail_templates | clone | POST | `/mail-template/clone` | script | script_reference | `id` | — | — |
| mail_templates | delete | POST | `/mail-template/delete` | script | script_reference | `id` | — | — |
| tasks | alternate_personal_task | POST | `/task/task/alternate-personal-task` | script | script_reference | — | — | — |
| notifications | push_subscription | unknown | `/push/subscribe` | script | script_reference | — | — | — |
| mail_templates | open_task_templates | GET | `/mail-template/task` | menu | route_http_200 | — | — | — |
| performance | open_model_dashboard | GET | `/performance/model/dashboard` | menu | route_visible_uninspected | — | — | — |
| projects | open_boards | GET | `/project/project/boards` | menu | route_http_200 | — | — | — |
| projects | open_dashboard | GET | `/project/project/dashboard` | menu | route_http_200 | — | — | — |
| tags | open_project_tags | GET | `/tag/project-index` | menu | route_http_200 | — | — | — |
| tags | open_project_task_tags | GET | `/tag/project-task-index` | menu | route_http_200 | — | — | — |
| routines | open_index | GET | `/task/routine/index` | menu | route_http_200 | — | — | — |
| routines | open_view | GET | `/task/routine/view` | menu | route_http_200 | — | — | — |
| tasks | open_boards | GET | `/task/task/boards` | menu | route_http_200 | — | — | — |
| tasks | open_calendar | GET | `/task/task/calendar` | menu | route_http_200 | — | — | — |
| tasks | open_dashboard | GET | `/task/task/dashboard` | menu | route_http_200 | — | — | — |
| session | open_home | GET | `/task/task/mine` | menu | route_http_200 | — | — | — |
| calendar | open_user_calendar | GET | `/user/calendar` | menu | route_http_200 | — | — | — |
| users | open_index | GET | `/user/index` | menu | route_http_200 | — | — | — |
| performance | open_user_performance | GET | `/user/performance` | menu | route_http_200 | — | — | — |
| projects | open_user_projects | GET | `/user/project` | menu | route_http_200 | — | — | — |
| tasks | open_user_tasks | GET | `/user/task` | menu | route_http_200 | — | — | — |
| tasks | open_update_form | GET | `/task/task/update` | action | route_http_200 | `id` | — | — |
| tasks | pick | unknown | `/task/task/pick` | action | control_visible | `id` | — | — |
| tasks | email_action | unknown | `/task/task/email` | action | control_visible | — | — | — |
| mail_templates | open_create_form | unknown | `/mail-template/create` | action | control_visible | — | — | — |
| mail_templates | open_update_form | unknown | `/mail-template/update` | action | control_visible | — | — | — |
| mail_templates | open_detail | unknown | `/mail-template/view` | action | control_visible | — | — | — |
| users | select_managers | unknown | `/user/managers` | action | control_visible | — | — | — |
| session | select_scope_filter | POST | `/mail-template/task` | form | form_visible | — | `scopeSelected`, `_csrf` | — |
| session | select_scope_filter | POST | `/project/project/dashboard` | form | form_visible | — | `scopeSelected`, `_csrf` | — |
| session | select_scope_filter | POST | `/tag/project-index` | form | form_visible | — | `scopeSelected`, `_csrf` | — |
| session | select_scope_filter | POST | `/tag/project-task-index` | form | form_visible | — | `scopeSelected`, `_csrf` | — |
| session | select_scope_filter | POST | `/task/routine/index` | form | form_visible | — | `scopeSelected`, `_csrf` | — |
| session | select_scope_filter | POST | `/task/routine/view` | form | form_visible | — | `scopeSelected`, `_csrf` | — |
| session | select_scope_filter | POST | `/task/task/dashboard` | form | form_visible | — | `scopeSelected`, `_csrf` | — |

O catálogo não implementa proxy HTTP. Escritas e ações de efeito colateral continuam desabilitadas no MCP.
