import { parse } from 'parse5';

const ORIGIN = 'https://imbituba.congres.com.br';
const MAX_RESPONSE_BYTES = 1_500_000;
const MAX_VISIBLE_MENU_ROUTES = 200;
const REQUEST_TIMEOUT_MS = 8_000;
const OPERATION_TIMEOUT_MS = 24_000;

export const TASK_STATUSES = [
  'not_started', 'in_progress', 'pending', 'ready_for_acceptance', 'accepted', 'archived', 'discontinued',
] as const;
export type TaskStatus = typeof TASK_STATUSES[number];
export const PROJECT_STATUSES = ['draft', 'not_started', 'in_progress', 'interrupted', 'finished', 'archived'] as const;
export type ProjectStatus = typeof PROJECT_STATUSES[number];
export const PROJECT_PRIORITIES = ['low', 'normal', 'high'] as const;
export type ProjectPriority = typeof PROJECT_PRIORITIES[number];

export type Task = { id: string; title: string; status: TaskStatus | null; projectId: string | null };
export type Project = { id: string; name: string; year: number | null; status: ProjectStatus | null; priority: ProjectPriority | null };
export type ProjectDetails = { id: string; name: string; description: string | null };
export type GlobalSearchResult = {
  query: string;
  projects: Array<{ id: string; name: string }>;
  tasks: Array<{ id: string; title: string }>;
  truncated: { projects: boolean; tasks: boolean };
  otherResultCounts: { events: number; minutes: number };
};
export type SearchPage<T> = { page: number; count: number; hasMore: boolean; items: T[] };
export type ObservedOperation = {
  module: string;
  operation: string;
  method: 'GET' | 'POST' | 'unknown';
  path: string;
  evidence: 'menu' | 'form' | 'action' | 'script';
  mcpEnabled: boolean;
  accessEvidence?: 'read_http_200' | 'route_http_200' | 'route_visible_uninspected' | 'form_visible' | 'control_visible' | 'script_reference';
  queryParameters?: string[];
  bodyFields?: string[];
};
export const CAPABILITY_GROUPS = [
  'work_management',
  'search',
  'identity_access',
  'planning_reference',
  'communications',
  'analytics',
] as const;
export type CapabilityGroup = typeof CAPABILITY_GROUPS[number];
export type ResponseEvidence = 'mcp_output_contract_validated' | 'http_200_schema_unknown' | 'json_empty_shape_only' | 'not_observed';

const CAPABILITY_GROUP_BY_MODULE: Record<string, CapabilityGroup> = {
  tasks: 'work_management',
  projects: 'work_management',
  search: 'search',
  users: 'identity_access',
  profile: 'identity_access',
  scopes: 'identity_access',
  session: 'identity_access',
  calendar: 'planning_reference',
  references: 'planning_reference',
  tags: 'planning_reference',
  routines: 'planning_reference',
  mail_templates: 'communications',
  notifications: 'communications',
  performance: 'analytics',
};

function capabilityGroupForModule(module: string): CapabilityGroup {
  const group = CAPABILITY_GROUP_BY_MODULE[module];
  if (!group) throw new Error(`No capability group is defined for module: ${module}`);
  return group;
}

