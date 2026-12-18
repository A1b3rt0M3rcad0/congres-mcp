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
  'tasks.pick': ['congres_manage_task_auxiliary_action'],
  'projects.search': ['congres_search_projects'],
  'projects.list_data': ['congres_search_projects'],
  'projects.open_create_form': ['congres_get_project_create_fields'],
  'projects.create': ['congres_get_project_create_fields', 'congres_create_project'],
  'projects.update': ['congres_update_project', 'congres_update_project_tags'],
  'projects.delete': ['congres_delete_project'],
  'projects.clone': ['congres_clone_project'],
  'projects.open_clone_form': ['congres_get_project_clone_options'],
  'projects.share': ['congres_manage_project_auxiliary_action'],
  'projects.materialize': ['congres_manage_project_auxiliary_action'],
  'projects.toggle_favorite': ['congres_manage_project_auxiliary_action'],
  'projects.add_note': ['congres_add_project_occurrence'],
  'projects.open_detail': ['congres_get_project_details'],
  'projects.create_step': ['congres_v2_manage_project_steps'],
  'projects.update_step': ['congres_v2_manage_project_steps'],
  'projects.reorder_steps': ['congres_v2_manage_project_steps'],
  'projects.open_update_form': ['congres_get_project_details', 'congres_get_project_tag_fields'],
  'projects.list_attachments': ['congres_get_project_files'],
  'projects.download_attachment': ['congres_download_project_file'],
  'projects.upload_attachment': ['congres_upload_project_file'],
  'projects.delete_attachment': ['congres_delete_project_file'],
  'users.create': ['congres_get_user_create_fields', 'congres_create_user'],
  'users.open_create_form': ['congres_get_user_create_fields'],
  'users.update': ['congres_update_user'],
  'users.search': ['congres_search_users'],
  'users.open_detail': ['congres_get_user_details'],
  'users.open_update_form': ['congres_get_user_details'],
  'users.list_permissions': ['congres_get_user_permissions'],
  'users.delete_permission': ['congres_manage_user_admin_action'],
  'users.open_index': ['congres_get_page_structure', 'congres_search_users'],
  'scopes.create': ['congres_get_scope_create_fields', 'congres_create_scope'],
  'scopes.update': ['congres_v2_update_scope'],
  'references.list_person_roles': ['congres_get_reference_catalog'],
  'references.view_calendar_structure': ['congres_get_page_structure'],
  'calendar.create_calendar_configuration': ['congres_get_calendar_configuration_fields', 'congres_create_calendar_configuration'],
  'references.view_panel_structure': ['congres_get_page_structure'],
  'performance.open_model_dashboard': ['congres_get_performance_dashboard'],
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
  'mail_templates.clone': ['congres_manage_mail_templates'],
  'mail_templates.delete': ['congres_manage_mail_templates'],
  'mail_templates.open_task_templates': ['congres_get_mail_templates'],
  'mail_templates.open_create_form': ['congres_get_mail_template_form_fields'],
  'mail_templates.open_update_form': ['congres_get_mail_template_form_fields', 'congres_get_mail_template_details'],
  'mail_templates.open_detail': ['congres_get_mail_template_details'],
};

const V2_EQUIVALENCE_REASONS: Record<string, string> = {
  'projects.search': 'A busca MCP usa o contrato V2 observado e enriquece cada projeto da página com GET /project/projects/{uuid}/data: project.indicator retorna o nome visível ou null quando não há vínculo. A página é limitada a 20 itens por causa dessas leituras adicionais.',
  'scopes.update': 'A operação é coberta pelos campos limitados e confirmados de PATCH /admin/scopes/{uuid}/inline-update em congres_v2_update_scope; o caminho e método da linha principal preservam a referência histórica, não são chamados pelo runtime.',
  'projects.create_step': 'O frontend V2 confirma POST /project/projects/{project}/steps com name e parent_uuid null; a antiga rota/campos da linha principal não são chamados.',
  'projects.update_step': 'O frontend V2 confirma PATCH /project/projects/{project}/steps/{step}/field com field/value e read-back em overview.stages; a antiga rota/campos da linha principal não são chamados.',
  'projects.reorder_steps': 'O frontend V2 confirma PATCH /project/projects/{project}/steps/reorder com a lista completa de UUIDs em order e read-back em overview.stages; a antiga rota/campos da linha principal não são chamados.',
};

