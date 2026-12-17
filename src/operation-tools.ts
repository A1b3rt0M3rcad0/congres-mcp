export type ToolAssociation = {
  name: string;
  coverage: 'direct' | 'equivalent' | 'limited_alternative' | 'catalog_only';
  reason?: string;
};

const TOOL_BY_OPERATION: Record<string, string[]> = {
  'tasks.search': ['congres_search_tasks'],
  'tasks.create': ['congres_get_task_create_fields', 'congres_create_task'],
  'tasks.create_personal': ['congres_create_personal_task'],
  'tasks.update': ['congres_update_task'],
  'tasks.upload_attachment': ['congres_manage_task_auxiliary_action'],
  'tasks.list_data': ['congres_search_tasks'],
  'tasks.open_detail': ['congres_get_task_details'],
  'tasks.open_update_form': ['congres_get_task_details'],
  'tasks.open_boards': ['congres_get_work_view'],
  'tasks.open_calendar': ['congres_get_work_view'],
  'tasks.open_dashboard': ['congres_get_work_view'],
  'tasks.open_user_tasks': ['congres_get_work_view'],
  'tasks.pick': ['congres_manage_task_auxiliary_action'],
  'tasks.email_action': ['congres_manage_task_auxiliary_action'],
  'projects.search': ['congres_search_projects'],
  'projects.list_data': ['congres_search_projects'],
  'projects.open_create_form': ['congres_get_project_create_fields'],
  'projects.create': ['congres_get_project_create_fields', 'congres_create_project'],
  'projects.update': ['congres_update_project', 'congres_update_project_tags'],
  'projects.delete': ['congres_delete_project'],
  'projects.open_clone_form': ['congres_clone_project'],
  'projects.clone': ['congres_clone_project'],
  'projects.share': ['congres_manage_project_auxiliary_action'],
  'projects.materialize': ['congres_manage_project_auxiliary_action'],
  'projects.toggle_favorite': ['congres_manage_project_auxiliary_action'],
  'projects.add_note': ['congres_add_project_occurrence'],
  'projects.open_detail': ['congres_get_project_details'],
  'projects.open_update_form': ['congres_get_project_details', 'congres_get_project_tag_fields', 'congres_update_project', 'congres_update_project_tags'],
  'projects.list_attachments': ['congres_get_project_files'],
  'projects.download_attachment': ['congres_download_project_file'],
  'projects.upload_attachment': ['congres_upload_project_file'],
  'projects.delete_attachment': ['congres_delete_project_file'],
  'projects.get_scopes_for_user': ['congres_get_project_create_fields', 'congres_update_project'],
  'projects.open_boards': ['congres_get_work_view'],
  'projects.open_dashboard': ['congres_get_work_view'],
  'projects.open_user_projects': ['congres_get_work_view'],
  'users.create': ['congres_get_user_create_fields', 'congres_create_user'],
  'users.open_create_form': ['congres_get_user_create_fields'],
  'users.update': ['congres_update_user'],
  'users.search': ['congres_search_users'],
  'users.search_city_options': ['congres_get_user_create_fields', 'congres_create_user', 'congres_update_user'],
  'users.delete': ['congres_manage_user_admin_action'],
  'users.open_detail': ['congres_get_user_details'],
  'users.open_update_form': ['congres_get_user_details', 'congres_update_user'],
  'users.list_permissions': ['congres_get_user_permissions'],
  'users.preflight_add_permission': ['congres_get_user_permissions'],
  'users.add_permission': ['congres_update_user_permission'],
  'users.delete_permission': ['congres_manage_user_admin_action'],
  'users.send_email': ['congres_manage_user_admin_action'],
  'users.select_managers': ['congres_get_user_manager_options'],
  'users.assign_managers': ['congres_manage_user_admin_action'],
  'users.open_index': ['congres_get_page_structure', 'congres_search_users'],
  'profile.update_profile_or_password': ['congres_update_own_profile'],
  'session.select_scope_filter': ['congres_set_scope_filter'],
  'scopes.create': ['congres_get_scope_create_fields', 'congres_create_scope'],
  'calendar.create_calendar_configuration': ['congres_get_calendar_configuration_fields', 'congres_create_calendar_configuration'],
  'references.list_event_types': ['congres_get_reference_catalog'],
  'references.list_person_roles': ['congres_get_reference_catalog'],
  'references.view_calendar_structure': ['congres_get_page_structure'],
  'references.view_panel_structure': ['congres_get_page_structure'],
  'references.create_event_type': ['congres_manage_reference_catalog'],
  'references.update_event_type': ['congres_manage_reference_catalog'],
  'references.delete_event_type': ['congres_manage_reference_catalog'],
  'references.create_person_role': ['congres_manage_reference_catalog'],
  'references.update_person_role': ['congres_manage_reference_catalog'],
  'references.delete_person_role': ['congres_manage_reference_catalog'],
  'search.site_search': ['congres_search_global'],
  'tags.create': ['congres_manage_project_tag_catalog'],
  'tags.create_group': ['congres_manage_project_tag_catalog'],
  'tags.update': ['congres_manage_project_tag_catalog'],
  'tags.update_group': ['congres_manage_project_tag_catalog'],
  'tags.delete': ['congres_manage_project_tag_catalog'],
  'tags.delete_group': ['congres_manage_project_tag_catalog'],
  'tags.reorder': ['congres_manage_project_tag_catalog'],
  'tags.open_project_tags': ['congres_get_tag_catalog'],
  'tags.open_project_task_tags': ['congres_get_tag_catalog'],
  'routines.clone': ['congres_manage_routines'],
  'routines.create': ['congres_manage_routines'],
  'routines.update': ['congres_manage_routines'],
  'routines.delete': ['congres_manage_routines'],
  'routines.open_index': ['congres_get_routines'],
  'routines.open_view': ['congres_get_page_structure'],
  'mail_templates.clone': ['congres_manage_mail_templates'],
  'mail_templates.delete': ['congres_manage_mail_templates'],
  'mail_templates.open_task_templates': ['congres_get_mail_templates'],
  'performance.open_model_dashboard': ['congres_get_page_structure'],
  'performance.open_user_performance': ['congres_get_page_structure'],
  'calendar.open_user_calendar': ['congres_get_page_structure'],
  'session.open_home': ['congres_get_work_view'],
};