export const OBSERVED_OPERATIONS: ObservedOperation[] = [
  { module: 'tasks', operation: 'search', method: 'GET', path: '/task/task/index', evidence: 'form', mcpEnabled: true },
  { module: 'tasks', operation: 'create', method: 'POST', path: '/task/task/create', evidence: 'form', mcpEnabled: false },
  { module: 'tasks', operation: 'create_personal', method: 'POST', path: '/task/task/create-personal-task', evidence: 'form', mcpEnabled: false },
  { module: 'tasks', operation: 'update', method: 'POST', path: '/task/task/update', evidence: 'form', mcpEnabled: false },
  { module: 'tasks', operation: 'upload_attachment', method: 'POST', path: '/task/task/view', evidence: 'form', mcpEnabled: false, accessEvidence: 'form_visible' },
  { module: 'projects', operation: 'search', method: 'GET', path: '/project/project/index', evidence: 'form', mcpEnabled: true },
  { module: 'projects', operation: 'create', method: 'POST', path: '/project/project/create', evidence: 'form', mcpEnabled: false },
  { module: 'projects', operation: 'update', method: 'POST', path: '/project/project/update', evidence: 'form', mcpEnabled: false },
  { module: 'projects', operation: 'delete', method: 'unknown', path: '/project/project/delete', evidence: 'action', mcpEnabled: false },
  { module: 'projects', operation: 'clone', method: 'unknown', path: '/project/project/clone', evidence: 'action', mcpEnabled: false },
  { module: 'projects', operation: 'share', method: 'unknown', path: '/project/project/share', evidence: 'action', mcpEnabled: false },
  { module: 'projects', operation: 'materialize', method: 'unknown', path: '/project/project/materialize', evidence: 'action', mcpEnabled: false },
  { module: 'projects', operation: 'toggle_favorite', method: 'unknown', path: '/favorite/alternate', evidence: 'action', mcpEnabled: false },
  { module: 'projects', operation: 'add_note', method: 'unknown', path: '/note/add', evidence: 'action', mcpEnabled: false },
  { module: 'users', operation: 'create', method: 'POST', path: '/user/create', evidence: 'form', mcpEnabled: false },
  { module: 'users', operation: 'update', method: 'unknown', path: '/user/update', evidence: 'action', mcpEnabled: false },
  { module: 'users', operation: 'delete', method: 'unknown', path: '/user/delete', evidence: 'action', mcpEnabled: false },
  { module: 'profile', operation: 'update_profile_or_password', method: 'POST', path: '/user/me', evidence: 'form', mcpEnabled: false },
  { module: 'scopes', operation: 'create', method: 'POST', path: '/client/create-scope', evidence: 'form', mcpEnabled: false },
  { module: 'calendar', operation: 'create_calendar_configuration', method: 'POST', path: '/calendar/config/create-calendar', evidence: 'form', mcpEnabled: false },
  { module: 'session', operation: 'select_scope', method: 'POST', path: '/', evidence: 'form', mcpEnabled: false },
  { module: 'references', operation: 'list_event_types', method: 'GET', path: '/client/list-event-types', evidence: 'menu', mcpEnabled: false },
  { module: 'references', operation: 'list_person_roles', method: 'GET', path: '/client/list-person-roles', evidence: 'menu', mcpEnabled: false },
  { module: 'references', operation: 'view_calendar_structure', method: 'GET', path: '/client/view-calendars-structure', evidence: 'menu', mcpEnabled: false },
  { module: 'references', operation: 'view_panel_structure', method: 'GET', path: '/client/view-panel-structure', evidence: 'menu', mcpEnabled: false },
  { module: 'scopes', operation: 'update', method: 'unknown', path: '/client/update-scope', evidence: 'action', mcpEnabled: false },
  { module: 'scopes', operation: 'delete', method: 'unknown', path: '/client/delete-scope', evidence: 'action', mcpEnabled: false },
  { module: 'calendar', operation: 'manage', method: 'unknown', path: '/calendar/config/manage', evidence: 'action', mcpEnabled: false },
  { module: 'projects', operation: 'list_data', method: 'unknown', path: '/project/project/list', evidence: 'action', mcpEnabled: false },
  { module: 'projects', operation: 'open_detail', method: 'GET', path: '/project/project/view', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', queryParameters: ['id'] },
  { module: 'projects', operation: 'open_update_form', method: 'GET', path: '/project/project/update', evidence: 'action', mcpEnabled: false, accessEvidence: 'route_http_200', queryParameters: ['id'] },
  { module: 'tasks', operation: 'list_data', method: 'unknown', path: '/task/task/list', evidence: 'action', mcpEnabled: false },
  { module: 'tasks', operation: 'open_detail', method: 'GET', path: '/task/task/view', evidence: 'action', mcpEnabled: false, accessEvidence: 'read_http_200', queryParameters: ['id'] },
  { module: 'users', operation: 'open_detail', method: 'GET', path: '/user/view', evidence: 'action', mcpEnabled: false },
  { module: 'users', operation: 'open_update_form', method: 'GET', path: '/user/update', evidence: 'action', mcpEnabled: false },
  { module: 'users', operation: 'list_permissions', method: 'GET', path: '/user/list-permission', evidence: 'action', mcpEnabled: false },
  { module: 'users', operation: 'delete_permission', method: 'unknown', path: '/user/del-permission', evidence: 'action', mcpEnabled: false },
  { module: 'search', operation: 'site_search', method: 'GET', path: '/site/search', evidence: 'script', mcpEnabled: true },
  { module: 'projects', operation: 'get_scopes_for_user', method: 'GET', path: '/project/project/get-project-scopes-from-user', evidence: 'script', mcpEnabled: false },
  { module: 'projects', operation: 'create_step', method: 'POST', path: '/project/project/create-step', evidence: 'script', mcpEnabled: false },
  { module: 'projects', operation: 'update_step', method: 'POST', path: '/project/project/update-step', evidence: 'script', mcpEnabled: false },
  { module: 'projects', operation: 'delete_step', method: 'POST', path: '/project/project/delete-step', evidence: 'script', mcpEnabled: false },
  { module: 'projects', operation: 'reorder_steps', method: 'POST', path: '/project/project/re-order', evidence: 'script', mcpEnabled: false },
  { module: 'projects', operation: 'delete_item', method: 'POST', path: '/project/project/delete-item', evidence: 'script', mcpEnabled: false },
  { module: 'tags', operation: 'create', method: 'POST', path: '/tag/create', evidence: 'script', mcpEnabled: false },
  { module: 'tags', operation: 'create_group', method: 'POST', path: '/tag/create-group', evidence: 'script', mcpEnabled: false },
  { module: 'tags', operation: 'update', method: 'POST', path: '/tag/update', evidence: 'script', mcpEnabled: false },
  { module: 'tags', operation: 'update_group', method: 'POST', path: '/tag/update-group', evidence: 'script', mcpEnabled: false },
  { module: 'tags', operation: 'delete', method: 'POST', path: '/tag/delete', evidence: 'script', mcpEnabled: false },
  { module: 'tags', operation: 'delete_group', method: 'POST', path: '/tag/delete-group', evidence: 'script', mcpEnabled: false },
  { module: 'tags', operation: 'reorder', method: 'POST', path: '/tag/re-order', evidence: 'script', mcpEnabled: false },
  { module: 'routines', operation: 'clone', method: 'GET', path: '/task/routine/clone', evidence: 'script', mcpEnabled: false },
  { module: 'routines', operation: 'create', method: 'POST', path: '/task/routine/create', evidence: 'script', mcpEnabled: false },
  { module: 'routines', operation: 'update', method: 'POST', path: '/task/routine/update', evidence: 'script', mcpEnabled: false },
  { module: 'routines', operation: 'delete', method: 'POST', path: '/task/routine/delete', evidence: 'script', mcpEnabled: false },
  { module: 'routines', operation: 'delete_assignment', method: 'POST', path: '/task/routine/delete-assignment', evidence: 'script', mcpEnabled: false },
  { module: 'routines', operation: 'delete_item', method: 'POST', path: '/task/routine/delete-item', evidence: 'script', mcpEnabled: false },
  { module: 'references', operation: 'create_event_type', method: 'POST', path: '/client/create-event-type', evidence: 'script', mcpEnabled: false },
  { module: 'references', operation: 'update_event_type', method: 'POST', path: '/client/update-event-type', evidence: 'script', mcpEnabled: false },
  { module: 'references', operation: 'delete_event_type', method: 'POST', path: '/client/delete-event-type', evidence: 'script', mcpEnabled: false },
  { module: 'references', operation: 'create_person_role', method: 'POST', path: '/client/create-person-role', evidence: 'script', mcpEnabled: false },
  { module: 'references', operation: 'update_person_role', method: 'POST', path: '/client/update-person-role', evidence: 'script', mcpEnabled: false },
  { module: 'references', operation: 'delete_person_role', method: 'POST', path: '/client/delete-person-role', evidence: 'script', mcpEnabled: false },
  { module: 'mail_templates', operation: 'clone', method: 'POST', path: '/mail-template/clone', evidence: 'script', mcpEnabled: false },
  { module: 'mail_templates', operation: 'delete', method: 'POST', path: '/mail-template/delete', evidence: 'script', mcpEnabled: false },
  { module: 'tasks', operation: 'alternate_personal_task', method: 'POST', path: '/task/task/alternate-personal-task', evidence: 'script', mcpEnabled: false },
  { module: 'notifications', operation: 'push_subscription', method: 'unknown', path: '/push/subscribe', evidence: 'script', mcpEnabled: false },
  { module: 'mail_templates', operation: 'open_task_templates', method: 'GET', path: '/mail-template/task', evidence: 'menu', mcpEnabled: false },
  { module: 'performance', operation: 'open_model_dashboard', method: 'GET', path: '/performance/model/dashboard', evidence: 'menu', mcpEnabled: false, accessEvidence: 'route_visible_uninspected' },
  { module: 'projects', operation: 'open_boards', method: 'GET', path: '/project/project/boards', evidence: 'menu', mcpEnabled: false },
  { module: 'projects', operation: 'open_dashboard', method: 'GET', path: '/project/project/dashboard', evidence: 'menu', mcpEnabled: false },
  { module: 'tags', operation: 'open_project_tags', method: 'GET', path: '/tag/project-index', evidence: 'menu', mcpEnabled: false },
  { module: 'tags', operation: 'open_project_task_tags', method: 'GET', path: '/tag/project-task-index', evidence: 'menu', mcpEnabled: false },
  { module: 'routines', operation: 'open_index', method: 'GET', path: '/task/routine/index', evidence: 'menu', mcpEnabled: false },
  { module: 'routines', operation: 'open_view', method: 'GET', path: '/task/routine/view', evidence: 'menu', mcpEnabled: false },
  { module: 'tasks', operation: 'open_boards', method: 'GET', path: '/task/task/boards', evidence: 'menu', mcpEnabled: false },
  { module: 'tasks', operation: 'open_calendar', method: 'GET', path: '/task/task/calendar', evidence: 'menu', mcpEnabled: false },
  { module: 'tasks', operation: 'open_dashboard', method: 'GET', path: '/task/task/dashboard', evidence: 'menu', mcpEnabled: false },
  { module: 'session', operation: 'open_home', method: 'GET', path: '/task/task/mine', evidence: 'menu', mcpEnabled: false },
  { module: 'calendar', operation: 'open_user_calendar', method: 'GET', path: '/user/calendar', evidence: 'menu', mcpEnabled: false },
  { module: 'users', operation: 'open_index', method: 'GET', path: '/user/index', evidence: 'menu', mcpEnabled: false },
  { module: 'performance', operation: 'open_user_performance', method: 'GET', path: '/user/performance', evidence: 'menu', mcpEnabled: false },
  { module: 'projects', operation: 'open_user_projects', method: 'GET', path: '/user/project', evidence: 'menu', mcpEnabled: false },
  { module: 'tasks', operation: 'open_user_tasks', method: 'GET', path: '/user/task', evidence: 'menu', mcpEnabled: false },
  { module: 'tasks', operation: 'open_update_form', method: 'GET', path: '/task/task/update', evidence: 'action', mcpEnabled: false, accessEvidence: 'route_http_200', queryParameters: ['id'] },
  { module: 'tasks', operation: 'pick', method: 'unknown', path: '/task/task/pick', evidence: 'action', mcpEnabled: false, queryParameters: ['id'] },
  { module: 'tasks', operation: 'email_action', method: 'unknown', path: '/task/task/email', evidence: 'action', mcpEnabled: false },
  { module: 'mail_templates', operation: 'open_create_form', method: 'unknown', path: '/mail-template/create', evidence: 'action', mcpEnabled: false },
  { module: 'mail_templates', operation: 'open_update_form', method: 'unknown', path: '/mail-template/update', evidence: 'action', mcpEnabled: false },
  { module: 'mail_templates', operation: 'open_detail', method: 'unknown', path: '/mail-template/view', evidence: 'action', mcpEnabled: false },
  { module: 'users', operation: 'select_managers', method: 'unknown', path: '/user/managers', evidence: 'action', mcpEnabled: false },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/mail-template/task', evidence: 'form', mcpEnabled: false },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/project/project/dashboard', evidence: 'form', mcpEnabled: false },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/tag/project-index', evidence: 'form', mcpEnabled: false },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/tag/project-task-index', evidence: 'form', mcpEnabled: false },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/task/routine/index', evidence: 'form', mcpEnabled: false },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/task/routine/view', evidence: 'form', mcpEnabled: false },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/task/task/dashboard', evidence: 'form', mcpEnabled: false },
];