const LIMITED_ALTERNATIVES: Record<string, { tool: string; reason: string }> = {
  'users.select_managers': {
    tool: 'congres_get_user_manager_options',
    reason: 'A V2 substituiu a lista em lote da V1 por opções de papéis/campos por módulo. A Tool lista essas opções, e congres_update_user_permission altera uma permissão individual; não fornece uma lista em lote de identidades candidatas.',
  },
  'users.assign_managers': {
    tool: 'congres_update_user_permission',
    reason: 'A V2 permite alterar papel/campos de uma permissão individual com read-back, mas não oferece atribuição em lote de gerentes de módulos.',
  },
  'users.export': {
    tool: 'congres_search_users',
    reason: 'Exportação em massa não é disponibilizada; a busca paginada permite consultas delimitadas sem gerar um arquivo de dados pessoais.',
  },
  'projects.get_scopes_for_user': {
    tool: 'congres_get_project_create_fields',
    reason: 'A V2 disponibiliza os setores que a conta atual pode selecionar em projetos; a consulta de escopos específicos de outro user_id não foi confirmada.',
  },
  'users.preflight_add_permission': {
    tool: 'congres_get_user_permissions',
    reason: 'O catálogo V2 mostra permissões e opções existentes; não simula a prévia de criação de uma permissão que a V2 não expõe.',
  },
  'profile.update_profile_or_password': {
    tool: 'congres_update_own_profile',
    reason: 'A Tool V2 atualiza campos descritivos do perfil, mas não altera senha nem implementa o formulário inteiro da operação antiga.',
  },
  'routines.open_view': {
    tool: 'congres_get_routines',
    reason: 'A lista V2 de rotinas fornece metadados paginados; não reproduz a tela de detalhe nem seus itens e atribuições.',
  },
  'tasks.open_boards': {
    tool: 'congres_get_work_view',
    reason: 'V2 não expõe o layout de quadros nesta conta; a Tool retorna listas paginadas de tarefas e projetos e os totais da fila, sem colunas ou agrupamento visual.',
  },
  'tasks.open_calendar': {
    tool: 'congres_get_work_view',
    reason: 'O resumo V2 informa apenas a contagem de eventos do calendário; não fornece eventos, horários ou uma visualização de calendário.',
  },
  'tasks.open_dashboard': {
    tool: 'congres_get_work_view',
    reason: 'A visão geral V2 combina listas e totais de fila; não reproduz um dashboard analítico nem seus gráficos.',
  },
  'tasks.open_user_tasks': {
    tool: 'congres_get_work_view',
    reason: 'A lista V2 mostra tarefas acessíveis à conta, mas não oferece filtro confirmado por outro usuário; não equivale à lista individual.',
  },
  'projects.open_boards': {
    tool: 'congres_get_work_view',
    reason: 'V2 não expõe o layout de quadros nesta conta; a Tool retorna listas paginadas e não colunas ou agrupamento visual.',
  },
  'projects.open_dashboard': {
    tool: 'congres_get_work_view',
    reason: 'A visão geral V2 combina listas e totais de fila; não reproduz um dashboard analítico nem seus gráficos.',
  },
  'projects.open_user_projects': {
    tool: 'congres_get_work_view',
    reason: 'A lista V2 inclui projetos visíveis e permite filtrar gerente; não foi confirmado um filtro por usuário específico.',
  },
  'session.open_home': {
    tool: 'congres_get_work_view',
    reason: 'A Tool retorna as contagens conhecidas e as listas paginadas V2; não reproduz todos os módulos ou atalhos da página inicial.',
  },
  'session.select_scope_filter': {
    tool: 'congres_set_scope_filter',
    reason: 'A V2 permite salvar a preferência dashboard_project_scope_uuid do painel de projetos. Isso não restaura os sete filtros V1 nem configura outros módulos; buscas pontuais continuam aceitando filtros por chamada.',
  },
};

