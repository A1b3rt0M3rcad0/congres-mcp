import { parse, parseFragment, serialize, type DefaultTreeAdapterTypes } from 'parse5';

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
export type ProjectUpdateInput = {
  projectName: string;
  status?: ProjectStatus;
  extensionMeters?: number;
  pistaMeters?: number;
  sidewalkMeters?: number;
  pavingType?: string;
  neighborhood?: string;
  designer?: string;
};
export type ProjectUpdateResult = {
  projectName: string;
  status: ProjectStatus | null;
  verified: true;
  updatedFields: string[];
};
export type ProjectTagGroup = {
  name: string;
  multiple: boolean;
  options: string[];
  selected: string[];
};
export type ProjectTagFields = { projectName: string; groups: ProjectTagGroup[] };
export type ProjectTagUpdateInput = {
  projectName: string;
  groups: Array<{ group: string; tags: string[] }>;
};
export type ProjectTagUpdateResult = {
  projectName: string;
  verified: true;
  updatedGroups: Array<{ group: string; tags: string[] }>;
};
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
  accessEvidence?: 'read_http_200' | 'route_http_200' | 'route_visible_uninspected' | 'form_visible' | 'control_visible' | 'script_reference' | 'write_readback_verified';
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
  { module: 'projects', operation: 'update', method: 'POST', path: '/project/project/update', evidence: 'form', mcpEnabled: true, accessEvidence: 'write_readback_verified' },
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
  { module: 'projects', operation: 'open_update_form', method: 'GET', path: '/project/project/update', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', queryParameters: ['id'] },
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
  'projects.create': { bodyFields: ['_csrf', 'Project[name]', 'Project[priority]', 'Project[start]', 'Project[value]', 'Project[user_id]', 'Project[scope_id]', 'Project[status]', 'Project[address]', 'Project[x]', 'Project[y]', 'Project[city_id]', 'Project[indicator_id]', 'Project[interruptedReason]', 'TagGroup[<groupId>][inputTags]', 'TagGroup[<groupId>][inputTags][]', 'Project[body]'] },
  'projects.update': { queryParameters: ['id'], bodyFields: ['_csrf', 'Project[name]', 'Project[priority]', 'Project[start]', 'Project[value]', 'Project[user_id]', 'Project[scope_id]', 'Project[status]', 'Project[address]', 'Project[x]', 'Project[y]', 'Project[city_id]', 'Project[indicator_id]', 'Project[interruptedReason]', 'TagGroup[<groupId>][inputTags]', 'TagGroup[<groupId>][inputTags][]', 'Project[body]', 'Attachment[files][]'] },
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
    else if (!['script', 'style', 'template'].includes(current.tagName ?? '')) stack.push(...children(current).slice().reverse());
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

function normalizedLabel(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');
}

function projectStatusLabel(status: ProjectStatus): string {
  return PROJECT_STATUS_LABELS.find(([, value]) => value === status)?.[0]
    ?? (() => { throw new CongresError('The selected project status is outside the observed form contract.', 'contract'); })();
}

function rawText(node: HtmlNode): string {
  const values: string[] = [];
  const stack = [node];
  while (stack.length) {
    const current = stack.pop()!;
    if (current.nodeName === '#text') values.push(current.value ?? '');
    else stack.push(...children(current).slice().reverse());
  }
  return values.join('');
}

function optionValue(option: HtmlNode): string {
  return attr(option, 'value') ?? text(option);
}

function selectedOption(select: HtmlNode): HtmlNode {
  const options = walk(select).filter((node) => node.tagName === 'option' && attr(node, 'disabled') === undefined);
  const selected = options.filter((node) => attr(node, 'selected') !== undefined);
  const option = selected[0] ?? (attr(select, 'multiple') === undefined ? options[0] : undefined);
  if (!option || selected.length > 1 && attr(select, 'multiple') === undefined) {
    throw new CongresError('A project form select no longer has one selected value; no update was sent.', 'contract');
  }
  return option;
}

function projectFormEntries(form: HtmlNode): URLSearchParams {
  const fields = new URLSearchParams();
  for (const control of walk(form).filter((node) => ['input', 'select', 'textarea'].includes(node.tagName ?? ''))) {
    const name = attr(control, 'name');
    if (!name || attr(control, 'disabled') !== undefined) continue;
    if (control.tagName === 'input') {
      const type = (attr(control, 'type') ?? 'text').toLowerCase();
      if (['button', 'submit', 'reset', 'image', 'file'].includes(type)) continue;
      if (['checkbox', 'radio'].includes(type) && attr(control, 'checked') === undefined) continue;
      fields.append(name, attr(control, 'value') ?? '');
    } else if (control.tagName === 'textarea') {
      fields.append(name, rawText(control));
    } else {
      const options = walk(control).filter((node) => node.tagName === 'option' && attr(node, 'disabled') === undefined);
      const selected = options.filter((node) => attr(node, 'selected') !== undefined);
      const values = selected.length ? selected : attr(control, 'multiple') === undefined ? options.slice(0, 1) : [];
      for (const option of values) fields.append(name, optionValue(option));
    }
  }
  return fields;
}

function setNodeText(node: HtmlNode, value: string): void {
  const child: HtmlNode = { nodeName: '#text', value, parentNode: node };
  node.childNodes = [child];
}

function descriptionListLabel(item: HtmlNode): string {
  return normalizedLabel(text(item).split(':', 1)[0] ?? '');
}

function updateProjectDescription(bodyHtml: string, changes: ProjectUpdateInput, currentStatus: string): string {
  const root = parseFragment(bodyHtml) as unknown as HtmlNode;
  const nodes = walk(root);
  const updatesList = changes.extensionMeters !== undefined || changes.pistaMeters !== undefined
    || changes.sidewalkMeters !== undefined || changes.pavingType !== undefined || changes.designer !== undefined;

  if (updatesList) {
    const lists = nodes.filter((node) => node.tagName === 'ol' && ['Extensão', 'Pista', 'Calçada'].every((label) =>
      walk(node).some((item) => item.tagName === 'li' && descriptionListLabel(item) === normalizedLabel(label))));
    if (lists.length !== 1) throw new CongresError('The project description no longer matches its observed scope list; no update was sent.', 'contract');
    const list = lists[0];
    const itemByLabel = (label: string): HtmlNode[] => walk(list).filter((node) => node.tagName === 'li' && descriptionListLabel(node) === normalizedLabel(label));
    const setItem = (label: string, value: string, mayAdd = false): HtmlNode => {
      const found = itemByLabel(label);
      if (found.length > 1 || found.length === 0 && !mayAdd) {
        throw new CongresError('A project description field is missing or ambiguous; no update was sent.', 'contract');
      }
      const content = `${label}: ${value}`;
      if (found.length === 1) {
        setNodeText(found[0], content);
        return found[0];
      }
      const item: HtmlNode = { nodeName: 'li', tagName: 'li', attrs: [], childNodes: [], parentNode: list };
      setNodeText(item, content);
      const children = list.childNodes ?? [];
      const anchor = [...itemByLabel('Projetista'), ...itemByLabel('Tipo de pavimentação'), ...itemByLabel('Calçada')]
        .sort((left, right) => children.indexOf(right) - children.indexOf(left))[0];
      if (!anchor) throw new CongresError('The project scope list changed; no update was sent.', 'contract');
      const index = children.indexOf(anchor);
      if (index < 0) throw new CongresError('The project scope list changed; no update was sent.', 'contract');
      children.splice(index + 1, 0, item);
      return item;
    };

    if (changes.extensionMeters !== undefined) setItem('Extensão', `${changes.extensionMeters} Metros`);
    if (changes.pistaMeters !== undefined) setItem('Pista', `${changes.pistaMeters}m`);
    if (changes.sidewalkMeters !== undefined) setItem('Calçada', `${changes.sidewalkMeters}m`);
    if (changes.pavingType !== undefined) setItem('Tipo de pavimentação', changes.pavingType, true);
    if (changes.designer !== undefined) setItem('Projetista', changes.designer, true);
  }

  if (changes.neighborhood !== undefined) {
    const addresses = nodes.filter((node) => node.tagName === 'p' && /\/[A-Z]{2}\b/i.test(text(node)));
    if (addresses.length !== 1) throw new CongresError('The project description no longer has one recognized address; no update was sent.', 'contract');
    const parts = text(addresses[0]).split(',').map((part) => part.trim());
    const cityIndexes = parts.map((part, index) => /^[\p{L}\p{M}.' -]+\/[A-Z]{2}$/iu.test(part) ? index : -1).filter((index) => index >= 0);
    const cityIndex = cityIndexes[0];
    if (cityIndexes.length !== 1 || parts.length < 3 || parts.some((part) => !part)
      || cityIndex !== 0 && cityIndex !== parts.length - 1) {
      throw new CongresError('The project address format changed; no update was sent.', 'contract');
    }
    // The observed edit form places city first; the detail page renders it last.
    // In both forms the neighborhood is the final comma-separated address part before/after the city.
    if (cityIndex === 0) parts[parts.length - 1] = changes.neighborhood;
    else parts[parts.length - 2] = changes.neighborhood;
    const address = text(addresses[0]);
    const replacement = parts.join(', ');
    const leaf = walk(addresses[0]).filter((node) => node.tagName && text(node) === address
      && children(node).every((child) => child.nodeName === '#text')).at(-1) ?? addresses[0];
    setNodeText(leaf, replacement);
  }

  if (changes.status !== undefined) {
    const statusMatches = walk(root).filter((node) => node.nodeName === '#text'
      && (node.value ?? '').toLocaleLowerCase('pt-BR').includes(`status: ${currentStatus}`.toLocaleLowerCase('pt-BR')));
    if (statusMatches.length !== 1) throw new CongresError('The status text in the project description no longer matches the observed form; no update was sent.', 'contract');
    const target = projectStatusLabel(changes.status).toLocaleUpperCase('pt-BR');
    const value = statusMatches[0].value ?? '';
    const lowerValue = value.toLocaleLowerCase('pt-BR');
    const current = `Status: ${currentStatus}`;
    const start = lowerValue.indexOf(current.toLocaleLowerCase('pt-BR'));
    if (start < 0) throw new CongresError('The status text in the project description changed; no update was sent.', 'contract');
    const statusStart = start + 'Status: '.length;
    statusMatches[0].value = value.slice(0, statusStart) + target + value.slice(statusStart + currentStatus.length);
  }

  return serialize(root as unknown as DefaultTreeAdapterTypes.ParentNode);
}

type ParsedProjectTagGroup = ProjectTagGroup & {
  id: string;
  optionIds: string[];
  selectedIds: string[];
  fieldName: string;
};

function projectTagFieldSource(form: HtmlNode): HtmlNode {
  if (walk(form).some((node) => node.tagName === 'select' && (attr(node, 'name') ?? '').startsWith('TagGroup['))) return form;
  const loaders = walk(form).filter((node) => node.tagName === 'div' && attr(node, 'id') === 'tagLoader_project-form');
  if (loaders.length === 0) return form;
  if (loaders.length !== 1) throw new CongresError('The dynamic project tag field loader is ambiguous.', 'contract');

  const state = attr(loaders[0], 'x-data') ?? '';
  const match = state.match(/\bcontent\s*:\s*("(?:\\.|[^"\\])*")/s);
  if (!match || state.length > MAX_RESPONSE_BYTES) throw new CongresError('The dynamic project tag field payload changed; no update was sent.', 'contract');
  let content: unknown;
  try { content = JSON.parse(match[1]); }
  catch { throw new CongresError('The dynamic project tag field payload is malformed; no update was sent.', 'contract'); }
  if (typeof content !== 'string' || content.length > MAX_RESPONSE_BYTES) {
    throw new CongresError('The dynamic project tag field payload exceeds its supported size.', 'contract');
  }
  return parseFragment(content) as unknown as HtmlNode;
}

function parseProjectTagGroups(form: HtmlNode): ParsedProjectTagGroup[] {
  const source = projectTagFieldSource(form);
  const selects = walk(source).filter((node) => node.tagName === 'select' && (attr(node, 'name') ?? '').startsWith('TagGroup[')).reverse();
  if (selects.length > 50) throw new CongresError('The project form contains too many dynamic tag fields.', 'contract');

  const groups: ParsedProjectTagGroup[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const select of selects) {
    const fieldName = attr(select, 'name') ?? '';
    const match = fieldName.match(/^TagGroup\[(\d{1,12})\]\[inputTags\](\[\])?$/);
    if (!match) throw new CongresError('A dynamic project tag field no longer matches the observed form contract.', 'contract');
    const [, id, arraySuffix] = match;
    const multiple = attr(select, 'multiple') !== undefined;
    if (multiple !== Boolean(arraySuffix) || ids.has(id)) {
      throw new CongresError('A dynamic project tag field has an ambiguous identifier or selection mode.', 'contract');
    }

    const container = findAncestor(select, (node) => node.tagName === 'div'
      && (attr(node, 'class') ?? '').split(/\s+/).includes(`field-taggroup-${id}-inputtags`));
    const labels = container ? walk(container).filter((node) => node.tagName === 'label').map((node) => bounded(text(node), 80)).filter(Boolean) : [];
    if (labels.length !== 1) throw new CongresError('A dynamic project tag group no longer has one visible label.', 'contract');
    const name = labels[0];
    const normalizedName = normalizedLabel(name);
    if (names.has(normalizedName)) throw new CongresError('Dynamic project tag group labels are ambiguous.', 'contract');

    const optionNodes = walk(select).filter((node) => node.tagName === 'option' && attr(node, 'disabled') === undefined).reverse();
    if (optionNodes.length > 500) throw new CongresError('A dynamic project tag group has too many options.', 'contract');
    const options: Array<{ id: string; label: string; selected: boolean }> = [];
    const optionIds = new Set<string>();
    const optionLabels = new Set<string>();
    for (const option of optionNodes) {
      const value = optionValue(option).trim();
      const label = bounded(text(option), 120);
      if (!value || !label) continue;
      if (!/^\d{1,12}$/.test(value)) throw new CongresError('A dynamic project tag option has an unexpected identifier.', 'contract');
      const normalizedOption = normalizedLabel(label);
      if (optionIds.has(value) || optionLabels.has(normalizedOption)) {
        throw new CongresError('A dynamic project tag group contains duplicate options.', 'contract');
      }
      optionIds.add(value);
      optionLabels.add(normalizedOption);
      options.push({ id: value, label, selected: attr(option, 'selected') !== undefined });
    }

    const selectedOptions = options.filter((option) => option.selected);
    const hasSelectedNode = optionNodes.some((option) => attr(option, 'selected') !== undefined);
    const fallbackOption = !multiple && !hasSelectedNode ? optionNodes[0] : undefined;
    const fallbackId = fallbackOption ? optionValue(fallbackOption).trim() : '';
    const effectiveSelected = selectedOptions.length ? selectedOptions
      : fallbackId ? options.filter((option) => option.id === fallbackId) : [];
    if (!multiple && effectiveSelected.length > 1) throw new CongresError('A single-select project tag group has multiple selected values.', 'contract');
    groups.push({
      id,
      name,
      multiple,
      fieldName,
      options: options.map((option) => option.label),
      optionIds: options.map((option) => option.id),
      selected: effectiveSelected.map((option) => option.label),
      selectedIds: effectiveSelected.map((option) => option.id),
    });
    ids.add(id);
    names.add(normalizedName);
  }
  return groups;
}

function parseProjectUpdateForm(html: string, id: string, expectedName: string): { fields: URLSearchParams; status: ProjectStatus; statusSelect: HtmlNode; tagGroups: ParsedProjectTagGroup[] } {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form' && /project\/project\/update/.test(attr(node, 'action') ?? ''));
  if (forms.length !== 1) throw new CongresError('The observed project update form changed; no update was sent.', 'contract');
  const form = forms[0];
  const action = new URL(attr(form, 'action') ?? '', ORIGIN);
  if (action.origin !== ORIGIN || action.protocol !== 'https:' || action.pathname !== '/project/project/update'
    || action.searchParams.get('id') !== id || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post') {
    throw new CongresError('The project update form action changed; no update was sent.', 'contract');
  }
  const enctype = (attr(form, 'enctype') ?? 'application/x-www-form-urlencoded').toLowerCase();
  if (enctype !== 'application/x-www-form-urlencoded') throw new CongresError('The project update form encoding changed; no update was sent.', 'contract');
  const fields = projectFormEntries(form);
  if (!fields.get('_csrf') || normalizedLabel(fields.get('Project[name]') ?? '') !== normalizedLabel(expectedName) || !fields.get('Project[body]')) {
    throw new CongresError('The project update form is missing a required field or resolved to another title; no update was sent.', 'contract');
  }
  const statusSelect = walk(form).find((node) => node.tagName === 'select' && attr(node, 'name') === 'Project[status]');
  if (!statusSelect) throw new CongresError('The project status field is missing from the observed update form; no update was sent.', 'contract');
  const selected = selectedOption(statusSelect);
  const currentStatus = statusFromText(text(selected), PROJECT_STATUS_LABELS) as ProjectStatus | null;
  if (!currentStatus) throw new CongresError('The selected project status changed outside the observed form contract; no update was sent.', 'contract');
  const tagGroups = parseProjectTagGroups(form);
  for (const group of tagGroups) {
    const baseName = `TagGroup[${group.id}][inputTags]`;
    fields.delete(baseName);
    fields.delete(baseName + '[]');
    if (group.multiple) {
      fields.append(baseName, '');
      for (const tagId of group.selectedIds) fields.append(baseName + '[]', tagId);
    } else {
      fields.append(baseName, group.selectedIds[0] ?? '');
    }
  }
  const allowed = new Set(OBSERVED_REQUEST_FIELDS['projects.update'].bodyFields ?? []);
  if ([...fields.keys()].some((name) => !allowed.has(name) && !/^TagGroup\[\d{1,12}\]\[inputTags\](?:\[\])?$/.test(name))) {
    throw new CongresError('The project update form contains an unreviewed field; no update was sent.', 'contract');
  }
  return { fields, status: currentStatus, statusSelect, tagGroups };
}

function projectStatusOption(select: HtmlNode, status: ProjectStatus): HtmlNode {
  const label = normalizedLabel(projectStatusLabel(status));
  const options = walk(select).filter((node) => node.tagName === 'option' && normalizedLabel(text(node)) === label);
  if (options.length !== 1 || attr(options[0], 'disabled') !== undefined) {
    throw new CongresError('The requested status is not an available choice in this project form; no update was sent.', 'contract');
  }
  return options[0];
}

function assertAuthenticatedPage(result: { response: Response; url: URL; html: string }, path: string, description: string): void {
  if (result.response.status !== 200 || result.url.pathname !== path || /name=["']LoginForm\[username\]/.test(result.html)) {
    throw new CongresError(`The Congres ${description} page changed or the session expired; no update was confirmed.`, 'authentication');
  }
}

type UpstreamRequest = (url: URL, init?: RequestInit, expectedType?: 'html' | 'json') => Promise<{ response: Response; url: URL; html: string }>;

function projectIndexPath(projectName: string, page: number, status?: ProjectStatus): string {
  const params = new URLSearchParams({ page: String(page), 'per-page': '10', 'ProjectSearch[search]': projectName });
  if (status) params.append('ProjectSearch[status][]', String(PROJECT_STATUSES.indexOf(status)));
  return '/project/project/index?' + params.toString();
}

async function findUniqueProject(request: UpstreamRequest, projectName: string): Promise<Project> {
  const matches: Project[] = [];
  for (let page = 1; page <= 10; page++) {
    const path = projectIndexPath(projectName, page);
    const result = await request(new URL(path, ORIGIN), { headers: { referer: ORIGIN + '/project/project/index' } });
    assertAuthenticatedPage(result, '/project/project/index', 'project search');
    const listing = projectPage(result.html, page);
    matches.push(...listing.items.filter((item) => normalizedLabel(item.name) === normalizedLabel(projectName)));
    if (matches.length > 1) throw new CongresError('More than one project has that exact title; no update was sent.', 'contract');
    if (!listing.hasMore) return matches[0] ?? (() => { throw new CongresError('No visible project has that exact title; no update was sent.', 'contract'); })();
  }
  throw new CongresError('Project title search exceeded the safe page limit; no update was sent.', 'contract');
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

  async getProjectTagFields(input: { projectName: string }, signal?: AbortSignal): Promise<ProjectTagFields> {
    const projectName = input.projectName?.trim();
    if (!projectName || projectName.length < 2 || projectName.length > 200 || /[\u0000-\u001f\u007f]/.test(projectName)) {
      throw new CongresError('Provide the exact visible project title (2–200 characters).', 'contract');
    }

    return this.withAuthenticatedSession(signal, async (request) => {
      const project = await findUniqueProject(request, projectName);
      const formUrl = new URL('/project/project/update?id=' + encodeURIComponent(project.id), ORIGIN);
      const result = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(project.id) } });
      assertAuthenticatedPage(result, '/project/project/update', 'project tag fields');
      const form = parseProjectUpdateForm(result.html, project.id, project.name);
      return {
        projectName: project.name,
        groups: form.tagGroups.map(({ name, multiple, options, selected }) => ({ name, multiple, options, selected })),
      };
    });
  }

  async updateProject(input: ProjectUpdateInput, signal?: AbortSignal): Promise<ProjectUpdateResult> {
    const projectName = input.projectName?.trim();
    if (!projectName || projectName.length < 2 || projectName.length > 200 || /[\u0000-\u001f\u007f]/.test(projectName)) {
      throw new CongresError('Provide the exact visible project title (2–200 characters).', 'contract');
    }
    const changeNames = ['status', 'extensionMeters', 'pistaMeters', 'sidewalkMeters', 'pavingType', 'neighborhood', 'designer'] as const;
    if (!changeNames.some((key) => input[key] !== undefined)) throw new CongresError('Provide at least one supported project change.', 'contract');
    for (const key of ['pavingType', 'neighborhood', 'designer'] as const) {
      const value = input[key];
      if (value !== undefined && (typeof value !== 'string' || !value.trim() || value.length > 120 || /[<>\u0000-\u001f\u007f]/.test(value))) {
        throw new CongresError('Project description values must be plain text, without markup or control characters.', 'contract');
      }
    }
    for (const key of ['extensionMeters', 'pistaMeters', 'sidewalkMeters'] as const) {
      const value = input[key];
      if (value !== undefined && (!Number.isSafeInteger(value) || value <= 0 || value > 1_000_000)) {
        throw new CongresError('Project measurements must be positive whole metres within the supported range.', 'contract');
      }
    }

    return this.withAuthenticatedSession(signal, async (request) => {
      const project = await findUniqueProject(request, projectName);
      const formUrl = new URL('/project/project/update?id=' + encodeURIComponent(project.id), ORIGIN);
      const formResult = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(project.id) } });
      assertAuthenticatedPage(formResult, '/project/project/update', 'project update form');
      const form = parseProjectUpdateForm(formResult.html, project.id, project.name);
      const oldBody = form.fields.get('Project[body]')!;
      const currentStatusLabel = projectStatusLabel(form.status);
      const newBody = updateProjectDescription(oldBody, input, currentStatusLabel);
      form.fields.set('Project[body]', newBody);
      if (input.status !== undefined) form.fields.set('Project[status]', optionValue(projectStatusOption(form.statusSelect, input.status)));

      const previousBodyText = text(parseFragment(oldBody) as unknown as HtmlNode).replace(/\s+/g, ' ').trim();
      const updatedBodyText = text(parseFragment(newBody) as unknown as HtmlNode).replace(/\s+/g, ' ').trim();
      const statusChanged = input.status !== undefined && input.status !== form.status;
      const bodyChanged = previousBodyText !== updatedBodyText;
      if (statusChanged || bodyChanged) {
        try {
          await request(formUrl, { method: 'POST', body: form.fields, headers: { referer: formUrl.href } });
        } catch {
          // A write may complete before a network failure; only independent read-back can resolve it.
        }
      }

      const expectedDescription: string[] = [];
      if (input.extensionMeters !== undefined) expectedDescription.push(`Extensão: ${input.extensionMeters} Metros`);
      if (input.pistaMeters !== undefined) expectedDescription.push(`Pista: ${input.pistaMeters}m`);
      if (input.sidewalkMeters !== undefined) expectedDescription.push(`Calçada: ${input.sidewalkMeters}m`);
      if (input.pavingType !== undefined) expectedDescription.push(`Tipo de pavimentação: ${input.pavingType}`);
      if (input.neighborhood !== undefined) expectedDescription.push(input.neighborhood);
      if (input.designer !== undefined) expectedDescription.push(`Projetista: ${input.designer}`);
      if (input.status !== undefined) expectedDescription.push(`Status: ${projectStatusLabel(input.status).toLocaleUpperCase('pt-BR')}`);

      try {
        const detailResult = await request(new URL('/project/project/view?id=' + encodeURIComponent(project.id), ORIGIN), { headers: { referer: formUrl.href } });
        assertAuthenticatedPage(detailResult, '/project/project/view', 'project detail');
        const detail = projectDetails(detailResult.html, project.id);
        if (normalizedLabel(detail.name) !== normalizedLabel(projectName) || !detail.description
          || expectedDescription.some((value) => !normalizedLabel(detail.description!).includes(normalizedLabel(value)))) {
          throw new Error('Project detail read-back did not match the requested fields.');
        }

        const verifiedProject = await findUniqueProject(request, projectName);
        let verifiedStatus = verifiedProject.status;
        if (input.status !== undefined) {
          if (verifiedProject.status !== null && verifiedProject.status !== input.status) throw new Error('Project list status read-back did not match.');
          const statusFormResult = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(project.id) } });
          assertAuthenticatedPage(statusFormResult, '/project/project/update', 'project status read-back form');
          const statusForm = parseProjectUpdateForm(statusFormResult.html, project.id, project.name);
          if (statusForm.status !== input.status) throw new Error('Project form status read-back did not match.');
          verifiedStatus = statusForm.status;
        }
        const updatedFields = [
          ...(input.status !== undefined ? ['status', 'description.status'] : []),
          ...(input.extensionMeters !== undefined ? ['description.extension'] : []),
          ...(input.pistaMeters !== undefined ? ['description.pista'] : []),
          ...(input.sidewalkMeters !== undefined ? ['description.sidewalk'] : []),
          ...(input.pavingType !== undefined ? ['description.pavingType'] : []),
          ...(input.neighborhood !== undefined ? ['description.neighborhood'] : []),
          ...(input.designer !== undefined ? ['description.designer'] : []),
        ];
        return { projectName: verifiedProject.name, status: verifiedStatus, verified: true, updatedFields };
      } catch {
        throw new CongresError('Congres did not confirm the requested project update by independent read-back. Read the current project before retrying.', 'unavailable');
      }
    });
  }

  async updateProjectTags(input: ProjectTagUpdateInput, signal?: AbortSignal): Promise<ProjectTagUpdateResult> {
    const projectName = input.projectName?.trim();
    if (!projectName || projectName.length < 2 || projectName.length > 200 || /[\u0000-\u001f\u007f]/.test(projectName)) {
      throw new CongresError('Provide the exact visible project title (2–200 characters).', 'contract');
    }
    if (!Array.isArray(input.groups) || input.groups.length < 1 || input.groups.length > 20) {
      throw new CongresError('Provide one to twenty dynamic project tag groups to update.', 'contract');
    }

    const requestedNames = new Set<string>();
    for (const request of input.groups) {
      if (typeof request.group !== 'string' || !request.group.trim() || request.group.length > 80
        || /[\u0000-\u001f\u007f]/.test(request.group)) {
        throw new CongresError('Project tag group names must be plain text from the project form.', 'contract');
      }
      const groupKey = normalizedLabel(request.group);
      if (requestedNames.has(groupKey)) throw new CongresError('A project tag group can be specified only once.', 'contract');
      requestedNames.add(groupKey);
      if (!Array.isArray(request.tags) || request.tags.length > 100
        || request.tags.some((tag) => typeof tag !== 'string' || !tag.trim() || tag.length > 120 || /[\u0000-\u001f\u007f]/.test(tag))) {
        throw new CongresError('Project tag values must be a bounded list of plain-text option labels.', 'contract');
      }
      if (new Set(request.tags.map(normalizedLabel)).size !== request.tags.length) {
        throw new CongresError('A project tag value can be specified only once per group.', 'contract');
      }
    }

    return this.withAuthenticatedSession(signal, async (request) => {
      const project = await findUniqueProject(request, projectName);
      const formUrl = new URL('/project/project/update?id=' + encodeURIComponent(project.id), ORIGIN);
      const formResult = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(project.id) } });
      assertAuthenticatedPage(formResult, '/project/project/update', 'project tag form');
      const form = parseProjectUpdateForm(formResult.html, project.id, project.name);
      const originalByName = new Map(form.tagGroups.map((group) => [normalizedLabel(group.name), group]));
      const resolved = input.groups.map((requested) => {
        const group = originalByName.get(normalizedLabel(requested.group));
        if (!group) throw new CongresError('The requested tag group is not present in this project form; no update was sent.', 'contract');
        if (!group.multiple && requested.tags.length > 1) {
          throw new CongresError('This project tag group accepts only one value; no update was sent.', 'contract');
        }
        const selected: Array<{ id: string; label: string }> = [];
        for (const tag of requested.tags) {
          const matches = group.options.flatMap((label, index) => normalizedLabel(label) === normalizedLabel(tag)
            ? [{ id: group.optionIds[index], label }] : []);
          if (matches.length !== 1) throw new CongresError('A requested tag is not an available option in its group; no update was sent.', 'contract');
          selected.push(matches[0]);
        }
        return { group, selected };
      });

      const hasChanges = resolved.some(({ group, selected }) => {
        const before = group.selectedIds.slice().sort();
        const after = selected.map((option) => option.id).sort();
        return before.length !== after.length || before.some((value, index) => value !== after[index]);
      });
      if (hasChanges) {
        for (const { group, selected } of resolved) {
          const baseName = `TagGroup[${group.id}][inputTags]`;
          form.fields.delete(baseName);
          form.fields.delete(baseName + '[]');
          if (group.multiple) {
            form.fields.append(baseName, '');
            for (const option of selected) form.fields.append(baseName + '[]', option.id);
          } else {
            form.fields.append(baseName, selected[0]?.id ?? '');
          }
        }
        try {
          await request(formUrl, { method: 'POST', body: form.fields, headers: { referer: formUrl.href } });
        } catch {
          // A write may complete before a network failure; only independent read-back can resolve it.
        }
      }

      try {
        const verifiedFormResult = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(project.id) } });
        assertAuthenticatedPage(verifiedFormResult, '/project/project/update', 'project tag read-back form');
        const verifiedForm = parseProjectUpdateForm(verifiedFormResult.html, project.id, project.name);
        const verifiedByName = new Map(verifiedForm.tagGroups.map((group) => [normalizedLabel(group.name), group]));

        for (const original of form.tagGroups) {
          const verified = verifiedByName.get(normalizedLabel(original.name));
          if (!verified) throw new Error('A project tag group disappeared on read-back.');
          const requestForGroup = resolved.find(({ group }) => normalizedLabel(group.name) === normalizedLabel(original.name));
          const expected = requestForGroup ? requestForGroup.selected.map(({ label }) => normalizedLabel(label)).sort()
            : original.selected.map(normalizedLabel).sort();
          const actual = verified.selected.map(normalizedLabel).sort();
          if (expected.length !== actual.length || expected.some((value, index) => value !== actual[index])) {
            throw new Error('A project tag group did not match its expected read-back values.');
          }
        }

        const verifiedProject = await findUniqueProject(request, projectName);
        if (verifiedProject.id !== project.id || normalizedLabel(verifiedProject.name) !== normalizedLabel(projectName)) {
          throw new Error('Project title resolution changed during tag read-back.');
        }
        const groups = resolved.map(({ group }) => {
          const current = verifiedByName.get(normalizedLabel(group.name))!;
          return { group: current.name, tags: current.selected };
        });
        return { projectName: verifiedProject.name, verified: true, updatedGroups: groups };
      } catch {
        throw new CongresError('Congres did not confirm the requested project tag assignments by independent read-back. Read the current project before retrying.', 'unavailable');
      }
    });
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
    return this.withAuthenticatedSession(signal, async (request) => {
      const listing = await request(new URL(path, ORIGIN), { headers: { referer: ORIGIN + '/task/task/mine' } }, responseType);
      if (listing.response.status !== 200 || listing.url.pathname !== new URL(path, ORIGIN).pathname || /name=["']LoginForm\[username\]/.test(listing.html)) {
        throw new CongresError('The Congres session expired or the observed list route changed; verify access and rediscover the route.', 'authentication');
      }
      return listing.html;
    });
  }

  private async withAuthenticatedSession<T>(signal: AbortSignal | undefined, operation: (request: UpstreamRequest) => Promise<T>): Promise<T> {
    const username = this.env.USUARIO_CONGRES?.replace(/\D/g, '');
    const password = this.env.PASSWORD_CONGRES;
    if (!username || username.length !== 11 || !password) throw new CongresError('Configure USUARIO_CONGRES (CPF) e PASSWORD_CONGRES no ambiente seguro do servidor.', 'configuration');
    const operationSignal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(OPERATION_TIMEOUT_MS)]);
    const jar = new CookieJar();
    const request: UpstreamRequest = async (url, init = {}, expectedType = 'html') => {
      let currentUrl = url;
      let currentMethod = (init.method ?? 'GET').toUpperCase();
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
          if (!headers.has('referer')) headers.set('referer', ORIGIN + '/auth/login');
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
    return operation(request);
  }
}

export function credentialsConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.USUARIO_CONGRES && env.PASSWORD_CONGRES);
}