const OBSERVED_REQUEST_FIELDS: Record<string, { queryParameters?: string[]; bodyFields?: string[] }> = {
  'tasks.search': { queryParameters: ['Task[name]', 'Task[search]', 'Task[start]', 'Task[end]', 'Task[panel_id][]', 'Task[to_panel_id][]', 'Task[projectIds][]', 'Task[userAssignments][]', 'Task[status][]', 'Task[priority][]', 'Task[searchTags][]', 'page', 'per-page'] },
  'tasks.create': { bodyFields: ['_csrf', 'Task[name]', 'Task[description]', 'Task[panel_id]', 'Task[to_panel_id]', 'Task[to_panel_id][]', 'Task[deadline]', 'Task[recurrence]', 'Task[recurrenceDate]', 'Task[priority]', 'Task[status]', 'Attachment[files][]', 'tmpId'] },
  'tasks.create_personal': { bodyFields: ['_csrf', 'Task[name]'] },
  'tasks.update': { queryParameters: ['id'], bodyFields: ['_csrf', 'Task[name]', 'Task[description]', 'Task[deadline]', 'Task[priority]', 'Task[status]', 'Task[value]', 'Task[dependent_id]', 'Attachment[files][]', 'tmpId'] },
  'tasks.upload_attachment': { queryParameters: ['id'], bodyFields: ['_csrf', 'Attachment[files][]'] },
  'projects.search': { queryParameters: ['ProjectSearch[search]', 'ProjectSearch[onlyFavorites]', 'ProjectSearch[searchTags][]', 'ProjectSearch[scope_id][]', 'ProjectSearch[year][]', 'ProjectSearch[user_id][]', 'ProjectSearch[priority][]', 'ProjectSearch[status][]', 'ProjectSearch[modelIds][]', 'ProjectSearch[indicator_id][]', 'ProjectSearch[city_id][]', 'ProjectSearch[value]', 'page'] },
  'projects.create': { bodyFields: ['_csrf', 'Project[name]', 'Project[priority]', 'Project[start]', 'Project[value]', 'Project[user_id]', 'Project[scope_id]', 'Project[status]', 'Project[address]', 'Project[x]', 'Project[y]', 'Project[city_id]', 'Project[indicator_id]', 'Project[interruptedReason]', 'TagGroup[index][inputTags]', 'TagGroup[index][inputTags][]', 'Project[body]'] },
  'projects.update': { queryParameters: ['id'], bodyFields: ['_csrf', 'Project[name]', 'Project[priority]', 'Project[start]', 'Project[value]', 'Project[user_id]', 'Project[scope_id]', 'Project[status]', 'Project[address]', 'Project[x]', 'Project[y]', 'Project[city_id]', 'Project[indicator_id]', 'Project[interruptedReason]', 'TagGroup[index][inputTags]', 'TagGroup[index][inputTags][]', 'Project[body]', 'Attachment[files][]'] },
  'users.create': { bodyFields: ['_csrf', 'Person[avatarUpload]', 'User[name]', 'User[scope_id]', 'User[username]', 'User[email]', 'Person[phone]', 'Person[cellphone]', 'Person[role_id]', 'Person[role_extra]', 'Person[city_id]', 'Person[birthday]', 'Person[advisor_name]', 'Person[advisor_email]', 'Person[advisor_cellphone]', 'Person[obs]'] },
  'profile.update_profile_or_password': { bodyFields: ['_csrf', 'Person[avatarUpload]', 'User[name]', 'User[scope_id]', 'User[username]', 'User[email]', 'Person[phone]', 'Person[cellphone]', 'Person[role_id]', 'Person[role_extra]', 'Person[city_id]', 'Person[birthday]', 'Person[advisor_name]', 'Person[advisor_email]', 'Person[advisor_cellphone]', 'Person[obs]', 'User[password_old]', 'User[password_raw]', 'User[password_confirm]'] },
  'scopes.create': { bodyFields: ['_csrf', 'Scope[name]', 'Scope[parent_id]'] },
  'calendar.create_calendar_configuration': { bodyFields: ['_csrf', 'Scope[name]', 'CalendarConfig[person_id]', 'CalendarConfig[logoUpload]', 'CalendarConfig[header]', 'CalendarConfig[level]', 'CalendarConfig[subject_level]', 'CalendarConfig[participants_level]', 'CalendarConfig[description_level]', 'CalendarConfig[attachments_level]', 'CalendarConfig[city_id]', 'CalendarConfig[see_invites]', 'CalendarConfig[show_blocks]', 'CalendarConfig[see_shared_contacts]', 'CalendarConfig[reply_to]', 'Scope[parent_id]'] },
  'session.select_scope_filter': { bodyFields: ['scopeSelected', '_csrf'] },
  'projects.get_scopes_for_user': { queryParameters: ['user_id'] },
  'projects.create_step': { bodyFields: ['name', 'parent_id'] },
  'projects.update_step': { queryParameters: ['id'], bodyFields: ['name'] },
  'projects.delete_step': { queryParameters: ['id'] },
  'projects.reorder_steps': { queryParameters: ['id'], bodyFields: ['order'] },
  'projects.delete_item': { queryParameters: ['id'] },
  'search.site_search': { queryParameters: ['search'] },
  'tags.create': { queryParameters: ['group_id'], bodyFields: ['name'] },
  'tags.create_group': { queryParameters: ['module', 'scope'] },
  'tags.update': { queryParameters: ['id'], bodyFields: ['name'] },
  'tags.update_group': { queryParameters: ['id'], bodyFields: ['name', 'multiple', 'required', 'min_role', 'recursive'] },
  'tags.delete': { queryParameters: ['id'] },
  'tags.delete_group': { queryParameters: ['id'] },
  'tags.reorder': { queryParameters: ['id'], bodyFields: ['order'] },
  'routines.clone': { queryParameters: ['id'] },
  'routines.create': { queryParameters: ['scope_id'] },
  'routines.update': { queryParameters: ['id'], bodyFields: ['name', 'active', 'shared'] },
  'routines.delete': { queryParameters: ['id'] },
  'routines.delete_assignment': { queryParameters: ['id'] },
  'routines.delete_item': { queryParameters: ['id'] },
  'references.create_event_type': { bodyFields: ['name'] },
  'references.update_event_type': { queryParameters: ['id'], bodyFields: ['name'] },
  'references.delete_event_type': { queryParameters: ['id'] },
  'references.create_person_role': { bodyFields: ['name'] },
  'references.update_person_role': { queryParameters: ['id'], bodyFields: ['name'] },
  'references.delete_person_role': { queryParameters: ['id'] },
  'mail_templates.clone': { queryParameters: ['id'] },
  'mail_templates.delete': { queryParameters: ['id'] },
};