const V2_GAPS: Record<string, string> = {
  'calendar.open_user_calendar': 'A conta não tem contrato V2 acessível confirmado para consultar eventos ou a agenda pessoal; a estrutura administrativa não substitui essa consulta.',
  'performance.open_user_performance': 'A conta não tem contrato V2 acessível confirmado para registros ou valores individuais de desempenho.',
  'users.search_city_options': 'O formulário V2 de usuário não fornece uma opção de pesquisa dinâmica por cidades; não há contrato equivalente confirmado.',
  'users.delete': 'Não há ação V2 de exclusão de conta confirmada. Inativar usuário é uma ação diferente e não será usada como substituto.',
  'users.send_email': 'Não há ação V2 de email genérico. Enviar credenciais é uma finalidade específica e não substitui esta operação.',
  'users.add_permission': 'A V2 permite editar ou remover uma permissão visível, mas não foi confirmado um contrato para criar permissões.',
  'tasks.email_action': 'Rota e payload do composer V2 foram confirmados, e congres_v2_get_task_email_options lê as opções sem expor conteúdo; o POST de envio permanece catalog-only porque a resposta/entrega não pode ser confirmada semanticamente.',
  'references.list_event_types': 'O catálogo V2 de tipos de evento não foi confirmado para esta conta; cargos pessoais são outro catálogo.',
  'references.create_event_type': 'A V2 não expõe um contrato de criação para tipos de evento; cargos pessoais são outro catálogo.',
  'references.update_event_type': 'A V2 não expõe um contrato de edição para tipos de evento; cargos pessoais são outro catálogo.',
  'references.delete_event_type': 'A V2 não expõe um contrato de exclusão para tipos de evento; cargos pessoais são outro catálogo.',
};

const UNAVAILABLE_REASONS: Record<string, string> = {
  'session.select_scope': 'O formulário POST da página raiz não foi inspecionado; congres_set_scope_filter cobre somente a preferência de setor do painel de projetos V2.',
  'scopes.delete': 'V2 tem DELETE e GET deletion-preview com permission_count/scope_count, mas o resultado real da exclusão e uma reversão segura não foram validados; manter fora do MCP até haver aprovação e teste descartável reversível.',
  'calendar.manage': 'A rota de gerenciamento respondeu HTTP 403 na inspeção autenticada; não há schema acessível.',
  'projects.delete_step': 'V2 mostra DELETE /project/projects/{project}/steps/{step}, mas a leitura resumida não confirma filhos/itens nem uma reversão; a Tool não envia exclusões de etapas.',
  'projects.delete_item': 'V2 mostra DELETE /project/projects/{project}/items/{item}, mas não há listagem confirmada de itens/projeto para resolver o alvo e os efeitos; a Tool não envia exclusões de itens.',
  'routines.delete_assignment': 'A lista de rotinas estava vazia e não revelou IDs ou estrutura de atribuições; alvo e leitura de retorno não estão disponíveis.',
  'routines.delete_item': 'A lista de rotinas estava vazia e não revelou IDs ou estrutura de itens; alvo e leitura de retorno não estão disponíveis.',
  'tasks.alternate_personal_task': 'A rota aparece em JavaScript, mas seus parâmetros e efeito não foram observados.',
  'notifications.push_subscription': 'A inscrição depende da Push API e de permissão/interação no navegador; não é uma operação que o MCP possa executar no lugar do cliente browser.',
};

export function getOperationToolAssociation(module: string, operation: string, executable: boolean): {
  toolAssociations: ToolAssociation[];
  supportReason?: string;
} {
  const key = `${module}.${operation}`;
  const gapReason = V2_GAPS[key];
  if (gapReason) return {
    toolAssociations: [{ name: 'congres_accessible_capabilities', coverage: 'catalog_only', reason: gapReason }],
    supportReason: gapReason,
  };
  const tools = TOOL_BY_OPERATION[key];
  if (tools) return {
    toolAssociations: tools.map((name) => ({ name, coverage: tools.length === 1 ? 'direct' : 'equivalent' })),
    ...(V2_EQUIVALENCE_REASONS[key] ? { supportReason: V2_EQUIVALENCE_REASONS[key] } : {}),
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