const LIMITED_ALTERNATIVES: Record<string, { tool: string; reason: string }> = {
  'users.export': {
    tool: 'congres_search_users',
    reason: 'Exportação em massa não é disponibilizada; a busca paginada permite consultas delimitadas sem gerar um arquivo de dados pessoais.',
  },
};

const UNAVAILABLE_REASONS: Record<string, string> = {
  'session.select_scope': 'O formulário POST da página raiz não foi inspecionado; congres_set_scope_filter cobre apenas sete formulários fixos observados.',
  'scopes.update': 'Método, campos e leitura de retorno não foram confirmados; não envie a rota de alteração por suposição.',
  'scopes.delete': 'Método e resposta não foram confirmados; exclusão de setor não tem leitura de retorno segura.',
  'calendar.manage': 'A rota de gerenciamento respondeu HTTP 403 na inspeção autenticada; não há schema acessível.',
  'projects.create_step': 'O JavaScript mostra name e parent_id, mas não foi observado o contexto do projeto, formato do corpo nem leitura de retorno.',
  'projects.update_step': 'O JavaScript mostra id e name, mas a lista de etapas, formato do corpo e leitura de retorno não foram observados.',
  'projects.delete_step': 'A referência estática mostra id, mas o alvo e a possibilidade de restauração não foram confirmados.',
  'projects.reorder_steps': 'A referência estática mostra id e order, mas os IDs, formato de ordenação e leitura de retorno não foram observados.',
  'projects.delete_item': 'A referência estática mostra id, mas o tipo de item, alvo e reversão não foram confirmados.',
  'routines.delete_assignment': 'A lista de rotinas estava vazia e não revelou IDs ou estrutura de atribuições; alvo e leitura de retorno não estão disponíveis.',
  'routines.delete_item': 'A lista de rotinas estava vazia e não revelou IDs ou estrutura de itens; alvo e leitura de retorno não estão disponíveis.',
  'tasks.alternate_personal_task': 'A rota aparece em JavaScript, mas seus parâmetros e efeito não foram observados.',
  'notifications.push_subscription': 'A inscrição depende da Push API e de permissão/interação no navegador; não é uma operação que o MCP possa executar no lugar do cliente browser.',
  'mail_templates.open_create_form': 'A leitura autenticada de /mail-template/create retornou HTTP 403; formulário e schema não estão disponíveis.',
  'mail_templates.open_update_form': 'O formulário de edição não foi acessado nem teve schema confirmado.',
  'mail_templates.open_detail': 'A rota de detalhe não teve conteúdo/resposta validado; a Tool atual só lista nomes.',
};

export function getOperationToolAssociation(module: string, operation: string, executable: boolean): {
  toolAssociations: ToolAssociation[];
  supportReason?: string;
} {
  const key = `${module}.${operation}`;
  const tools = TOOL_BY_OPERATION[key];
  if (tools) return {
    toolAssociations: tools.map((name) => ({ name, coverage: tools.length === 1 ? 'direct' : 'equivalent' })),
  };
  const alternative = LIMITED_ALTERNATIVES[key];
  if (alternative) return {
    toolAssociations: [{ name: alternative.tool, coverage: 'limited_alternative', reason: alternative.reason }],
    supportReason: alternative.reason,
  };
  if (executable) throw new Error(`Executable operation ${key} has no associated MCP tool.`);
  const reason = UNAVAILABLE_REASONS[key];
  if (!reason) throw new Error(`Non-executable operation ${key} has no documented support reason.`);
  return {
    toolAssociations: [{ name: 'congres_accessible_capabilities', coverage: 'catalog_only', reason }],
    supportReason: reason,
  };
}