function accessEvidence(operation: ObservedOperation): NonNullable<ObservedOperation['accessEvidence']> {
  if (operation.accessEvidence) return operation.accessEvidence;
  if (operation.mcpEnabled) return 'read_http_200';
  if (operation.evidence === 'menu') return 'route_http_200';
  if (operation.evidence === 'form') return 'form_visible';
  if (operation.evidence === 'action') return 'control_visible';
  return 'script_reference';
}

function responseEvidence(operation: ObservedOperation): ResponseEvidence {
  if (operation.mcpEnabled) return 'mcp_output_contract_validated';
  if (operation.path === '/site/search') return 'json_empty_shape_only';
  const evidence = accessEvidence(operation);
  if (evidence === 'read_http_200' || evidence === 'route_http_200') return 'http_200_schema_unknown';
  return 'not_observed';
}

export function getObservedOperations(): Array<ObservedOperation & { capabilityGroup: CapabilityGroup; accessEvidence: NonNullable<ObservedOperation['accessEvidence']>; responseEvidence: ResponseEvidence }> {
  return OBSERVED_OPERATIONS.map((operation) => ({
    ...operation,
    ...OBSERVED_REQUEST_FIELDS[`${operation.module}.${operation.operation}`],
    capabilityGroup: capabilityGroupForModule(operation.module),
    accessEvidence: accessEvidence(operation),
    responseEvidence: responseEvidence(operation),
  }));
}

export type CapabilityGroupSummary = {
  group: CapabilityGroup;
  modules: string[];
  operationCount: number;
  executableOperations: number;
};

export function getCapabilityGroupSummaries(): CapabilityGroupSummary[] {
  const groups = new Map<CapabilityGroup, { modules: Set<string>; operationCount: number; executableOperations: number }>();
  for (const operation of getObservedOperations()) {
    const group = groups.get(operation.capabilityGroup) ?? { modules: new Set<string>(), operationCount: 0, executableOperations: 0 };
    group.modules.add(operation.module);
    group.operationCount++;
    if (operation.mcpEnabled) group.executableOperations++;
    groups.set(operation.capabilityGroup, group);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([group, counts]) => ({
      group,
      modules: [...counts.modules].sort(),
      operationCount: counts.operationCount,
      executableOperations: counts.executableOperations,
    }));
}

export class CongresError extends Error {
  readonly code: 'configuration' | 'authentication' | 'contract' | 'unavailable';

  constructor(message: string, code: 'configuration' | 'authentication' | 'contract' | 'unavailable') {
    super(message);
    this.name = 'CongresError';
    this.code = code;
  }
}

type HtmlNode = {
  nodeName: string;
  tagName?: string;
  value?: string;
  attrs?: Array<{ name: string; value: string }>;
  childNodes?: HtmlNode[];
  parentNode?: HtmlNode;
};

function children(node: HtmlNode): HtmlNode[] { return node.childNodes ?? []; }

function walk(root: HtmlNode): HtmlNode[] {
  const result: HtmlNode[] = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    result.push(node);
    stack.push(...children(node));
  }
  return result;
}

function attr(node: HtmlNode, name: string): string | undefined {
  return node.attrs?.find((item) => item.name === name)?.value;
}

function text(node: HtmlNode): string {
  const values: string[] = [];
  const stack = [node];
  while (stack.length) {
    const current = stack.pop()!;
    if (current.nodeName === '#text') values.push(current.value ?? '');
    else if (!['script', 'style', 'template'].includes(current.tagName ?? '')) stack.push(...children(current).reverse());
  }
  return values.join(' ').replace(/\s+/g, ' ').trim();
}

function leafTextNodes(root: HtmlNode): HtmlNode[] {
  return walk(root).filter((node) => Boolean(node.tagName) && children(node).every((child) => child.nodeName === '#text'));
}

function findAncestor(node: HtmlNode, predicate: (candidate: HtmlNode) => boolean): HtmlNode | undefined {
  let current: HtmlNode | undefined = node;
  while (current) {
    if (predicate(current)) return current;
    current = current.parentNode;
  }
  return undefined;
}

function bounded(value: string, max: number): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function statusFromText(value: string, entries: ReadonlyArray<readonly [string, string]>): string | null {
  const normalized = value.replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');
  return entries.find(([label]) => normalized === label.toLocaleLowerCase('pt-BR'))?.[1] ?? null;
}

const TASK_STATUS_LABELS: ReadonlyArray<readonly [string, TaskStatus]> = [
  ['Não iniciada', 'not_started'], ['Em andamento', 'in_progress'], ['Pendente', 'pending'],
  ['Pronta para homologação', 'ready_for_acceptance'], ['Homologada', 'accepted'],
  ['Arquivada', 'archived'], ['Descontinuada', 'discontinued'],
];
const PROJECT_STATUS_LABELS: ReadonlyArray<readonly [string, ProjectStatus]> = [
  ['Em elaboração', 'draft'], ['Não iniciado', 'not_started'], ['Em andamento', 'in_progress'],
  ['Interrompido', 'interrupted'], ['Finalizado', 'finished'], ['Arquivado', 'archived'],
];
const PRIORITY_LABELS: ReadonlyArray<readonly [string, ProjectPriority]> = [
  ['Baixa', 'low'], ['Normal', 'normal'], ['Alta', 'high'],
];

function itemLinks(root: HtmlNode, prefix: string): HtmlNode[] {
  return walk(root).filter((node) => node.tagName === 'a' && (attr(node, 'data-url') ?? attr(node, 'href') ?? '').startsWith(prefix));
}

function linkUrl(node: HtmlNode): string { return attr(node, 'data-url') ?? attr(node, 'href') ?? ''; }

function itemRow(link: HtmlNode): HtmlNode {
  return findAncestor(link, (node) => node.tagName === 'tr')
    ?? findAncestor(link, (node) => /(^|\s)row(\s|$)/i.test(attr(node, 'class') ?? '') && /(^|\s)border-bottom(\s|$)/i.test(attr(node, 'class') ?? ''))
    ?? findAncestor(link, (node) => /(^|\s)(task|project)[-_]?(row|card|item)(\s|$)/i.test(attr(node, 'class') ?? ''))
    ?? link.parentNode
    ?? link;
}

function rowStatus(row: HtmlNode, labels: ReadonlyArray<readonly [string, string]>): string | null {
  const cells = walk(row).filter((node) => node.tagName === 'td');
  const statusCell = cells.find((node) => /status/i.test(attr(node, 'class') ?? '')) ?? cells[2];
  const primary = statusCell ? statusFromText(text(statusCell), labels) : null;
  if (primary) return primary;
  for (const cell of cells) {
    const found = statusFromText(text(cell), labels);
    if (found) return found;
  }
  for (const node of leafTextNodes(row)) {
    const found = statusFromText(text(node), labels);
    if (found) return found;
  }
  return null;
}

function rowQueryId(row: HtmlNode, path: string): string | null {
  for (const link of walk(row).filter((node) => node.tagName === 'a')) {
    const href = linkUrl(link);
    if (!href) continue;
    try {
      const url = new URL(href, ORIGIN);
      const id = url.searchParams.get('id');
      if (url.origin === ORIGIN && url.pathname === path && id && /^\d{1,12}$/.test(id)) return id;
    } catch { /* Ignore malformed links from the upstream HTML. */ }
  }
  return null;
}

function cleanProjectName(value: string, id: string): string {
  const listMetadata = new RegExp(`\\s*\\|\\s*#${id}\\s*\\|\\s*\\d{2}/\\d{2}/\\d{4}\\s+-\\s+\\d{2}/\\d{2}/\\d{4}\\s*$`);
  const detailMetadata = new RegExp(`\\s*\\(#${id}\\)\\s*$`);
  return bounded(value.replace(listMetadata, '').replace(detailMetadata, '').replace(/\s+-\s+\(\d{1,3}%\)\s*$/, ''), 300);
}

function projectName(link: HtmlNode, id: string): string {
  return cleanProjectName(text(link), id);
}

function hasNextPage(root: HtmlNode, path: string, page: number): boolean {
  return walk(root).some((node) => {
    const href = node.tagName === 'a' ? attr(node, 'href') : undefined;
    if (!href) return false;
    try {
      const url = new URL(href, ORIGIN);
      return url.origin === ORIGIN && url.pathname === path && Number(url.searchParams.get('page')) > page;
    } catch { return false; }
  });
}

export function getVisibleMenuRoutes(html: string): string[] {
  const root = parse(html) as unknown as HtmlNode;
  const routes = new Set<string>();
  for (const node of walk(root).filter((item) => item.tagName === 'a')) {
    const insideMenu = findAncestor(node, (item) => item.tagName === 'nav' || /(nav|menu|sidebar|side-menu)/i.test(attr(item, 'class') ?? ''));
    if (!insideMenu) continue;
    const destination = linkUrl(node);
    try {
      const url = new URL(destination, ORIGIN);
      if (url.origin !== ORIGIN || url.protocol !== 'https:' || ['/', '/auth/logout', '/site/manual'].includes(url.pathname)) continue;
      const rawSegments = url.pathname.split('/').slice(1);
      if (rawSegments.at(-1) === '') rawSegments.pop();
      if (rawSegments.some((part) => part.length === 0)) continue;
      const segments = rawSegments.map((part) => {
        if (/^\d+$/.test(part) || /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(part) || /^[a-f\d]{24,}$/i.test(part)) return ':id';
        return /^[a-z\d._~-]{1,80}$/i.test(part) ? part : null;
      });
      if (segments.some((part) => part === null)) continue;
      const path = '/' + segments.join('/');
      if (path.length <= 300) routes.add(path);
      if (routes.size >= MAX_VISIBLE_MENU_ROUTES) break;
    } catch { /* Ignore non-route menu links. */ }
  }
  return [...routes].sort();
}

function taskPage(html: string, page: number, limit: number, statusFilter?: TaskStatus): SearchPage<Task> {
  const root = parse(html) as unknown as HtmlNode;
  const items: Task[] = [];
  const seen = new Set<string>();
  for (const link of itemLinks(root, '/task/task/view')) {
    const row = itemRow(link);
    const id = rowQueryId(row, '/task/task/view') ?? rowQueryId(link, '/task/task/view');
    const title = bounded(text(link), 300);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    const projectLink = walk(row).find((node) => node.tagName === 'a' && linkUrl(node).startsWith('/project/project/view?id='));
    let projectId: string | null = null;
    if (projectLink) {
      try {
        const url = new URL(linkUrl(projectLink), ORIGIN);
        const candidate = url.searchParams.get('id');
        if (url.origin === ORIGIN && /^\d{1,12}$/.test(candidate ?? '')) projectId = candidate;
      } catch { /* Ignore malformed links from the upstream HTML. */ }
    }
    items.push({ id, title, status: (rowStatus(row, TASK_STATUS_LABELS) as TaskStatus | null) ?? statusFilter ?? null, projectId });
  }
  const pageItems = items.slice(0, limit);
  return { page, count: pageItems.length, hasMore: hasNextPage(root, '/task/task/index', page), items: pageItems };
}

function projectPage(html: string, page: number, statusFilter?: ProjectStatus): SearchPage<Project> {
  const root = parse(html) as unknown as HtmlNode;
  const items: Project[] = [];
  const seen = new Set<string>();
  for (const link of itemLinks(root, '/project/project/view')) {
    const row = itemRow(link);
    const id = rowQueryId(row, '/project/project/view') ?? rowQueryId(link, '/project/project/view');
    if (!id || seen.has(id)) continue;
    const name = projectName(link, id);
    if (!name) continue;
    seen.add(id);
    const cells = walk(row).filter((node) => node.tagName === 'td');
    const rowText = cells.length ? cells.map(text) : leafTextNodes(row).map(text);
    const yearCell = rowText.find((value) => /^\d{4}$/.test(value));
    const priority = rowText.map((value) => statusFromText(value, PRIORITY_LABELS)).find(Boolean) ?? null;
    items.push({
      id,
      name,
      year: yearCell ? Number(yearCell) : null,
      status: (rowStatus(row, PROJECT_STATUS_LABELS) as ProjectStatus | null) ?? statusFilter ?? null,
      priority: priority as ProjectPriority | null,
    });
  }
  const pageItems = items.slice(0, 10);
  return { page, count: pageItems.length, hasMore: hasNextPage(root, '/project/project/index', page), items: pageItems };
}

function projectDetails(html: string, id: string): ProjectDetails {
  const root = parse(html) as unknown as HtmlNode;
  const main = walk(root).find((node) => node.tagName === 'div' && (attr(node, 'class') ?? '').split(/\s+/).includes('main-content'));
  if (!main) throw new CongresError('The observed project detail page changed; rediscovery is required.', 'contract');
  const title = walk(main).find((node) => {
    const classes = (attr(node, 'class') ?? '').split(/\s+/);
    return node.tagName === 'h2' && classes.includes('mb-0') && classes.includes('text-justify');
  });
  const name = title ? cleanProjectName(text(title), id) : '';
  if (!name) throw new CongresError('The observed project detail page no longer contains its validated title field.', 'contract');
  const body = walk(main).find((node) => node.tagName === 'div' &&
    ['col-12', 'mb-3', 'text-justify'].every((token) => (attr(node, 'class') ?? '').split(/\s+/).includes(token)));
  return { id, name, description: body ? bounded(text(body), 12_000) || null : null };
}

function parseGlobalSearch(raw: string, query: string): GlobalSearchResult {
  let value: unknown;
  try { value = JSON.parse(raw); }
  catch { throw new CongresError('The observed global search response is no longer valid JSON.', 'contract'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CongresError('The observed global search response shape changed.', 'contract');
  const result = value as Record<string, unknown>;
  const keys = ['events', 'projects', 'tasks', 'minutes'];
  if (Object.keys(result).length !== keys.length || keys.some((key) => !Array.isArray(result[key]))) {
    throw new CongresError('The observed global search response fields changed.', 'contract');
  }
  const parseItems = <T extends { id: string }>(items: unknown[], expectedPath: string, pick: (label: string, id: string) => Omit<T, 'id'>): T[] => {
    return items.slice(0, 20).map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).length !== 1 || typeof (item as { label?: unknown }).label !== 'string') {
        throw new CongresError('A global search item no longer matches the observed response contract.', 'contract');
      }
      const label = (item as { label: string }).label;
      const links = itemLinks(parse(label) as unknown as HtmlNode, expectedPath);
      if (links.length !== 1) throw new CongresError('A global search item no longer contains its expected detail link.', 'contract');
      let url: URL;
      try { url = new URL(linkUrl(links[0]), ORIGIN); }
      catch { throw new CongresError('A global search item contains an invalid detail link.', 'contract'); }
      const id = url.searchParams.get('id');
      if (url.origin !== ORIGIN || url.protocol !== 'https:' || url.pathname !== expectedPath || !id || !/^\d{1,12}$/.test(id)) {
        throw new CongresError('A global search item contains an unexpected detail destination.', 'contract');
      }
      const name = bounded(text(links[0]), 300);
      if (!name) throw new CongresError('A global search item no longer contains its validated title.', 'contract');
      return { id, ...pick(name, id) } as T;
    });
  };
  const projects = result.projects as unknown[];
  const tasks = result.tasks as unknown[];
  const events = result.events as unknown[];
  const minutes = result.minutes as unknown[];
  return {
    query,
    projects: parseItems(projects, '/project/project/view', (name, id) => ({ name: cleanProjectName(name, id) })),
    tasks: parseItems(tasks, '/task/task/view', (title) => ({ title })),
    truncated: { projects: projects.length > 20, tasks: tasks.length > 20 },
    otherResultCounts: { events: events.length, minutes: minutes.length },
  };
}

type Cookie = { name: string; value: string; path: string; domain?: string; secure: boolean; expires?: number };

class CookieJar {
  private cookies = new Map<string, Cookie>();

  add(setCookies: string[]): void {
    for (const raw of setCookies) {
      const [pair, ...attributes] = raw.split(';');
      const separator = pair.indexOf('=');
      if (separator < 1) continue;
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      const options = new Map(attributes.map((item) => {
        const index = item.indexOf('=');
        return [index < 0 ? item.trim().toLowerCase() : item.slice(0, index).trim().toLowerCase(), index < 0 ? '' : item.slice(index + 1).trim()] as const;
      }));
      const domain = options.get('domain')?.replace(/^\./, '').toLowerCase();
      if (domain && domain !== new URL(ORIGIN).hostname) continue;
      const path = options.get('path') || '/';
      const maxAge = Number(options.get('max-age'));
      const expires = options.get('expires') ? Date.parse(options.get('expires')!) : undefined;
      if (options.has('max-age') && maxAge <= 0 || expires !== undefined && expires <= Date.now()) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, { name, value, path, domain, secure: options.has('secure'), expires });
      }
    }
  }

  header(path: string): string {
    const now = Date.now();
    return [...this.cookies.values()]
      .filter((cookie) => (!cookie.expires || cookie.expires > now) && (path === cookie.path || path.startsWith(cookie.path.endsWith('/') ? cookie.path : cookie.path + '/')) && (!cookie.secure || ORIGIN.startsWith('https:')))
      .map(({ name, value }) => name + '=' + value)
      .join('; ');
  }
}

type Fetcher = typeof fetch;

export class CongresClient {
  private readonly fetcher: Fetcher;
  private readonly env: Record<string, string | undefined>;

  constructor(fetcher: Fetcher = fetch, env: Record<string, string | undefined> = process.env) {
    this.fetcher = fetcher;
    this.env = env;
  }

  async searchTasks(input: { query?: string; status?: TaskStatus; page: number; limit: number }, signal?: AbortSignal): Promise<SearchPage<Task>> {
    const params = new URLSearchParams({ page: String(input.page), 'per-page': String(input.limit) });
    if (input.query) params.set('Task[name]', input.query);
    if (input.status) params.append('Task[status][]', String(TASK_STATUSES.indexOf(input.status)));
    const html = await this.getList('/task/task/index?' + params.toString(), signal);
    return taskPage(html, input.page, input.limit, input.status);
  }

  async searchProjects(input: { query?: string; status?: ProjectStatus; tagId?: string; page: number }, signal?: AbortSignal): Promise<SearchPage<Project>> {
    const params = new URLSearchParams({ page: String(input.page), 'per-page': '10' });
    if (input.query) params.set('ProjectSearch[search]', input.query);
    if (input.status) params.append('ProjectSearch[status][]', String(PROJECT_STATUSES.indexOf(input.status)));
    if (input.tagId) params.append('ProjectSearch[searchTags][]', input.tagId);
    const html = await this.getList('/project/project/index?' + params.toString(), signal);
    return projectPage(html, input.page, input.status);
  }

  async getProjectDetails(input: { id: string }, signal?: AbortSignal): Promise<ProjectDetails> {
    if (!/^\d{1,12}$/.test(input.id)) throw new CongresError('Project id must be a numeric id returned by an authorized Congres list.', 'contract');
    const html = await this.getList('/project/project/view?id=' + encodeURIComponent(input.id), signal);
    return projectDetails(html, input.id);
  }

  async searchGlobal(query: string, signal?: AbortSignal): Promise<GlobalSearchResult> {
    const normalized = query.trim();
    if (normalized.length < 2 || normalized.length > 120) throw new CongresError('Search query must contain 2 to 120 characters.', 'contract');
    const path = '/site/search?search=' + encodeURIComponent(normalized);
    const raw = await this.getList(path, signal, 'json');
    return parseGlobalSearch(raw, normalized);
  }

  async accessibleCapabilities(signal?: AbortSignal, capabilityGroup?: CapabilityGroup): Promise<{ visibleRoutes: string[]; capabilityGroups: CapabilityGroupSummary[]; observedOperations: ReturnType<typeof getObservedOperations> }> {
    const html = await this.getList('/task/task/mine', signal);
    const operations = getObservedOperations();
    return {
      visibleRoutes: getVisibleMenuRoutes(html),
      capabilityGroups: getCapabilityGroupSummaries(),
      observedOperations: capabilityGroup ? operations.filter((operation) => operation.capabilityGroup === capabilityGroup) : operations,
    };
  }

  private async getList(path: string, signal?: AbortSignal, responseType: 'html' | 'json' = 'html'): Promise<string> {
    const username = this.env.USUARIO_CONGRES?.replace(/\D/g, '');
    const password = this.env.PASSWORD_CONGRES;
    if (!username || username.length !== 11 || !password) throw new CongresError('Configure USUARIO_CONGRES (CPF) e PASSWORD_CONGRES no ambiente seguro do servidor.', 'configuration');
    const operationSignal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(OPERATION_TIMEOUT_MS)]);
    const jar = new CookieJar();
    const request = async (url: URL, init: RequestInit = {}, expectedType: 'html' | 'json' = 'html'): Promise<{ response: Response; url: URL; html: string }> => {
      let currentUrl = url;
      let currentMethod = init.method ?? 'GET';
      let currentBody = init.body;
      for (let redirects = 0; redirects <= 3; redirects++) {
        if (currentUrl.origin !== ORIGIN || currentUrl.protocol !== 'https:') throw new CongresError('Congres redirected outside the configured origin; the observed contract must be reviewed.', 'contract');
        const headers = new Headers(init.headers);
        headers.set('accept', expectedType === 'json' ? 'application/json' : 'text/html,application/xhtml+xml');
        headers.set('user-agent', 'congres-mcp/0.1.0');
        const cookie = jar.header(currentUrl.pathname);
        if (cookie) headers.set('cookie', cookie);
        if (currentMethod === 'POST') {
          headers.set('origin', ORIGIN);
          headers.set('referer', ORIGIN + '/auth/login');
          headers.set('content-type', 'application/x-www-form-urlencoded');
        }
        let response: Response;
        try {
          response = await this.fetcher(currentUrl, {
            method: currentMethod,
            headers,
            body: currentBody,
            redirect: 'manual',
            signal: AbortSignal.any([operationSignal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
          });
        } catch (error) {
          if (error instanceof DOMException && error.name === 'TimeoutError') throw new CongresError('The Congres request timed out. Retry later; repeated failures require rediscovery of the login flow.', 'unavailable');
          if (error instanceof DOMException && error.name === 'AbortError') throw error;
          throw new CongresError('The Congres service could not be reached. Check the configured network and try again later.', 'unavailable');
        }
        jar.add(response.headers.getSetCookie?.() ?? (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')!] : []));
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('location');
          await response.body?.cancel();
          if (!location || redirects === 3) throw new CongresError('Congres returned an unexpected redirect. Review the observed login flow.', 'contract');
          const next = new URL(location, currentUrl);
          if (next.origin !== ORIGIN || next.protocol !== 'https:') throw new CongresError('Congres redirected outside the configured origin; the observed contract must be reviewed.', 'contract');
          if (response.status === 303 || (response.status === 301 || response.status === 302) && currentMethod === 'POST') {
            currentMethod = 'GET';
            currentBody = undefined;
          }
          currentUrl = next;
          continue;
        }
        const contentType = response.headers.get('content-type') ?? '';
        if (!(expectedType === 'json' ? contentType.toLowerCase().includes('application/json') : contentType.toLowerCase().includes('text/html'))) {
          await response.body?.cancel();
          throw new CongresError('Congres returned a response type outside the verified contract.', 'contract');
        }
        const reader = response.body?.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;
        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_RESPONSE_BYTES) {
              await reader.cancel();
              throw new CongresError('Congres returned a response larger than the configured safety limit.', 'contract');
            }
            chunks.push(value);
          }
        }
        return { response, url: currentUrl, html: new TextDecoder().decode(Buffer.concat(chunks)) };
      }
      throw new CongresError('Congres returned too many redirects. Review the observed login flow.', 'contract');
    };

    const loginPage = await request(new URL('/auth/login', ORIGIN));
    if (loginPage.response.status !== 200) throw new CongresError('Congres login page is unavailable; confirm the upstream service and login route.', 'unavailable');
    const loginRoot = parse(loginPage.html) as unknown as HtmlNode;
    const csrf = walk(loginRoot).find((node) => node.tagName === 'input' && attr(node, 'name') === '_csrf');
    const hasUsername = walk(loginRoot).some((node) => node.tagName === 'input' && attr(node, 'name') === 'LoginForm[username]');
    const hasPassword = walk(loginRoot).some((node) => node.tagName === 'input' && attr(node, 'name') === 'LoginForm[password]');
    const csrfValue = csrf && attr(csrf, 'value');
    if (!csrfValue || !hasUsername || !hasPassword) throw new CongresError('The observed Congres login form changed; rediscovery is required.', 'contract');

    const form = new URLSearchParams({
      _csrf: csrfValue,
      'LoginForm[username]': username,
      'LoginForm[password]': password,
      'LoginForm[rememberMe]': '0',
      'login-button': '',
    });
    const authenticated = await request(new URL('/auth/login', ORIGIN), { method: 'POST', body: form });
    if (authenticated.response.status !== 200 || authenticated.url.pathname !== '/task/task/mine' || /name=["']LoginForm\[username\]/.test(authenticated.html)) {
      throw new CongresError('Congres authentication failed. Check the secure credentials and confirm the authorized login flow.', 'authentication');
    }

    const listing = await request(new URL(path, ORIGIN), { headers: { referer: ORIGIN + '/task/task/mine' } }, responseType);
    if (listing.response.status !== 200 || listing.url.pathname !== new URL(path, ORIGIN).pathname || /name=["']LoginForm\[username\]/.test(listing.html)) {
      throw new CongresError('The Congres session expired or the observed list route changed; verify access and rediscover the route.', 'authentication');
    }
    return listing.html;
  }
}

export function credentialsConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.USUARIO_CONGRES && env.PASSWORD_CONGRES);
}
