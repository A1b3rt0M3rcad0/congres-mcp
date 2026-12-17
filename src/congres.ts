import { parse, parseFragment, serialize, type DefaultTreeAdapterTypes } from 'parse5';
import { createHash } from 'node:crypto';
import { createWriteStream, openAsBlob } from 'node:fs';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { lookup as dnsLookup } from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import { isIP, type LookupFunction } from 'node:net';
import { request as requestHttps } from 'node:https';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { getOperationToolAssociation, type ToolAssociation } from './operation-tools.ts';

const ORIGIN = 'https://imbituba.congres.com.br';
const MAX_RESPONSE_BYTES = 1_500_000;
const MAX_MODEL_DASHBOARD_RESPONSE_BYTES = 4_000_000;
const MAX_PROJECT_DESCRIPTION_CHARS = 30_000;
const MAX_PROJECT_FILE_TRANSFER_BYTES = 2_500_000;
const FILE_OPERATION_TIMEOUT_MS = 285_000;
const FILE_REQUEST_TIMEOUT_MS = 180_000;
const MAX_VISIBLE_MENU_ROUTES = 200;
const REQUEST_TIMEOUT_MS = 8_000;
const OPERATION_TIMEOUT_MS = 24_000;
const BANCO_PROJETOS_SECTOR = 'Banco de Projetos';
const BANCO_PROJETOS_MANAGER = 'Hecson Rodovalho Faria';

export const TASK_STATUSES = [
  'not_started', 'in_progress', 'pending', 'ready_for_acceptance', 'accepted', 'archived', 'discontinued',
] as const;
export type TaskStatus = typeof TASK_STATUSES[number];
export const PROJECT_STATUSES = ['draft', 'not_started', 'in_progress', 'interrupted', 'finished', 'archived'] as const;
export type ProjectStatus = typeof PROJECT_STATUSES[number];
export const PROJECT_PRIORITIES = ['low', 'normal', 'high'] as const;
export type ProjectPriority = typeof PROJECT_PRIORITIES[number];

export type Task = { id: string; title: string; status: TaskStatus | null; projectId: string | null };
export type TaskDetails = {
  id: string;
  title: string;
  description: string | null;
  deadline: string | null;
  priority: ProjectPriority | null;
  status: TaskStatus | null;
  projectId: string | null;
};
export type TaskAuxiliaryActionInput =
  | { action: 'upload_attachment'; taskId: string; taskName: string; fileName: string; contentBase64: string; mimeType?: string; confirm: true }
  | { action: 'send_email'; taskId: string; taskName: string; to: string[]; subject: string; body: string; confirm: true }
  | { action: 'pick'; taskId: string; taskName: string; confirm: true };
export type TaskAuxiliaryActionResult = { action: TaskAuxiliaryActionInput['action']; taskId: string; submitted: true; verified: boolean; fileName?: string; sizeBytes?: number };
export type TaskCreateFields = {
  statuses: TaskStatus[];
  priorities: ProjectPriority[];
  panels: string[];
  recipientPanels: string[];
  recurrenceOptions: string[];
};
export type TaskCreateInput = {
  taskName: string;
  panel: string;
  status: TaskStatus;
  priority: ProjectPriority;
  description?: string;
  recipientPanels?: string[];
  deadline?: string;
  recurrence?: string;
  recurrenceDate?: string;
  confirm: true;
};
export type TaskCreateResult = {
  taskName: string;
  created: true;
  status: TaskStatus;
  priority: ProjectPriority;
  verifiedFields: Array<'title' | 'status' | 'priority' | 'description' | 'deadline'>;
  unverifiedFields: Array<'panel' | 'recipientPanels' | 'recurrence' | 'recurrenceDate'>;
};
export type TaskPersonalCreateInput = { taskName: string; confirm: true };
export type TaskPersonalCreateResult = { taskName: string; created: true; verified: true };
export type TaskUpdateInput = {
  taskName: string;
  status?: TaskStatus;
  priority?: ProjectPriority;
  description?: string;
  deadline?: string;
  confirm: true;
};
export type TaskUpdateResult = {
  taskName: string;
  status: TaskStatus | null;
  priority: ProjectPriority | null;
  verified: true;
  updatedFields: Array<'status' | 'priority' | 'description' | 'deadline'>;
};
export type OwnProfileUpdateInput = {
  name?: string;
  phone?: string;
  cellphone?: string;
  advisorName?: string;
  advisorEmail?: string;
  advisorCellphone?: string;
  birthday?: string;
  notes?: string;
  confirm: true;
};
export type OwnProfileUpdateResult = { updatedFields: Array<keyof Omit<OwnProfileUpdateInput, 'confirm'>>; verified: true };
export type UserStatus = 'active' | 'removed' | null;
export type UserDirectoryEntry = {
  id: string; name: string; email: string; scope: string | null; status: UserStatus;
  hasLoggedIn: boolean | null; lastAccessAt: string | null;
};
export type UserProfile = {
  id: string; name: string; email: string; cpf: string; scope: string | null; status: UserStatus;
  hasLoggedIn: boolean | null; lastAccessAt: string | null;
  phone: string; cellphone: string; role: string | null; roleExtra: string; city: string | null; birthday: string;
  advisorName: string; advisorEmail: string; advisorCellphone: string; notes: string;
};
export type UserSearchInput = { name?: string; email?: string; cpf?: string; scope?: string; status?: Exclude<UserStatus, null>; page: number };
export type UserSelectCatalog = { scopes: string[]; roles: string[]; cities: string[] };
export type UserPermissionCatalog = {
  userId: string;
  filters: { scopes: string[]; searchAvailable: boolean };
  entries: Array<{ resource: string; permission: string; grantModes: string[]; optionSets: string[][]; currentValues: string[] }>;
};
export type UserPermissionUpdateInput = {
  userId: string; resource: string; permission: string; grantMode: 'direct' | 'depth' | 'all_subordinates';
  hierarchy: string; viewAccess: string; editAccess: string; confirm: true;
};
export type UserPermissionUpdateResult = {
  userId: string; resource: string; permission: string; grantMode: UserPermissionUpdateInput['grantMode'];
  hierarchy: string; viewAccess: string; editAccess: string; verified: true;
};
export type UserManagerOptions = { candidateCount: number; permissions: Array<'calendar' | 'tasks' | 'projects' | 'performance'> };
export type UserAdminActionInput =
  | { action: 'delete_user'; userId: string; userName: string; confirm: true }
  | { action: 'delete_permission'; userId: string; userName: string; resource: string; permission: string; confirm: true }
  | { action: 'send_email'; userId: string; userName: string; confirm: true }
  | { action: 'assign_managers'; managerName: string; permissions: Array<'calendar' | 'tasks' | 'projects' | 'performance'>; confirm: true };
export type UserAdminActionResult = { action: UserAdminActionInput['action']; userId?: string; managerName?: string; submitted: true; verified: boolean; changedFields: string[] };
export type ScopeCreateFields = { parentScopes: string[] };
export type ScopeCreateResult = { scopeName: string; created: true; verified: true };
export type CalendarConfigurationFields = {
  parentScopes: string[]; cities: string[]; peopleCount: number;
  levels: string[]; subjectLevels: string[]; participantsLevels: string[]; descriptionLevels: string[]; attachmentLevels: string[];
};
export type CalendarConfigurationCreateInput = {
  scopeName: string; parentScope?: string; personName: string; city: string; header?: string; replyTo?: string;
  level?: string; subjectLevel?: string; participantsLevel?: string; descriptionLevel?: string; attachmentsLevel?: string;
  seeInvites?: boolean; showBlocks?: boolean; seeSharedContacts?: boolean; confirm: true;
};
export type CalendarConfigurationCreateResult = { scopeName: string; created: true; verified: false; submittedFields: string[] };
export type UserCreateInput = {
  name: string; email: string; cpf: string; scope: string; role: string; city: string;
  phone?: string; cellphone?: string; roleExtra?: string; birthday?: string; advisorName?: string;
  advisorEmail?: string; advisorCellphone?: string; notes?: string; confirm: true;
};
export type UserUpdateInput = {
  userId?: string; targetName?: string; targetEmail?: string; targetCpf?: string;
  name?: string; email?: string; cpf?: string; scope?: string; role?: string; city?: string;
  phone?: string; cellphone?: string; roleExtra?: string; birthday?: string; advisorName?: string;
  advisorEmail?: string; advisorCellphone?: string; notes?: string; confirm: true;
};
export type UserCreateResult = { userId: string; name: string; created: true; verified: true; verifiedFields: string[] };
export type UserUpdateResult = { userId: string; name: string; verified: true; updatedFields: string[] };
export type Project = { id: string; name: string; year: number | null; status: ProjectStatus | null; priority: ProjectPriority | null; sector: string | null };
export type ProjectDetails = { id: string; name: string; description: string | null; descriptionHtml: string | null; sector: string | null; managerName: string | null };
export type ProjectUpdateInput = {
  projectId?: string;
  projectName?: string;
  newName?: string;
  manager?: string;
  scope?: string;
  descriptionHtml?: string;
  status?: ProjectStatus;
  extensionMeters?: number;
  pistaMeters?: number;
  sidewalkMeters?: number;
  pavingType?: string;
  neighborhood?: string;
  designer?: string;
};
export type ProjectUpdateResult = {
  projectId: string;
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
export type ProjectFile = { id: string; displayName: string; sizeBytes: number | null; previewType: string | null };
export type ProjectFiles = {
  projectId: string;
  projectName: string;
  files: ProjectFile[];
  acceptedExtensions: string[];
  maxFileSizeKB: number;
  maxFileSizeBytes: number;
  maxFileCount: number;
  mcpTransferLimitBytes: number;
};
export type ProjectFileUploadInput = {
  projectId: string;
  fileName: string;
  contentBase64?: string;
  sourceUrl?: string;
  mimeType?: string;
  confirm: true;
};
export type ProjectFileUploadResult = {
  projectId: string;
  projectName: string;
  fileId: string;
  fileName: string;
  displayName: string;
  sizeBytes: number;
  uploaded: true;
  verified: true;
};
export type ProjectFileDeleteInput = { projectId: string; fileId: string; confirm: true };
export type ProjectFileDeleteResult = { projectId: string; projectName: string; fileId: string; deleted: true; verified: true };
export type ProjectAuxiliaryActionInput =
  | { action: 'share'; projectId: string; canSeeTaskInfo?: boolean; withAttachments?: boolean; withExpiredTasks?: boolean; withFinancialInfo?: boolean; withLogo?: boolean; withManagerContact?: boolean; withManager?: boolean; withNotes?: boolean; confirm: true }
  | { action: 'materialize'; projectId: string; start?: string; end?: string; withAttachments?: boolean; withFinancialInfo?: boolean; withIndex?: boolean; withLogo?: boolean; withManager?: boolean; withNotes?: boolean; withTaskAttachments?: boolean; taskAttributes?: { assignmentAdd?: boolean; assignmentDelete?: boolean; attachmentAdd?: boolean; attachmentDelete?: boolean; comment?: boolean; deadline?: boolean; name?: boolean; priority?: boolean; status?: boolean; toPanelId?: string }; confirm: true }
  | { action: 'toggle_favorite'; projectId: string; confirm: true };
export type ProjectAuxiliaryActionResult = { action: ProjectAuxiliaryActionInput['action']; projectId: string; submitted: true; verified: boolean; changedFields: string[] };
export type ProjectOccurrenceInput = { projectId: string; body: string; confirm: true };
export type ProjectOccurrenceResult = { projectId: string; projectName: string; sent: true; verified: boolean };
export type ProjectFileDownload = {
  projectId: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  bytes: Uint8Array;
};
export type TagCatalogModule = 'project' | 'project_task';
export type TagCatalogGroup = {
  name: string;
  order: number;
  required: boolean;
  minRole: string;
  multiple: boolean;
  recursive: boolean;
  tags: Array<{ name: string; order: number | null }>;
};
export type TagCatalog = { module: TagCatalogModule; minRoleOptions: string[]; groups: TagCatalogGroup[] };
export type ReferenceCatalogKind = 'event_types' | 'person_roles';
export type ReferenceCatalog = { catalog: ReferenceCatalogKind; items: string[] };
export type ReferenceCatalogMutationInput =
  | { action: 'create'; catalog: ReferenceCatalogKind; name: string; confirm: true }
  | { action: 'rename'; catalog: ReferenceCatalogKind; name: string; newName: string; confirm: true }
  | { action: 'delete'; catalog: ReferenceCatalogKind; name: string; confirm: true };
export type ReferenceCatalogMutationResult = { action: ReferenceCatalogMutationInput['action']; catalog: ReferenceCatalogKind; name: string; verified: true };
export type RoutineRecord = { name: string; active: boolean; shared: boolean; itemCount: number; assigneeCount: number };
export type RoutineCatalog = { routines: RoutineRecord[] };
export type RoutineMutationInput =
  | { action: 'create'; routineName: string; confirm: true }
  | { action: 'clone'; routineName: string; confirm: true }
  | { action: 'update'; routineName: string; newName?: string; active?: boolean; shared?: boolean; confirm: true }
  | { action: 'delete'; routineName: string; confirm: true };
export type RoutineMutationResult = { action: RoutineMutationInput['action']; routineName: string; verified: true; updatedFields: string[] };
export const WORK_VIEW_NAMES = [
  'my_tasks', 'user_tasks', 'user_projects', 'project_boards', 'project_dashboard',
  'task_boards', 'task_calendar', 'task_dashboard',
] as const;
export type WorkViewName = typeof WORK_VIEW_NAMES[number];
export type WorkViewResult = {
  view: WorkViewName;
  kind: 'tasks' | 'projects';
  page: number;
  count: number;
  hasMore: boolean;
  items: Array<{ title: string; status: TaskStatus | ProjectStatus | null; priority: ProjectPriority | null; sector?: string | null }>;
};
export type PageStructureKind = 'calendars' | 'panels' | 'user_calendar' | 'user_directory' | 'user_performance' | 'routine_view' | 'model_performance';
export type PageStructure = {
  kind: PageStructureKind;
  title: string | null;
  headings: string[];
  tables: Array<{ columns: string[]; rowCount: number }>;
  formFields: string[];
};
export const SCOPE_FILTER_PAGES = ['mail_templates', 'project_dashboard', 'project_tags', 'task_tags', 'routine_index', 'routine_view', 'task_dashboard'] as const;
export type ScopeFilterPage = typeof SCOPE_FILTER_PAGES[number];
export type ScopeFilterResult = { page: ScopeFilterPage; scope: string; changed: boolean; verified: true };
export type MailTemplateCatalog = { templates: string[] };
export type MailTemplateMutationInput = { action: 'clone' | 'delete'; templateName: string; confirm: true };
export type MailTemplateMutationResult = { action: MailTemplateMutationInput['action']; templateName: string; verified: true };
const WORK_VIEW_ROUTES: Record<WorkViewName, { path: string; kind: WorkViewResult['kind'] }> = {
  my_tasks: { path: '/task/task/mine', kind: 'tasks' },
  user_tasks: { path: '/user/task', kind: 'tasks' },
  user_projects: { path: '/user/project', kind: 'projects' },
  project_boards: { path: '/project/project/boards', kind: 'projects' },
  project_dashboard: { path: '/project/project/dashboard', kind: 'projects' },
  task_boards: { path: '/task/task/boards', kind: 'tasks' },
  task_calendar: { path: '/task/task/calendar', kind: 'tasks' },
  task_dashboard: { path: '/task/task/dashboard', kind: 'tasks' },
};
const PAGE_STRUCTURE_PATHS: Record<PageStructureKind, string> = {
  calendars: '/client/view-calendars-structure',
  panels: '/client/view-panel-structure',
  user_calendar: '/user/calendar',
  user_directory: '/user/index',
  user_performance: '/user/performance',
  routine_view: '/task/routine/view',
  model_performance: '/performance/model/dashboard',
};
const SCOPE_FILTER_PAGE_PATHS: Record<ScopeFilterPage, string> = {
  mail_templates: '/mail-template/task',
  project_dashboard: '/project/project/dashboard',
  project_tags: '/tag/project-index',
  task_tags: '/tag/project-task-index',
  routine_index: '/task/routine/index',
  routine_view: '/task/routine/view',
  task_dashboard: '/task/task/dashboard',
};
export type ProjectTagCatalogMutationInput =
  | { action: 'create_group'; groupName: string; required: boolean; multiple: boolean; minRole: string; recursive: boolean; confirm: true }
  | { action: 'update_group'; groupName: string; newName?: string; required?: boolean; multiple?: boolean; minRole?: string; recursive?: boolean; confirm: true }
  | { action: 'delete_group'; groupName: string; confirm: true }
  | { action: 'reorder_group'; groupName: string; orderedGroupNames: string[]; confirm: true }
  | { action: 'create_tag'; groupName: string; tagName: string; confirm: true }
  | { action: 'update_tag'; groupName: string; tagName: string; newName: string; confirm: true }
  | { action: 'delete_tag'; groupName: string; tagName: string; confirm: true };
export type ProjectTagCatalogMutationResult = { action: ProjectTagCatalogMutationInput['action']; groupName: string; tagName?: string; verified: true };
export type ProjectTagUpdateInput = {
  projectName: string;
  groups: ProjectTagGroupAssignment[];
};
export type ProjectTagGroupAssignment = { group: string; tags: string[] };
export type ProjectTagUpdateResult = {
  projectName: string;
  verified: true;
  updatedGroups: Array<{ group: string; tags: string[] }>;
};
export type ProjectCreateFields = {
  statuses: ProjectStatus[];
  priorities: ProjectPriority[];
  managers: string[];
  scopes: string[] | null;
  groups: ProjectTagGroup[];
};
export type ProjectCreateInput = {
  projectName: string;
  description?: string;
  descriptionHtml?: string;
  startDate: string;
  manager: string;
  scope: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  groups?: ProjectTagGroupAssignment[];
  confirm: true;
};
export type ProjectCreateResult = {
  projectName: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  verified: true;
};
export type ProjectCloneInput = {
  projectName: string;
  copyName: string;
  startDate?: string;
  scope?: string;
  confirm: true;
};
export type ProjectCloneResult = { sourceProjectName: string; projectName: string; status: ProjectStatus; verified: true };
export type ProjectDeleteInput = { projectName: string; confirm: true };
export type ProjectDeleteResult = { projectName: string; deleted: true; verified: true };
export type GlobalSearchResult = {
  query: string;
  projects: Array<{ id: string; name: string }>;
  tasks: Array<{ id: string; title: string }>;
  truncated: { projects: boolean; tasks: boolean };
  otherResultCounts: { events: number; minutes: number };
};
export type SearchPage<T> = { page: number; count: number; hasMore: boolean; items: T[] };
export type ProjectSearchPage = SearchPage<Project> & { totalCount: number | null };
export type ObservedOperation = {
  module: string;
  operation: string;
  method: 'GET' | 'POST' | 'unknown';
  path: string;
  evidence: 'menu' | 'form' | 'action' | 'script';
  mcpEnabled: boolean;
  accessEvidence?: 'read_http_200' | 'route_http_200' | 'route_visible_uninspected' | 'form_visible' | 'control_visible' | 'script_reference' | 'write_http_200' | 'write_readback_verified';
  responseEvidence?: ResponseEvidence;
  queryParameters?: string[];
  bodyFields?: string[];
  toolAssociations?: ToolAssociation[];
  supportReason?: string;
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

function configuredCongresCredentials(env: Record<string, string | undefined>): { username: string; password: string } | undefined {
  const configuredUsername = (env.USUARIO_CONGRES || env.CONGRES_USERNAME)?.trim();
  const password = env.PASSWORD_CONGRES || env.CONGRES_PASSWORD;
  if (!configuredUsername || !password || configuredUsername.length > 160 || password.length > 4096
    || /[\u0000-\u001f\u007f]/.test(configuredUsername)) return undefined;
  const digits = configuredUsername.replace(/\D/g, '');
  const username = digits.length === 11 && /^[\d.\s/-]+$/.test(configuredUsername) ? digits : configuredUsername;
  return { username, password };
}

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
  { module: 'tasks', operation: 'create', method: 'POST', path: '/task/task/create', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'tasks', operation: 'create_personal', method: 'POST', path: '/task/task/create-personal-task', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'tasks', operation: 'update', method: 'POST', path: '/task/task/update', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'tasks', operation: 'upload_attachment', method: 'POST', path: '/task/task/view', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'projects', operation: 'search', method: 'GET', path: '/project/project/index', evidence: 'form', mcpEnabled: true },
  { module: 'projects', operation: 'open_create_form', method: 'GET', path: '/project/project/create', evidence: 'form', mcpEnabled: true, accessEvidence: 'read_http_200' },
  { module: 'projects', operation: 'create', method: 'POST', path: '/project/project/create', evidence: 'form', mcpEnabled: true, accessEvidence: 'write_readback_verified' },
  { module: 'projects', operation: 'update', method: 'POST', path: '/project/project/update', evidence: 'form', mcpEnabled: true, accessEvidence: 'write_readback_verified' },
  { module: 'projects', operation: 'delete', method: 'POST', path: '/project/project/delete', evidence: 'action', mcpEnabled: true, accessEvidence: 'write_readback_verified', queryParameters: ['id'] },
  { module: 'projects', operation: 'open_clone_form', method: 'GET', path: '/project/project/clone', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', queryParameters: ['id'] },
  { module: 'projects', operation: 'clone', method: 'POST', path: '/project/project/clone', evidence: 'form', mcpEnabled: true, accessEvidence: 'write_readback_verified', queryParameters: ['id'] },
  { module: 'projects', operation: 'share', method: 'POST', path: '/project/project/share', evidence: 'action', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'projects', operation: 'materialize', method: 'POST', path: '/project/project/materialize', evidence: 'action', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'projects', operation: 'toggle_favorite', method: 'POST', path: '/favorite/alternate', evidence: 'action', mcpEnabled: true, accessEvidence: 'control_visible', responseEvidence: 'not_observed' },
  { module: 'projects', operation: 'add_note', method: 'POST', path: '/note/add', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'users', operation: 'create', method: 'POST', path: '/user/create', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'users', operation: 'open_create_form', method: 'GET', path: '/user/create', evidence: 'form', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated' },
  { module: 'users', operation: 'update', method: 'POST', path: '/user/update', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'users', operation: 'search', method: 'GET', path: '/user/index', evidence: 'form', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated', queryParameters: ['UserSearch[username]', 'UserSearch[name]', 'UserSearch[email]', 'UserSearch[scope_id]', 'UserSearch[status]', 'page', 'per-page'] },
  { module: 'users', operation: 'search_city_options', method: 'GET', path: '/city/find', evidence: 'script', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated', queryParameters: ['q'] },
  { module: 'users', operation: 'export', method: 'GET', path: '/user/index', evidence: 'action', mcpEnabled: false, queryParameters: ['export'], responseEvidence: 'not_observed' },
  { module: 'users', operation: 'delete', method: 'POST', path: '/user/delete', evidence: 'action', mcpEnabled: true, accessEvidence: 'control_visible', responseEvidence: 'not_observed' },
  { module: 'profile', operation: 'update_profile_or_password', method: 'POST', path: '/user/me', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'scopes', operation: 'create', method: 'POST', path: '/client/create-scope', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'calendar', operation: 'create_calendar_configuration', method: 'POST', path: '/calendar/config/create-calendar', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'session', operation: 'select_scope', method: 'POST', path: '/', evidence: 'form', mcpEnabled: false },
  { module: 'references', operation: 'list_event_types', method: 'GET', path: '/client/list-event-types', evidence: 'menu', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated' },
  { module: 'references', operation: 'list_person_roles', method: 'GET', path: '/client/list-person-roles', evidence: 'menu', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated' },
  { module: 'references', operation: 'view_calendar_structure', method: 'GET', path: '/client/view-calendars-structure', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'references', operation: 'view_panel_structure', method: 'GET', path: '/client/view-panel-structure', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'scopes', operation: 'update', method: 'unknown', path: '/client/update-scope', evidence: 'action', mcpEnabled: false },
  { module: 'scopes', operation: 'delete', method: 'unknown', path: '/client/delete-scope', evidence: 'action', mcpEnabled: false },
  { module: 'calendar', operation: 'manage', method: 'unknown', path: '/calendar/config/manage', evidence: 'action', mcpEnabled: false },
  { module: 'projects', operation: 'list_data', method: 'unknown', path: '/project/project/list', evidence: 'action', mcpEnabled: true, accessEvidence: 'control_visible', responseEvidence: 'not_observed' },
  { module: 'projects', operation: 'open_detail', method: 'GET', path: '/project/project/view', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', queryParameters: ['id'] },
  { module: 'projects', operation: 'open_update_form', method: 'GET', path: '/project/project/update', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', queryParameters: ['id'] },
  { module: 'projects', operation: 'list_attachments', method: 'GET', path: '/project/project/update', evidence: 'form', mcpEnabled: true, accessEvidence: 'read_http_200', queryParameters: ['id'], responseEvidence: 'mcp_output_contract_validated' },
  { module: 'projects', operation: 'download_attachment', method: 'GET', path: '/attachment/view', evidence: 'form', mcpEnabled: true, accessEvidence: 'read_http_200', queryParameters: ['id', 'sh'], responseEvidence: 'mcp_output_contract_validated' },
  { module: 'projects', operation: 'upload_attachment', method: 'POST', path: '/attachment/upload', evidence: 'form', mcpEnabled: true, accessEvidence: 'write_readback_verified', responseEvidence: 'mcp_output_contract_validated' },
  { module: 'projects', operation: 'delete_attachment', method: 'POST', path: '/attachment/delete', evidence: 'form', mcpEnabled: true, accessEvidence: 'write_http_200', queryParameters: ['id'], bodyFields: ['key'], responseEvidence: 'http_200_schema_unknown' },
  { module: 'tasks', operation: 'list_data', method: 'unknown', path: '/task/task/list', evidence: 'action', mcpEnabled: true, accessEvidence: 'control_visible', responseEvidence: 'not_observed' },
  { module: 'tasks', operation: 'open_detail', method: 'GET', path: '/task/task/view', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', queryParameters: ['id'] },
  { module: 'users', operation: 'open_detail', method: 'GET', path: '/user/view', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated', queryParameters: ['id'] },
  { module: 'users', operation: 'open_update_form', method: 'GET', path: '/user/update', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated', queryParameters: ['id'] },
  { module: 'users', operation: 'list_permissions', method: 'GET', path: '/user/list-permission', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated', queryParameters: ['id'] },
  { module: 'users', operation: 'preflight_add_permission', method: 'GET', path: '/user/add-permission-preflight', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated', queryParameters: ['permission', 'resourceId', 'userId', 'partial', 'depth', 'recursive'] },
  { module: 'users', operation: 'add_permission', method: 'POST', path: '/user/add-permission-preflight', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'users', operation: 'delete_permission', method: 'POST', path: '/user/del-permission', evidence: 'action', mcpEnabled: true, accessEvidence: 'control_visible', responseEvidence: 'not_observed' },
  { module: 'users', operation: 'send_email', method: 'GET', path: '/user/send-email', evidence: 'action', mcpEnabled: true, accessEvidence: 'control_visible', responseEvidence: 'not_observed', queryParameters: ['id'] },
  { module: 'search', operation: 'site_search', method: 'GET', path: '/site/search', evidence: 'script', mcpEnabled: true },
  { module: 'projects', operation: 'get_scopes_for_user', method: 'GET', path: '/project/project/get-project-scopes-from-user', evidence: 'script', mcpEnabled: true, accessEvidence: 'read_http_200', queryParameters: ['user_id'] },
  { module: 'projects', operation: 'create_step', method: 'POST', path: '/project/project/create-step', evidence: 'script', mcpEnabled: false },
  { module: 'projects', operation: 'update_step', method: 'POST', path: '/project/project/update-step', evidence: 'script', mcpEnabled: false },
  { module: 'projects', operation: 'delete_step', method: 'POST', path: '/project/project/delete-step', evidence: 'script', mcpEnabled: false },
  { module: 'projects', operation: 'reorder_steps', method: 'POST', path: '/project/project/re-order', evidence: 'script', mcpEnabled: false },
  { module: 'projects', operation: 'delete_item', method: 'POST', path: '/project/project/delete-item', evidence: 'script', mcpEnabled: false },
  { module: 'tags', operation: 'create', method: 'POST', path: '/tag/create', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'tags', operation: 'create_group', method: 'POST', path: '/tag/create-group', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'tags', operation: 'update', method: 'POST', path: '/tag/update', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'tags', operation: 'update_group', method: 'POST', path: '/tag/update-group', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'tags', operation: 'delete', method: 'POST', path: '/tag/delete', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'tags', operation: 'delete_group', method: 'POST', path: '/tag/delete-group', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'tags', operation: 'reorder', method: 'POST', path: '/tag/re-order', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'routines', operation: 'clone', method: 'GET', path: '/task/routine/clone', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'routines', operation: 'create', method: 'POST', path: '/task/routine/create', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'routines', operation: 'update', method: 'POST', path: '/task/routine/update', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'routines', operation: 'delete', method: 'POST', path: '/task/routine/delete', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'routines', operation: 'delete_assignment', method: 'POST', path: '/task/routine/delete-assignment', evidence: 'script', mcpEnabled: false },
  { module: 'routines', operation: 'delete_item', method: 'POST', path: '/task/routine/delete-item', evidence: 'script', mcpEnabled: false },
  { module: 'references', operation: 'create_event_type', method: 'POST', path: '/client/create-event-type', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'references', operation: 'update_event_type', method: 'POST', path: '/client/update-event-type', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'references', operation: 'delete_event_type', method: 'POST', path: '/client/delete-event-type', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'references', operation: 'create_person_role', method: 'POST', path: '/client/create-person-role', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'references', operation: 'update_person_role', method: 'POST', path: '/client/update-person-role', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'references', operation: 'delete_person_role', method: 'POST', path: '/client/delete-person-role', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'mail_templates', operation: 'clone', method: 'POST', path: '/mail-template/clone', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'mail_templates', operation: 'delete', method: 'POST', path: '/mail-template/delete', evidence: 'script', mcpEnabled: true, accessEvidence: 'script_reference', responseEvidence: 'not_observed' },
  { module: 'tasks', operation: 'alternate_personal_task', method: 'POST', path: '/task/task/alternate-personal-task', evidence: 'script', mcpEnabled: false },
  { module: 'notifications', operation: 'push_subscription', method: 'unknown', path: '/push/subscribe', evidence: 'script', mcpEnabled: false },
  { module: 'mail_templates', operation: 'open_task_templates', method: 'GET', path: '/mail-template/task', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'performance', operation: 'open_model_dashboard', method: 'GET', path: '/performance/model/dashboard', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'projects', operation: 'open_boards', method: 'GET', path: '/project/project/boards', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'projects', operation: 'open_dashboard', method: 'GET', path: '/project/project/dashboard', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'tags', operation: 'open_project_tags', method: 'GET', path: '/tag/project-index', evidence: 'menu', mcpEnabled: true, accessEvidence: 'read_http_200' },
  { module: 'tags', operation: 'open_project_task_tags', method: 'GET', path: '/tag/project-task-index', evidence: 'menu', mcpEnabled: true, accessEvidence: 'read_http_200' },
  { module: 'routines', operation: 'open_index', method: 'GET', path: '/task/routine/index', evidence: 'menu', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'http_200_schema_unknown' },
  { module: 'routines', operation: 'open_view', method: 'GET', path: '/task/routine/view', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200', responseEvidence: 'mcp_output_contract_validated' },
  { module: 'tasks', operation: 'open_boards', method: 'GET', path: '/task/task/boards', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'tasks', operation: 'open_calendar', method: 'GET', path: '/task/task/calendar', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'tasks', operation: 'open_dashboard', method: 'GET', path: '/task/task/dashboard', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'session', operation: 'open_home', method: 'GET', path: '/task/task/mine', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'calendar', operation: 'open_user_calendar', method: 'GET', path: '/user/calendar', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200', responseEvidence: 'mcp_output_contract_validated' },
  { module: 'users', operation: 'open_index', method: 'GET', path: '/user/index', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200', responseEvidence: 'mcp_output_contract_validated' },
  { module: 'performance', operation: 'open_user_performance', method: 'GET', path: '/user/performance', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200', responseEvidence: 'mcp_output_contract_validated' },
  { module: 'projects', operation: 'open_user_projects', method: 'GET', path: '/user/project', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'tasks', operation: 'open_user_tasks', method: 'GET', path: '/user/task', evidence: 'menu', mcpEnabled: true, accessEvidence: 'route_http_200' },
  { module: 'tasks', operation: 'open_update_form', method: 'GET', path: '/task/task/update', evidence: 'action', mcpEnabled: true, accessEvidence: 'route_http_200', queryParameters: ['id'] },
  { module: 'tasks', operation: 'pick', method: 'GET', path: '/task/task/pick', evidence: 'action', mcpEnabled: true, accessEvidence: 'control_visible', responseEvidence: 'not_observed', queryParameters: ['id'] },
  { module: 'tasks', operation: 'email_action', method: 'POST', path: '/task/task/email', evidence: 'action', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'mail_templates', operation: 'open_create_form', method: 'unknown', path: '/mail-template/create', evidence: 'action', mcpEnabled: false },
  { module: 'mail_templates', operation: 'open_update_form', method: 'unknown', path: '/mail-template/update', evidence: 'action', mcpEnabled: false },
  { module: 'mail_templates', operation: 'open_detail', method: 'unknown', path: '/mail-template/view', evidence: 'action', mcpEnabled: false },
  { module: 'users', operation: 'select_managers', method: 'GET', path: '/user/managers', evidence: 'action', mcpEnabled: true, accessEvidence: 'read_http_200', responseEvidence: 'mcp_output_contract_validated' },
  { module: 'users', operation: 'assign_managers', method: 'POST', path: '/user/managers', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/mail-template/task', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/project/project/dashboard', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/tag/project-index', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/tag/project-task-index', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/task/routine/index', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/task/routine/view', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
  { module: 'session', operation: 'select_scope_filter', method: 'POST', path: '/task/task/dashboard', evidence: 'form', mcpEnabled: true, accessEvidence: 'form_visible', responseEvidence: 'not_observed' },
];

const OBSERVED_REQUEST_FIELDS: Record<string, { queryParameters?: string[]; bodyFields?: string[] }> = {
  'tasks.search': { queryParameters: ['Task[name]', 'Task[search]', 'Task[start]', 'Task[end]', 'Task[panel_id][]', 'Task[to_panel_id][]', 'Task[projectIds][]', 'Task[userAssignments][]', 'Task[status][]', 'Task[priority][]', 'Task[searchTags][]', 'page', 'per-page'] },
  'tasks.create': { bodyFields: ['_csrf', 'Task[name]', 'Task[description]', 'Task[panel_id]', 'Task[to_panel_id]', 'Task[to_panel_id][]', 'Task[deadline]', 'Task[recurrence]', 'Task[recurrenceDate]', 'Task[priority]', 'Task[status]', 'Attachment[files][]', 'tmpId'] },
  'tasks.create_personal': { bodyFields: ['_csrf', 'Task[name]'] },
  'tasks.update': { queryParameters: ['id'], bodyFields: ['_csrf', 'Task[name]', 'Task[description]', 'Task[deadline]', 'Task[priority]', 'Task[status]', 'Task[value]', 'Task[dependent_id]', 'Attachment[files][]', 'tmpId'] },
  'tasks.upload_attachment': { queryParameters: ['id'], bodyFields: ['_csrf', 'Attachment[files][]'] },
  'tasks.email_action': { queryParameters: ['id'], bodyFields: ['_csrf', 'TaskMailForm[body]', 'TaskMailForm[id]', 'TaskMailForm[subject]', 'TaskMailForm[to]', 'TaskMailForm[to][]'] },
  'projects.search': { queryParameters: ['ProjectSearch[search]', 'ProjectSearch[onlyFavorites]', 'ProjectSearch[searchTags][]', 'ProjectSearch[scope_id][]', 'ProjectSearch[year][]', 'ProjectSearch[user_id][]', 'ProjectSearch[priority][]', 'ProjectSearch[status][]', 'ProjectSearch[modelIds][]', 'ProjectSearch[indicator_id][]', 'ProjectSearch[city_id][]', 'ProjectSearch[value]', 'page'] },
  'projects.create': { bodyFields: ['_csrf', 'Project[name]', 'Project[priority]', 'Project[start]', 'Project[value]', 'Project[user_id]', 'Project[scope_id]', 'Project[status]', 'Project[address]', 'Project[x]', 'Project[y]', 'Project[city_id]', 'Project[indicator_id]', 'Project[interruptedReason]', 'TagGroup[<groupId>][inputTags]', 'TagGroup[<groupId>][inputTags][]', 'Project[body]'] },
  'projects.open_create_form': {},
  'projects.delete': { queryParameters: ['id'] },
  'projects.open_clone_form': { queryParameters: ['id'] },
  'projects.clone': { queryParameters: ['id'], bodyFields: ['_csrf', 'CloneForm[scope_id]', 'CloneForm[name]', 'CloneForm[start]', 'CloneForm[withAttachments]', 'CloneForm[withTaskAttachments]', 'CloneForm[withTaskWeight]', 'CloneForm[withTaskToPanel]'] },
  'projects.share': { queryParameters: ['id'], bodyFields: ['_csrf', 'ShareForm[canSeeTaskInfo]', 'ShareForm[withAttachments]', 'ShareForm[withExpiredTasks]', 'ShareForm[withFinancialInfo]', 'ShareForm[withLogo]', 'ShareForm[withManagerContact]', 'ShareForm[withManager]', 'ShareForm[withNotes]'] },
  'projects.materialize': { queryParameters: ['id'], bodyFields: ['_csrf', 'MaterializeForm[start]', 'MaterializeForm[end]', 'MaterializeForm[taskAttributes][assignment_add]', 'MaterializeForm[taskAttributes][assignment_del]', 'MaterializeForm[taskAttributes][attachment_add]', 'MaterializeForm[taskAttributes][attachment_del]', 'MaterializeForm[taskAttributes][comment]', 'MaterializeForm[taskAttributes][deadline]', 'MaterializeForm[taskAttributes][name]', 'MaterializeForm[taskAttributes][priority]', 'MaterializeForm[taskAttributes][status]', 'MaterializeForm[taskAttributes][to_panel_id]', 'MaterializeForm[withAttachments]', 'MaterializeForm[withFinancialInfo]', 'MaterializeForm[withIndex]', 'MaterializeForm[withLogo]', 'MaterializeForm[withManager]', 'MaterializeForm[withNotes]', 'MaterializeForm[withTaskAttachments]'] },
  'projects.update': { queryParameters: ['id'], bodyFields: ['_csrf', 'Project[name]', 'Project[priority]', 'Project[start]', 'Project[value]', 'Project[user_id]', 'Project[scope_id]', 'Project[status]', 'Project[address]', 'Project[x]', 'Project[y]', 'Project[city_id]', 'Project[indicator_id]', 'Project[interruptedReason]', 'TagGroup[<groupId>][inputTags]', 'TagGroup[<groupId>][inputTags][]', 'Project[body]', 'Attachment[files][]'] },
  'users.create': { bodyFields: ['_csrf', 'Person[avatarUpload]', 'User[name]', 'User[scope_id]', 'User[username]', 'User[email]', 'Person[phone]', 'Person[cellphone]', 'Person[role_id]', 'Person[role_extra]', 'Person[city_id]', 'Person[birthday]', 'Person[advisor_name]', 'Person[advisor_email]', 'Person[advisor_cellphone]', 'Person[obs]'] },
  'users.update': { queryParameters: ['id'], bodyFields: ['_csrf', 'Person[avatarUpload]', 'User[name]', 'User[scope_id]', 'User[username]', 'User[email]', 'Person[phone]', 'Person[cellphone]', 'Person[role_id]', 'Person[role_extra]', 'Person[city_id]', 'Person[birthday]', 'Person[advisor_name]', 'Person[advisor_email]', 'Person[advisor_cellphone]', 'Person[obs]', 'User[password_old]', 'User[password_raw]', 'User[password_confirm]'] },
  'profile.update_profile_or_password': { bodyFields: ['_csrf', 'Person[avatarUpload]', 'User[name]', 'User[scope_id]', 'User[username]', 'User[email]', 'Person[phone]', 'Person[cellphone]', 'Person[role_id]', 'Person[role_extra]', 'Person[city_id]', 'Person[birthday]', 'Person[advisor_name]', 'Person[advisor_email]', 'Person[advisor_cellphone]', 'Person[obs]', 'User[password_old]', 'User[password_raw]', 'User[password_confirm]'] },
  'scopes.create': { bodyFields: ['_csrf', 'Scope[name]', 'Scope[parent_id]'] },
  'calendar.create_calendar_configuration': { bodyFields: ['_csrf', 'Scope[name]', 'CalendarConfig[person_id]', 'CalendarConfig[logoUpload]', 'CalendarConfig[header]', 'CalendarConfig[level]', 'CalendarConfig[subject_level]', 'CalendarConfig[participants_level]', 'CalendarConfig[description_level]', 'CalendarConfig[attachments_level]', 'CalendarConfig[city_id]', 'CalendarConfig[see_invites]', 'CalendarConfig[show_blocks]', 'CalendarConfig[see_shared_contacts]', 'CalendarConfig[reply_to]', 'Scope[parent_id]'] },
  'session.select_scope_filter': { bodyFields: ['scopeSelected', '_csrf'] },
  'projects.get_scopes_for_user': { queryParameters: ['user_id'] },
  'users.search': { queryParameters: ['UserSearch[username]', 'UserSearch[name]', 'UserSearch[email]', 'UserSearch[scope_id]', 'UserSearch[status]', 'page', 'per-page'] },
  'users.list_permissions': { queryParameters: ['id'] },
  'users.preflight_add_permission': { queryParameters: ['permission', 'resourceId', 'userId', 'partial', 'depth', 'recursive'], bodyFields: ['_csrf', 'UserHasResourceExtra[0][param]', 'UserHasResourceExtra[0][value]', 'UserHasResourceExtra[1][param]', 'UserHasResourceExtra[1][value]', 'UserHasResourceExtra[2][param]', 'UserHasResourceExtra[2][value]'] },
  'users.select_managers': { bodyFields: ['_csrf', 'ManagerAssignment[person_id]', 'ManagerAssignment[calPermission]', 'ManagerAssignment[taskPermission]', 'ManagerAssignment[projPermission]', 'ManagerAssignment[perfPermission]'] },
  'projects.create_step': { bodyFields: ['name', 'parent_id'] },
  'projects.update_step': { queryParameters: ['id'], bodyFields: ['name'] },
  'projects.delete_step': { queryParameters: ['id'] },
  'projects.reorder_steps': { queryParameters: ['id'], bodyFields: ['order'] },
  'projects.delete_item': { queryParameters: ['id'] },
  'projects.add_note': { queryParameters: ['module', 'target', 'type'], bodyFields: ['_csrf', 'ProjectNote[body]'] },
  'projects.download_attachment': { queryParameters: ['id', 'sh'] },
  'projects.upload_attachment': { bodyFields: ['Attachment[target_id]', 'Attachment[module]', 'Attachment[tmp]', 'Attachment[files][]'] },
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
  if (operation.responseEvidence) return operation.responseEvidence;
  if (operation.mcpEnabled) return 'mcp_output_contract_validated';
  if (operation.path === '/site/search') return 'json_empty_shape_only';
  const evidence = accessEvidence(operation);
  if (evidence === 'read_http_200' || evidence === 'route_http_200') return 'http_200_schema_unknown';
  return 'not_observed';
}

export function getObservedOperations(): Array<ObservedOperation & {
  capabilityGroup: CapabilityGroup;
  accessEvidence: NonNullable<ObservedOperation['accessEvidence']>;
  responseEvidence: ResponseEvidence;
  toolAssociations: ToolAssociation[];
  supportReason?: string;
}> {
  return OBSERVED_OPERATIONS.map((operation) => ({
    ...operation,
    ...OBSERVED_REQUEST_FIELDS[`${operation.module}.${operation.operation}`],
    capabilityGroup: capabilityGroupForModule(operation.module),
    accessEvidence: accessEvidence(operation),
    responseEvidence: responseEvidence(operation),
    ...getOperationToolAssociation(operation.module, operation.operation, operation.mcpEnabled),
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
  content?: HtmlNode;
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

function walkInDocumentOrder(root: HtmlNode): HtmlNode[] {
  const result: HtmlNode[] = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    result.push(node);
    const nodeChildren = children(node);
    for (let index = nodeChildren.length - 1; index >= 0; index--) stack.push(nodeChildren[index]);
  }
  return result;
}

function walkIncludingTemplates(root: HtmlNode): HtmlNode[] {
  const result: HtmlNode[] = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    result.push(node);
    const nodeChildren = children(node);
    for (let index = nodeChildren.length - 1; index >= 0; index--) stack.push(nodeChildren[index]);
    if (node.tagName === 'template' && node.content) stack.push(node.content);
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

function cleanTaskTitle(value: string, id: string): string {
  return bounded(value.replace(new RegExp(`\\s*\\(#${id}\\)\\s*$`), ''), 300);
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
  const displayedId = `0*${canonicalProjectId(id)}`;
  const listMetadata = new RegExp(`\\s*\\|\\s*#${displayedId}\\s*\\|\\s*\\d{2}/\\d{2}/\\d{4}\\s+-\\s+\\d{2}/\\d{2}/\\d{4}\\s*$`);
  const detailMetadata = new RegExp(`\\s*\\(#${displayedId}\\)\\s*$`);
  return bounded(value.replace(listMetadata, '').replace(detailMetadata, '').replace(/\s+-\s+\(\d{1,3}%\)\s*$/, ''), 300);
}

function canonicalProjectId(id: string): string {
  return id.replace(/^0+/, '') || '0';
}

function sameProjectId(left: string, right: string): boolean {
  return canonicalProjectId(left) === canonicalProjectId(right);
}

function projectName(link: HtmlNode, id: string): string {
  return cleanProjectName(text(link), id);
}

function projectSectorFromLinks(root: HtmlNode): string | null {
  const sectors = new Map<string, string>();
  const links = walk(root).filter((node) => node.tagName === 'a');
  for (const link of links) {
    const href = attr(link, 'href');
    if (!href) continue;
    try {
      const url = new URL(href, ORIGIN);
      if (url.origin !== ORIGIN || url.protocol !== 'https:' || url.pathname !== '/project/project/index') continue;
      const scopeIds = [
        ...url.searchParams.getAll('ProjectSearch[scope_id]'),
        ...url.searchParams.getAll('ProjectSearch[scope_id][]'),
      ];
      if (scopeIds.length !== 1 || !/^\d{1,12}$/.test(scopeIds[0])) continue;
      const label = bounded(text(link), 160);
      if (label) sectors.set(`${scopeIds[0]}\u0000${normalizedLabel(label)}`, label);
    } catch { /* Ignore malformed or external links in upstream HTML. */ }
  }
  return sectors.size === 1 ? [...sectors.values()][0] : null;
}

function projectFilterOptionIdFromSearchForm(html: string, fieldName: string, label: string, filter: string): string {
  const root = parse(html) as unknown as HtmlNode;
  const selects = walk(root).filter((node) => node.tagName === 'select' && attr(node, 'name') === fieldName);
  if (selects.length !== 1) throw new CongresError(`The observed project ${filter} filter changed; no filtered search was sent.`, 'contract');
  const options = projectSelectOptions(selects[0]).filter((option) => /^\d{1,12}$/.test(option.id));
  if (!options.length || options.length > 500) throw new CongresError(`Project ${filter} choices are unavailable; no filtered search was sent.`, 'contract');
  const matches = new Map<string, string>();
  for (const option of options) {
    if (normalizedLabel(option.label) === normalizedLabel(label)) matches.set(option.id, option.label);
  }
  if (matches.size !== 1) throw new CongresError(matches.size
    ? `The requested project ${filter} label is ambiguous; no filtered search was sent.`
    : `The requested project ${filter} is not available to this Congres account.`, 'contract');
  return [...matches.keys()][0];
}

function projectSectorIdFromSearchForm(html: string, sector: string): string {
  return projectFilterOptionIdFromSearchForm(html, 'ProjectSearch[scope_id][]', sector, 'sector');
}

function projectManagerIdFromSearchForm(html: string, manager: string): string {
  return projectFilterOptionIdFromSearchForm(html, 'ProjectSearch[user_id][]', manager, 'manager');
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

function projectTotalCount(root: HtmlNode): number | null {
  const summary = walk(root).find((node) => node.tagName === 'div'
    && ['text-right', 'font-80', 'pb-1'].every((token) => (attr(node, 'class') ?? '').split(/\s+/).includes(token)));
  const match = summary ? text(summary).match(/^exibindo\s+\d+\s*[-–]\s*\d+\s+de\s+([\d.,\s]+)\s+itens?\.?$/i) : null;
  if (!match) return null;
  const count = Number(match[1].replace(/[.,\s]/g, ''));
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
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

function parsePageStructure(html: string, kind: PageStructureKind): PageStructure {
  const root = parse(html) as unknown as HtmlNode;
  const titleNode = walk(root).find((node) => node.tagName === 'title');
  const title = titleNode ? bounded(text(titleNode), 160) || null : null;
  const headingCandidates = [...new Set(walkInDocumentOrder(root)
    .filter((node) => ['h1', 'h2', 'h3'].includes(node.tagName ?? ''))
    .map((node) => bounded(text(node), 160))
    .filter(Boolean))].slice(0, 12);
  const headings = ['user_calendar', 'user_directory', 'user_performance', 'routine_view', 'model_performance'].includes(kind)
    ? headingCandidates.filter((heading) => heading === title)
    : headingCandidates;
  const tables = walk(root).filter((node) => node.tagName === 'table').slice(0, 20).map((table) => {
    const rows = walkInDocumentOrder(table).filter((node) => node.tagName === 'tr' && findAncestor(node.parentNode ?? node, (ancestor) => ancestor.tagName === 'table') === table);
    const headerRow = rows.find((row) => walkInDocumentOrder(row).some((cell) => cell.tagName === 'th'));
    const columns = headerRow
      ? walkInDocumentOrder(headerRow).filter((cell) => cell.tagName === 'th').map((cell) => bounded(text(cell), 120)).filter(Boolean).slice(0, 20)
      : [];
    return { columns, rowCount: rows.filter((row) => !walkInDocumentOrder(row).some((cell) => cell.tagName === 'th')).length };
  });
  const formFields = [...new Set(walkInDocumentOrder(root)
    .filter((node) => ['input', 'select', 'textarea'].includes(node.tagName ?? ''))
    .map((node) => attr(node, 'name'))
    .filter((name): name is string => typeof name === 'string' && name !== '_csrf' && /^[A-Za-z][A-Za-z0-9_\[\]-]{0,100}$/.test(name)))].slice(0, 100);
  if (!title && !headings.length && !tables.length && !formFields.length) {
    throw new CongresError('The observed page no longer has a recognizable HTML structure.', 'contract');
  }
  return { kind, title, headings, tables, formFields };
}

function parseScopeFilterForm(html: string, path: string): { fields: URLSearchParams; options: Array<{ id: string; label: string }>; selectedId: string; selectedLabel: string } {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form'
    && walk(node).some((child) => child.tagName === 'select' && attr(child, 'name') === 'scopeSelected'));
  if (forms.length !== 1) throw new CongresError('The observed scope filter form is missing or ambiguous; no change was sent.', 'contract');
  const form = forms[0];
  const action = new URL(attr(form, 'action') || path, ORIGIN);
  if (action.origin !== ORIGIN || action.protocol !== 'https:' || action.pathname !== path || action.search || action.hash
    || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post'
    || (attr(form, 'enctype') ?? 'application/x-www-form-urlencoded').toLowerCase() !== 'application/x-www-form-urlencoded') {
    throw new CongresError('The scope filter form changed; no change was sent.', 'contract');
  }
  const selects = walk(form).filter((node) => node.tagName === 'select' && attr(node, 'name') === 'scopeSelected');
  const fields = projectFormEntries(form);
  const csrf = fields.get('_csrf')?.trim() ?? '';
  const fieldNames = [...fields.keys()];
  if (selects.length !== 1 || fields.getAll('_csrf').length !== 1 || fields.getAll('scopeSelected').length !== 1
    || fieldNames.some((name) => name !== '_csrf' && name !== 'scopeSelected')
    || csrf.length < 8 || csrf.length > 512 || /[\u0000-\u001f\u007f]/.test(csrf)) {
    throw new CongresError('The scope filter form contains unreviewed fields; no change was sent.', 'contract');
  }
  const options = walk(selects[0]).filter((node) => node.tagName === 'option' && attr(node, 'disabled') === undefined)
    .map((option) => ({ id: optionValue(option).trim(), label: bounded(text(option), 160) }))
    .filter((option) => Boolean(option.label));
  if (!options.length || options.length > 200 || options.some((option) => option.id.length > 160 || /[\u0000-\u001f\u007f]/.test(option.id))
    || new Set(options.map((option) => option.id)).size !== options.length
    || new Set(options.map((option) => normalizedLabel(option.label))).size !== options.length) {
    throw new CongresError('The visible scope choices are empty, ambiguous or outside the observed limit; no change was sent.', 'contract');
  }
  const selected = selectedOption(selects[0]);
  const selectedId = optionValue(selected).trim();
  const current = options.filter((option) => option.id === selectedId);
  if (current.length !== 1 || fields.get('scopeSelected') !== selectedId) {
    throw new CongresError('The selected scope does not match the observed filter value; no change was sent.', 'contract');
  }
  return { fields, options, selectedId, selectedLabel: current[0].label };
}

function parseMailTemplateList(html: string): MailTemplateCatalog {
  const entries = parseMailTemplateEntries(html);
  const distinct = new Map(entries.map((entry) => [normalizedLabel(entry.name), entry.name]));
  return { templates: [...distinct.values()].slice(0, 50) };
}

type ParsedMailTemplate = { id: string; name: string };

function parseMailTemplateEntries(html: string): ParsedMailTemplate[] {
  const root = parse(html) as unknown as HtmlNode;
  const links = itemLinks(root, '/mail-template/view').reverse();
  const entries: ParsedMailTemplate[] = [];
  for (const link of links) {
    let url: URL;
    try { url = new URL(linkUrl(link), ORIGIN); }
    catch { throw new CongresError('A mail template detail link is malformed.', 'contract'); }
    const id = url.searchParams.get('id');
    const name = bounded(text(link).replace(/\s*\(#\d+\)\s*$/, ''), 200);
    if (url.origin !== ORIGIN || url.protocol !== 'https:' || url.pathname !== '/mail-template/view'
      || !/^\d{1,12}$/.test(id ?? '') || !name) throw new CongresError('A mail template entry no longer matches the observed list.', 'contract');
    entries.push({ id: id!, name });
    if (entries.length > 500) throw new CongresError('The mail template list exceeds its observed bound.', 'contract');
  }
  if (new Set(entries.map((entry) => entry.id)).size !== entries.length) throw new CongresError('The mail template list has duplicate IDs.', 'contract');
  return entries;
}

function taskPage(html: string, page: number, limit: number, statusFilter?: TaskStatus, listPath = '/task/task/index'): SearchPage<Task> {
  const root = parse(html) as unknown as HtmlNode;
  const items: Task[] = [];
  const seen = new Set<string>();
  for (const link of itemLinks(root, '/task/task/view')) {
    const row = itemRow(link);
    const id = rowQueryId(row, '/task/task/view') ?? rowQueryId(link, '/task/task/view');
    if (!id || seen.has(id)) continue;
    const title = cleanTaskTitle(text(link), id);
    if (!title) continue;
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
  return { page, count: pageItems.length, hasMore: hasNextPage(root, listPath, page), items: pageItems };
}

function selectedTaskOption(select: HtmlNode, fieldName: string): HtmlNode {
  const options = walk(select).filter((node) => node.tagName === 'option' && attr(node, 'disabled') === undefined);
  const selected = options.filter((node) => attr(node, 'selected') !== undefined);
  const option = selected[0] ?? options[0];
  if (!option || selected.length > 1) throw new CongresError(`The observed task ${fieldName} field changed; no write was sent.`, 'contract');
  return option;
}

type ParsedTaskUpdateForm = {
  fields: URLSearchParams;
  details: TaskDetails;
  statuses: Array<ProjectSelectOption & { status: TaskStatus }>;
  priorities: Array<ProjectSelectOption & { priority: ProjectPriority }>;
};

function parseTaskPersonalCreateForm(html: string): URLSearchParams {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form');
  const form = forms.find((node) => {
    try {
      const action = new URL(attr(node, 'action') ?? '', ORIGIN);
      return action.origin === ORIGIN && action.protocol === 'https:' && action.pathname === '/task/task/create-personal-task' && !action.search;
    } catch { return false; }
  });
  if (forms.length !== 1 || !form || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post'
    || (attr(form, 'enctype') ?? 'application/x-www-form-urlencoded').toLowerCase() !== 'application/x-www-form-urlencoded') {
    throw new CongresError('The observed personal task creation form changed; no task write was sent.', 'contract');
  }
  const controls = walk(form);
  const titles = controls.filter((node) => node.tagName === 'input' && attr(node, 'name') === 'Task[name]');
  const fields = projectFormEntries(form);
  const allowed = new Set(OBSERVED_REQUEST_FIELDS['tasks.create_personal'].bodyFields ?? []);
  if (titles.length !== 1 || attr(titles[0], 'required') === undefined && attr(titles[0], 'aria-required') !== 'true'
    || !fields.get('_csrf') || !fields.has('Task[name]') || [...fields.keys()].some((name) => !allowed.has(name))) {
    throw new CongresError('The personal task creation form no longer matches the observed fields; no task write was sent.', 'contract');
  }
  return fields;
}

function parseTaskUpdateForm(html: string, task: Task): ParsedTaskUpdateForm {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form');
  const form = forms.find((node) => {
    try {
      const action = new URL(attr(node, 'action') ?? '', ORIGIN);
      return action.origin === ORIGIN && action.protocol === 'https:' && action.pathname === '/task/task/update'
        && action.searchParams.size === 1 && action.searchParams.get('id') === task.id;
    } catch { return false; }
  });
  if (forms.length !== 1 || !form || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post') {
    throw new CongresError('The observed task update form changed; no task details or update was processed.', 'contract');
  }
  const controls = walk(form);
  const named = (tagName: string, name: string) => {
    const matches = controls.filter((node) => node.tagName === tagName && attr(node, 'name') === name);
    return matches.length === 1 ? matches[0] : undefined;
  };
  const csrf = named('input', '_csrf');
  const titleInput = named('input', 'Task[name]');
  const description = named('textarea', 'Task[description]');
  const deadlineInput = named('input', 'Task[deadline]');
  const prioritySelect = named('select', 'Task[priority]');
  const statusSelect = named('select', 'Task[status]');
  const csrfValue = csrf ? (attr(csrf, 'value')?.trim() ?? '') : '';
  if (!csrf || csrfValue.length < 8 || csrfValue.length > 512 || /[\u0000-\u001f\u007f]/.test(csrfValue)
    || !titleInput || normalizedLabel(attr(titleInput, 'value') ?? '') !== normalizedLabel(task.title)
    || !description || !deadlineInput || !prioritySelect || !statusSelect) {
    throw new CongresError('The observed task update form is missing a required field or belongs to another title; no update was sent.', 'contract');
  }
  const priority = statusFromText(text(selectedTaskOption(prioritySelect, 'priority')), PRIORITY_LABELS) as ProjectPriority | null;
  const status = statusFromText(text(selectedTaskOption(statusSelect, 'status')), TASK_STATUS_LABELS) as TaskStatus | null;
  const body = bounded(rawText(description).trim(), 12_000);
  const deadline = bounded(attr(deadlineInput, 'value') ?? '', 80);
  const statuses = projectSelectOptions(statusSelect).reverse().map((option) => ({
    ...option,
    status: statusFromText(option.label, TASK_STATUS_LABELS) as TaskStatus | null,
  }));
  const priorities = projectSelectOptions(prioritySelect).reverse().map((option) => ({
    ...option,
    priority: statusFromText(option.label, PRIORITY_LABELS) as ProjectPriority | null,
  }));
  if (statuses.length === 0 || priorities.length === 0 || statuses.some((item) => !item.status)
    || priorities.some((item) => !item.priority) || new Set(statuses.map((item) => item.status)).size !== statuses.length
    || new Set(priorities.map((item) => item.priority)).size !== priorities.length) {
    throw new CongresError('The observed task update choices changed or became ambiguous; no update was sent.', 'contract');
  }
  const fields = projectFormEntries(form);
  const allowed = new Set(OBSERVED_REQUEST_FIELDS['tasks.update'].bodyFields ?? []);
  if ([...fields.keys()].some((name) => !allowed.has(name))) {
    throw new CongresError('The task update form contains an unreviewed field; no update was sent.', 'contract');
  }
  return {
    fields,
    details: {
      id: task.id,
      title: task.title,
      description: body || null,
      deadline: deadline || null,
      priority,
      status: status ?? task.status,
      projectId: task.projectId,
    },
    statuses: statuses as Array<ProjectSelectOption & { status: TaskStatus }>,
    priorities: priorities as Array<ProjectSelectOption & { priority: ProjectPriority }>,
  };
}

type ParsedTaskCreateForm = {
  fields: URLSearchParams;
  panelSelect: HtmlNode;
  recipientPanelsSelect: HtmlNode;
  recurrenceSelect: HtmlNode;
  statusSelect: HtmlNode;
  prioritySelect: HtmlNode;
  panelOptions: ProjectSelectOption[];
  recipientPanelOptions: ProjectSelectOption[];
  recurrenceOptions: ProjectSelectOption[];
  statuses: Array<ProjectSelectOption & { status: TaskStatus }>;
  priorities: Array<ProjectSelectOption & { priority: ProjectPriority }>;
};

function parseTaskCreateForm(html: string): ParsedTaskCreateForm {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form');
  const form = forms.find((node) => {
    try {
      const action = new URL(attr(node, 'action') ?? '', ORIGIN);
      return action.origin === ORIGIN && action.protocol === 'https:' && action.pathname === '/task/task/create';
    } catch { return false; }
  });
  if (forms.length !== 1 || !form || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post'
    || (attr(form, 'enctype') ?? 'application/x-www-form-urlencoded').toLowerCase() !== 'application/x-www-form-urlencoded') {
    throw new CongresError('The observed task creation form changed; no task write was sent.', 'contract');
  }
  const fields = projectFormEntries(form);
  const controls = walk(form);
  const names = new Set(controls.map((node) => attr(node, 'name')).filter((name): name is string => Boolean(name)));
  const required = ['Task[name]', 'Task[panel_id]', 'Task[to_panel_id][]', 'Task[priority]', 'Task[status]'];
  const allowed = new Set(OBSERVED_REQUEST_FIELDS['tasks.create'].bodyFields ?? []);
  if (!fields.get('_csrf') || required.some((name) => !names.has(name))
    || [...fields.keys()].some((name) => !allowed.has(name))) {
    throw new CongresError('The observed task creation form no longer matches the documented fields; no task write was sent.', 'contract');
  }
  const namedSelect = (name: string) => {
    const matches = controls.filter((node) => node.tagName === 'select' && attr(node, 'name') === name);
    if (matches.length !== 1) throw new CongresError('A required task form selection changed; no task write was sent.', 'contract');
    return matches[0];
  };
  const panelSelect = namedSelect('Task[panel_id]');
  const recipientPanelsSelect = namedSelect('Task[to_panel_id][]');
  const recurrenceSelect = namedSelect('Task[recurrence]');
  const statusSelect = namedSelect('Task[status]');
  const prioritySelect = namedSelect('Task[priority]');
  if (attr(panelSelect, 'aria-required') !== 'true' || attr(recipientPanelsSelect, 'multiple') === undefined
    || attr(statusSelect, 'aria-required') !== 'true' || attr(prioritySelect, 'aria-required') !== 'true') {
    throw new CongresError('The required task selection controls changed; no task write was sent.', 'contract');
  }
  const options = (select: HtmlNode, field: string) => {
    const seen = new Set<string>();
    const result = projectSelectOptions(select).reverse().filter((item) => {
      const key = `${item.id}\u0000${normalizedLabel(item.label)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!result.length || result.length > 500 || result.some((item) => !/^\d{1,12}$/.test(item.id))
      || new Set(result.map((item) => normalizedLabel(item.label))).size !== result.length) {
      throw new CongresError(`Task ${field} choices are unavailable or ambiguous; no task write was sent.`, 'contract');
    }
    return result;
  };
  const panelOptions = options(panelSelect, 'panel');
  const recipientPanelOptions = options(recipientPanelsSelect, 'recipient panel');
  const recurrenceOptions = options(recurrenceSelect, 'recurrence');
  const statuses = options(statusSelect, 'status').map((item) => ({
    ...item,
    status: statusFromText(item.label, TASK_STATUS_LABELS) as TaskStatus | null,
  }));
  const priorities = options(prioritySelect, 'priority').map((item) => ({
    ...item,
    priority: statusFromText(item.label, PRIORITY_LABELS) as ProjectPriority | null,
  }));
  if (statuses.some((item) => !item.status) || new Set(statuses.map((item) => item.status)).size !== statuses.length
    || priorities.some((item) => !item.priority) || new Set(priorities.map((item) => item.priority)).size !== priorities.length) {
    throw new CongresError('Task status or priority choices changed outside the observed form contract.', 'contract');
  }
  return {
    fields, panelSelect, recipientPanelsSelect, recurrenceSelect, statusSelect, prioritySelect,
    panelOptions, recipientPanelOptions, recurrenceOptions,
    statuses: statuses as Array<ProjectSelectOption & { status: TaskStatus }>,
    priorities: priorities as Array<ProjectSelectOption & { priority: ProjectPriority }>,
  };
}

function projectPage(html: string, page: number, statusFilter?: ProjectStatus, limit = 10, listPath = '/project/project/index'): ProjectSearchPage {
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
      sector: projectSectorFromLinks(row),
    });
  }
  const pageItems = items.slice(0, limit);
  return { page, count: pageItems.length, totalCount: projectTotalCount(root), hasMore: hasNextPage(root, listPath, page), items: pageItems };
}

function projectDetails(html: string, id: string): ProjectDetails {
  const root = parse(html) as unknown as HtmlNode;
  const main = walk(root).find((node) => node.tagName === 'div' && (attr(node, 'class') ?? '').split(/\s+/).includes('main-content'));
  if (!main) throw new CongresError('The observed project detail page changed; rediscovery is required.', 'contract');
  const title = walk(main).find((node) => {
    const classes = (attr(node, 'class') ?? '').split(/\s+/);
    return node.tagName === 'h2' && classes.includes('mb-0') && classes.includes('text-justify');
  });
  const titleText = title ? text(title) : '';
  const displayedId = titleText.match(/\(#(\d{1,12})\)\s*$/)?.[1];
  if (!displayedId || !sameProjectId(displayedId, id)) throw new CongresError('The observed project detail page returned a different or missing id.', 'contract');
  const name = cleanProjectName(titleText, displayedId);
  if (!name) throw new CongresError('The observed project detail page no longer contains its validated title field.', 'contract');
  const body = walk(main).find((node) => node.tagName === 'div' &&
    ['col-12', 'mb-3', 'text-justify'].every((token) => (attr(node, 'class') ?? '').split(/\s+/).includes(token)));
  const breadcrumb = walk(main).find((node) => node.tagName === 'ul' && (attr(node, 'class') ?? '').split(/\s+/).includes('breadcrumb'));
  const descriptionMarkup = body ? serialize(body as unknown as DefaultTreeAdapterTypes.ParentNode) : '';
  return {
    id,
    name,
    description: body ? bounded(text(body), 12_000) || null : null,
    descriptionHtml: body ? sanitizeProjectDescriptionHtml(descriptionMarkup) || null : null,
    sector: breadcrumb ? projectSectorFromLinks(breadcrumb) : null,
    managerName: null,
  };
}

function requireProjectId(value: string): string {
  const id = value?.trim();
  if (!/^\d{1,12}$/.test(id)) throw new CongresError('Project id must be a numeric id returned by an authorized Congres list.', 'contract');
  return id;
}

function normalizedLabel(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');
}

function projectStatusLabel(status: ProjectStatus): string {
  return PROJECT_STATUS_LABELS.find(([, value]) => value === status)?.[0]
    ?? (() => { throw new CongresError('The selected project status is outside the observed form contract.', 'contract'); })();
}

function projectDescriptionStatusValue(line: string): string {
  return line.replace(/^\s*Status\s*:\s*/i, '')
    .replace(/\s+(?:—|–|-)\s+Prazo de entrega\s*:.*/i, '')
    .trim();
}

export function projectDescriptionWithStatus(description: string, status: ProjectStatus): string {
  const statusLines = description.split(/\r?\n/).filter((line) => /^\s*Status\s*:/i.test(line));
  if (statusLines.length > 1) throw new CongresError('Project description can contain only one Status line.', 'contract');
  const expectedStatus = projectStatusLabel(status);
  if (statusLines.length === 1) {
    if (!projectDescriptionStatusValue(statusLines[0])) throw new CongresError('Project description Status line must include a delivery status.', 'contract');
    return description;
  }
  return `${description}\nStatus: ${expectedStatus}`;
}

const PROJECT_DESCRIPTION_TAGS = new Set([
  'p', 'br', 'hr', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'u', 's', 'del',
  'sub', 'sup', 'span', 'mark', 'small', 'blockquote', 'pre', 'code', 'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
]);
const PROJECT_DESCRIPTION_DROP_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript',
  'form', 'input', 'button', 'select', 'textarea', 'video', 'audio', 'source', 'img', 'picture',
]);
const PROJECT_DESCRIPTION_BLOCK_TAGS = new Set([
  'p', 'hr', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'ul', 'ol', 'li', 'table', 'tr',
]);

function safeProjectColor(value: string): boolean {
  return /^(?:#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8}|[a-z]{1,32}|(?:rgb|rgba|hsl|hsla)\(\s*[\d.%\s,+/-]+\s*\))$/i.test(value);
}

function safeProjectLength(value: string, max = 1000): boolean {
  if (value === '0') return true;
  const match = value.match(/^(\d{1,4}(?:\.\d{1,3})?)(px|pt|pc|em|rem|%|vh|vw|ch|ex)$/i);
  return Boolean(match && Number(match[1]) > 0 && Number(match[1]) <= max);
}

function safeProjectCssValue(property: string, value: string): boolean {
  const normalized = value.trim().toLowerCase();
  const lengths = normalized.split(/\s+/);
  switch (property) {
    case 'color':
    case 'background-color':
    case 'border-color':
      return safeProjectColor(normalized);
    case 'font-weight':
      return /^(?:normal|bold|bolder|lighter|[1-9]00)$/.test(normalized);
    case 'font-style':
      return /^(?:normal|italic|oblique)$/.test(normalized);
    case 'font-family':
      return value.length <= 120 && /^[a-z\d _,'"-]+$/i.test(value.trim());
    case 'font-size':
      return /^(?:xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/.test(normalized)
        || safeProjectLength(normalized, 256);
    case 'line-height':
      return normalized === 'normal' || /^(?:\d+(?:\.\d+)?)$/.test(normalized) && Number(normalized) >= 0.5 && Number(normalized) <= 5
        || safeProjectLength(normalized, 256);
    case 'text-align':
      return /^(?:left|right|center|justify|start|end)$/.test(normalized);
    case 'text-decoration':
      return /^(?:(?:none|underline|overline|line-through)(?:\s+(?:none|underline|overline|line-through))*)$/.test(normalized);
    case 'list-style-type':
      return /^(?:none|disc|circle|square|decimal|decimal-leading-zero|lower-roman|upper-roman|lower-alpha|upper-alpha|lower-greek)$/.test(normalized);
    case 'list-style-position':
      return /^(?:inside|outside)$/.test(normalized);
    case 'vertical-align':
      return /^(?:baseline|sub|super|top|text-top|middle|bottom|text-bottom)$/.test(normalized) || safeProjectLength(normalized, 256);
    case 'white-space':
      return /^(?:normal|nowrap|pre|pre-wrap|pre-line|break-spaces)$/.test(normalized);
    case 'margin':
      return lengths.length <= 4 && lengths.every((part) => part === 'auto' || safeProjectLength(part));
    case 'padding':
      return lengths.length <= 4 && lengths.every((part) => safeProjectLength(part));
    case 'margin-top':
    case 'margin-right':
    case 'margin-bottom':
    case 'margin-left':
      return normalized === 'auto' || safeProjectLength(normalized);
    case 'padding-top':
    case 'padding-right':
    case 'padding-bottom':
    case 'padding-left':
    case 'text-indent':
    case 'letter-spacing':
    case 'word-spacing':
    case 'width':
    case 'height':
      return property === 'width' && normalized === 'auto' || safeProjectLength(normalized);
    case 'border-width':
      return safeProjectLength(normalized, 20);
    case 'border-style':
      return /^(?:none|solid|dashed|dotted|double)$/.test(normalized);
    default:
      return false;
  }
}

function safeProjectStyle(value: string): string {
  if (value.length > 2_000) return '';
  const styles = new Map<string, string>();
  for (const declaration of value.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon <= 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const styleValue = declaration.slice(colon + 1).trim().replace(/\s+/g, ' ');
    if (styleValue && safeProjectCssValue(property, styleValue)) styles.set(property, styleValue);
  }
  return [...styles.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([property, styleValue]) => `${property}: ${styleValue}`).join('; ');
}

export function sanitizeProjectDescriptionHtml(value: string): string {
  if (value.length > MAX_PROJECT_DESCRIPTION_CHARS) throw new CongresError('Project description HTML exceeds the 30,000-character limit.', 'contract');
  const root = parseFragment(value) as unknown as HtmlNode;
  const sanitize = (node: HtmlNode): HtmlNode[] => {
    if (node.nodeName === '#text') {
      node.value = (node.value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
      return [node];
    }
    if (!node.tagName || PROJECT_DESCRIPTION_DROP_TAGS.has(node.tagName)) return [];
    const safeChildren = children(node).flatMap(sanitize);
    if (!PROJECT_DESCRIPTION_TAGS.has(node.tagName)) return safeChildren;
    const original = node.attrs ?? [];
    const style = safeProjectStyle(original.find((item) => item.name === 'style')?.value ?? '');
    const safeAttrs: NonNullable<HtmlNode['attrs']> = [];
    if (style) safeAttrs.push({ name: 'style', value: style });
    for (const name of ['start', 'value', 'colspan', 'rowspan'] as const) {
      const raw = original.find((item) => item.name === name)?.value;
      if (raw && /^(?:[1-9]\d{0,3}|0)$/.test(raw) && (name === 'start' && node.tagName === 'ol'
        || name === 'value' && node.tagName === 'li' || ['colspan', 'rowspan'].includes(name) && ['td', 'th'].includes(node.tagName))) {
        safeAttrs.push({ name, value: raw });
      }
    }
    node.attrs = safeAttrs.sort((left, right) => left.name.localeCompare(right.name));
    node.childNodes = safeChildren;
    return [node];
  };
  root.childNodes = children(root).flatMap(sanitize);
  return serialize(root as unknown as DefaultTreeAdapterTypes.ParentNode);
}

export function canonicalProjectBody(value: string): string {
  return serialize(parseFragment(value) as unknown as DefaultTreeAdapterTypes.ParentNode);
}

function projectDescriptionLines(html: string): string[] {
  const root = parseFragment(html) as unknown as HtmlNode;
  let output = '';
  const visit = (node: HtmlNode) => {
    if (node.nodeName === '#text') {
      output += node.value ?? '';
      return;
    }
    const block = PROJECT_DESCRIPTION_BLOCK_TAGS.has(node.tagName ?? '');
    if (block || node.tagName === 'br') output += '\n';
    for (const child of children(node)) visit(child);
    if (block) output += '\n';
  };
  for (const child of children(root)) visit(child);
  return output.split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function projectDescriptionText(html: string): string {
  return text(parseFragment(html) as unknown as HtmlNode);
}

export function projectDescriptionHtmlWithStatus(value: string, status: ProjectStatus): string {
  let description = sanitizeProjectDescriptionHtml(value);
  if (!projectDescriptionLines(description).some(Boolean)) throw new CongresError('Project description HTML must contain visible text.', 'contract');
  const statusLines = projectDescriptionLines(description).filter((line) => /^Status\s*:/i.test(line));
  const expectedStatus = projectStatusLabel(status);
  if (statusLines.length > 1) throw new CongresError('Project description can contain only one Status line.', 'contract');
  if (statusLines.length === 1) {
    if (!projectDescriptionStatusValue(statusLines[0])) throw new CongresError('Project description Status line must include a delivery status.', 'contract');
  } else {
    description += `<p>Status: ${expectedStatus}</p>`;
  }
  return description;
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

type ParsedTagCatalogGroup = {
  id: string;
  name: string;
  order: number;
  required: boolean;
  minRole: string;
  multiple: boolean;
  recursive: boolean;
  tags: Array<{ id: string; name: string; order: number }>;
};

function literalArrayAfterKey(source: string, key: string): unknown[] {
  const matches = [...source.matchAll(new RegExp(`\\b${key}\\s*:\\s*\\[`, 'g'))];
  if (matches.length !== 1) throw new CongresError('The tag catalog no longer exposes one static group list.', 'contract');
  const open = source.indexOf('[', matches[0].index ?? 0);
  let depth = 0;
  let quote = '';
  let escaped = false;
  for (let index = open; index < source.length; index++) {
    const char = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'" || char === '`') { quote = char; continue; }
    if (char === '[') depth++;
    else if (char === ']' && --depth === 0) {
      try {
        const parsed: unknown = JSON.parse(source.slice(open, index + 1));
        if (Array.isArray(parsed)) return parsed;
      } catch { /* Only JSON literals are accepted; remote JavaScript is never evaluated. */ }
      throw new CongresError('The tag catalog group list changed from its observed JSON contract.', 'contract');
    }
  }
  throw new CongresError('The tag catalog group list was incomplete.', 'contract');
}

function catalogId(value: unknown): string {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value)
    : typeof value === 'string' ? value : '';
  if (!/^\d{1,12}$/.test(id)) throw new CongresError('The tag catalog contains an invalid internal identifier.', 'contract');
  return id;
}

function catalogOrder(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new CongresError('The tag catalog contains an invalid order value.', 'contract');
  }
  return value;
}

function catalogFlag(value: unknown): boolean {
  if (value === true || value === 1 || value === '1') return true;
  if (value === false || value === 0 || value === '0') return false;
  throw new CongresError('The tag catalog contains an invalid boolean setting.', 'contract');
}

function parseTagCatalog(html: string, module: TagCatalogModule): { catalog: TagCatalog; internalGroups: ParsedTagCatalogGroup[] } {
  const root = parse(html) as unknown as HtmlNode;
  const scripts = walk(root).filter((node) => node.tagName === 'script').map(rawText);
  const source = scripts.find((script) => script.includes('/tag/create?group_id=') && /\bgroups\s*:/.test(script));
  if (!source) throw new CongresError('The authenticated tag page no longer contains its observed group data.', 'contract');
  const rows = literalArrayAfterKey(source, 'groups');
  if (rows.length > 100) throw new CongresError('The tag catalog exceeded its configured group limit.', 'contract');
  const internalGroups: ParsedTagCatalogGroup[] = rows.map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CongresError('A tag group no longer matches its observed data shape.', 'contract');
    const group = value as Record<string, unknown>;
    if (typeof group.name !== 'string' || typeof group.min_role !== 'string' || !Array.isArray(group.tags)) {
      throw new CongresError('A tag group is missing a required observed field.', 'contract');
    }
    const name = bounded(group.name, 160);
    if (name !== group.name.trim()) throw new CongresError('The tag catalog contains an invalid group name.', 'contract');
    if (group.tags.length > 1_000) throw new CongresError('A tag group exceeded its configured option limit.', 'contract');
    const tags = group.tags.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new CongresError('A tag option no longer matches its observed data shape.', 'contract');
      const tag = item as Record<string, unknown>;
      if (typeof tag.name !== 'string') throw new CongresError('A tag option is missing its name.', 'contract');
      const tagName = bounded(tag.name, 160);
      if (!tagName || tagName !== tag.name.trim()) throw new CongresError('The tag catalog contains an invalid tag name.', 'contract');
      return { id: catalogId(tag.id), name: tagName, order: tag.order === undefined ? index : catalogOrder(tag.order) };
    });
    const tagIds = new Set<string>();
    for (const tag of tags) {
      if (tagIds.has(tag.id)) throw new CongresError('The tag catalog contains duplicate tag identifiers.', 'contract');
      tagIds.add(tag.id);
    }
    return {
      id: catalogId(group.id), name,
      order: catalogOrder(group.order), required: catalogFlag(group.required),
      minRole: bounded(group.min_role, 160), multiple: catalogFlag(group.multiple),
      recursive: catalogFlag(group.recursive), tags,
    };
  });
  const groupIds = new Set<string>();
  for (const group of internalGroups) {
    if (groupIds.has(group.id)) throw new CongresError('The tag catalog contains duplicate group identifiers.', 'contract');
    groupIds.add(group.id);
  }
  const minRoleOptions = new Set<string>();
  for (const button of walkIncludingTemplates(root).filter((node) => node.tagName === 'button' && (attr(node, 'title') === 'Nível mínimo de preenchimento' || attr(node, 'data-title') === 'Nível mínimo de preenchimento'))) {
    const handler = attr(button, '@click') ?? attr(button, 'x-on:click') ?? '';
    const match = handler.match(/group\.min_role\s*=\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/);
    if (!match) continue;
    let role = '';
    try { role = match[1].startsWith('"') ? JSON.parse(match[1]) as string : match[1].slice(1, -1); }
    catch { throw new CongresError('The tag editor permission choices changed from their observed contract.', 'contract'); }
    if (role) minRoleOptions.add(bounded(role, 160));
  }
  const groups: TagCatalogGroup[] = internalGroups.map(({ id: _id, tags, ...group }) => ({
    ...group,
    tags: tags.map(({ id: _tagId, name, order }) => ({ name, order })),
  }));
  return { catalog: { module, minRoleOptions: [...minRoleOptions], groups }, internalGroups };
}

type ParsedReferenceItem = { id: string; name: string; count: number };

function referencePath(catalog: ReferenceCatalogKind): string {
  return catalog === 'event_types' ? '/client/list-event-types' : '/client/list-person-roles';
}

function referenceMutationPath(catalog: ReferenceCatalogKind, action: 'create' | 'update' | 'delete'): string {
  const prefix = catalog === 'event_types' ? 'event-type' : 'person-role';
  const verb = action === 'create' ? 'create' : action === 'update' ? 'update' : 'delete';
  return `/client/${verb}-${prefix}`;
}

function parseReferenceCatalog(html: string, catalog: ReferenceCatalogKind): { catalog: ReferenceCatalog; items: ParsedReferenceItem[] } {
  const root = parse(html) as unknown as HtmlNode;
  const source = walk(root).filter((node) => node.tagName === 'script').map(rawText)
    .find((script) => script.includes(referenceMutationPath(catalog, 'update')) && /\bitems\s*:/.test(script));
  if (!source) throw new CongresError('The reference page no longer contains its observed item list.', 'contract');
  const rows = literalArrayAfterKey(source, 'items');
  if (rows.length > 1_000) throw new CongresError('The reference catalog exceeded its configured item limit.', 'contract');
  const items = rows.map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CongresError('A reference item no longer matches its observed data shape.', 'contract');
    const item = value as Record<string, unknown>;
    if (typeof item.name !== 'string' || typeof item.count !== 'number' || !Number.isSafeInteger(item.count) || item.count < 0) {
      throw new CongresError('A reference item is missing an observed name or usage count.', 'contract');
    }
    const name = bounded(item.name, 255);
    if (!name || name !== item.name.trim()) throw new CongresError('The reference catalog contains an invalid item name.', 'contract');
    if (catalogId(item.id).length > 12) throw new CongresError('The reference catalog contains an invalid internal identifier.', 'contract');
    return { id: catalogId(item.id), name, count: item.count };
  });
  if (new Set(items.map((item) => item.id)).size !== items.length) throw new CongresError('The reference catalog contains duplicate internal identifiers.', 'contract');
  return { catalog: { catalog, items: items.map(({ name }) => name) }, items };
}

function parseReferenceMutationResponse(raw: string, expectsModel: boolean): void {
  let value: unknown;
  try { value = JSON.parse(raw); }
  catch { throw new CongresError('The reference operation returned an unexpected JSON response; inspect the catalog before retrying.', 'contract'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CongresError('The reference operation response changed; inspect the catalog before retrying.', 'contract');
  if (!expectsModel) return;
  const model = (value as Record<string, unknown>).model;
  if (!model || typeof model !== 'object' || Array.isArray(model)
    || typeof (model as Record<string, unknown>).name !== 'string') {
    throw new CongresError('The reference operation did not return its observed model; inspect the catalog before retrying.', 'contract');
  }
  catalogId((model as Record<string, unknown>).id);
}

type ParsedRoutine = RoutineRecord & { id: string };
type ParsedRoutineIndex = { routines: ParsedRoutine[]; createScopeId?: string };

function routineFlag(value: unknown, field: string): boolean {
  if (value === true || value === 1 || value === '1') return true;
  if (value === false || value === 0 || value === '0') return false;
  throw new CongresError(`The routine ${field} value changed from the observed frontend contract.`, 'contract');
}

function parseRoutineIndex(html: string): ParsedRoutineIndex {
  const root = parse(html) as unknown as HtmlNode;
  const source = walk(root).filter((node) => node.tagName === 'script').map(rawText)
    .find((script) => script.includes('/task/routine/create?scope_id=') && /\broutines\s*:/.test(script));
  if (!source) throw new CongresError('The routine page no longer exposes its observed routine list.', 'contract');
  const values = literalArrayAfterKey(source, 'routines');
  if (values.length > 500) throw new CongresError('The routine list exceeded its configured limit.', 'contract');
  const routines = values.map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CongresError('A routine no longer matches its observed data shape.', 'contract');
    const routine = value as Record<string, unknown>;
    if (typeof routine.name !== 'string' || routine.name.length > 255) throw new CongresError('A routine is missing its observed name field.', 'contract');
    const name = bounded(routine.name, 255);
    if (name !== routine.name.trim()) throw new CongresError('The routine list contains an invalid name.', 'contract');
    if (routine.items !== undefined && !Array.isArray(routine.items) || routine.users !== undefined && !Array.isArray(routine.users)) {
      throw new CongresError('A routine collection no longer matches its observed data shape.', 'contract');
    }
    return {
      id: catalogId(routine.id),
      name,
      active: routineFlag(routine.active, 'active flag'),
      shared: routineFlag(routine.shared, 'shared flag'),
      itemCount: Array.isArray(routine.items) ? routine.items.length : 0,
      assigneeCount: Array.isArray(routine.users) ? routine.users.length : 0,
    };
  });
  if (new Set(routines.map((routine) => routine.id)).size !== routines.length) throw new CongresError('The routine list contains duplicate internal identifiers.', 'contract');
  const createScopeId = source.match(/\/task\/routine\/create\?scope_id=(\d{1,12})/)?.[1];
  return { routines, ...(createScopeId ? { createScopeId } : {}) };
}

function routineMutationPayload(raw: string): Record<string, unknown> {
  const parsed = parseTagMutationJson(raw);
  if (parsed.status !== 200) throw new CongresError('The routine action did not return its observed success status.', 'unavailable');
  return parsed;
}

function responseRoutine(payload: Record<string, unknown>): ParsedRoutine {
  const data = payload.data;
  const value = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>).routine : undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CongresError('The routine action returned no observed routine record.', 'contract');
  const routine = value as Record<string, unknown>;
  if (typeof routine.name !== 'string' || !Array.isArray(routine.items) || !Array.isArray(routine.users)) {
    throw new CongresError('The routine response changed from its observed record contract.', 'contract');
  }
  return {
    id: catalogId(routine.id),
    name: bounded(routine.name, 255),
    active: routineFlag(routine.active, 'active flag'),
    shared: routineFlag(routine.shared, 'shared flag'),
    itemCount: routine.items.length,
    assigneeCount: routine.users.length,
  };
}

function csrfMetaToken(html: string): string {
  const root = parse(html) as unknown as HtmlNode;
  const tokens = walk(root).filter((node) => node.tagName === 'meta' && attr(node, 'name') === 'csrf-token').map((node) => attr(node, 'content')).filter((value): value is string => Boolean(value));
  if (tokens.length !== 1 || tokens[0].length < 8 || tokens[0].length > 512) {
    throw new CongresError('The observed tag page no longer contains one valid CSRF token.', 'contract');
  }
  return tokens[0];
}

function parseTagMutationJson(value: string): Record<string, unknown> {
  let parsed: unknown;
  try { parsed = JSON.parse(value); }
  catch { throw new CongresError('The tag operation returned an unexpected JSON response; inspect the catalog before retrying.', 'contract'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new CongresError('The tag operation response changed; inspect the catalog before retrying.', 'contract');
  return parsed as Record<string, unknown>;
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

function parseObservedPostForm(html: string, path: string, query: Record<string, string>, fieldsAllowed: string[], description: string): { form: HtmlNode; action: URL; fields: URLSearchParams } {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form');
  const expected = new URLSearchParams(query);
  const matches = forms.filter((node) => {
    try {
      const action = new URL(attr(node, 'action') ?? '', ORIGIN);
      return action.origin === ORIGIN && action.protocol === 'https:' && action.pathname === path
        && action.searchParams.size === expected.size
        && [...expected].every(([key, value]) => action.searchParams.get(key) === value)
        && (attr(node, 'method') ?? 'get').toLowerCase() === 'post';
    } catch { return false; }
  });
  if (matches.length !== 1) throw new CongresError(`The observed ${description} form changed; no write was sent.`, 'contract');
  const form = matches[0];
  const action = new URL(attr(form, 'action') ?? '', ORIGIN);
  const fields = projectFormEntries(form);
  const hiddenCsrf = fields.get('_csrf') ?? '';
  const metaTokens = walk(root).filter((node) => node.tagName === 'meta' && attr(node, 'name') === 'csrf-token')
    .map((node) => attr(node, 'content') ?? '').filter(Boolean);
  if (hiddenCsrf.length < 8 || hiddenCsrf.length > 512 || /[\u0000-\u001f\u007f]/.test(hiddenCsrf)
    || metaTokens.length > 1 || metaTokens.length === 1 && metaTokens[0] !== hiddenCsrf
    || [...fields.keys()].some((name) => !fieldsAllowed.includes(name))) {
    throw new CongresError(`The observed ${description} fields or CSRF token changed; no write was sent.`, 'contract');
  }
  return { form, action, fields };
}

function setObservedCheckbox(form: HtmlNode, fields: URLSearchParams, name: string, value: boolean): void {
  const controls = walk(form).filter((node) => attr(node, 'name') === name && node.tagName === 'input');
  const checkboxes = controls.filter((node) => (attr(node, 'type') ?? '').toLowerCase() === 'checkbox');
  if (checkboxes.length !== 1) throw new CongresError('An observed checkbox changed; no write was sent.', 'contract');
  const hidden = controls.filter((node) => (attr(node, 'type') ?? '').toLowerCase() === 'hidden');
  const checkedValue = attr(checkboxes[0], 'value') ?? '1';
  const uncheckedValue = hidden.length === 1 ? attr(hidden[0], 'value') ?? '0' : undefined;
  if (hidden.length > 1 || !checkedValue || value && !/^\w{1,20}$/.test(checkedValue)
    || !value && uncheckedValue !== undefined && !/^\w{1,20}$/.test(uncheckedValue)) {
    throw new CongresError('An observed checkbox value changed; no write was sent.', 'contract');
  }
  fields.delete(name);
  if (value) fields.append(name, checkedValue);
  else if (uncheckedValue !== undefined) fields.append(name, uncheckedValue);
}

const USER_PROFILE_FORM_FIELDS = {
  name: 'User[name]',
  email: 'User[email]',
  cpf: 'User[username]',
  scope: 'User[scope_id]',
  phone: 'Person[phone]',
  cellphone: 'Person[cellphone]',
  role: 'Person[role_id]',
  roleExtra: 'Person[role_extra]',
  city: 'Person[city_id]',
  birthday: 'Person[birthday]',
  advisorName: 'Person[advisor_name]',
  advisorEmail: 'Person[advisor_email]',
  advisorCellphone: 'Person[advisor_cellphone]',
  notes: 'Person[obs]',
} as const;
type UserProfileField = keyof typeof USER_PROFILE_FORM_FIELDS;
const USER_PROFILE_FORM_NAMES = new Set<string>([
  '_csrf', ...Object.values(USER_PROFILE_FORM_FIELDS), 'Person[avatarUpload]',
  'User[password_old]', 'User[password_raw]', 'User[password_confirm]',
]);

type ParsedUserForm = { fields: URLSearchParams; form: HtmlNode; action: URL };
type ParsedUserDirectory = SearchPage<UserDirectoryEntry>;

function userFormEntries(form: HtmlNode): URLSearchParams {
  const fields = new URLSearchParams();
  for (const control of walk(form).filter((node) => ['input', 'select', 'textarea'].includes(node.tagName ?? ''))) {
    const name = attr(control, 'name');
    if (!name) continue;
    if (!USER_PROFILE_FORM_NAMES.has(name)) throw new CongresError('The observed user form contains a new field; no account data was submitted.', 'contract');
    if (name === 'Person[avatarUpload]' || name.startsWith('User[password_')) continue;
    if (attr(control, 'disabled') !== undefined) continue;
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

function parseUserForm(html: string, path: '/user/create' | '/user/update', userId?: string): ParsedUserForm {
  const root = parse(html) as unknown as HtmlNode;
  const candidates = walk(root).filter((node) => node.tagName === 'form' && (() => {
    try {
      const action = new URL(attr(node, 'action') ?? '', ORIGIN);
      return action.origin === ORIGIN && action.protocol === 'https:' && action.pathname === path;
    } catch { return false; }
  })());
  if (candidates.length !== 1) throw new CongresError('The observed user create/update form changed; no account data was submitted.', 'contract');
  const form = candidates[0];
  const action = new URL(attr(form, 'action') ?? '', ORIGIN);
  if ((attr(form, 'method') ?? 'get').toLowerCase() !== 'post'
    || (attr(form, 'enctype') ?? 'application/x-www-form-urlencoded').toLowerCase() !== 'multipart/form-data'
    || (path === '/user/create' && action.search)
    || (path === '/user/update' && (!userId || action.searchParams.get('id') !== userId || action.searchParams.getAll('id').length !== 1))) {
    throw new CongresError('The user form method, encoding, or target changed; no account data was submitted.', 'contract');
  }
  const fields = userFormEntries(form);
  const csrf = fields.get('_csrf')?.trim() ?? '';
  const required = ['User[name]', 'User[email]', 'User[username]', 'User[scope_id]', 'Person[role_id]', 'Person[city_id]'];
  const names = new Set(walk(form).map((node) => attr(node, 'name')).filter((name): name is string => Boolean(name)));
  if (csrf.length < 8 || csrf.length > 512 || /[\u0000-\u001f\u007f]/.test(csrf)
    || required.some((name) => !names.has(name))) {
    throw new CongresError('The observed user form is missing expected fields or a valid CSRF token; no account data was submitted.', 'contract');
  }
  return { fields, form, action };
}

function userSelectOptions(form: HtmlNode, field: string): ProjectSelectOption[] {
  return projectSelectOptions(selectForForm(form, field)).filter((option) => option.id && option.label);
}

function parseUserCityOptions(json: string): ProjectSelectOption[] {
  let response: unknown;
  try { response = JSON.parse(json); }
  catch { throw new CongresError('The observed city search returned invalid JSON.', 'contract'); }
  const results = response && typeof response === 'object' && !Array.isArray(response)
    ? (response as Record<string, unknown>).results : undefined;
  if (!Array.isArray(results) || results.length > 100) throw new CongresError('The observed city search response changed or exceeded its result limit.', 'contract');
  const options = new Map<string, ProjectSelectOption>();
  for (const result of results) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new CongresError('A city search result does not match the observed schema.', 'contract');
    const record = result as Record<string, unknown>;
    const id = typeof record.id === 'number' && Number.isSafeInteger(record.id) ? String(record.id)
      : typeof record.id === 'string' ? record.id.trim() : '';
    const label = typeof record.text === 'string' ? record.text.trim() : '';
    if (!/^\d{1,12}$/.test(id) || !label || label.length > 160 || /[\u0000-\u001f\u007f]/.test(label)) {
      throw new CongresError('A city search result contains an invalid label or identifier.', 'contract');
    }
    const previous = options.get(id);
    if (previous && normalizedLabel(previous.label) !== normalizedLabel(label)) throw new CongresError('The city search returned conflicting labels for one identifier.', 'contract');
    if (!previous) options.set(id, { id, label });
  }
  return [...options.values()];
}

async function searchUserCityOptions(request: UpstreamRequest, query: string): Promise<ProjectSelectOption[]> {
  const value = query.trim();
  if (value.length < 3 || value.length > 120 || /[<>\u0000-\u001f\u007f]/.test(value)) {
    throw new CongresError('City search requires three to 120 plain-text characters.', 'contract');
  }
  const url = new URL('/city/find', ORIGIN);
  url.searchParams.set('q', value);
  const result = await request(url, { headers: { referer: ORIGIN + '/user/create' } }, 'json');
  if (result.response.status !== 200 || result.url.pathname !== '/city/find') {
    throw new CongresError('The observed city search route did not return a successful response.', 'contract');
  }
  return parseUserCityOptions(result.html);
}

async function exactUserCityOption(request: UpstreamRequest, label: string): Promise<ProjectSelectOption> {
  const matches = (await searchUserCityOptions(request, label)).filter((option) => normalizedLabel(option.label) === normalizedLabel(label.trim()));
  if (matches.length !== 1) throw new CongresError(matches.length
    ? 'The requested city label is ambiguous; use congres_get_user_create_fields with cityQuery and copy one exact label.'
    : 'The requested city is not an exact result; use congres_get_user_create_fields with cityQuery and copy one exact label.', 'contract');
  return matches[0];
}

function userSelectedLabel(form: HtmlNode, field: string): string | null {
  const option = selectedOption(selectForForm(form, field));
  return bounded(text(option), 200) || null;
}

function userDirectoryPage(html: string, page: number): ParsedUserDirectory {
  const root = parse(html) as unknown as HtmlNode;
  const links = itemLinks(root, '/user/view');
  const entries = new Map<string, UserDirectoryEntry>();
  for (const link of links) {
    const row = itemRow(link);
    const id = rowQueryId(row, '/user/view') ?? rowQueryId(link, '/user/view');
    if (!id || !/^\d{1,12}$/.test(id)) continue;
    const columns = children(row).filter((node) => node.tagName === 'div');
    if (columns.length < 5) throw new CongresError('The user directory row no longer matches its observed columns.', 'contract');
    const name = bounded(text(columns[1]), 200);
    const email = bounded(text(columns[2]), 254);
    const scope = bounded(text(columns[3]), 160) || null;
    const statusCell = columns[4];
    const statusChildren = children(statusCell);
    const breakIndex = statusChildren.findIndex((node) => node.tagName === 'br');
    const statusLabel = normalizedLabel(statusChildren.slice(0, breakIndex < 0 ? undefined : breakIndex).map(text).join(' '));
    const status: UserStatus = statusLabel === normalizedLabel('Ativo') ? 'active'
      : statusLabel === normalizedLabel('Removido') ? 'removed' : null;
    const accessLabels = walk(statusCell).filter((node) => node.tagName === 'small'
      && (attr(node, 'class') ?? '').split(/\s+/).includes('text-muted'));
    const accessLabel = accessLabels.length === 1 ? bounded(text(accessLabels[0]), 40) : '';
    const accessDate = accessLabel.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/);
    let lastAccessAt: string | null = null;
    let hasLoggedIn: boolean | null = null;
    if (normalizedLabel(accessLabel) === normalizedLabel('Nunca acessou')) {
      hasLoggedIn = false;
    } else if (accessDate) {
      const [, dayText, monthText, yearText, hourText, minuteText, secondText] = accessDate;
      const [day, month, year, hour, minute, second] = [dayText, monthText, yearText, hourText, minuteText, secondText].map(Number);
      const date = new Date(0);
      date.setUTCFullYear(year, month - 1, day);
      date.setUTCHours(hour, minute, second, 0);
      if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
        && hour <= 23 && minute <= 59 && second <= 59) {
        hasLoggedIn = true;
        lastAccessAt = accessLabel;
      }
    }
    if (!name || !email) throw new CongresError('A user directory result is missing an observed identity field.', 'contract');
    if (!entries.has(id)) entries.set(id, { id, name, email, scope, status, hasLoggedIn, lastAccessAt });
  }
  return { page, count: entries.size, hasMore: hasNextPage(root, '/user/index', page), items: [...entries.values()] };
}

function selectedUserOption(form: HtmlNode, field: string): ProjectSelectOption | null {
  const option = selectedOption(selectForForm(form, field));
  const label = bounded(text(option), 200);
  const id = optionValue(option).trim();
  return id && label ? { id, label } : null;
}

function userProfileFromForm(userId: string, parsed: ParsedUserForm, status: UserStatus): UserProfile {
  const fields = parsed.fields;
  const value = (name: string) => bounded(fields.get(name) ?? '', name === 'Person[obs]' ? 4000 : 500);
  return {
    id: userId,
    name: value('User[name]'),
    email: value('User[email]'),
    cpf: value('User[username]'),
    scope: userSelectedLabel(parsed.form, 'User[scope_id]'),
    status,
    hasLoggedIn: null,
    lastAccessAt: null,
    phone: value('Person[phone]'),
    cellphone: value('Person[cellphone]'),
    role: userSelectedLabel(parsed.form, 'Person[role_id]'),
    roleExtra: value('Person[role_extra]'),
    city: userSelectedLabel(parsed.form, 'Person[city_id]'),
    birthday: value('Person[birthday]'),
    advisorName: value('Person[advisor_name]'),
    advisorEmail: value('Person[advisor_email]'),
    advisorCellphone: value('Person[advisor_cellphone]'),
    notes: value('Person[obs]'),
  };
}

function applyUserProfileValues(parsed: ParsedUserForm, values: Partial<Record<UserProfileField, string>>, cityOption?: ProjectSelectOption): string[] {
  const changed: string[] = [];
  for (const [key, requested] of Object.entries(values) as Array<[UserProfileField, string]>) {
    if (requested === undefined) continue;
    const value = requested.trim();
    const max = key === 'notes' ? 4000 : key === 'advisorEmail' || key === 'email' ? 254 : key === 'birthday' ? 80 : 500;
    if (value.length > max || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(value) || ['name', 'email', 'cpf', 'scope', 'role', 'city'].includes(key) && !value) {
      throw new CongresError(`The requested ${key} value is empty or outside its safe text limit; no account data was submitted.`, 'contract');
    }
    if (key === 'email' || key === 'advisorEmail') {
      if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new CongresError(`Provide a valid ${key} address.`, 'contract');
    }
    if (key === 'cpf' && normalizeCpf(value).length !== 11) throw new CongresError('Provide an 11-digit CPF.', 'contract');
    const formName = USER_PROFILE_FORM_FIELDS[key];
    const current = parsed.fields.get(formName) ?? '';
    if (['scope', 'role', 'city'].includes(key)) {
      const options = key === 'city' && cityOption ? [cityOption] : userSelectOptions(parsed.form, formName);
      const option = optionForLabel(options, value, `user ${key}`);
      parsed.fields.set(formName, option.id);
      if (normalizedLabel(userSelectedLabel(parsed.form, formName) ?? '') !== normalizedLabel(value)) changed.push(key);
    } else {
      parsed.fields.set(formName, value);
      if (key === 'cpf') {
        if (normalizeCpf(current) !== normalizeCpf(value)) changed.push(key);
      } else if (current.replace(/\s+/g, ' ').trim() !== value.replace(/\s+/g, ' ').trim()) changed.push(key);
    }
  }
  if (!changed.length) throw new CongresError('The requested user values already match the current profile; no update was sent.', 'contract');
  return [...new Set(changed)];
}

function compareUserProfile(profile: UserProfile, values: Partial<Record<UserProfileField, string>>): string[] {
  const mismatches: string[] = [];
  for (const [key, value] of Object.entries(values) as Array<[UserProfileField, string]>) {
    if (value === undefined) continue;
    const actual = profile[key];
    const same = key === 'cpf' ? normalizeCpf(actual as string) === normalizeCpf(value)
      : (actual ?? '').toString().replace(/\s+/g, ' ').trim() === value.trim().replace(/\s+/g, ' ');
    if (!same) mismatches.push(key);
  }
  return mismatches;
}

function userSearchFieldOptions(html: string, name: string): ProjectSelectOption[] {
  const root = parse(html) as unknown as HtmlNode;
  const selects = walk(root).filter((node) => node.tagName === 'select' && attr(node, 'name') === name);
  if (selects.length !== 1) throw new CongresError('The user directory filter form changed; no search was sent.', 'contract');
  return projectSelectOptions(selects[0]);
}

function userSearchParams(input: UserSearchInput, html?: string): URLSearchParams {
  const params = new URLSearchParams({ page: String(input.page), 'per-page': '10' });
  if (input.name) params.set('UserSearch[name]', input.name.trim());
  if (input.email) params.set('UserSearch[email]', input.email.trim());
  if (input.cpf) params.set('UserSearch[username]', input.cpf.trim());
  if (input.scope || input.status) {
    if (!html) throw new CongresError('Current user filters were not loaded; no search was sent.', 'contract');
    if (input.scope) {
      const options = userSearchFieldOptions(html, 'UserSearch[scope_id]');
      const scope = optionForLabel(options, input.scope, 'user scope');
      if (!/^\d{1,12}$/.test(scope.id)) throw new CongresError('The selected user scope has an unexpected identifier.', 'contract');
      params.set('UserSearch[scope_id]', scope.id);
    }
    if (input.status) {
      const options = userSearchFieldOptions(html, 'UserSearch[status]');
      const label = input.status === 'active' ? 'Ativo' : 'Removido';
      const matches = options.filter((option) => normalizedLabel(option.label) === normalizedLabel(label));
      if (matches.length !== 1 || !['1', '-1'].includes(matches[0].id)) {
        throw new CongresError('The requested user status is not available in the current directory filter.', 'contract');
      }
      params.set('UserSearch[status]', matches[0].id);
    }
  }
  return params;
}

async function searchUsersWithRequest(request: UpstreamRequest, input: UserSearchInput): Promise<ParsedUserDirectory> {
  let filterHtml: string | undefined;
  if (input.scope || input.status) {
    const filterUrl = new URL('/user/index', ORIGIN);
    const filter = await request(filterUrl, { headers: { referer: filterUrl.href } });
    assertAuthenticatedPage(filter, '/user/index', 'user directory filters');
    filterHtml = filter.html;
  }
  const params = userSearchParams(input, filterHtml);
  const url = new URL('/user/index?' + params.toString(), ORIGIN);
  const result = await request(url, { headers: { referer: ORIGIN + '/user/index' } });
  assertAuthenticatedPage(result, '/user/index', 'user directory search');
  return userDirectoryPage(result.html, input.page);
}

function normalizeCpf(value: string): string { return value.replace(/\D/g, ''); }

async function findUniqueUserWithRequest(
  request: UpstreamRequest,
  target: { userId?: string; name?: string; email?: string; cpf?: string },
): Promise<UserDirectoryEntry> {
  if (target.userId !== undefined) {
    const userId = target.userId.trim();
    if (!/^\d{1,12}$/.test(userId)) throw new CongresError('Use a numeric user ID returned by congres_search_users.', 'contract');
    const url = new URL('/user/view?id=' + encodeURIComponent(userId), ORIGIN);
    const page = await request(url, { headers: { referer: ORIGIN + '/user/index' } });
    assertAuthenticatedPage(page, '/user/view', 'user details');
    if (page.url.searchParams.get('id') !== userId) throw new CongresError('The user detail route returned another user; no data was returned.', 'contract');
    return { id: userId, name: '', email: '', scope: null, status: null, hasLoggedIn: null, lastAccessAt: null };
  }
  const identity = target.name ? { key: 'name' as const, value: target.name.trim() }
    : target.email ? { key: 'email' as const, value: target.email.trim() }
      : target.cpf ? { key: 'cpf' as const, value: target.cpf.trim() } : undefined;
  if (!identity || identity.value.length < 2 || identity.value.length > 254 || /[\u0000-\u001f\u007f]/.test(identity.value)) {
    throw new CongresError('Find one user by numeric userId or by an exact name, email, or CPF from congres_search_users.', 'contract');
  }
  if (identity.key === 'cpf' && normalizeCpf(identity.value).length !== 11) throw new CongresError('A CPF lookup must contain exactly eleven digits.', 'contract');
  const matches = new Map<string, UserDirectoryEntry>();
  for (let page = 1; page <= 10; page++) {
    const result = await searchUsersWithRequest(request, { [identity.key]: identity.value, page });
    for (const user of result.items) {
      if (identity.key === 'cpf') {
        // The directory deliberately does not expose CPF in its rows. Resolve exact CPF via the update form below.
        matches.set(user.id, user);
      } else if (identity.key === 'name' && normalizedLabel(user.name) === normalizedLabel(identity.value)
        || identity.key === 'email' && user.email.toLocaleLowerCase('en-US') === identity.value.toLocaleLowerCase('en-US')) {
        matches.set(user.id, user);
      }
    }
    if (!result.hasMore) break;
    if (page === 10) throw new CongresError('The filtered user search exceeds the safe page limit; narrow the exact identity.', 'contract');
  }
  if (identity.key === 'cpf') {
    const candidates = [...matches.values()];
    const exact = [] as UserDirectoryEntry[];
    for (const candidate of candidates) {
      const updateUrl = new URL('/user/update?id=' + encodeURIComponent(candidate.id), ORIGIN);
      const update = await request(updateUrl, { headers: { referer: ORIGIN + '/user/index' } });
      assertAuthenticatedPage(update, '/user/update', 'user identity verification');
      const form = parseUserForm(update.html, '/user/update', candidate.id);
      if (normalizeCpf(form.fields.get('User[username]') ?? '') === normalizeCpf(identity.value)) exact.push(candidate);
    }
    matches.clear();
    for (const user of exact) matches.set(user.id, user);
  }
  if (matches.size !== 1) throw new CongresError(matches.size ? 'More than one user matches that exact identity; no profile was selected.' : 'No visible user matches that exact identity.', 'contract');
  return [...matches.values()][0];
}

async function readUserProfileWithRequest(request: UpstreamRequest, userId: string): Promise<UserProfile> {
  const detailUrl = new URL('/user/view?id=' + encodeURIComponent(userId), ORIGIN);
  const detail = await request(detailUrl, { headers: { referer: ORIGIN + '/user/index' } });
  assertAuthenticatedPage(detail, '/user/view', 'user detail');
  if (detail.url.searchParams.get('id') !== userId) throw new CongresError('The user detail route returned another user; no profile was returned.', 'contract');
  const detailRoot = parse(detail.html) as unknown as HtmlNode;
  const updateLinks = itemLinks(detailRoot, '/user/update').filter((link) => rowQueryId(link, '/user/update') === userId);
  if (!updateLinks.length) throw new CongresError('The user detail page does not link to the requested user form.', 'contract');
  const updateUrl = new URL('/user/update?id=' + encodeURIComponent(userId), ORIGIN);
  const update = await request(updateUrl, { headers: { referer: detailUrl.href } });
  assertAuthenticatedPage(update, '/user/update', 'user profile fields');
  if (update.url.searchParams.get('id') !== userId) throw new CongresError('The user edit form returned another user; no profile was returned.', 'contract');
  const form = parseUserForm(update.html, '/user/update', userId);
  const partial = userProfileFromForm(userId, form, null);
  let directoryEntry: UserDirectoryEntry | undefined;
  if (partial.cpf) {
    const found = await searchUsersWithRequest(request, { cpf: partial.cpf, page: 1 });
    directoryEntry = found.items.find((item) => item.id === userId);
  }
  return {
    ...partial,
    status: directoryEntry?.status ?? null,
    hasLoggedIn: directoryEntry?.hasLoggedIn ?? null,
    lastAccessAt: directoryEntry?.lastAccessAt ?? null,
  };
}

function permissionGrantMode(url: URL): string {
  if (url.searchParams.get('recursive') === '1' || url.searchParams.get('recursive') === 'true') return 'all_subordinates';
  if (url.searchParams.has('depth')) return 'depth';
  return 'direct';
}

function userPermissionResourceLabel(link: HtmlNode): string {
  const row = itemRow(link);
  const actionText = bounded(attr(link, 'title') ?? attr(link, 'aria-label') ?? text(link), 160);
  return bounded(text(row).replace(actionText, '').replace(/Adicionar Permissão(?: até um nível de subordinação| a todos os subordinados)?/gi, ''), 200)
    || bounded(text(row), 200) || 'Recurso sem rótulo';
}

function parsePermissionPreflight(html: string, expectedUrl: URL, userId: string): { action: URL; optionSets: string[][]; currentValues: string[]; fields: URLSearchParams; form: HtmlNode } {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form' && (() => {
    try {
      const action = new URL(attr(node, 'action') ?? '', ORIGIN);
      return action.origin === ORIGIN && action.pathname === '/user/add-permission-preflight';
    } catch { return false; }
  })());
  if (forms.length !== 1) throw new CongresError('The observed user permission grant form changed; it remains read-only.', 'contract');
  const form = forms[0];
  const action = new URL(attr(form, 'action') ?? '', ORIGIN);
  if ((attr(form, 'method') ?? 'get').toLowerCase() !== 'post'
    || (attr(form, 'enctype') ?? 'application/x-www-form-urlencoded').toLowerCase() !== 'application/x-www-form-urlencoded'
    || action.pathname !== expectedUrl.pathname
    || action.search !== expectedUrl.search || action.searchParams.get('userId') !== userId) {
    throw new CongresError('The permission grant action no longer matches the selected user/resource; it remains read-only.', 'contract');
  }
  const fields = userFormEntriesForPermission(form);
  const parameters = [0, 1, 2].map((index) => fields.get(`UserHasResourceExtra[${index}][param]`) ?? '');
  if (fields.getAll('_csrf').length !== 1 || !fields.get('_csrf') || parameters.some((value) => !value)
    || new Set(parameters).size !== parameters.length
    || [0, 1, 2].some((index) => fields.getAll(`UserHasResourceExtra[${index}][value]`).length !== 1)) {
    throw new CongresError('The permission grant form is missing its CSRF value or expected parameters; it remains read-only.', 'contract');
  }
  const optionData = [0, 1, 2].map((index) => {
    const name = `UserHasResourceExtra[${index}][value]`;
    const selects = walk(form).filter((node) => node.tagName === 'select' && attr(node, 'name') === name);
    if (selects.length !== 1) throw new CongresError('A permission grant choice changed; it remains read-only.', 'contract');
    return { options: projectSelectOptions(selects[0]).map((option) => option.label), current: bounded(text(selectedOption(selects[0])), 100) };
  });
  if (optionData[0].options.length !== 5 || optionData[1].options.length !== 3 || optionData[2].options.length !== 3) {
    throw new CongresError('The permission grant choices changed; it remains read-only.', 'contract');
  }
  return { action, optionSets: optionData.map((item) => item.options), currentValues: optionData.map((item) => item.current), fields, form };
}

function userFormEntriesForPermission(form: HtmlNode): URLSearchParams {
  const fields = new URLSearchParams();
  for (const control of walk(form).filter((node) => ['input', 'select', 'textarea'].includes(node.tagName ?? ''))) {
    const name = attr(control, 'name');
    if (!name) continue;
    if (name === '_csrf' || /^UserHasResourceExtra\[\d\]\[param\]$/.test(name)) {
      if (control.tagName === 'input') fields.append(name, attr(control, 'value') ?? '');
      continue;
    }
    if (/^UserHasResourceExtra\[\d\]\[value\]$/.test(name)) {
      const selected = control.tagName === 'select' ? selectedOption(control) : control;
      fields.append(name, optionValue(selected));
      continue;
    }
    throw new CongresError('The permission grant form contains an unreviewed field; it remains read-only.', 'contract');
  }
  return fields;
}

const OWN_PROFILE_FORM_FIELDS = {
  name: 'User[name]',
  phone: 'Person[phone]',
  cellphone: 'Person[cellphone]',
  advisorName: 'Person[advisor_name]',
  advisorEmail: 'Person[advisor_email]',
  advisorCellphone: 'Person[advisor_cellphone]',
  birthday: 'Person[birthday]',
  notes: 'Person[obs]',
} as const;

function ownProfileFormEntries(html: string): URLSearchParams {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form');
  const form = forms.find((node) => {
    try {
      const action = new URL(attr(node, 'action') ?? '', ORIGIN);
      return action.origin === ORIGIN && action.protocol === 'https:' && action.pathname === '/user/me' && !action.search;
    } catch { return false; }
  });
  if (forms.length !== 1 || !form || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post'
    || (attr(form, 'enctype') ?? 'application/x-www-form-urlencoded').toLowerCase() !== 'application/x-www-form-urlencoded') {
    throw new CongresError('The observed own-profile form changed; no profile update was sent.', 'contract');
  }
  const controls = walk(form).filter((node) => ['input', 'select', 'textarea'].includes(node.tagName ?? ''));
  const names = controls.map((node) => attr(node, 'name')).filter((name): name is string => Boolean(name));
  const fields = projectFormEntries(form);
  const allowed = new Set(OBSERVED_REQUEST_FIELDS['profile.update_profile_or_password'].bodyFields ?? []);
  const csrf = fields.get('_csrf')?.trim() ?? '';
  if (csrf.length < 8 || csrf.length > 512 || /[\u0000-\u001f\u007f]/.test(csrf)
    || names.some((name) => !allowed.has(name)) || [...fields.keys()].some((name) => !allowed.has(name))) {
    throw new CongresError('The own-profile form no longer matches the observed fields; no profile update was sent.', 'contract');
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

export function updateProjectDescription(bodyHtml: string, changes: ProjectUpdateInput): string {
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

type ProjectSelectOption = { id: string; label: string };
type ParsedProjectCreateForm = {
  fields: URLSearchParams;
  statusSelect: HtmlNode;
  prioritySelect: HtmlNode;
  managerSelect: HtmlNode;
  scopeSelect: HtmlNode;
  tagGroups: ParsedProjectTagGroup[];
};

function projectSelectOptions(select: HtmlNode): ProjectSelectOption[] {
  return walk(select).filter((node) => node.tagName === 'option' && attr(node, 'disabled') === undefined)
    .map((option) => ({ id: optionValue(option).trim(), label: bounded(text(option), 160) }))
    .filter((option) => option.id && option.label);
}

function selectedProjectOption(select: HtmlNode, field: string): ProjectSelectOption {
  const option = selectedOption(select);
  const selected = { id: optionValue(option).trim(), label: bounded(text(option), 160) };
  if (!/^\d{1,12}$/.test(selected.id) || !selected.label) {
    throw new CongresError(`The selected project ${field} is missing or outside the observed form contract.`, 'contract');
  }
  return selected;
}

function selectForForm(form: HtmlNode, name: string): HtmlNode {
  const matches = walk(form).filter((node) => node.tagName === 'select' && attr(node, 'name') === name);
  if (matches.length !== 1) throw new CongresError('A required project form selection changed; no write was sent.', 'contract');
  return matches[0];
}

function projectStatusOptions(select: HtmlNode): Array<ProjectSelectOption & { status: ProjectStatus }> {
  const options = projectSelectOptions(select).map((option) => {
    const status = statusFromText(option.label, PROJECT_STATUS_LABELS) as ProjectStatus | null;
    if (!status || !/^\d{1,12}$/.test(option.id)) throw new CongresError('Project status choices changed; no write was sent.', 'contract');
    return { ...option, status };
  });
  if (!options.length || new Set(options.map((option) => option.status)).size !== options.length) {
    throw new CongresError('Project status choices are empty or ambiguous; no write was sent.', 'contract');
  }
  return options;
}

function projectPriorityOptions(select: HtmlNode): Array<ProjectSelectOption & { priority: ProjectPriority }> {
  const options = projectSelectOptions(select).map((option) => {
    const priority = statusFromText(option.label, PRIORITY_LABELS) as ProjectPriority | null;
    if (!priority || !/^\d{1,12}$/.test(option.id)) throw new CongresError('Project priority choices changed; no write was sent.', 'contract');
    return { ...option, priority };
  });
  if (!options.length || new Set(options.map((option) => option.priority)).size !== options.length) {
    throw new CongresError('Project priority choices are empty or ambiguous; no write was sent.', 'contract');
  }
  return options;
}

function optionForLabel(options: ProjectSelectOption[], label: string, description: string): ProjectSelectOption {
  const matches = options.filter((option) => normalizedLabel(option.label) === normalizedLabel(label));
  if (matches.length !== 1) throw new CongresError(`The requested ${description} is not one unique option in the current form; no write was sent.`, 'contract');
  return matches[0];
}

function parseProjectCreateForm(html: string): ParsedProjectCreateForm {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form' && /project\/project\/create/.test(attr(node, 'action') ?? ''));
  if (forms.length !== 1) throw new CongresError('The observed project creation form changed; no write was sent.', 'contract');
  const form = forms[0];
  const action = new URL(attr(form, 'action') ?? '', ORIGIN);
  if (action.origin !== ORIGIN || action.protocol !== 'https:' || action.pathname !== '/project/project/create'
    || action.search || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post'
    || (attr(form, 'enctype') ?? 'application/x-www-form-urlencoded').toLowerCase() !== 'application/x-www-form-urlencoded') {
    throw new CongresError('The project creation form action or encoding changed; no write was sent.', 'contract');
  }
  const fields = projectFormEntries(form);
  const controls = walk(form);
  const controlNames = new Set(controls.map((node) => attr(node, 'name')).filter((name): name is string => Boolean(name)));
  const required = ['_csrf', 'Project[name]', 'Project[priority]', 'Project[start]', 'Project[user_id]', 'Project[scope_id]', 'Project[status]', 'Project[body]'];
  if (!fields.get('_csrf') || required.slice(1).some((name) => !controlNames.has(name))) {
    throw new CongresError('The project creation form is missing a required field; no write was sent.', 'contract');
  }
  const allowed = new Set(OBSERVED_REQUEST_FIELDS['projects.create'].bodyFields ?? []);
  if ([...fields.keys()].some((name) => !allowed.has(name)
    && !/^TagGroup\[\d{1,12}\]\[inputTags\](?:\[\])?$/.test(name))) {
    throw new CongresError('The project creation form contains an unreviewed field; no write was sent.', 'contract');
  }
  const start = controls.filter((node) => node.tagName === 'input' && attr(node, 'name') === 'Project[start]');
  const body = controls.filter((node) => node.tagName === 'textarea' && attr(node, 'name') === 'Project[body]');
  if (start.length !== 1 || body.length !== 1 || attr(start[0], 'aria-required') !== 'true') {
    throw new CongresError('The required project start date or description control changed; no write was sent.', 'contract');
  }
  const managerSelect = selectForForm(form, 'Project[user_id]');
  const managerOptions = projectSelectOptions(managerSelect);
  if (!managerOptions.length || managerOptions.length > 500 || managerOptions.some((option) => !/^\d{1,12}$/.test(option.id))) {
    throw new CongresError('Project manager choices are unavailable or changed; no write was sent.', 'contract');
  }
  projectStatusOptions(selectForForm(form, 'Project[status]'));
  projectPriorityOptions(selectForForm(form, 'Project[priority]'));
  return {
    fields,
    statusSelect: selectForForm(form, 'Project[status]'),
    prioritySelect: selectForForm(form, 'Project[priority]'),
    managerSelect,
    scopeSelect: selectForForm(form, 'Project[scope_id]'),
    tagGroups: parseProjectTagGroups(form),
  };
}

function parseProjectCloneForm(html: string, sourceId: string): { fields: URLSearchParams; action: URL; scopeSelect: HtmlNode } {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form' && /project\/project\/clone/.test(attr(node, 'action') ?? ''));
  if (forms.length !== 1) throw new CongresError('The observed project copy form changed; no copy was sent.', 'contract');
  const form = forms[0];
  const action = new URL(attr(form, 'action') ?? '', ORIGIN);
  if (action.origin !== ORIGIN || action.protocol !== 'https:' || action.pathname !== '/project/project/clone'
    || action.searchParams.get('id') !== sourceId || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post'
    || (attr(form, 'enctype') ?? 'application/x-www-form-urlencoded').toLowerCase() !== 'application/x-www-form-urlencoded') {
    throw new CongresError('The project copy form action or encoding changed; no copy was sent.', 'contract');
  }
  const fields = projectFormEntries(form);
  const controls = walk(form);
  const controlNames = new Set(controls.map((node) => attr(node, 'name')).filter((name): name is string => Boolean(name)));
  const allowed = new Set(OBSERVED_REQUEST_FIELDS['projects.clone'].bodyFields ?? []);
  const required = ['_csrf', 'CloneForm[name]', 'CloneForm[scope_id]', 'CloneForm[start]', ...[...allowed].filter((name) => name.startsWith('CloneForm[with'))];
  if (!fields.get('_csrf') || required.slice(1).some((name) => !controlNames.has(name))
    || [...fields.keys()].some((name) => !allowed.has(name))) {
    throw new CongresError('The project copy form fields changed; no copy was sent.', 'contract');
  }
  const safetyFlags = ['CloneForm[withAttachments]', 'CloneForm[withTaskAttachments]', 'CloneForm[withTaskWeight]', 'CloneForm[withTaskToPanel]'];
  if (safetyFlags.some((name) => controls.filter((node) => attr(node, 'name') === name).length !== 2)) {
    throw new CongresError('The project copy options changed; no copy was sent.', 'contract');
  }
  const nameInput = controls.filter((node) => node.tagName === 'input' && attr(node, 'name') === 'CloneForm[name]');
  const startInput = controls.filter((node) => node.tagName === 'input' && attr(node, 'name') === 'CloneForm[start]');
  if (nameInput.length !== 1 || startInput.length !== 1) throw new CongresError('The project copy name or date control changed; no copy was sent.', 'contract');
  const scopeSelect = selectForForm(form, 'CloneForm[scope_id]');
  const scopes = projectSelectOptions(scopeSelect);
  if (!scopes.length || scopes.length > 500 || scopes.some((option) => !/^\d{1,12}$/.test(option.id))) {
    throw new CongresError('Project copy scope choices are unavailable; no copy was sent.', 'contract');
  }
  return { fields, action, scopeSelect };
}

function formDate(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new CongresError('Provide the project start date as a real YYYY-MM-DD date.', 'contract');
  const [, year, month, day] = match;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (parsed.getUTCFullYear() !== Number(year) || parsed.getUTCMonth() + 1 !== Number(month) || parsed.getUTCDate() !== Number(day)) {
    throw new CongresError('Provide the project start date as a real YYYY-MM-DD date.', 'contract');
  }
  return `${day}/${month}/${year}`;
}

function projectScopesFromResponse(result: { response: Response; url: URL; html: string }): ProjectSelectOption[] {
  if (result.response.status !== 200 || result.url.pathname !== '/project/project/get-project-scopes-from-user') {
    throw new CongresError('Project scopes could not be loaded for the selected manager.', 'contract');
  }
  let value: unknown;
  try { value = JSON.parse(result.html); }
  catch { throw new CongresError('Project scope choices no longer match the observed JSON contract.', 'contract'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 500) {
    throw new CongresError('Project scope choices have an unexpected shape.', 'contract');
  }
  const options = Object.entries(value as Record<string, unknown>).map(([id, label]) => ({
    id,
    label: typeof label === 'string' ? bounded(label, 160) : '',
  }));
  if (options.some((option) => !/^\d{1,12}$/.test(option.id) || !option.label)
    || new Set(options.map((option) => normalizedLabel(option.label))).size !== options.length) {
    throw new CongresError('Project scope choices are malformed or ambiguous.', 'contract');
  }
  return options;
}

function resolveProjectTagAssignments(groups: ParsedProjectTagGroup[], requests: ProjectTagGroupAssignment[]): Array<{ group: ParsedProjectTagGroup; selected: Array<{ id: string; label: string }> }> {
  if (!Array.isArray(requests) || requests.length > 20) throw new CongresError('Provide no more than twenty project tag groups.', 'contract');
  const requestedNames = new Set<string>();
  return requests.map((requested) => {
    if (!requested.group?.trim() || requested.group.length > 80 || /[\u0000-\u001f\u007f]/.test(requested.group)
      || !Array.isArray(requested.tags) || requested.tags.length > 100
      || requested.tags.some((tag) => typeof tag !== 'string' || !tag.trim() || tag.length > 120 || /[\u0000-\u001f\u007f]/.test(tag))) {
      throw new CongresError('Project tag groups and labels must be bounded plain text.', 'contract');
    }
    const groupKey = normalizedLabel(requested.group);
    if (requestedNames.has(groupKey) || new Set(requested.tags.map(normalizedLabel)).size !== requested.tags.length) {
      throw new CongresError('A project tag group or option can be specified only once.', 'contract');
    }
    requestedNames.add(groupKey);
    const group = groups.find((candidate) => normalizedLabel(candidate.name) === groupKey);
    if (!group) throw new CongresError('The requested tag group is not present in the current project form; no write was sent.', 'contract');
    if (!group.multiple && requested.tags.length > 1) throw new CongresError('This project tag group accepts only one value; no write was sent.', 'contract');
    const selected = requested.tags.map((tag) => {
      const matches = group.options.flatMap((label, index) => normalizedLabel(label) === normalizedLabel(tag)
        ? [{ id: group.optionIds[index], label }] : []);
      if (matches.length !== 1) throw new CongresError('A requested tag is not an available option in its group; no write was sent.', 'contract');
      return matches[0];
    });
    return { group, selected };
  });
}

function setProjectTagAssignments(fields: URLSearchParams, assignments: Array<{ group: ParsedProjectTagGroup; selected: Array<{ id: string; label: string }> }>): void {
  for (const { group, selected } of assignments) {
    const baseName = `TagGroup[${group.id}][inputTags]`;
    fields.delete(baseName);
    fields.delete(baseName + '[]');
    if (group.multiple) {
      fields.append(baseName, '');
      for (const option of selected) fields.append(baseName + '[]', option.id);
    } else {
      fields.append(baseName, selected[0]?.id ?? '');
    }
  }
}

function parseProjectUpdateForm(html: string, id: string, expectedName: string): {
  fields: URLSearchParams;
  status: ProjectStatus;
  statusSelect: HtmlNode;
  manager: ProjectSelectOption;
  managerSelect: HtmlNode;
  scope: ProjectSelectOption;
  tagGroups: ParsedProjectTagGroup[];
} {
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
  const managerSelect = selectForForm(form, 'Project[user_id]');
  const managerOptions = projectSelectOptions(managerSelect);
  if (attr(managerSelect, 'multiple') !== undefined || !managerOptions.length || managerOptions.length > 500
    || managerOptions.some((option) => !/^\d{1,12}$/.test(option.id))) {
    throw new CongresError('Project manager choices are unavailable or changed; no update was sent.', 'contract');
  }
  const manager = selectedProjectOption(managerSelect, 'manager');
  const scopeSelect = selectForForm(form, 'Project[scope_id]');
  const scopeOptions = projectSelectOptions(scopeSelect);
  const scope = selectedProjectOption(scopeSelect, 'sector');
  const scopeValues = fields.getAll('Project[scope_id]');
  if (!scopeOptions.length || scopeOptions.length > 500
    || scopeOptions.some((option) => !/^\d{1,12}$/.test(option.id))
    || new Set(scopeOptions.map((option) => normalizedLabel(option.label))).size !== scopeOptions.length
    || !scopeOptions.some((option) => option.id === scope.id)
    || scopeValues.length !== 1 || scopeValues[0] !== scope.id) {
    throw new CongresError('Project scope choices or their selected form value are unavailable or ambiguous; no update was sent.', 'contract');
  }
  const managerValues = fields.getAll('Project[user_id]');
  if (managerValues.length !== 1 || managerValues[0] !== manager.id) {
    throw new CongresError('The selected project manager does not match the submitted form field; no update was sent.', 'contract');
  }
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
  return { fields, status: currentStatus, statusSelect, manager, managerSelect, scope, tagGroups };
}

function parseProjectAttachmentWidget(html: string, projectId: string): {
  files: ProjectFile[];
  downloadUrls: Map<string, URL>;
  deleteUrls: Map<string, URL>;
  uploadUrl: URL;
  uploadFieldName: string;
  acceptedExtensions: string[];
  maxFileSizeKB: number;
  maxFileCount: number;
} {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form' && /project\/project\/update/.test(attr(node, 'action') ?? ''));
  if (forms.length !== 1) throw new CongresError('The observed project file form changed; file operations are unavailable.', 'contract');
  const form = forms[0];
  const action = new URL(attr(form, 'action') ?? '', ORIGIN);
  if (action.origin !== ORIGIN || action.pathname !== '/project/project/update' || action.searchParams.get('id') !== projectId
    || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post') {
    throw new CongresError('The project file form no longer matches the requested project.', 'contract');
  }
  const fileInputs = walk(form).filter((node) => node.tagName === 'input' && attr(node, 'type') === 'file'
    && attr(node, 'name') === 'Attachment[files][]');
  if (fileInputs.length !== 1 || attr(fileInputs[0], 'multiple') === undefined) {
    throw new CongresError('The project file picker changed; file operations are unavailable.', 'contract');
  }
  const variable = attr(fileInputs[0], 'data-krajee-fileinput');
  if (!variable || !/^[A-Za-z_$][A-Za-z0-9_$]{0,100}$/.test(variable)) {
    throw new CongresError('The project file widget configuration changed; file operations are unavailable.', 'contract');
  }
  const escapedVariable = variable.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const configPattern = new RegExp(`(?:window\\.)?${escapedVariable}\\s*=\\s*(\\{[\\s\\S]*?\\});`);
  const inlineScripts = walk(root).filter((node) => node.tagName === 'script' && attr(node, 'src') === undefined)
    .map((node) => children(node).map((child) => child.value ?? '').join(''));
  let config: Record<string, unknown> | undefined;
  for (const script of inlineScripts) {
    const match = script.match(configPattern);
    if (!match) continue;
    try {
      const value = JSON.parse(match[1]);
      if (value && typeof value === 'object' && !Array.isArray(value)) config = value as Record<string, unknown>;
    } catch { /* Continue only if another exact widget assignment exists. */ }
    if (config) break;
  }
  if (!config) throw new CongresError('The project file widget configuration is not valid JSON; file operations are unavailable.', 'contract');

  const uploadUrl = typeof config.uploadUrl === 'string' ? new URL(config.uploadUrl, ORIGIN) : null;
  const extra = config.uploadExtraData;
  const extensions = config.allowedFileExtensions;
  const maxFileSizeKB = config.maxFileSize;
  const maxFileCount = config.maxFileCount;
  if (!uploadUrl || uploadUrl.origin !== ORIGIN || uploadUrl.protocol !== 'https:' || uploadUrl.pathname !== '/attachment/upload'
    || uploadUrl.search || config.uploadAsync !== false || !Array.isArray(extensions) || extensions.length < 1 || extensions.length > 100
    || extensions.some((value) => typeof value !== 'string' || !/^[a-z0-9]{1,12}$/.test(value))
    || new Set(extensions).size !== extensions.length || !Number.isSafeInteger(maxFileSizeKB) || (maxFileSizeKB as number) < 1 || (maxFileSizeKB as number) > 102400
    || !Number.isSafeInteger(maxFileCount) || (maxFileCount as number) < 1 || (maxFileCount as number) > 100
    || !extra || typeof extra !== 'object' || Array.isArray(extra)
    || String((extra as Record<string, unknown>)['Attachment[target_id]']) !== projectId
    || (extra as Record<string, unknown>)['Attachment[module]'] !== 'project'
    || (extra as Record<string, unknown>)['Attachment[tmp]'] !== false) {
    throw new CongresError('The project file upload contract changed; file operations are unavailable.', 'contract');
  }

  const previews = config.initialPreview;
  const previewConfigs = config.initialPreviewConfig;
  if (!Array.isArray(previews) || !Array.isArray(previewConfigs) || previews.length !== previewConfigs.length || previews.length > (maxFileCount as number)) {
    throw new CongresError('The project file listing changed; no file metadata was returned.', 'contract');
  }
  const files: ProjectFile[] = [];
  const downloadUrls = new Map<string, URL>();
  const deleteUrls = new Map<string, URL>();
  for (const item of previewConfigs) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new CongresError('A project file entry has an unexpected shape.', 'contract');
    const entry = item as Record<string, unknown>;
    const rawDownloadUrl = entry.downloadUrl;
    if (typeof rawDownloadUrl !== 'string') throw new CongresError('A project file has no validated download link.', 'contract');
    let downloadUrl: URL;
    try { downloadUrl = new URL(rawDownloadUrl, ORIGIN); }
    catch { throw new CongresError('A project file download link is malformed.', 'contract'); }
    const fileId = downloadUrl.searchParams.get('id');
    const signature = downloadUrl.searchParams.get('sh');
    if (downloadUrl.origin !== ORIGIN || downloadUrl.protocol !== 'https:' || downloadUrl.pathname !== '/attachment/view'
      || !fileId || !/^\d{1,12}$/.test(fileId) || !downloadUrl.searchParams.has('sh') || signature === null || signature.length > 256 || downloadUrl.searchParams.size !== 2
      || downloadUrls.has(fileId)) {
      throw new CongresError('A project file download link does not match the observed Congres route.', 'contract');
    }
    const caption = entry.caption;
    if (typeof caption !== 'string' || caption.length > 300) throw new CongresError('A project file name exceeds the supported format.', 'contract');
    const displayName = bounded(text(parseFragment(caption) as unknown as HtmlNode).replace(/[\u0000-\u001f\u007f]/g, '').trim(), 200);
    const sizeBytes = entry.size === undefined || entry.size === null ? null : entry.size;
    if (!displayName || sizeBytes !== null && (!Number.isSafeInteger(sizeBytes) || (sizeBytes as number) < 0)) {
      throw new CongresError('A project file entry contains invalid metadata.', 'contract');
    }
    const previewType = entry.type === undefined || entry.type === null ? null
      : typeof entry.type === 'string' && /^[a-z0-9._+-]{1,40}$/i.test(entry.type) ? entry.type : null;
    if (entry.type !== undefined && entry.type !== null && previewType === null) {
      throw new CongresError('A project file preview type is malformed.', 'contract');
    }
    files.push({ id: fileId, displayName, sizeBytes: sizeBytes as number | null, previewType });
    downloadUrls.set(fileId, downloadUrl);
    if (typeof entry.url === 'string') {
      try {
        const deleteUrl = new URL(entry.url, ORIGIN);
        if (deleteUrl.origin === ORIGIN && deleteUrl.protocol === 'https:' && deleteUrl.pathname === '/attachment/delete'
          && deleteUrl.searchParams.size === 1 && deleteUrl.searchParams.get('id') === fileId) {
          deleteUrls.set(fileId, deleteUrl);
        }
      } catch { /* A malformed removal control disables deletion for this file only. */ }
    }
  }
  const uploadFieldName = typeof config.uploadFileAttr === 'string' ? config.uploadFileAttr : attr(fileInputs[0], 'name');
  if (!uploadFieldName || uploadFieldName.length > 100 || /[\u0000-\u001f\u007f]/.test(uploadFieldName)) {
    throw new CongresError('The project file field name changed; file operations are unavailable.', 'contract');
  }
  return { files, downloadUrls, deleteUrls, uploadUrl, uploadFieldName, acceptedExtensions: extensions as string[], maxFileSizeKB: maxFileSizeKB as number, maxFileCount: maxFileCount as number };
}

function attachmentFileName(contentDisposition: string | null, fallback: string): string {
  const encoded = contentDisposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = contentDisposition?.match(/filename\s*=\s*"?([^";]+)"?/i)?.[1];
  let candidate = plain ?? fallback;
  if (encoded) {
    try { candidate = decodeURIComponent(encoded); }
    catch { candidate = fallback; }
  }
  candidate = candidate.split(/[\\/]/).at(-1) ?? '';
  candidate = candidate.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!candidate || candidate.length > 200 || candidate === '.' || candidate === '..') return fallback;
  return candidate;
}

function attachmentDisplayName(fileName: string): string {
  const separator = fileName.lastIndexOf('.');
  const extension = fileName.slice(separator + 1);
  return `${fileName.slice(0, separator)} ${extension.toUpperCase()}`;
}

function attachmentNameMatches(file: ProjectFile, fileName: string): boolean {
  const displayName = normalizedLabel(file.displayName);
  return displayName === normalizedLabel(fileName) || displayName === normalizedLabel(attachmentDisplayName(fileName));
}

type ProjectFileInputMetadata = { fileName: string; mimeType?: string; contentBase64?: string; sourceUrl?: string };

function validateProjectFileMimeType(value: string | undefined): string | undefined {
  const mimeType = value?.trim();
  if (mimeType !== undefined && (mimeType.length > 127 || !/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(mimeType))) {
    throw new CongresError('Provide a valid MIME type, for example text/plain or application/pdf.', 'contract');
  }
  return mimeType;
}

function decodeProjectFileInput(input: ProjectFileUploadInput): ProjectFileInputMetadata {
  if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before uploading a project file.', 'contract');
  const fileName = input.fileName?.trim();
  if (!fileName || fileName.length > 200 || /[\\/\u0000-\u001f\u007f]/.test(fileName) || fileName === '.' || fileName === '..') {
    throw new CongresError('Provide one plain filename without a path (maximum 200 characters).', 'contract');
  }
  const extension = fileName.split('.').at(-1)?.toLowerCase();
  if (!extension || extension === fileName.toLowerCase()) throw new CongresError('The filename must have an extension accepted by the current Congres form.', 'contract');
  const hasBase64 = typeof input.contentBase64 === 'string';
  const hasSourceUrl = typeof input.sourceUrl === 'string';
  if (hasBase64 === hasSourceUrl) throw new CongresError('Provide exactly one file source: contentBase64 for small files or sourceUrl for a temporary HTTPS download.', 'contract');
  const mimeType = validateProjectFileMimeType(input.mimeType);
  if (hasBase64) {
    const contentBase64 = input.contentBase64!;
    const maximumBase64Length = Math.ceil(MAX_PROJECT_FILE_TRANSFER_BYTES / 3) * 4;
    if (contentBase64.length < 4 || contentBase64.length > maximumBase64Length
      || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(contentBase64)) {
      throw new CongresError('Provide canonical standard Base64 content of at most 2,500,000 bytes, or use a public temporary HTTPS source URL.', 'contract');
    }
    const bytes = Buffer.from(contentBase64, 'base64');
    if (bytes.byteLength < 1 || bytes.byteLength > MAX_PROJECT_FILE_TRANSFER_BYTES || bytes.toString('base64') !== contentBase64) {
      throw new CongresError('The decoded inline file is empty, malformed, or larger than the 2,500,000-byte inline transfer limit.', 'contract');
    }
  } else if (input.sourceUrl!.length > 4096) {
    throw new CongresError('The temporary source URL exceeds the 4096-character limit.', 'contract');
  }
  return { fileName, mimeType, ...(hasBase64 ? { contentBase64: input.contentBase64 } : { sourceUrl: input.sourceUrl }) };
}

export function isPublicIpv4Address(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const octets = address.split('.').map(Number);
  const ip = octets.reduce((value, octet) => ((value << 8) | octet) >>> 0, 0);
  const blocked: Array<[number, number]> = [
    [0x00000000, 8], [0x0a000000, 8], [0x64400000, 10], [0x7f000000, 8], [0xa83f8110, 32],
    [0xa9fe0000, 16], [0xac100000, 12], [0xc0000000, 24], [0xc0000200, 24], [0xc0586300, 24],
    [0xc0a80000, 16], [0xc6120000, 15], [0xc6336400, 24], [0xcb007100, 24], [0xe0000000, 4], [0xf0000000, 4],
  ];
  return !blocked.some(([network, prefix]) => {
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (ip & mask) >>> 0 === network;
  });
}

export function validatedProjectFileSourceUrl(rawUrl: string): URL {
  let url: URL;
  try { url = new URL(rawUrl); }
  catch { throw new CongresError('Provide a valid temporary HTTPS source URL.', 'contract'); }
  const hostname = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.port || url.hostname.startsWith('[')
    || isIP(hostname) !== 0 || hostname.endsWith('.')
    || ['.localhost', '.local', '.internal', '.test', '.invalid', '.example'].some((suffix) => hostname === suffix.slice(1) || hostname.endsWith(suffix))
    || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(hostname)) {
    throw new CongresError('The temporary file source must use HTTPS on the default port with a public DNS hostname, without embedded credentials or a fragment.', 'contract');
  }
  return url;
}

type ProjectFileSourceTransport = {
  resolveIpv4: (hostname: string, signal: AbortSignal) => Promise<string[]>;
  request: (url: URL, address: string, signal: AbortSignal) => Promise<IncomingMessage>;
};

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => { cleanup(); reject(signal.reason); };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then((value) => { cleanup(); resolve(value); }, (error) => { cleanup(); reject(error); });
  });
}

async function resolvePublicIpv4Addresses(hostname: string, signal: AbortSignal): Promise<string[]> {
  let records: LookupAddress[];
  try { records = await abortable(dnsLookup(hostname, { all: true, family: 4, verbatim: true }), signal); }
  catch { throw new CongresError('The temporary file host could not be resolved; no upload was sent.', 'unavailable'); }
  const addresses = records.map((record) => record.address);
  if (!addresses.length || addresses.some((address) => !isPublicIpv4Address(address))) {
    throw new CongresError('The temporary file host must resolve only to public IPv4 addresses; no upload was sent.', 'contract');
  }
  return addresses;
}

function requestPinnedHttps(url: URL, address: string, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const lookup: LookupFunction = (hostname, options, callback) => {
      if (hostname.toLowerCase() !== url.hostname.toLowerCase()) {
        callback(Object.assign(new Error('Unexpected hostname lookup.'), { code: 'EAI_AGAIN' }), '', 4);
        return;
      }
      if (options.all) callback(null, [{ address, family: 4 }]);
      else callback(null, address, 4);
    };
    const request = requestHttps(url, { method: 'GET', headers: { accept: '*/*' }, signal, lookup, agent: false }, resolve);
    request.once('error', reject);
    request.end();
  });
}

const defaultProjectFileSourceTransport: ProjectFileSourceTransport = {
  resolveIpv4: resolvePublicIpv4Addresses,
  request: requestPinnedHttps,
};

export async function downloadProjectFileSource(
  url: URL,
  destination: string,
  maxBytes: number,
  signal: AbortSignal,
  transport: ProjectFileSourceTransport = defaultProjectFileSourceTransport,
): Promise<{ sizeBytes: number; sha256: string; mimeType: string }> {
  let response: IncomingMessage;
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(FILE_REQUEST_TIMEOUT_MS)]);
  try {
    const addresses = await transport.resolveIpv4(url.hostname, requestSignal);
    if (!addresses.length || addresses.some((address) => !isPublicIpv4Address(address))) {
      throw new CongresError('The temporary file host must resolve only to public IPv4 addresses; no upload was sent.', 'contract');
    }
    response = await transport.request(url, addresses[0], requestSignal);
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (requestSignal.aborted) throw new CongresError('The temporary file source timed out; no upload was sent.', 'unavailable');
    if (error instanceof CongresError) throw error;
    throw new CongresError('The temporary file source could not be reached; no upload was sent.', 'unavailable');
  }
  if (response.statusCode !== 200) {
    response.destroy();
    throw new CongresError('The temporary file source did not return HTTP 200; no upload was sent.', 'unavailable');
  }
  const header = (name: string) => {
    const value = response.headers[name];
    return Array.isArray(value) ? value[0] : value?.toString();
  };
  const contentType = (header('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (contentType === 'text/html' || contentType === 'application/json' || contentType.endsWith('+json')) {
    response.destroy();
    throw new CongresError('The temporary source returned a web page or JSON instead of a file; no upload was sent.', 'contract');
  }
  const contentLengthHeader = header('content-length') ?? null;
  if (contentLengthHeader !== null && (!/^\d+$/.test(contentLengthHeader) || Number(contentLengthHeader) < 1 || Number(contentLengthHeader) > maxBytes)) {
    response.destroy();
    throw new CongresError('The temporary source file is empty or exceeds the current per-file limit in Congres; no upload was sent.', 'contract');
  }
  const contentEncoding = header('content-encoding')?.toLowerCase();
  const hash = createHash('sha256');
  let sizeBytes = 0;
  try {
    await pipeline(response, new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        sizeBytes += chunk.byteLength;
        if (sizeBytes > maxBytes) callback(new CongresError('The temporary source exceeded the current per-file limit in Congres; no upload was sent.', 'contract'));
        else { hash.update(chunk); callback(null, chunk); }
      },
    }), createWriteStream(destination, { flags: 'wx' }), { signal: requestSignal });
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (error instanceof CongresError) throw error;
    if (requestSignal.aborted) throw new CongresError('The temporary file source timed out while transferring; no upload was sent.', 'unavailable');
    throw new CongresError('The temporary file source could not be saved completely; no upload was sent.', 'unavailable');
  }
  if (!sizeBytes) throw new CongresError('The temporary source file is empty; no upload was sent.', 'contract');
  const declaredLength = contentLengthHeader === null || (contentEncoding && contentEncoding !== 'identity') ? null : Number(contentLengthHeader);
  if (declaredLength !== null && declaredLength !== sizeBytes) {
    throw new CongresError('The temporary source ended before its declared length; no upload was sent.', 'unavailable');
  }
  return { sizeBytes, sha256: hash.digest('hex'), mimeType: contentType || 'application/octet-stream' };
}

type ProjectFileWidget = ReturnType<typeof parseProjectAttachmentWidget>;
async function readProjectFileState(request: UpstreamRequest, projectId: string): Promise<{ detail: ProjectDetails; widget: ProjectFileWidget; csrfToken: string }> {
  const detail = await readProjectDetailsById(request, projectId, ORIGIN + '/project/project/index');
  const updateUrl = new URL('/project/project/update', ORIGIN);
  updateUrl.searchParams.set('id', projectId);
  const update = await request(updateUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(projectId) } });
  assertAuthenticatedPage(update, '/project/project/update', 'project file metadata');
  const form = parseProjectUpdateForm(update.html, projectId, detail.name);
  const csrfToken = csrfMetaToken(update.html);
  return { detail, widget: parseProjectAttachmentWidget(update.html, projectId), csrfToken };
}

function parseProjectOccurrenceForm(html: string, projectId: string): { action: URL; csrfToken: string; bodyField: HtmlNode } {
  const root = parse(html) as unknown as HtmlNode;
  const forms = walk(root).filter((node) => node.tagName === 'form');
  if (forms.length !== 1) throw new CongresError('The observed project occurrence form changed; no note was sent.', 'contract');
  const form = forms[0];
  const action = new URL(attr(form, 'action') ?? '', ORIGIN);
  const method = (attr(form, 'method') ?? 'get').toLowerCase();
  const expectedQuery = new URLSearchParams({ module: 'project', target: projectId, type: 'ocurrence' });
  if (action.origin !== ORIGIN || action.protocol !== 'https:' || action.pathname !== '/note/add'
    || action.searchParams.size !== expectedQuery.size
    || [...expectedQuery].some(([key, value]) => action.searchParams.get(key) !== value) || method !== 'post') {
    throw new CongresError('The project occurrence form no longer matches the selected project; no note was sent.', 'contract');
  }
  const named = walk(form).filter((node) => ['input', 'textarea', 'select'].includes(node.tagName ?? '') && attr(node, 'name'));
  const csrfFields = named.filter((node) => attr(node, 'name') === '_csrf' && node.tagName === 'input');
  const bodyFields = named.filter((node) => attr(node, 'name') === 'ProjectNote[body]' && node.tagName === 'textarea');
  if (csrfFields.length !== 1 || bodyFields.length !== 1
    || named.some((node) => !['_csrf', 'ProjectNote[body]'].includes(attr(node, 'name') ?? ''))) {
    throw new CongresError('The project occurrence fields changed; no note was sent.', 'contract');
  }
  const csrfToken = csrfMetaToken(html);
  const hiddenToken = attr(csrfFields[0], 'value')?.trim() ?? '';
  if (hiddenToken.length < 8 || hiddenToken.length > 512 || hiddenToken !== csrfToken) {
    throw new CongresError('The project occurrence CSRF fields did not match; no note was sent.', 'contract');
  }
  return { action, csrfToken, bodyField: bodyFields[0] };
}

function normalizeOccurrenceBody(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(/[\t\n ]+/g, ' ').trim();
}

function visiblePageContains(html: string, value: string): boolean {
  const visible = normalizeOccurrenceBody(text(parse(html) as unknown as HtmlNode));
  return visible.includes(normalizeOccurrenceBody(value));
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

type UpstreamRequest = (url: URL, init?: RequestInit, expectedType?: 'html' | 'json' | 'binary', maxResponseBytes?: number, timeoutMs?: number, maxRedirects?: number) => Promise<{ response: Response; url: URL; html: string; bytes?: Uint8Array }>;

function projectIndexPath(projectName: string, page: number, status?: ProjectStatus): string {
  const params = new URLSearchParams({ page: String(page), 'per-page': '10', 'ProjectSearch[search]': projectName });
  if (status) params.append('ProjectSearch[status][]', String(PROJECT_STATUSES.indexOf(status)));
  return '/project/project/index?' + params.toString();
}

async function findProjectMatches(request: UpstreamRequest, projectName: string): Promise<Project[]> {
  const matches: Project[] = [];
  for (let page = 1; page <= 10; page++) {
    const path = projectIndexPath(projectName, page);
    const result = await request(new URL(path, ORIGIN), { headers: { referer: ORIGIN + '/project/project/index' } });
    assertAuthenticatedPage(result, '/project/project/index', 'project search');
    const listing = projectPage(result.html, page);
    matches.push(...listing.items.filter((item) => normalizedLabel(item.name) === normalizedLabel(projectName)));
    if (matches.length > 1 || !listing.hasMore) return matches;
  }
  throw new CongresError('Project title search exceeded the safe page limit; no write was sent.', 'contract');
}

async function findUniqueProject(request: UpstreamRequest, projectName: string): Promise<Project> {
  const matches = await findProjectMatches(request, projectName);
  if (matches.length > 1) throw new CongresError('More than one project has that exact title; no write was sent.', 'contract');
  if (matches.length === 0) throw new CongresError('No visible project has that exact title; no write was sent.', 'contract');
  return matches[0];
}

async function readProjectDetailsById(request: UpstreamRequest, id: string, referer: string): Promise<ProjectDetails> {
  const url = new URL('/project/project/view', ORIGIN);
  url.searchParams.set('id', id);
  const result = await request(url, { headers: { referer } });
  assertAuthenticatedPage(result, '/project/project/view', 'project detail');
  if (result.url.searchParams.get('id') !== id) throw new CongresError('Project detail resolved to another id; no update was sent.', 'contract');
  return projectDetails(result.html, id);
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
  private readonly projectFileSourceTransport: ProjectFileSourceTransport;

  constructor(
    fetcher: Fetcher = fetch,
    env: Record<string, string | undefined> = process.env,
    projectFileSourceTransport: ProjectFileSourceTransport = defaultProjectFileSourceTransport,
  ) {
    this.fetcher = fetcher;
    this.env = env;
    this.projectFileSourceTransport = projectFileSourceTransport;
  }

  async getTaskCreateFields(signal?: AbortSignal): Promise<TaskCreateFields> {
    return this.withAuthenticatedSession(signal, async (request) => {
      const formUrl = new URL('/task/task/create', ORIGIN);
      const result = await request(formUrl, { headers: { referer: ORIGIN + '/task/task/index' } });
      assertAuthenticatedPage(result, '/task/task/create', 'task creation fields');
      const form = parseTaskCreateForm(result.html);
      return {
        statuses: form.statuses.map((item) => item.status),
        priorities: form.priorities.map((item) => item.priority),
        panels: form.panelOptions.map((item) => item.label),
        recipientPanels: form.recipientPanelOptions.map((item) => item.label),
        recurrenceOptions: form.recurrenceOptions.map((item) => item.label),
      };
    });
  }

  async createTask(input: TaskCreateInput, signal?: AbortSignal): Promise<TaskCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before creating a task.', 'contract');
    const requireText = (value: string | undefined, field: string, max: number, required: boolean) => {
      const result = value?.trim() ?? '';
      if ((!result && required) || result.length > max || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(result)) {
        throw new CongresError(`Provide ${required ? 'a' : 'a valid'} bounded plain-text ${field}.`, 'contract');
      }
      return result;
    };
    const taskName = requireText(input.taskName, 'task title', 120, true);
    const panelName = requireText(input.panel, 'task panel', 160, true);
    const description = input.description === undefined ? undefined : requireText(input.description, 'task description', 12_000, false);
    const deadline = input.deadline === undefined ? undefined : requireText(input.deadline, 'deadline in the format shown by Congres', 80, false);
    const recurrence = input.recurrence === undefined ? undefined : requireText(input.recurrence, 'recurrence option', 80, true);
    const recurrenceDate = input.recurrenceDate === undefined ? undefined : requireText(input.recurrenceDate, 'recurrence date in the format shown by Congres', 80, false);
    const recipientPanels = input.recipientPanels?.map((name) => requireText(name, 'recipient panel', 160, true));
    if (recipientPanels && (recipientPanels.length > 20 || new Set(recipientPanels.map(normalizedLabel)).size !== recipientPanels.length)) {
      throw new CongresError('Recipient panels must be unique and limited to twenty.', 'contract');
    }

    return this.withAuthenticatedSession(signal, async (request) => {
      const formUrl = new URL('/task/task/create', ORIGIN);
      const formResult = await request(formUrl, { headers: { referer: ORIGIN + '/task/task/index' } });
      assertAuthenticatedPage(formResult, '/task/task/create', 'task creation form');
      const form = parseTaskCreateForm(formResult.html);
      const exactTask = async () => {
        const matches = new Map<string, Task>();
        for (let page = 1; page <= 10; page++) {
          const params = new URLSearchParams({ 'Task[name]': taskName, page: String(page), 'per-page': '10' });
          const listing = await request(new URL('/task/task/index?' + params.toString(), ORIGIN), { headers: { referer: formUrl.href } });
          assertAuthenticatedPage(listing, '/task/task/index', 'task search');
          const result = taskPage(listing.html, page, 10);
          for (const task of result.items) if (normalizedLabel(task.title) === normalizedLabel(taskName)) matches.set(task.id, task);
          if (matches.size > 1) throw new CongresError('More than one task has that exact title; no task was created.', 'contract');
          if (!result.hasMore) return matches.values().next().value as Task | undefined;
        }
        throw new CongresError('Task title search exceeded the safe page limit; no task write was sent.', 'contract');
      };
      if (await exactTask()) throw new CongresError('A task with that exact title already exists; no task was created.', 'contract');

      const panel = optionForLabel(form.panelOptions, panelName, 'task panel');
      const status = form.statuses.find((item) => item.status === input.status);
      const priority = form.priorities.find((item) => item.priority === input.priority);
      if (!status || !priority) throw new CongresError('The selected task status or priority is unavailable in the current form; no task was created.', 'contract');
      const recurrenceOption = recurrence === undefined ? undefined : optionForLabel(form.recurrenceOptions, recurrence, 'recurrence');
      form.fields.set('Task[name]', taskName);
      if (description !== undefined) form.fields.set('Task[description]', description);
      form.fields.set('Task[panel_id]', panel.id);
      form.fields.set('Task[status]', status.id);
      form.fields.set('Task[priority]', priority.id);
      if (deadline !== undefined) form.fields.set('Task[deadline]', deadline);
      if (recurrenceOption) form.fields.set('Task[recurrence]', recurrenceOption.id);
      if (recurrenceDate !== undefined) form.fields.set('Task[recurrenceDate]', recurrenceDate);
      if (recipientPanels !== undefined) {
        form.fields.delete('Task[to_panel_id][]');
        for (const recipient of recipientPanels) {
          form.fields.append('Task[to_panel_id][]', optionForLabel(form.recipientPanelOptions, recipient, 'recipient panel').id);
        }
      }

      try {
        await request(formUrl, { method: 'POST', body: form.fields, headers: { referer: formUrl.href } });
      } catch {
        if (signal?.aborted) throw signal.reason;
        // Read-back resolves an uncertain result; never repeat a task creation request.
      }
      const createdTask = await exactTask();
      if (!createdTask) throw new CongresError('Task creation could not be confirmed by exact-title search. Inspect Congres before retrying.', 'unavailable');
      const detailUrl = new URL('/task/task/update?id=' + encodeURIComponent(createdTask.id), ORIGIN);
      const detailResult = await request(detailUrl, { headers: { referer: ORIGIN + '/task/task/view?id=' + encodeURIComponent(createdTask.id) } });
      assertAuthenticatedPage(detailResult, '/task/task/update', 'task creation read-back');
      const details = parseTaskUpdateForm(detailResult.html, createdTask).details;
      const verifiedFields: TaskCreateResult['verifiedFields'] = ['title', 'status', 'priority'];
      if (details.status !== input.status || details.priority !== input.priority
        || description !== undefined && normalizedLabel(details.description ?? '') !== normalizedLabel(description)
        || deadline !== undefined && normalizedLabel(details.deadline ?? '') !== normalizedLabel(deadline)) {
        throw new CongresError('The created task was found, but one or more requested fields differ from the independent read-back. Inspect the task before retrying.', 'unavailable');
      }
      if (description !== undefined) verifiedFields.push('description');
      if (deadline !== undefined) verifiedFields.push('deadline');
      const unverifiedFields: TaskCreateResult['unverifiedFields'] = ['panel'];
      if (recipientPanels !== undefined) unverifiedFields.push('recipientPanels');
      if (recurrence !== undefined) unverifiedFields.push('recurrence');
      if (recurrenceDate !== undefined) unverifiedFields.push('recurrenceDate');
      return { taskName: details.title, created: true, status: details.status!, priority: details.priority!, verifiedFields, unverifiedFields };
    });
  }

  async createPersonalTask(input: TaskPersonalCreateInput, signal?: AbortSignal): Promise<TaskPersonalCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before creating a personal task.', 'contract');
    const taskName = input.taskName?.trim();
    if (!taskName || taskName.length < 2 || taskName.length > 120 || /[<>\u0000-\u001f\u007f]/.test(taskName)) {
      throw new CongresError('Provide a new personal task title (2–120 plain-text characters).', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const exactTask = async () => {
        const matches = new Map<string, Task>();
        for (let page = 1; page <= 10; page++) {
          const params = new URLSearchParams({ 'Task[name]': taskName, page: String(page), 'per-page': '10' });
          const listing = await request(new URL('/task/task/index?' + params.toString(), ORIGIN), { headers: { referer: ORIGIN + '/task/task/index' } });
          assertAuthenticatedPage(listing, '/task/task/index', 'personal task search');
          const result = taskPage(listing.html, page, 10);
          for (const task of result.items) if (normalizedLabel(task.title) === normalizedLabel(taskName)) matches.set(task.id, task);
          if (matches.size > 1) throw new CongresError('More than one task has that exact title; no personal task was created.', 'contract');
          if (!result.hasMore) return matches.values().next().value as Task | undefined;
        }
        throw new CongresError('Personal task title search exceeded the safe page limit; no write was sent.', 'contract');
      };
      if (await exactTask()) throw new CongresError('A task with that exact title already exists; no personal task was created.', 'contract');
      const formUrl = new URL('/task/task/create-personal-task', ORIGIN);
      const formResult = await request(formUrl, { headers: { referer: ORIGIN + '/task/task/mine' } });
      assertAuthenticatedPage(formResult, '/task/task/create-personal-task', 'personal task creation form');
      const fields = parseTaskPersonalCreateForm(formResult.html);
      fields.set('Task[name]', taskName);
      try {
        await request(formUrl, { method: 'POST', body: fields, headers: { referer: formUrl.href } });
      } catch {
        if (signal?.aborted) throw signal.reason;
        // Exact-title read-back resolves uncertainty; do not retry a personal task creation.
      }
      const created = await exactTask();
      if (!created) throw new CongresError('Personal task creation could not be confirmed by exact-title search. Inspect Congres before retrying.', 'unavailable');
      return { taskName: created.title, created: true, verified: true };
    });
  }

  async updateTask(input: TaskUpdateInput, signal?: AbortSignal): Promise<TaskUpdateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before updating a task.', 'contract');
    const taskName = input.taskName?.trim();
    if (!taskName || taskName.length < 2 || taskName.length > 120 || /[\u0000-\u001f\u007f]/.test(taskName)) {
      throw new CongresError('Provide the exact visible task title (2–120 plain-text characters).', 'contract');
    }
    if (![input.status, input.priority, input.description, input.deadline].some((value) => value !== undefined)) {
      throw new CongresError('Provide at least one task field to update.', 'contract');
    }
    if (input.status !== undefined && !TASK_STATUSES.includes(input.status)
      || input.priority !== undefined && !PROJECT_PRIORITIES.includes(input.priority)) {
      throw new CongresError('Task status or priority is outside the observed choices.', 'contract');
    }
    const description = input.description?.trim();
    if (input.description !== undefined && (description!.length > 12_000 || /[<>\u0000-\u0008\u000b-\u001f\u007f]/.test(description!))) {
      throw new CongresError('Task description must be bounded plain text without markup.', 'contract');
    }
    const deadline = input.deadline?.trim();
    if (input.deadline !== undefined && (deadline!.length > 80 || /[\u0000-\u001f\u007f]/.test(deadline!))) {
      throw new CongresError('Task deadline must be bounded text in the format shown by Congres.', 'contract');
    }

    return this.withAuthenticatedSession(signal, async (request) => {
      const exactTask = async () => {
        const matches = new Map<string, Task>();
        for (let page = 1; page <= 10; page++) {
          const params = new URLSearchParams({ 'Task[name]': taskName, page: String(page), 'per-page': '10' });
          const listing = await request(new URL('/task/task/index?' + params.toString(), ORIGIN), { headers: { referer: ORIGIN + '/task/task/index' } });
          assertAuthenticatedPage(listing, '/task/task/index', 'task search');
          const result = taskPage(listing.html, page, 10);
          for (const task of result.items) if (normalizedLabel(task.title) === normalizedLabel(taskName)) matches.set(task.id, task);
          if (matches.size > 1) throw new CongresError('More than one task has that exact title; no update was sent.', 'contract');
          if (!result.hasMore) return matches.values().next().value as Task | undefined;
        }
        throw new CongresError('Task title search exceeded the safe page limit; no update was sent.', 'contract');
      };
      const task = await exactTask();
      if (!task) throw new CongresError('No visible task has that exact title; no update was sent.', 'contract');
      const detailUrl = new URL('/task/task/view?id=' + encodeURIComponent(task.id), ORIGIN);
      const updateUrl = new URL('/task/task/update?id=' + encodeURIComponent(task.id), ORIGIN);
      const currentResult = await request(updateUrl, { headers: { referer: detailUrl.href } });
      assertAuthenticatedPage(currentResult, '/task/task/update', 'task update form');
      const form = parseTaskUpdateForm(currentResult.html, task);
      const updatedFields: TaskUpdateResult['updatedFields'] = [];
      const sameText = (left: string, right: string) => left.replace(/\s+/g, ' ').trim() === right.replace(/\s+/g, ' ').trim();
      if (input.status !== undefined && form.details.status !== input.status) {
        const option = form.statuses.find((item) => item.status === input.status);
        if (!option || !/^\d{1,12}$/.test(option.id) || form.statuses.filter((item) => item.id === option.id).length !== 1) {
          throw new CongresError('The selected task status does not have one safe current form value; no update was sent.', 'contract');
        }
        form.fields.set('Task[status]', option.id);
        updatedFields.push('status');
      }
      if (input.priority !== undefined && form.details.priority !== input.priority) {
        const option = form.priorities.find((item) => item.priority === input.priority);
        if (!option || !/^\d{1,12}$/.test(option.id) || form.priorities.filter((item) => item.id === option.id).length !== 1) {
          throw new CongresError('The selected task priority does not have one safe current form value; no update was sent.', 'contract');
        }
        form.fields.set('Task[priority]', option.id);
        updatedFields.push('priority');
      }
      if (description !== undefined && !sameText(form.details.description ?? '', description)) {
        form.fields.set('Task[description]', description);
        updatedFields.push('description');
      }
      if (deadline !== undefined && (form.details.deadline ?? '') !== deadline) {
        form.fields.set('Task[deadline]', deadline);
        updatedFields.push('deadline');
      }
      if (updatedFields.length) {
        try {
          await request(updateUrl, { method: 'POST', body: form.fields, headers: { referer: detailUrl.href } });
        } catch {
          if (signal?.aborted) throw signal.reason;
          // The exact task is read back below; the update is never retried automatically.
        }
      }
      const readback = await request(updateUrl, { headers: { referer: detailUrl.href } });
      assertAuthenticatedPage(readback, '/task/task/update', 'task update read-back');
      const details = parseTaskUpdateForm(readback.html, task).details;
      if (input.status !== undefined && details.status !== input.status
        || input.priority !== undefined && details.priority !== input.priority
        || description !== undefined && !sameText(details.description ?? '', description)
        || deadline !== undefined && (details.deadline ?? '') !== deadline) {
        throw new CongresError('Task update could not be confirmed by an independent read-back. Inspect Congres before retrying.', 'unavailable');
      }
      return { taskName: details.title, status: details.status, priority: details.priority, verified: true, updatedFields };
    });
  }

  async manageTaskAuxiliaryAction(input: TaskAuxiliaryActionInput, signal?: AbortSignal): Promise<TaskAuxiliaryActionResult> {
    if (input.confirm !== true) throw new CongresError('Explicit user approval is required before performing this task action.', 'contract');
    const taskId = input.taskId?.trim();
    const taskName = input.taskName?.trim();
    if (!/^\d{1,12}$/.test(taskId) || !taskName || taskName.length > 200 || /[\u0000-\u001f\u007f]/.test(taskName)) {
      throw new CongresError('Provide the exact task ID and title returned by congres_search_tasks.', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const task: Task = await (async () => {
        for (let page = 1; page <= 10; page++) {
          const params = new URLSearchParams({ 'Task[name]': taskName, page: String(page), 'per-page': '10' });
          const result = await request(new URL('/task/task/index?' + params.toString(), ORIGIN), { headers: { referer: ORIGIN + '/task/task/index' } });
          assertAuthenticatedPage(result, '/task/task/index', 'task action target');
          const listing = taskPage(result.html, page, 10);
          const matches = listing.items.filter((item) => item.id === taskId && normalizedLabel(item.title) === normalizedLabel(taskName));
          if (matches.length === 1) return matches[0];
          if (matches.length > 1) throw new CongresError('The task ID and title are ambiguous; no action was taken.', 'contract');
          if (!listing.hasMore) break;
        }
        throw new CongresError('The exact task ID and title are not present in the current search; no action was taken.', 'contract');
      })();
      const detailUrl = new URL('/task/task/view?id=' + encodeURIComponent(task.id), ORIGIN);
      const detail = await request(detailUrl, { headers: { referer: ORIGIN + '/task/task/index' } });
      assertAuthenticatedPage(detail, '/task/task/view', 'task action target');
      if (detail.url.searchParams.get('id') !== task.id) throw new CongresError('The task detail resolved to another ID; no action was taken.', 'contract');

      if (input.action === 'pick') {
        const root = parse(detail.html) as unknown as HtmlNode;
        const matches = walk(root).filter((node) => node.tagName === 'a' || node.tagName === 'button')
          .map((node) => ({ node, raw: attr(node, 'href') ?? attr(node, 'data-url') ?? '' }))
          .filter(({ raw }) => {
            try {
              const url = new URL(raw, ORIGIN);
              return url.origin === ORIGIN && url.protocol === 'https:' && url.pathname === '/task/task/pick'
                && url.searchParams.size === 1 && url.searchParams.get('id') === task.id;
            } catch { return false; }
          });
        if (matches.length !== 1) throw new CongresError('The exact task no longer has one observed pick action; no action was taken.', 'contract');
        const actionUrl = new URL(matches[0].raw, ORIGIN);
        const result = await request(actionUrl, { headers: { referer: detailUrl.href } });
        if (result.response.status !== 200 || result.url.origin !== ORIGIN || /name=["']LoginForm\[username\]/.test(result.html)) {
          throw new CongresError('The task pick action outcome is uncertain. Inspect the task before retrying; the request will not be repeated.', 'unavailable');
        }
        return { action: input.action, taskId: task.id, submitted: true, verified: false };
      }

      if (input.action === 'upload_attachment') {
        const fileName = input.fileName?.trim();
        const contentBase64 = input.contentBase64;
        if (!fileName || fileName.length > 200 || /[\\/\u0000-\u001f\u007f]/.test(fileName)
          || typeof contentBase64 !== 'string' || contentBase64.length < 4 || contentBase64.length > Math.ceil(MAX_PROJECT_FILE_TRANSFER_BYTES / 3) * 4
          || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(contentBase64)) {
          throw new CongresError('Provide one plain filename and canonical Base64 content of at most 2,500,000 bytes.', 'contract');
        }
        const bytes = Buffer.from(contentBase64, 'base64');
        if (!bytes.length || bytes.length > MAX_PROJECT_FILE_TRANSFER_BYTES || bytes.toString('base64') !== contentBase64) {
          throw new CongresError('The task attachment is empty, malformed, or larger than the 2,500,000-byte transfer limit.', 'contract');
        }
        const viewRoot = parse(detail.html) as unknown as HtmlNode;
        const forms = walk(viewRoot).filter((node) => node.tagName === 'form');
        const form = forms.find((node) => {
          try {
            const action = new URL(attr(node, 'action') ?? '', ORIGIN);
            return action.origin === ORIGIN && action.protocol === 'https:' && action.pathname === '/task/task/view'
              && action.searchParams.size === 1 && action.searchParams.get('id') === task.id;
          } catch { return false; }
        });
        const fileInputs = form ? walk(form).filter((node) => node.tagName === 'input' && (attr(node, 'type') ?? '').toLowerCase() === 'file' && attr(node, 'name') === 'Attachment[files][]') : [];
        const csrfInputs = form ? walk(form).filter((node) => node.tagName === 'input' && attr(node, 'type') === 'hidden' && attr(node, 'name') === '_csrf') : [];
        const csrf = csrfMetaToken(detail.html);
        const accept = fileInputs.length === 1 ? attr(fileInputs[0], 'accept') ?? '' : '';
        const extension = fileName.split('.').at(-1)?.toLowerCase();
        const acceptedExtensions = [...accept.matchAll(/\.([a-z0-9]{1,12})/gi)].map((match) => match[1].toLowerCase());
        if (forms.length < 1 || !form || (attr(form, 'method') ?? 'get').toLowerCase() !== 'post'
          || (attr(form, 'enctype') ?? '').toLowerCase() !== 'multipart/form-data'
          || fileInputs.length !== 1 || csrfInputs.length !== 1 || (attr(csrfInputs[0], 'value') ?? '') !== csrf
          || !extension || acceptedExtensions.length === 0 || !acceptedExtensions.includes(extension)) {
          throw new CongresError('The task attachment form or accepted file types changed; no attachment was sent.', 'contract');
        }
        const mimeType = input.mimeType?.trim() || 'application/octet-stream';
        if (mimeType.length > 127 || !/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(mimeType)) {
          throw new CongresError('Provide a valid MIME type for the task attachment.', 'contract');
        }
        const body = new FormData();
        body.set('_csrf', csrf);
        body.append('Attachment[files][]', new Blob([bytes], { type: mimeType }), fileName);
        const action = new URL(attr(form, 'action')!, ORIGIN);
        const result = await request(action, { method: 'POST', body, headers: { referer: detailUrl.href } });
        if (result.response.status < 200 || result.response.status >= 300 || result.url.origin !== ORIGIN) {
          throw new CongresError('The attachment upload outcome is uncertain. Inspect the task before retrying; the request will not be repeated.', 'unavailable');
        }
        return { action: input.action, taskId: task.id, submitted: true, verified: false, fileName, sizeBytes: bytes.byteLength };
      }

      if (input.action === 'send_email') {
        const to = input.to.map((value) => value.trim());
        const subject = input.subject.trim();
        const bodyText = input.body;
        if (!to.length || to.length > 20 || new Set(to.map(normalizedLabel)).size !== to.length
          || to.some((value) => !value || value.length > 254 || /[\u0000-\u001f\u007f]/.test(value))
          || !subject || subject.length > 200 || /[\u0000-\u001f\u007f]/.test(subject)
          || !bodyText || bodyText.length > 12000 || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(bodyText)) {
          throw new CongresError('Provide unique recipient values from the task email form and bounded plain-text subject/body.', 'contract');
        }
        const emailUrl = new URL('/task/task/email?id=' + encodeURIComponent(task.id), ORIGIN);
        const emailPage = await request(emailUrl, { headers: { referer: detailUrl.href } });
        assertAuthenticatedPage(emailPage, '/task/task/email', 'task email form');
        if (emailPage.url.searchParams.get('id') !== task.id) throw new CongresError('The email form resolved to another task; no message was sent.', 'contract');
        const parsed = parseObservedPostForm(emailPage.html, '/task/task/email', { id: task.id }, OBSERVED_REQUEST_FIELDS['tasks.email_action'].bodyFields ?? [], 'task email');
        const controls = walk(parsed.form);
        const toSelects = controls.filter((node) => node.tagName === 'select' && ['TaskMailForm[to]', 'TaskMailForm[to][]'].includes(attr(node, 'name') ?? ''));
        const subjectInputs = controls.filter((node) => node.tagName === 'input' && attr(node, 'name') === 'TaskMailForm[subject]');
        const bodyAreas = controls.filter((node) => node.tagName === 'textarea' && attr(node, 'name') === 'TaskMailForm[body]');
        const taskIdInputs = controls.filter((node) => node.tagName === 'input' && attr(node, 'name') === 'TaskMailForm[id]');
        if (toSelects.length !== 1 || subjectInputs.length !== 1 || bodyAreas.length !== 1 || taskIdInputs.length !== 1) {
          throw new CongresError('The task email form fields changed; no email was sent.', 'contract');
        }
        const select = toSelects[0];
        const name = attr(select, 'name')!;
        const options = walk(select).filter((node) => node.tagName === 'option' && attr(node, 'disabled') === undefined)
          .map((node) => ({ value: optionValue(node).trim(), label: bounded(text(node), 254) })).filter((option) => option.value && option.label);
        const resolved = to.map((recipient) => {
          const matches = options.filter((option) => normalizedLabel(option.value) === normalizedLabel(recipient)
            || normalizedLabel(option.label) === normalizedLabel(recipient));
          if (matches.length !== 1) throw new CongresError('Each task email recipient must match one unique current form option; no email was sent.', 'contract');
          return matches[0].value;
        });
        parsed.fields.delete('TaskMailForm[to]');
        parsed.fields.delete('TaskMailForm[to][]');
        for (const recipient of resolved) parsed.fields.append(name, recipient);
        parsed.fields.set('TaskMailForm[id]', task.id);
        parsed.fields.set('TaskMailForm[subject]', subject);
        parsed.fields.set('TaskMailForm[body]', bodyText);
        const sent = await request(parsed.action, { method: 'POST', body: parsed.fields, headers: { referer: emailUrl.href } });
        if (sent.response.status < 200 || sent.response.status >= 300 || sent.url.origin !== ORIGIN) {
          throw new CongresError('The task email outcome is uncertain. Check the task before retrying; the request will not be repeated.', 'unavailable');
        }
        return { action: input.action, taskId: task.id, submitted: true, verified: false };
      }
      throw new CongresError('This task auxiliary action is outside the observed contract.', 'contract');
    });
  }

  async searchTasks(input: { query?: string; status?: TaskStatus; page: number; limit: number }, signal?: AbortSignal): Promise<SearchPage<Task>> {
    const params = new URLSearchParams({ page: String(input.page), 'per-page': String(input.limit) });
    if (input.query) params.set('Task[name]', input.query);
    if (input.status) params.append('Task[status][]', String(TASK_STATUSES.indexOf(input.status)));
    const html = await this.getList('/task/task/index?' + params.toString(), signal);
    return taskPage(html, input.page, input.limit, input.status);
  }

  async getTaskDetails(input: { taskName: string }, signal?: AbortSignal): Promise<TaskDetails> {
    const taskName = input.taskName.trim();
    if (taskName.length < 2 || taskName.length > 120 || /[\u0000-\u001f\u007f]/.test(taskName)) {
      throw new CongresError('Task title must be bounded plain text between 2 and 120 characters.', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const matches = new Map<string, Task>();
      let hasMore = false;
      for (let page = 1; page <= 10; page++) {
        const params = new URLSearchParams({ 'Task[name]': taskName, page: String(page), 'per-page': '10' });
        const result = await request(new URL('/task/task/index?' + params.toString(), ORIGIN), { headers: { referer: ORIGIN + '/task/task/index' } });
        assertAuthenticatedPage(result, '/task/task/index', 'task search');
        const listing = taskPage(result.html, page, 10);
        for (const item of listing.items) {
          if (normalizedLabel(item.title) === normalizedLabel(taskName)) matches.set(item.id, item);
        }
      if (matches.size > 1) throw new CongresError('More than one task has that exact title; no details were returned.', 'contract');
        hasMore = listing.hasMore;
        if (!hasMore) break;
      }
      if (hasMore) throw new CongresError('Task title search exceeded the safe page limit; no details were returned.', 'contract');
      const task = matches.values().next().value as Task | undefined;
      if (!task) throw new CongresError('No visible task has that exact title.', 'contract');
      const detailUrl = new URL('/task/task/view?id=' + encodeURIComponent(task.id), ORIGIN);
      const detail = await request(detailUrl, { headers: { referer: ORIGIN + '/task/task/index' } });
      assertAuthenticatedPage(detail, '/task/task/view', 'task detail');
      const updateUrl = new URL('/task/task/update?id=' + encodeURIComponent(task.id), ORIGIN);
      const update = await request(updateUrl, { headers: { referer: detailUrl.href } });
      assertAuthenticatedPage(update, '/task/task/update', 'task detail fields');
      return parseTaskUpdateForm(update.html, task).details;
    });
  }

  async searchProjects(input: { query?: string; status?: ProjectStatus; tagId?: string; sector?: string; manager?: string; page: number }, signal?: AbortSignal): Promise<ProjectSearchPage> {
    const manager = input.manager?.trim();
    if (input.manager !== undefined && (!manager || manager.length > 160 || /[\u0000-\u001f\u007f]/.test(manager))) {
      throw new CongresError('Provide the exact visible project manager label.', 'contract');
    }
    const makeParams = (scopeId?: string, managerId?: string) => {
      const params = new URLSearchParams({ page: String(input.page), 'per-page': '10' });
      if (input.query) params.set('ProjectSearch[search]', input.query);
      if (input.status) params.append('ProjectSearch[status][]', String(PROJECT_STATUSES.indexOf(input.status)));
      if (input.tagId) params.append('ProjectSearch[searchTags][]', input.tagId);
      if (scopeId) params.append('ProjectSearch[scope_id][]', scopeId);
      if (managerId) params.append('ProjectSearch[user_id][]', managerId);
      return params;
    };
    if (!input.sector && !manager) {
      const html = await this.getList('/project/project/index?' + makeParams().toString(), signal);
      return projectPage(html, input.page, input.status);
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const filterUrl = new URL('/project/project/index', ORIGIN);
      const filterPage = await request(filterUrl, { headers: { referer: filterUrl.href } });
      assertAuthenticatedPage(filterPage, '/project/project/index', 'project filters');
      const scopeId = input.sector ? projectSectorIdFromSearchForm(filterPage.html, input.sector) : undefined;
      const managerId = manager ? projectManagerIdFromSearchForm(filterPage.html, manager) : undefined;
      const searchUrl = new URL('/project/project/index?' + makeParams(scopeId, managerId).toString(), ORIGIN);
      const result = await request(searchUrl, { headers: { referer: filterUrl.href } });
      assertAuthenticatedPage(result, '/project/project/index', 'project search');
      return projectPage(result.html, input.page, input.status);
    });
  }

  async getWorkView(input: { view: WorkViewName; limit: number }, signal?: AbortSignal): Promise<WorkViewResult> {
    const route = WORK_VIEW_ROUTES[input.view];
    if (!route || !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 10) {
      throw new CongresError('Choose one observed work view and a result limit from 1 to 10.', 'contract');
    }
    const html = await this.getList(route.path, signal);
    if (route.kind === 'tasks') {
      const result = taskPage(html, 1, input.limit, undefined, route.path);
      return {
        view: input.view,
        kind: route.kind,
        page: result.page,
        count: result.count,
        hasMore: result.hasMore,
        items: result.items.map((item) => ({ title: item.title, status: item.status, priority: null })),
      };
    }
    const result = projectPage(html, 1, undefined, input.limit, route.path);
    return {
      view: input.view,
      kind: route.kind,
      page: result.page,
      count: result.count,
      hasMore: result.hasMore,
      items: result.items.map((item) => ({ title: item.name, status: item.status, priority: item.priority, sector: item.sector })),
    };
  }

  async getProjectDetails(input: { id: string }, signal?: AbortSignal): Promise<ProjectDetails> {
    const id = requireProjectId(input.id);
    return this.withAuthenticatedSession(signal, async (request) => {
      const detail = await readProjectDetailsById(request, id, ORIGIN + '/project/project/index');
      const formUrl = new URL('/project/project/update?id=' + encodeURIComponent(id), ORIGIN);
      const result = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(id) } });
      assertAuthenticatedPage(result, '/project/project/update', 'project manager details');
      const form = parseProjectUpdateForm(result.html, id, detail.name);
      return { ...detail, managerName: form.manager.label };
    });
  }

  async getProjectFiles(input: { projectId: string }, signal?: AbortSignal): Promise<ProjectFiles> {
    const projectId = requireProjectId(input.projectId);
    return this.withAuthenticatedSession(signal, async (request) => {
      const { detail, widget } = await readProjectFileState(request, projectId);
      return {
        projectId,
        projectName: detail.name,
        files: widget.files,
        acceptedExtensions: widget.acceptedExtensions,
        maxFileSizeKB: widget.maxFileSizeKB,
        maxFileSizeBytes: widget.maxFileSizeKB * 1024,
        maxFileCount: widget.maxFileCount,
        mcpTransferLimitBytes: MAX_PROJECT_FILE_TRANSFER_BYTES,
      };
    });
  }

  async downloadProjectFile(input: { projectId: string; fileId: string }, signal?: AbortSignal): Promise<ProjectFileDownload> {
    const projectId = requireProjectId(input.projectId);
    const fileId = input.fileId?.trim();
    if (!/^\d{1,12}$/.test(fileId)) throw new CongresError('File id must be returned by congres_get_project_files for the selected project.', 'contract');
    return this.withAuthenticatedSession(signal, async (request) => {
      const { widget } = await readProjectFileState(request, projectId);
      const file = widget.files.find((item) => item.id === fileId);
      const downloadUrl = widget.downloadUrls.get(fileId);
      if (!file || !downloadUrl) throw new CongresError('That file is not attached to this project; no download was made.', 'contract');
      const result = await request(downloadUrl, {
        headers: { referer: ORIGIN + '/project/project/update?id=' + encodeURIComponent(projectId) },
      }, 'binary', MAX_PROJECT_FILE_TRANSFER_BYTES);
      if (result.response.status !== 200 || result.url.pathname !== '/attachment/view'
        || result.url.searchParams.get('id') !== fileId || result.url.searchParams.get('sh') !== downloadUrl.searchParams.get('sh')
        || !result.bytes || result.bytes.byteLength > MAX_PROJECT_FILE_TRANSFER_BYTES) {
        throw new CongresError('The project file download did not match the validated attachment; inspect the project before retrying.', 'unavailable');
      }
      const receivedType = (result.response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      const mimeType = ['image/svg+xml', 'application/xhtml+xml'].includes(receivedType) ? 'application/octet-stream' : receivedType;
      const fileName = attachmentFileName(result.response.headers.get('content-disposition'), file.displayName || `project-${projectId}-file-${fileId}`);
      return { projectId, fileId, fileName, mimeType, sizeBytes: result.bytes.byteLength, bytes: result.bytes };
    });
  }

  async uploadProjectFile(input: ProjectFileUploadInput, signal?: AbortSignal): Promise<ProjectFileUploadResult> {
    const projectId = requireProjectId(input.projectId);
    const file = decodeProjectFileInput(input);
    const sourceUrl = file.sourceUrl === undefined ? undefined : validatedProjectFileSourceUrl(file.sourceUrl);
    const fileOperationSignal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(FILE_OPERATION_TIMEOUT_MS)]);
    return this.withAuthenticatedSession(fileOperationSignal, async (request) => {
      const before = await readProjectFileState(request, projectId);
      if (!before.widget.acceptedExtensions.includes(file.fileName.split('.').at(-1)!.toLowerCase())) {
        throw new CongresError('That extension is not accepted by the current project file form; no upload was sent.', 'contract');
      }
      if (before.widget.files.length >= before.widget.maxFileCount) {
        throw new CongresError('The project has reached the current attachment count limit; no upload was sent.', 'contract');
      }
      if (before.widget.files.some((entry) => attachmentNameMatches(entry, file.fileName))) {
        throw new CongresError('A file with that name is already attached to this project; no upload was sent.', 'contract');
      }
      const maxFileSizeBytes = before.widget.maxFileSizeKB * 1024;
      const tempDirectory = await mkdtemp(join(tmpdir(), 'congres-mcp-upload-'));
      const tempFilePath = join(tempDirectory, 'project-file');
      try {
        let fileInfo: { sizeBytes: number; sha256: string; mimeType: string };
        if (file.contentBase64 !== undefined) {
          const bytes = Buffer.from(file.contentBase64, 'base64');
          if (bytes.byteLength > maxFileSizeBytes) {
            throw new CongresError('The inline file exceeds the current per-file limit in Congres; no upload was sent.', 'contract');
          }
          const tempFile = await open(tempFilePath, 'wx');
          try { await tempFile.writeFile(bytes); }
          finally { await tempFile.close(); }
          fileInfo = { sizeBytes: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'), mimeType: file.mimeType ?? 'application/octet-stream' };
        } else {
          fileInfo = await downloadProjectFileSource(sourceUrl!, tempFilePath, maxFileSizeBytes, fileOperationSignal, this.projectFileSourceTransport);
        }

        const formData = new FormData();
        formData.append('Attachment[target_id]', projectId);
        formData.append('Attachment[module]', 'project');
        formData.append('Attachment[tmp]', 'false');
        const blob = await openAsBlob(tempFilePath, { type: file.mimeType ?? fileInfo.mimeType });
        formData.append(before.widget.uploadFieldName, blob, file.fileName);
        const referer = ORIGIN + '/project/project/update?id=' + encodeURIComponent(projectId);
        try {
          const upload = await request(before.widget.uploadUrl, { method: 'POST', body: formData, headers: { 'x-csrf-token': before.csrfToken, referer } }, 'json', MAX_RESPONSE_BYTES, FILE_REQUEST_TIMEOUT_MS, 0);
          if (upload.response.status !== 200 || upload.url.pathname !== '/attachment/upload') {
            throw new CongresError('Congres did not acknowledge the project file upload; read the project before retrying.', 'unavailable');
          }
        } catch (error) {
          if (fileOperationSignal.aborted) throw fileOperationSignal.reason;
          // The upload may complete before an unexpected response. Read back once; never resend automatically.
        }

        let after: { detail: ProjectDetails; widget: ProjectFileWidget };
        try { after = await readProjectFileState(request, projectId); }
        catch { throw new CongresError('The file upload result is uncertain; inspect the project files before retrying.', 'unavailable'); }
        const previousIds = new Set(before.widget.files.map((entry) => entry.id));
        const added = after.widget.files.filter((entry) => !previousIds.has(entry.id));
        if (added.length !== 1) throw new CongresError('Congres did not confirm exactly one new file with that name. Inspect the project before retrying.', 'unavailable');
        const fileId = added[0].id;
        const downloadUrl = after.widget.downloadUrls.get(fileId);
        if (!downloadUrl) throw new CongresError('The uploaded file has no validated read-back URL. Inspect the project before retrying.', 'unavailable');
        const readBack = await request(downloadUrl, { headers: { referer } }, 'binary', maxFileSizeBytes, FILE_REQUEST_TIMEOUT_MS);
        const readBackHash = readBack.bytes ? createHash('sha256').update(readBack.bytes).digest('hex') : null;
        if (readBack.response.status !== 200 || readBack.url.pathname !== '/attachment/view'
          || readBack.url.searchParams.get('id') !== fileId || readBack.url.searchParams.get('sh') !== downloadUrl.searchParams.get('sh')
          || !readBack.bytes || readBack.bytes.byteLength !== fileInfo.sizeBytes || readBackHash !== fileInfo.sha256) {
          throw new CongresError('The uploaded file did not match its size and SHA-256 read-back. Inspect the project before retrying.', 'unavailable');
        }
        return {
          projectId,
          projectName: after.detail.name,
          fileId,
          fileName: file.fileName,
          displayName: added[0].displayName,
          sizeBytes: fileInfo.sizeBytes,
          uploaded: true,
          verified: true,
        };
      } finally {
        await rm(tempDirectory, { recursive: true, force: true });
      }
    }, FILE_OPERATION_TIMEOUT_MS);
  }

  async deleteProjectFile(input: ProjectFileDeleteInput, signal?: AbortSignal): Promise<ProjectFileDeleteResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before deleting a project file.', 'contract');
    const projectId = requireProjectId(input.projectId);
    const fileId = input.fileId?.trim();
    if (!/^\d{1,12}$/.test(fileId)) throw new CongresError('File id must be returned by congres_get_project_files for the selected project.', 'contract');
    return this.withAuthenticatedSession(signal, async (request) => {
      const before = await readProjectFileState(request, projectId);
      const file = before.widget.files.find((entry) => entry.id === fileId);
      const deleteUrl = before.widget.deleteUrls.get(fileId);
      if (!file || !deleteUrl) throw new CongresError('That file is not attached to this project or its observed delete control is unavailable; no deletion was sent.', 'contract');
      const referer = ORIGIN + '/project/project/update?id=' + encodeURIComponent(projectId);
      try {
        await request(deleteUrl, {
          method: 'POST',
          body: new URLSearchParams({ key: fileId }),
          headers: { 'x-csrf-token': before.csrfToken, referer },
        });
      } catch (error) {
        if (signal?.aborted) throw signal.reason;
        // A delete may complete before its response fails; verify once and never retry automatically.
      }
      let after: { detail: ProjectDetails; widget: ProjectFileWidget };
      try { after = await readProjectFileState(request, projectId); }
      catch { throw new CongresError('The file deletion result is uncertain; inspect the project files before retrying.', 'unavailable'); }
      if (after.widget.files.some((entry) => entry.id === fileId)) {
        throw new CongresError('Congres did not confirm that the file was removed. Inspect the project before retrying.', 'unavailable');
      }
      return { projectId, projectName: after.detail.name, fileId, deleted: true, verified: true };
    });
  }

  async addProjectOccurrence(input: ProjectOccurrenceInput, signal?: AbortSignal): Promise<ProjectOccurrenceResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before adding a project occurrence.', 'contract');
    const projectId = requireProjectId(input.projectId);
    const body = input.body?.trim();
    if (!body || body.length > 4000 || /[<>\u0000-\u0008\u000b-\u001f\u007f]/.test(body)) {
      throw new CongresError('Provide one non-empty plain-text occurrence of at most 4,000 characters.', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const detailUrl = new URL('/project/project/view?id=' + encodeURIComponent(projectId), ORIGIN);
      const detailResult = await request(detailUrl, { headers: { referer: ORIGIN + '/project/project/index' } });
      assertAuthenticatedPage(detailResult, '/project/project/view', 'project occurrence');
      const detail = projectDetails(detailResult.html, projectId);
      const beforeHasBody = visiblePageContains(detailResult.html, body);
      const formUrl = new URL('/note/add', ORIGIN);
      formUrl.search = new URLSearchParams({ module: 'project', target: projectId, type: 'ocurrence' }).toString();
      const formResult = await request(formUrl, { headers: { referer: detailUrl.href } });
      assertAuthenticatedPage(formResult, '/note/add', 'project occurrence form');
      const form = parseProjectOccurrenceForm(formResult.html, projectId);
      if (beforeHasBody) {
        throw new CongresError('That exact occurrence text is already visible on the project; use distinct text to avoid duplicate or ambiguous verification.', 'contract');
      }
      const fields = new URLSearchParams({ _csrf: form.csrfToken, 'ProjectNote[body]': body });
      let responseReceived = false;
      try {
        const response = await request(form.action, {
          method: 'POST',
          body: fields,
          headers: { 'x-csrf-token': form.csrfToken, referer: detailUrl.href },
        });
        responseReceived = response.response.status >= 200 && response.response.status < 400
          && ['/note/add', '/project/project/view'].includes(response.url.pathname);
      } catch (error) {
        if (signal?.aborted) throw signal.reason;
        // The POST is never repeated; a read-back below resolves only a visible exact occurrence.
      }
      let readBack: { response: Response; url: URL; html: string };
      try {
        readBack = await request(detailUrl, { headers: { referer: form.action.href } });
        assertAuthenticatedPage(readBack, '/project/project/view', 'project occurrence read-back');
      } catch {
        throw new CongresError('The occurrence submission result is uncertain; inspect the project before retrying.', 'unavailable');
      }
      const verified = visiblePageContains(readBack.html, body);
      if (!responseReceived && !verified) {
        throw new CongresError('The occurrence submission result is uncertain; inspect the project before retrying.', 'unavailable');
      }
      return { projectId, projectName: detail.name, sent: true, verified };
    });
  }

  async manageProjectAuxiliaryAction(input: ProjectAuxiliaryActionInput, signal?: AbortSignal): Promise<ProjectAuxiliaryActionResult> {
    if (input.confirm !== true) throw new CongresError('Explicit user approval is required before performing this project action.', 'contract');
    const projectId = requireProjectId(input.projectId);
    return this.withAuthenticatedSession(signal, async (request) => {
      const detail = await readProjectDetailsById(request, projectId, ORIGIN + '/project/project/index');
      const changedFields: string[] = [];
      if (input.action === 'toggle_favorite') {
        const listUrl = new URL(projectIndexPath(detail.name, 1), ORIGIN);
        const listing = await request(listUrl, { headers: { referer: ORIGIN + '/project/project/index' } });
        assertAuthenticatedPage(listing, '/project/project/index', 'project favorite action');
        const root = parse(listing.html) as unknown as HtmlNode;
        const links = itemLinks(root, '/project/project/view').filter((link) => {
          const id = rowQueryId(itemRow(link), '/project/project/view') ?? rowQueryId(link, '/project/project/view');
          return id === projectId && normalizedLabel(projectName(link, id)) === normalizedLabel(detail.name);
        });
        if (links.length !== 1) throw new CongresError('The exact project row is not unique; favorite was not changed.', 'contract');
        const row = itemRow(links[0]);
        const actions = walk(row).filter((node) => ['a', 'button'].includes(node.tagName ?? '') && attr(node, 'data-action') === 'post')
          .map((node) => attr(node, 'data-url') ?? '')
          .filter((raw) => {
            try {
              const url = new URL(raw, ORIGIN);
              return url.origin === ORIGIN && url.protocol === 'https:' && url.pathname === '/favorite/alternate'
                && url.searchParams.get('module') === 'project' && url.searchParams.get('target') === projectId && url.searchParams.size === 2;
            } catch { return false; }
          });
        if (actions.length !== 1) throw new CongresError('The project favorite action changed; no request was sent.', 'contract');
        const token = csrfMetaToken(listing.html);
        let result;
        try {
          result = await request(new URL(actions[0], ORIGIN), { method: 'POST', headers: { 'X-CSRF-Token': token, referer: listUrl.href } }, 'json');
        } catch {
          throw new CongresError('The favorite toggle outcome is uncertain. Inspect the project before retrying; the request will not be repeated.', 'unavailable');
        }
        if (result.response.status !== 200 || result.url.pathname !== '/favorite/alternate') {
          throw new CongresError('The favorite toggle did not return its observed response. Inspect the project before retrying.', 'unavailable');
        }
        return { action: input.action, projectId, submitted: true, verified: false, changedFields: ['favorite'] };
      }

      const path = input.action === 'share' ? '/project/project/share' : '/project/project/materialize';
      const formUrl = new URL(path + '?id=' + encodeURIComponent(projectId), ORIGIN);
      const formPage = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(projectId) } });
      assertAuthenticatedPage(formPage, path, `project ${input.action} form`);
      if (formPage.url.searchParams.get('id') !== projectId) throw new CongresError('The project action form resolved to another ID; no request was sent.', 'contract');
      const operation = input.action === 'share' ? 'projects.share' : 'projects.materialize';
      const fieldsAllowed = OBSERVED_REQUEST_FIELDS[operation]?.bodyFields ?? [];
      const parsed = parseObservedPostForm(formPage.html, path, { id: projectId }, fieldsAllowed, `project ${input.action}`);
      const provided: Array<[string, boolean | undefined]> = input.action === 'share'
        ? [
          ['ShareForm[canSeeTaskInfo]', input.canSeeTaskInfo], ['ShareForm[withAttachments]', input.withAttachments],
          ['ShareForm[withExpiredTasks]', input.withExpiredTasks], ['ShareForm[withFinancialInfo]', input.withFinancialInfo],
          ['ShareForm[withLogo]', input.withLogo], ['ShareForm[withManagerContact]', input.withManagerContact],
          ['ShareForm[withManager]', input.withManager], ['ShareForm[withNotes]', input.withNotes],
        ]
        : [
          ['MaterializeForm[withAttachments]', input.withAttachments], ['MaterializeForm[withFinancialInfo]', input.withFinancialInfo],
          ['MaterializeForm[withIndex]', input.withIndex], ['MaterializeForm[withLogo]', input.withLogo],
          ['MaterializeForm[withManager]', input.withManager], ['MaterializeForm[withNotes]', input.withNotes],
          ['MaterializeForm[withTaskAttachments]', input.withTaskAttachments],
        ];
      for (const [field, value] of provided) {
        if (value === undefined) continue;
        setObservedCheckbox(parsed.form, parsed.fields, field, value);
        changedFields.push(field.replace(/^(?:ShareForm|MaterializeForm)\[/, '').replace(/\]$/, ''));
      }
      if (input.action === 'materialize') {
        for (const [field, value] of [['MaterializeForm[start]', input.start], ['MaterializeForm[end]', input.end]] as const) {
          if (value === undefined) continue;
          const date = new Date(`${value}T00:00:00.000Z`);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
            throw new CongresError('Use a real ISO date (YYYY-MM-DD) for materialization; no request was sent.', 'contract');
          }
          const controls = walk(parsed.form).filter((node) => node.tagName === 'input' && attr(node, 'name') === field);
          if (controls.length !== 1) throw new CongresError('A materialization date field changed; no request was sent.', 'contract');
          parsed.fields.set(field, value);
          changedFields.push(field.endsWith('[start]') ? 'start' : 'end');
        }
        if (input.taskAttributes) {
          const fields: Record<string, string> = {
            assignmentAdd: 'MaterializeForm[taskAttributes][assignment_add]', assignmentDelete: 'MaterializeForm[taskAttributes][assignment_del]',
            attachmentAdd: 'MaterializeForm[taskAttributes][attachment_add]', attachmentDelete: 'MaterializeForm[taskAttributes][attachment_del]',
            comment: 'MaterializeForm[taskAttributes][comment]', deadline: 'MaterializeForm[taskAttributes][deadline]',
            name: 'MaterializeForm[taskAttributes][name]', priority: 'MaterializeForm[taskAttributes][priority]',
            status: 'MaterializeForm[taskAttributes][status]', toPanelId: 'MaterializeForm[taskAttributes][to_panel_id]',
          };
          for (const [key, field] of Object.entries(fields)) {
            const value = input.taskAttributes[key as keyof typeof input.taskAttributes];
            if (value === undefined) continue;
            if (key === 'toPanelId') {
              const selects = walk(parsed.form).filter((node) => node.tagName === 'select' && attr(node, 'name') === field);
              if (selects.length !== 1 || typeof value !== 'string') throw new CongresError('The materialization destination panel changed; no request was sent.', 'contract');
              parsed.fields.set(field, optionForLabel(projectSelectOptions(selects[0]), value, 'materialization destination panel').id);
            } else {
              if (typeof value !== 'boolean') throw new CongresError('Materialization task attributes must be boolean.', 'contract');
              setObservedCheckbox(parsed.form, parsed.fields, field, value);
            }
            changedFields.push(`taskAttributes.${key}`);
          }
        }
      }
      const response = await request(parsed.action, { method: 'POST', body: parsed.fields, headers: { referer: formUrl.href } });
      if (response.response.status < 200 || response.response.status >= 300 || response.url.origin !== ORIGIN) {
        throw new CongresError(`The project ${input.action} outcome is uncertain. Inspect the project before retrying; the request will not be repeated.`, 'unavailable');
      }
      await readProjectDetailsById(request, projectId, formUrl.href);
      return { action: input.action, projectId, submitted: true, verified: false, changedFields };
    });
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

  async getTagCatalog(input: { module: TagCatalogModule }, signal?: AbortSignal): Promise<TagCatalog> {
    const path = input.module === 'project' ? '/tag/project-index' : '/tag/project-task-index';
    const html = await this.getList(path, signal);
    return parseTagCatalog(html, input.module).catalog;
  }

  async manageProjectTagCatalog(input: ProjectTagCatalogMutationInput, signal?: AbortSignal): Promise<ProjectTagCatalogMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before changing the global project tag catalog.', 'contract');
    const requireText = (value: string, field: string) => {
      const result = value?.trim();
      if (!result || result.length > 160 || /[\u0000-\u001f\u007f]/.test(result)) {
        throw new CongresError(`Provide a bounded plain-text ${field}.`, 'contract');
      }
      return result;
    };
    const groupName = requireText(input.groupName, 'tag group name');
    const tagName = 'tagName' in input ? requireText(input.tagName, 'tag name') : undefined;
    const newName = 'newName' in input && input.newName !== undefined ? requireText(input.newName, 'new name') : undefined;

    return this.withAuthenticatedSession(signal, async (request) => {
      const catalogUrl = new URL('/tag/project-index', ORIGIN);
      const readCatalog = async () => {
        const result = await request(catalogUrl, { headers: { referer: ORIGIN + '/tag/project-index' } });
        assertAuthenticatedPage(result, '/tag/project-index', 'project tag catalog');
        return { ...parseTagCatalog(result.html, 'project'), html: result.html };
      };
      const initial = await readCatalog();
      const csrf = csrfMetaToken(initial.html ?? '');
      const post = async (path: string, body: Record<string, unknown> = {}) => {
        const url = new URL(path, ORIGIN);
        const result = await request(url, {
          method: 'POST',
          body: JSON.stringify(body),
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrf,
            referer: catalogUrl.href,
          },
        }, 'json');
        if (result.response.status !== 200 || result.url.origin !== ORIGIN || result.url.pathname !== url.pathname) {
          throw new CongresError('The tag operation did not return the observed response; inspect the catalog before retrying.', 'unavailable');
        }
        return parseTagMutationJson(result.html);
      };
      const locateGroup = (groups: ParsedTagCatalogGroup[], name: string) => {
        const matches = groups.filter((group) => normalizedLabel(group.name) === normalizedLabel(name));
        if (matches.length !== 1) throw new CongresError(matches.length ? 'More than one tag group has that exact name.' : 'No visible tag group has that exact name.', 'contract');
        return matches[0];
      };
      const locateTag = (group: ParsedTagCatalogGroup, name: string) => {
        const matches = group.tags.filter((tag) => normalizedLabel(tag.name) === normalizedLabel(name));
        if (matches.length !== 1) throw new CongresError(matches.length ? 'More than one tag has that exact name in this group.' : 'No visible tag has that exact name in this group.', 'contract');
        return matches[0];
      };
      const postAndVerify = async (path: string, body: Record<string, unknown>, predicate: (groups: ParsedTagCatalogGroup[]) => boolean, message: string) => {
        try { await post(path, body); }
        catch { /* Read-back determines whether the single request completed; never repeat a write. */ }
        let current: Awaited<ReturnType<typeof readCatalog>>;
        try { current = await readCatalog(); }
        catch { throw new CongresError('The tag operation outcome is uncertain. Inspect the catalog before retrying.', 'unavailable'); }
        if (!predicate(current.internalGroups)) throw new CongresError(`${message} Read-back did not confirm the requested state; inspect the catalog before retrying.`, 'unavailable');
        return current.internalGroups;
      };
      const deleteNewGroup = async (id: string) => {
        try {
          await postAndVerify('/tag/delete-group?id=' + encodeURIComponent(id), {}, (groups) => !groups.some((group) => group.id === id), 'The incomplete new tag group could not be removed.');
          return true;
        } catch { return false; }
      };

      if (input.action === 'create_group') {
        if (initial.internalGroups.some((group) => normalizedLabel(group.name) === normalizedLabel(groupName))) {
          throw new CongresError('A tag group with that name already exists; no change was made.', 'contract');
        }
        if (!initial.catalog.minRoleOptions.includes(input.minRole)) throw new CongresError('Choose a minimum permission level returned by the current tag catalog page.', 'contract');
        const beforeIds = new Set(initial.internalGroups.map((group) => group.id));
        let newGroupId: string | undefined;
        let createData: Record<string, unknown> | undefined;
        try {
          createData = await post('/tag/create-group?module=project&scope=%2A');
          const group = createData.group;
          if (group && typeof group === 'object' && !Array.isArray(group)) newGroupId = catalogId((group as Record<string, unknown>).id);
        } catch {
          const current = await readCatalog();
          const added = current.internalGroups.filter((group) => !beforeIds.has(group.id));
          if (added.length === 1 && !added[0].name && added[0].tags.length === 0 && await deleteNewGroup(added[0].id)) {
            throw new CongresError('Group creation did not complete; the temporary empty group was removed. No catalog entry remains.', 'unavailable');
          }
          throw new CongresError('The result of group creation is uncertain. Inspect the project tag catalog before retrying.', 'unavailable');
        }
        if (!newGroupId) {
          const current = await readCatalog();
          const added = current.internalGroups.filter((group) => !beforeIds.has(group.id));
          if (added.length === 1 && !added[0].name && added[0].tags.length === 0) newGroupId = added[0].id;
        }
        if (!newGroupId || beforeIds.has(newGroupId)) throw new CongresError('The new group response did not contain one unambiguous identifier; inspect the catalog before retrying.', 'unavailable');
        try {
          await postAndVerify('/tag/update-group?id=' + encodeURIComponent(newGroupId), {
            name: groupName,
            multiple: input.multiple ? 1 : 0,
            required: input.required ? 1 : 0,
            min_role: input.minRole,
            recursive: input.recursive ? 1 : 0,
          }, (groups) => {
            const created = groups.find((group) => group.id === newGroupId);
            return !!created && normalizedLabel(created.name) === normalizedLabel(groupName)
              && created.required === input.required && created.multiple === input.multiple
              && created.recursive === input.recursive && created.minRole === input.minRole;
          }, 'The new project tag group settings were not confirmed.');
        } catch {
          if (await deleteNewGroup(newGroupId)) throw new CongresError('Group setup did not complete; the newly created empty group was removed.', 'unavailable');
          throw new CongresError('Group setup was incomplete and automatic cleanup could not be confirmed. Inspect the catalog before retrying.', 'unavailable');
        }
        return { action: input.action, groupName, verified: true };
      }

      const group = locateGroup(initial.internalGroups, groupName);
      if (input.action === 'create_tag') {
        if (group.tags.some((tag) => normalizedLabel(tag.name) === normalizedLabel(tagName!))) throw new CongresError('That tag already exists in the selected group; no change was made.', 'contract');
        await postAndVerify('/tag/create?group_id=' + encodeURIComponent(group.id), { name: tagName! }, (groups) => {
          const current = groups.find((item) => item.id === group.id);
          return !!current && current.tags.filter((tag) => normalizedLabel(tag.name) === normalizedLabel(tagName!)).length === 1;
        }, 'The new tag was not confirmed.');
        return { action: input.action, groupName: group.name, tagName, verified: true };
      }
      if (input.action === 'update_tag') {
        const tag = locateTag(group, tagName!);
        if (normalizedLabel(tag.name) === normalizedLabel(newName!)) throw new CongresError('The tag name is unchanged; no update was sent.', 'contract');
        if (group.tags.some((item) => normalizedLabel(item.name) === normalizedLabel(newName!))) throw new CongresError('The new tag name already exists in this group; no update was sent.', 'contract');
        await postAndVerify('/tag/update?id=' + encodeURIComponent(tag.id), { name: newName! }, (groups) => {
          const current = groups.find((item) => item.id === group.id);
          return !!current && !current.tags.some((item) => normalizedLabel(item.name) === normalizedLabel(tag.name))
            && current.tags.filter((item) => normalizedLabel(item.name) === normalizedLabel(newName!)).length === 1;
        }, 'The renamed tag was not confirmed.');
        return { action: input.action, groupName: group.name, tagName: newName, verified: true };
      }
      if (input.action === 'delete_tag') {
        const tag = locateTag(group, tagName!);
        await postAndVerify('/tag/delete?id=' + encodeURIComponent(tag.id), {}, (groups) => {
          const current = groups.find((item) => item.id === group.id);
          return !!current && !current.tags.some((item) => item.id === tag.id);
        }, 'The tag deletion was not confirmed.');
        return { action: input.action, groupName: group.name, tagName: tag.name, verified: true };
      }
      if (input.action === 'update_group') {
        const changes = [input.newName, input.required, input.multiple, input.minRole, input.recursive];
        if (!changes.some((value) => value !== undefined)) throw new CongresError('Provide at least one group setting to update.', 'contract');
        const targetName = newName ?? group.name;
        if (normalizedLabel(targetName) !== normalizedLabel(group.name)
          && initial.internalGroups.some((item) => item.id !== group.id && normalizedLabel(item.name) === normalizedLabel(targetName))) {
          throw new CongresError('The new group name already exists; no update was sent.', 'contract');
        }
        const targetRole = input.minRole ?? group.minRole;
        if (input.minRole !== undefined && !initial.catalog.minRoleOptions.includes(input.minRole)) throw new CongresError('Choose a minimum permission level returned by the current tag catalog page.', 'contract');
        await postAndVerify('/tag/update-group?id=' + encodeURIComponent(group.id), {
          name: targetName,
          multiple: (input.multiple ?? group.multiple) ? 1 : 0,
          required: (input.required ?? group.required) ? 1 : 0,
          min_role: targetRole,
          recursive: (input.recursive ?? group.recursive) ? 1 : 0,
        }, (groups) => {
          const current = groups.find((item) => item.id === group.id);
          return !!current && normalizedLabel(current.name) === normalizedLabel(targetName)
            && current.required === (input.required ?? group.required) && current.multiple === (input.multiple ?? group.multiple)
            && current.recursive === (input.recursive ?? group.recursive) && current.minRole === targetRole;
        }, 'The project tag group update was not confirmed.');
        return { action: input.action, groupName: targetName, verified: true };
      }
      if (input.action === 'delete_group') {
        await postAndVerify('/tag/delete-group?id=' + encodeURIComponent(group.id), {}, (groups) => !groups.some((item) => item.id === group.id), 'The tag group deletion was not confirmed.');
        return { action: input.action, groupName: group.name, verified: true };
      }
      if (input.action === 'reorder_group') {
        const requested = input.orderedGroupNames.map((name) => requireText(name, 'ordered tag group name'));
        if (requested.length !== initial.internalGroups.length || new Set(requested.map(normalizedLabel)).size !== requested.length) {
          throw new CongresError('The order must name every visible project tag group exactly once.', 'contract');
        }
        const byName = new Map(initial.internalGroups.map((item) => [normalizedLabel(item.name), item]));
        if (requested.some((name) => !byName.has(normalizedLabel(name)))) throw new CongresError('The order contains a group outside the current catalog.', 'contract');
        const moved = byName.get(normalizedLabel(groupName))!;
        await postAndVerify('/tag/re-order?id=' + encodeURIComponent(moved.id), { order: requested.map((name) => byName.get(normalizedLabel(name))!.id) },
          (groups) => groups.slice().sort((a, b) => a.order - b.order).every((item, index) => item.id === byName.get(normalizedLabel(requested[index]))?.id),
          'The tag group order was not confirmed.');
        return { action: input.action, groupName: moved.name, verified: true };
      }
      throw new CongresError('The tag catalog action is outside the observed contract.', 'contract');
    });
  }

  async getReferenceCatalog(input: { catalog: ReferenceCatalogKind }, signal?: AbortSignal): Promise<ReferenceCatalog> {
    const html = await this.getList(referencePath(input.catalog), signal);
    return parseReferenceCatalog(html, input.catalog).catalog;
  }

  async getMailTemplates(signal?: AbortSignal): Promise<MailTemplateCatalog> {
    const html = await this.getList('/mail-template/task', signal);
    return parseMailTemplateList(html);
  }

  async manageMailTemplates(input: MailTemplateMutationInput, signal?: AbortSignal): Promise<MailTemplateMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit user approval is required before changing a mail template.', 'contract');
    const templateName = input.templateName?.trim();
    if (!templateName || templateName.length > 200 || /[\u0000-\u001f\u007f]/.test(templateName)) {
      throw new CongresError('Provide the exact template name returned by congres_get_mail_templates.', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const listUrl = new URL('/mail-template/task', ORIGIN);
      const readList = async () => {
        const result = await request(listUrl, { headers: { referer: listUrl.href } });
        assertAuthenticatedPage(result, listUrl.pathname, 'mail template list');
        return { entries: parseMailTemplateEntries(result.html), html: result.html };
      };
      const before = await readList();
      const matches = before.entries.filter((entry) => normalizedLabel(entry.name) === normalizedLabel(templateName));
      if (matches.length !== 1) throw new CongresError(matches.length ? 'More than one mail template has that exact name.' : 'No visible mail template has that exact name.', 'contract');
      const target = matches[0];
      const path = input.action === 'clone' ? '/mail-template/clone' : '/mail-template/delete';
      const actionUrl = new URL(path + '?id=' + encodeURIComponent(target.id), ORIGIN);
      const csrf = csrfMetaToken(before.html);
      const existingIds = new Set(before.entries.map((entry) => entry.id));
      try {
        await request(actionUrl, { method: 'POST', headers: { 'X-CSRF-Token': csrf, referer: listUrl.href } }, 'json');
      } catch {
        // A one-shot mutation can finish before an unexpected response; resolve it by a fresh GET and never resend.
      }
      let after: Awaited<ReturnType<typeof readList>>;
      try { after = await readList(); }
      catch { throw new CongresError('The template operation result is uncertain. Inspect the template list before retrying; the request will not be repeated.', 'unavailable'); }
      if (input.action === 'delete') {
        if (after.entries.some((entry) => entry.id === target.id)) throw new CongresError('The template is still visible after deletion. Inspect the list before retrying.', 'unavailable');
        return { action: input.action, templateName: target.name, verified: true };
      }
      const added = after.entries.filter((entry) => !existingIds.has(entry.id));
      if (added.length !== 1) throw new CongresError('The clone did not produce one identifiable new template. Inspect the list before retrying; the request will not be repeated.', 'unavailable');
      return { action: input.action, templateName: added[0].name, verified: true };
    });
  }

  async getPageStructure(input: { kind: PageStructureKind }, signal?: AbortSignal): Promise<PageStructure> {
    const path = PAGE_STRUCTURE_PATHS[input.kind];
    if (!path) throw new CongresError('Choose one observed page structure.', 'contract');
    return this.withAuthenticatedSession(signal, async (request) => {
      const limit = input.kind === 'model_performance' ? MAX_MODEL_DASHBOARD_RESPONSE_BYTES : MAX_RESPONSE_BYTES;
      const result = await request(new URL(path, ORIGIN), { headers: { referer: ORIGIN + path } }, 'html', limit);
      assertAuthenticatedPage(result, path, 'page structure');
      return parsePageStructure(result.html, input.kind);
    });
  }

  async getScopeCreateFields(signal?: AbortSignal): Promise<ScopeCreateFields> {
    return this.withAuthenticatedSession(signal, async (request) => {
      const url = new URL('/client/create-scope', ORIGIN);
      const page = await request(url, { headers: { referer: ORIGIN + '/client/view-panel-structure' } });
      assertAuthenticatedPage(page, url.pathname, 'scope creation fields');
      const parsed = parseObservedPostForm(page.html, url.pathname, {}, OBSERVED_REQUEST_FIELDS['scopes.create']?.bodyFields ?? [], 'scope creation');
      const select = walk(parsed.form).filter((node) => node.tagName === 'select' && attr(node, 'name') === 'Scope[parent_id]');
      if (select.length !== 1) throw new CongresError('The scope parent selector changed; no scope can be created.', 'contract');
      const options = walk(select[0]).filter((node) => node.tagName === 'option' && attr(node, 'disabled') === undefined)
        .map((node) => bounded(text(node), 160)).filter(Boolean);
      if (options.length > 500 || new Set(options.map(normalizedLabel)).size !== options.length) throw new CongresError('Scope parent choices are ambiguous or exceed the observed limit.', 'contract');
      return { parentScopes: options };
    });
  }

  async createScope(input: { scopeName: string; parentScope?: string; confirm: true }, signal?: AbortSignal): Promise<ScopeCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit user approval is required before creating a scope.', 'contract');
    const scopeName = input.scopeName?.trim();
    const parentScope = input.parentScope?.trim();
    if (!scopeName || scopeName.length > 160 || /[\u0000-\u001f\u007f]/.test(scopeName)
      || parentScope !== undefined && (!parentScope || parentScope.length > 160 || /[\u0000-\u001f\u007f]/.test(parentScope))) {
      throw new CongresError('Provide a bounded plain-text scope name and, optionally, the exact current parent scope label.', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const url = new URL('/client/create-scope', ORIGIN);
      const readForm = async () => {
        const page = await request(url, { headers: { referer: ORIGIN + '/client/view-panel-structure' } });
        assertAuthenticatedPage(page, url.pathname, 'scope creation form');
        const parsed = parseObservedPostForm(page.html, url.pathname, {}, OBSERVED_REQUEST_FIELDS['scopes.create']?.bodyFields ?? [], 'scope creation');
        const select = walk(parsed.form).filter((node) => node.tagName === 'select' && attr(node, 'name') === 'Scope[parent_id]');
        const nameInputs = walk(parsed.form).filter((node) => node.tagName === 'input' && attr(node, 'name') === 'Scope[name]');
        if (select.length !== 1 || nameInputs.length !== 1) throw new CongresError('The scope creation fields changed; no scope was created.', 'contract');
        return { page, parsed, select: select[0], nameInput: nameInputs[0] };
      };
      const before = await readForm();
      if (walk(before.select).some((node) => node.tagName === 'option' && normalizedLabel(text(node)) === normalizedLabel(scopeName))) {
        throw new CongresError('A scope with that exact name already exists; no change was made.', 'contract');
      }
      if (parentScope !== undefined) {
        const options = projectSelectOptions(before.select);
        const parent = optionForLabel(options, parentScope, 'parent scope');
        before.parsed.fields.set('Scope[parent_id]', parent.id);
      }
      before.parsed.fields.set('Scope[name]', scopeName);
      try {
        const response = await request(before.parsed.action, { method: 'POST', body: before.parsed.fields, headers: { referer: url.href } });
        if (response.response.status < 200 || response.response.status >= 300 || response.url.origin !== ORIGIN) {
          // The subsequent GET determines whether the one-shot create was applied.
        }
      } catch {
        // Never repeat a scope creation whose response is uncertain.
      }
      const after = await readForm();
      const created = walk(after.select).filter((node) => node.tagName === 'option' && normalizedLabel(text(node)) === normalizedLabel(scopeName));
      if (created.length !== 1) throw new CongresError('The new scope was not confirmed as an available parent by read-back. Inspect the scope list before retrying.', 'unavailable');
      return { scopeName, created: true, verified: true };
    });
  }

  async getCalendarConfigurationFields(signal?: AbortSignal): Promise<CalendarConfigurationFields> {
    return this.withAuthenticatedSession(signal, async (request) => {
      const url = new URL('/calendar/config/create-calendar', ORIGIN);
      const page = await request(url, { headers: { referer: ORIGIN + '/user/calendar' } });
      assertAuthenticatedPage(page, url.pathname, 'calendar configuration fields');
      const parsed = parseObservedPostForm(page.html, url.pathname, {}, OBSERVED_REQUEST_FIELDS['calendar.create_calendar_configuration']?.bodyFields ?? [], 'calendar configuration');
      const options = (name: string) => {
        const selects = walk(parsed.form).filter((node) => node.tagName === 'select' && attr(node, 'name') === name);
        if (selects.length !== 1) throw new CongresError('A calendar configuration selector changed.', 'contract');
        const found = projectSelectOptions(selects[0]);
        if (!found.length || found.length > 500 || found.some((option) => !/^\d{1,12}$/.test(option.id))
          || new Set(found.map((option) => normalizedLabel(option.label))).size !== found.length) {
          throw new CongresError('Calendar configuration choices are ambiguous or outside the observed limit.', 'contract');
        }
        return found.map((option) => option.label);
      };
      return {
        parentScopes: options('Scope[parent_id]'), cities: options('CalendarConfig[city_id]'), peopleCount: options('CalendarConfig[person_id]').length,
        levels: options('CalendarConfig[level]'), subjectLevels: options('CalendarConfig[subject_level]'),
        participantsLevels: options('CalendarConfig[participants_level]'), descriptionLevels: options('CalendarConfig[description_level]'),
        attachmentLevels: options('CalendarConfig[attachments_level]'),
      };
    });
  }

  async createCalendarConfiguration(input: CalendarConfigurationCreateInput, signal?: AbortSignal): Promise<CalendarConfigurationCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit user approval is required before creating a calendar configuration.', 'contract');
    const textValues = [input.scopeName, input.parentScope, input.personName, input.city, input.header, input.replyTo,
      input.level, input.subjectLevel, input.participantsLevel, input.descriptionLevel, input.attachmentsLevel];
    if (!input.scopeName.trim() || !input.personName.trim() || !input.city.trim()
      || textValues.some((value) => value !== undefined && (value.length > 255 || /[\u0000-\u001f\u007f]/.test(value)))) {
      throw new CongresError('Provide the required exact calendar labels and bounded plain-text values.', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const url = new URL('/calendar/config/create-calendar', ORIGIN);
      const page = await request(url, { headers: { referer: ORIGIN + '/user/calendar' } });
      assertAuthenticatedPage(page, url.pathname, 'calendar configuration form');
      const parsed = parseObservedPostForm(page.html, url.pathname, {}, OBSERVED_REQUEST_FIELDS['calendar.create_calendar_configuration']?.bodyFields ?? [], 'calendar configuration');
      const select = (name: string, label: string, description: string) => {
        const controls = walk(parsed.form).filter((node) => node.tagName === 'select' && attr(node, 'name') === name);
        if (controls.length !== 1) throw new CongresError(`The ${description} selector changed; no configuration was created.`, 'contract');
        const option = optionForLabel(projectSelectOptions(controls[0]), label, description);
        parsed.fields.set(name, option.id);
      };
      const setText = (name: string, value: string | undefined, required = false) => {
        if (value === undefined) return;
        const controls = walk(parsed.form).filter((node) => ['input', 'textarea'].includes(node.tagName ?? '') && attr(node, 'name') === name);
        if (controls.length !== 1 || required && !value.trim()) throw new CongresError('A calendar configuration field changed; no configuration was created.', 'contract');
        parsed.fields.set(name, value);
      };
      setText('Scope[name]', input.scopeName, true);
      setText('CalendarConfig[header]', input.header);
      setText('CalendarConfig[reply_to]', input.replyTo);
      select('CalendarConfig[person_id]', input.personName, 'calendar owner');
      select('CalendarConfig[city_id]', input.city, 'calendar city');
      if (input.parentScope !== undefined) select('Scope[parent_id]', input.parentScope, 'parent scope');
      if (input.level !== undefined) select('CalendarConfig[level]', input.level, 'calendar visibility');
      if (input.subjectLevel !== undefined) select('CalendarConfig[subject_level]', input.subjectLevel, 'subject visibility');
      if (input.participantsLevel !== undefined) select('CalendarConfig[participants_level]', input.participantsLevel, 'participant visibility');
      if (input.descriptionLevel !== undefined) select('CalendarConfig[description_level]', input.descriptionLevel, 'description visibility');
      if (input.attachmentsLevel !== undefined) select('CalendarConfig[attachments_level]', input.attachmentsLevel, 'attachment visibility');
      for (const [name, value] of [
        ['CalendarConfig[see_invites]', input.seeInvites], ['CalendarConfig[show_blocks]', input.showBlocks],
        ['CalendarConfig[see_shared_contacts]', input.seeSharedContacts],
      ] as const) if (value !== undefined) setObservedCheckbox(parsed.form, parsed.fields, name, value);
      const submittedFields = [...parsed.fields.keys()].filter((field) => field !== '_csrf' && parsed.fields.has(field));
      try { await request(parsed.action, { method: 'POST', body: parsed.fields, headers: { referer: url.href } }); }
      catch {
        throw new CongresError('The calendar configuration create outcome is uncertain; check the calendar administration page before retrying.', 'unavailable');
      }
      return { scopeName: input.scopeName.trim(), created: true, verified: false, submittedFields };
    });
  }

  async searchUsers(input: UserSearchInput, signal?: AbortSignal): Promise<SearchPage<UserDirectoryEntry>> {
    const identities = [input.name, input.email, input.cpf].filter((value) => value !== undefined);
    if (identities.some((value) => !value?.trim() || value.trim().length < 2 || value.length > 254 || /[\u0000-\u001f\u007f]/.test(value))) {
      throw new CongresError('Provide bounded plain-text values for name, email, or CPF filters.', 'contract');
    }
    if (!Number.isInteger(input.page) || input.page < 1 || input.page > 500) throw new CongresError('User directory page must be between 1 and 500.', 'contract');
    if (input.scope !== undefined && (!input.scope.trim() || input.scope.length > 160 || /[\u0000-\u001f\u007f]/.test(input.scope))) {
      throw new CongresError('Provide an exact visible user scope label.', 'contract');
    }
    if (input.cpf !== undefined && normalizeCpf(input.cpf).length !== 11) throw new CongresError('A CPF search must contain exactly eleven digits.', 'contract');
    return this.withAuthenticatedSession(signal, (request) => searchUsersWithRequest(request, input));
  }

  async getUserCreateFields(input: { cityQuery?: string } = {}, signal?: AbortSignal): Promise<UserSelectCatalog> {
    return this.withAuthenticatedSession(signal, async (request) => {
      const url = new URL('/user/create', ORIGIN);
      const result = await request(url, { headers: { referer: ORIGIN + '/user/index' } });
      assertAuthenticatedPage(result, '/user/create', 'user creation options');
      const parsed = parseUserForm(result.html, '/user/create');
      const options = (field: string) => userSelectOptions(parsed.form, field).map((item) => item.label);
      const catalog = {
        scopes: options('User[scope_id]'),
        roles: options('Person[role_id]'),
        cities: input.cityQuery === undefined ? [] : (await searchUserCityOptions(request, input.cityQuery)).map((item) => item.label),
      };
      if (!catalog.scopes.length || !catalog.roles.length
        || catalog.scopes.length > 200 || catalog.roles.length > 200 || catalog.cities.length > 100) {
        throw new CongresError('The user creation option lists are missing or exceed the observed size limit.', 'contract');
      }
      return catalog;
    });
  }

  async getUserDetails(input: { userId?: string; name?: string; email?: string; cpf?: string }, signal?: AbortSignal): Promise<UserProfile> {
    const targets = [input.userId, input.name, input.email, input.cpf].filter((value) => value !== undefined);
    if (targets.length !== 1) throw new CongresError('Provide exactly one userId, exact name, email, or CPF from a filtered user search.', 'contract');
    return this.withAuthenticatedSession(signal, async (request) => {
      const entry = await findUniqueUserWithRequest(request, input);
      return readUserProfileWithRequest(request, entry.id);
    });
  }

  async getUserPermissions(input: { userId: string }, signal?: AbortSignal): Promise<UserPermissionCatalog> {
    const userId = input.userId?.trim();
    if (!/^\d{1,12}$/.test(userId)) throw new CongresError('Use a numeric user ID returned by congres_search_users.', 'contract');
    return this.withAuthenticatedSession(signal, async (request) => {
      const url = new URL('/user/list-permission?id=' + encodeURIComponent(userId), ORIGIN);
      const result = await request(url, { headers: { referer: ORIGIN + '/user/view?id=' + encodeURIComponent(userId) } });
      assertAuthenticatedPage(result, '/user/list-permission', 'user permissions');
      if (result.url.searchParams.get('id') !== userId) throw new CongresError('The permission page returned another user.', 'contract');
      const root = parse(result.html) as unknown as HtmlNode;
      const scopeSelects = walk(root).filter((node) => node.tagName === 'select' && attr(node, 'name') === 'GenericSearch[scope]');
      const scopes = scopeSelects.length === 1 ? projectSelectOptions(scopeSelects[0]).map((option) => option.label) : [];
      const links = walk(root).filter((node) => node.tagName === 'a' && (attr(node, 'data-url') ?? '').startsWith('/user/add-permission-preflight'));
      if (links.length > 100) throw new CongresError('The user permission page contains more actions than the observed bound.', 'contract');
      const entries = new Map<string, UserPermissionCatalog['entries'][number]>();
      for (const link of links) {
        let preflightUrl: URL;
        try { preflightUrl = new URL(attr(link, 'data-url') ?? '', ORIGIN); }
        catch { throw new CongresError('A permission action URL is malformed.', 'contract'); }
        if (preflightUrl.origin !== ORIGIN || preflightUrl.protocol !== 'https:' || preflightUrl.pathname !== '/user/add-permission-preflight'
          || preflightUrl.searchParams.get('userId') !== userId || !/^\d{1,12}$/.test(preflightUrl.searchParams.get('resourceId') ?? '')
          || !preflightUrl.searchParams.get('permission')) throw new CongresError('A permission action does not match the selected user.', 'contract');
        const resource = userPermissionResourceLabel(link);
        const permission = bounded(preflightUrl.searchParams.get('permission') ?? '', 200);
        const mode = permissionGrantMode(preflightUrl);
        const preflight = await request(preflightUrl, { headers: { referer: url.href } });
        assertAuthenticatedPage(preflight, '/user/add-permission-preflight', 'user permission grant options');
        const parsed = parsePermissionPreflight(preflight.html, preflightUrl, userId);
        const key = `${normalizedLabel(resource)}\u0000${permission}\u0000${mode}`;
        entries.set(key, { resource, permission, grantModes: [mode], optionSets: parsed.optionSets, currentValues: parsed.currentValues });
      }
      return {
        userId,
        filters: { scopes, searchAvailable: walk(root).some((node) => node.tagName === 'input' && attr(node, 'name') === 'GenericSearch[search]') },
        entries: [...entries.values()],
      };
    });
  }

  async updateUserPermission(input: UserPermissionUpdateInput, signal?: AbortSignal): Promise<UserPermissionUpdateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before changing user permissions.', 'contract');
    const userId = input.userId?.trim();
    const resource = input.resource?.trim();
    const permission = input.permission?.trim();
    if (!/^\d{1,12}$/.test(userId) || !resource || resource.length > 200 || !permission || permission.length > 200
      || !['direct', 'depth', 'all_subordinates'].includes(input.grantMode)
      || [input.hierarchy, input.viewAccess, input.editAccess].some((value) => !value?.trim() || value.length > 100)) {
      throw new CongresError('Use the user, resource, permission, mode, and exact option labels returned by congres_get_user_permissions.', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const listUrl = new URL('/user/list-permission?id=' + encodeURIComponent(userId), ORIGIN);
      const listing = await request(listUrl, { headers: { referer: ORIGIN + '/user/view?id=' + encodeURIComponent(userId) } });
      assertAuthenticatedPage(listing, '/user/list-permission', 'user permission actions');
      const root = parse(listing.html) as unknown as HtmlNode;
      const candidates = walk(root).filter((node) => node.tagName === 'a' && (attr(node, 'data-url') ?? '').startsWith('/user/add-permission-preflight'))
        .filter((link) => {
          try {
            const url = new URL(attr(link, 'data-url') ?? '', ORIGIN);
            return url.origin === ORIGIN && url.searchParams.get('userId') === userId
              && url.searchParams.get('permission') === permission && permissionGrantMode(url) === input.grantMode
              && normalizedLabel(userPermissionResourceLabel(link)) === normalizedLabel(resource);
          } catch { return false; }
        });
      if (candidates.length !== 1) throw new CongresError(candidates.length ? 'The permission/resource/mode combination is ambiguous.' : 'That permission action is not available for this user.', 'contract');
      const actionUrl = new URL(attr(candidates[0], 'data-url')!, ORIGIN);
      const readOptions = async () => {
        const page = await request(actionUrl, { headers: { referer: listUrl.href } });
        assertAuthenticatedPage(page, '/user/add-permission-preflight', 'user permission grant form');
        return parsePermissionPreflight(page.html, actionUrl, userId);
      };
      const parsed = await readOptions();
      const requested = [input.hierarchy, input.viewAccess, input.editAccess];
      const selectedIds = [0, 1, 2].map((index) => {
        const name = `UserHasResourceExtra[${index}][value]`;
        const selects = walk(parsed.form).filter((node) => node.tagName === 'select' && attr(node, 'name') === name);
        if (selects.length !== 1) throw new CongresError('The permission fields changed; no update was sent.', 'contract');
        return optionForLabel(projectSelectOptions(selects[0]), requested[index], 'permission value').id;
      });
      if (parsed.currentValues.every((value, index) => normalizedLabel(value) === normalizedLabel(requested[index]))) {
        return { userId, resource, permission, grantMode: input.grantMode, hierarchy: requested[0], viewAccess: requested[1], editAccess: requested[2], verified: true };
      }
      for (let index = 0; index < 3; index++) parsed.fields.set(`UserHasResourceExtra[${index}][value]`, selectedIds[index]);
      try { await request(parsed.action, { method: 'POST', body: parsed.fields, headers: { referer: actionUrl.href } }); }
      catch { /* Confirm the one-shot request by a new GET; never repeat an uncertain permission write. */ }
      try {
        const current = await readOptions();
        if (!current.currentValues.every((value, index) => normalizedLabel(value) === normalizedLabel(requested[index]))) {
          throw new Error('Permission values did not match.');
        }
      } catch {
        throw new CongresError('The permission change could not be confirmed by a fresh preflight read. Inspect the user permissions before retrying; the POST will not be repeated.', 'unavailable');
      }
      return { userId, resource, permission, grantMode: input.grantMode, hierarchy: requested[0], viewAccess: requested[1], editAccess: requested[2], verified: true };
    });
  }

  async getUserManagerOptions(signal?: AbortSignal): Promise<UserManagerOptions> {
    return this.withAuthenticatedSession(signal, async (request) => {
      const url = new URL('/user/managers', ORIGIN);
      const result = await request(url, { headers: { referer: ORIGIN + '/user/index' } });
      assertAuthenticatedPage(result, '/user/managers', 'user manager options');
      const root = parse(result.html) as unknown as HtmlNode;
      const forms = walk(root).filter((node) => node.tagName === 'form' && (() => {
        try { return new URL(attr(node, 'action') ?? '', ORIGIN).pathname === '/user/managers'; }
        catch { return false; }
      })());
      if (forms.length !== 1 || (attr(forms[0], 'method') ?? 'get').toLowerCase() !== 'post') {
        throw new CongresError('The manager assignment form changed; only its read-only options can be returned.', 'contract');
      }
      const form = forms[0];
      const userOptions = userSelectOptions(form, 'ManagerAssignment[person_id]');
      const modules = [
        ['ManagerAssignment[calPermission]', 'calendar'],
        ['ManagerAssignment[taskPermission]', 'tasks'],
        ['ManagerAssignment[projPermission]', 'projects'],
        ['ManagerAssignment[perfPermission]', 'performance'],
      ] as const;
      if (!userOptions.length || userOptions.length > 1000 || modules.some(([field]) => !walk(form).some((node) => node.tagName === 'input' && attr(node, 'name') === field))) {
        throw new CongresError('The manager assignment options changed; only a partial result is available.', 'contract');
      }
      return { candidateCount: userOptions.length, permissions: modules.map(([, module]) => module) };
    });
  }

  async manageUserAdminAction(input: UserAdminActionInput, signal?: AbortSignal): Promise<UserAdminActionResult> {
    if (input.confirm !== true) throw new CongresError('Explicit user approval is required before this user administration action.', 'contract');
    const userId = 'userId' in input ? input.userId.trim() : undefined;
    const userName = 'userName' in input ? input.userName.trim() : undefined;
    if (userId !== undefined && !/^\d{1,12}$/.test(userId)) throw new CongresError('Use a user ID returned by congres_search_users.', 'contract');
    if (userName !== undefined && (!userName || userName.length > 160 || /[\u0000-\u001f\u007f]/.test(userName))) throw new CongresError('Use the exact user name returned by congres_search_users.', 'contract');
    return this.withAuthenticatedSession(signal, async (request) => {
      const findUserRow = async (name: string, id: string) => {
        for (let page = 1; page <= 10; page++) {
          const result = await searchUsersWithRequest(request, { name, page });
          const matches = result.items.filter((entry) => entry.id === id && normalizedLabel(entry.name) === normalizedLabel(name));
          if (matches.length === 1) return matches[0];
          if (matches.length > 1) throw new CongresError('The exact user ID and name are ambiguous; no action was taken.', 'contract');
          if (!result.hasMore) break;
        }
        throw new CongresError('The exact user ID and name are not present in the current directory; no action was taken.', 'contract');
      };
      const csrfHeader = (html: string) => ({ 'X-CSRF-Token': csrfMetaToken(html) });

      if (input.action === 'assign_managers') {
        const managerName = input.managerName.trim();
        if (!managerName || managerName.length > 160 || /[\u0000-\u001f\u007f]/.test(managerName)
          || input.permissions.length > 4 || new Set(input.permissions).size !== input.permissions.length) {
          throw new CongresError('Provide one exact manager name and a unique set of available modules.', 'contract');
        }
        const pageUrl = new URL('/user/managers', ORIGIN);
        const readForm = async () => {
          const page = await request(pageUrl, { headers: { referer: ORIGIN + '/user/index' } });
          assertAuthenticatedPage(page, '/user/managers', 'manager assignment');
          const parsed = parseObservedPostForm(page.html, '/user/managers', {}, OBSERVED_REQUEST_FIELDS['users.select_managers']?.bodyFields ?? [], 'manager assignment');
          const select = walk(parsed.form).filter((node) => node.tagName === 'select' && attr(node, 'name') === 'ManagerAssignment[person_id]');
          if (select.length !== 1) throw new CongresError('The manager assignment selector changed; no assignment was sent.', 'contract');
          const options = walk(select[0]).filter((node) => node.tagName === 'option' && attr(node, 'disabled') === undefined)
            .map((node) => ({ id: optionValue(node).trim(), label: bounded(text(node), 160) })).filter((option) => option.id && option.label);
          const selected = options.filter((option) => normalizedLabel(option.label) === normalizedLabel(managerName));
          if (selected.length !== 1 || !/^\d{1,12}$/.test(selected[0].id)) throw new CongresError('That exact manager is not one unique current form option; no assignment was sent.', 'contract');
          const moduleFields = {
            calendar: 'ManagerAssignment[calPermission]', tasks: 'ManagerAssignment[taskPermission]',
            projects: 'ManagerAssignment[projPermission]', performance: 'ManagerAssignment[perfPermission]',
          } as const;
          const checkedModules = Object.entries(moduleFields).filter(([, field]) => {
            const checkboxes = walk(parsed.form).filter((node) => node.tagName === 'input' && (attr(node, 'type') ?? '').toLowerCase() === 'checkbox' && attr(node, 'name') === field);
            return checkboxes.length === 1 && attr(checkboxes[0], 'checked') !== undefined;
          }).map(([module]) => module);
          if (Object.values(moduleFields).some((field) => walk(parsed.form).filter((node) => node.tagName === 'input' && (attr(node, 'type') ?? '').toLowerCase() === 'checkbox' && attr(node, 'name') === field).length !== 1)) {
            throw new CongresError('The manager module permission controls changed; no assignment was sent.', 'contract');
          }
          return { page, parsed, managerId: selected[0].id, checkedModules };
        };
        const before = await readForm();
        const expected = [...input.permissions].sort();
        if (normalizedLabel(expected.join(',')) === normalizedLabel(before.checkedModules.sort().join(','))) {
          return { action: input.action, managerName, submitted: true, verified: true, changedFields: [] };
        }
        before.parsed.fields.set('ManagerAssignment[person_id]', before.managerId);
        const moduleFields = {
          calendar: 'ManagerAssignment[calPermission]', tasks: 'ManagerAssignment[taskPermission]',
          projects: 'ManagerAssignment[projPermission]', performance: 'ManagerAssignment[perfPermission]',
        } as const;
        for (const [module, field] of Object.entries(moduleFields) as Array<[keyof typeof moduleFields, string]>) {
          setObservedCheckbox(before.parsed.form, before.parsed.fields, field, input.permissions.includes(module));
        }
        const response = await request(before.parsed.action, { method: 'POST', body: before.parsed.fields, headers: { referer: pageUrl.href } });
        if (response.response.status < 200 || response.response.status >= 300 || response.url.origin !== ORIGIN) {
          throw new CongresError('Manager assignment outcome is uncertain. Inspect the manager page before retrying; the request will not be repeated.', 'unavailable');
        }
        const after = await readForm();
        if (after.managerId !== before.managerId || expected.join('\u0000') !== after.checkedModules.sort().join('\u0000')) {
          throw new CongresError('The manager assignment did not match the requested state on read-back. Inspect the page before retrying.', 'unavailable');
        }
        return { action: input.action, managerName, submitted: true, verified: true, changedFields: ['manager', 'permissions'] };
      }

      if (!userId || !userName) throw new CongresError('Provide the exact user ID and name from congres_search_users.', 'contract');
      await findUserRow(userName, userId);
      const userUrl = new URL('/user/view?id=' + encodeURIComponent(userId), ORIGIN);
      const detail = await request(userUrl, { headers: { referer: ORIGIN + '/user/index' } });
      assertAuthenticatedPage(detail, '/user/view', 'user administration target');
      if (detail.url.searchParams.get('id') !== userId) throw new CongresError('The user detail resolved to another account; no action was taken.', 'contract');
      const detailRoot = parse(detail.html) as unknown as HtmlNode;

      if (input.action === 'send_email') {
        const actions = walk(detailRoot).flatMap((node) => {
          if (node.tagName !== 'a') return [];
          try {
            const url = new URL(attr(node, 'href') ?? '', ORIGIN);
            return url.origin === ORIGIN && url.pathname === '/user/send-email' && url.searchParams.size === 1 && url.searchParams.get('id') === userId ? [url] : [];
          } catch { return []; }
        });
        if (actions.length !== 1) throw new CongresError('The exact user has no unique observed email action; no email was sent.', 'contract');
        const result = await request(actions[0], { headers: { referer: userUrl.href } });
        if (result.response.status !== 200 || result.url.origin !== ORIGIN || /name=["']LoginForm\[username\]/.test(result.html)) {
          throw new CongresError('The user email action outcome is uncertain. Check with the recipient before retrying; the request will not be repeated.', 'unavailable');
        }
        return { action: input.action, userId, submitted: true, verified: false, changedFields: [] };
      }

      if (input.action === 'delete_permission') {
        const resource = input.resource.trim();
        const permission = input.permission.trim();
        if (!resource || resource.length > 200 || !permission || permission.length > 200 || /[\u0000-\u001f\u007f]/.test(resource + permission)) {
          throw new CongresError('Provide exact resource and permission labels returned by congres_get_user_permissions.', 'contract');
        }
        const listUrl = new URL('/user/list-permission?id=' + encodeURIComponent(userId), ORIGIN);
        const readActions = async () => {
          const page = await request(listUrl, { headers: { referer: userUrl.href } });
          assertAuthenticatedPage(page, '/user/list-permission', 'user permission removal');
          const root = parse(page.html) as unknown as HtmlNode;
          const actions = walk(root).flatMap((node) => {
            if (!['a', 'button'].includes(node.tagName ?? '') || attr(node, 'data-action') !== 'delete') return [];
            try {
              const url = new URL(attr(node, 'data-url') ?? '', ORIGIN);
              const label = userPermissionResourceLabel(node);
              return url.origin === ORIGIN && url.protocol === 'https:' && url.pathname === '/user/del-permission'
                && url.searchParams.get('userId') === userId && url.searchParams.get('permission') === permission
                && /^\d{1,12}$/.test(url.searchParams.get('resourceId') ?? '')
                && normalizedLabel(label) === normalizedLabel(resource) ? [{ url, html: page.html }] : [];
            } catch { return []; }
          });
          return { page, actions };
        };
        const before = await readActions();
        if (before.actions.length !== 1) throw new CongresError(before.actions.length ? 'More than one matching user permission was found; no removal was sent.' : 'That exact user permission is not present; no removal was sent.', 'contract');
        const response = await request(before.actions[0].url, { method: 'POST', headers: { ...csrfHeader(before.page.html), referer: listUrl.href } }, 'json');
        if (response.response.status !== 200 || response.url.pathname !== '/user/del-permission') {
          throw new CongresError('Permission removal outcome is uncertain. Inspect the permission list before retrying; the request will not be repeated.', 'unavailable');
        }
        const after = await readActions();
        if (after.actions.length) throw new CongresError('The permission is still present after read-back. Inspect the user access page before retrying.', 'unavailable');
        return { action: input.action, userId, submitted: true, verified: true, changedFields: ['permission'] };
      }

      const indexUrl = new URL('/user/index?UserSearch%5Bname%5D=' + encodeURIComponent(userName) + '&page=1&per-page=10', ORIGIN);
      const index = await request(indexUrl, { headers: { referer: ORIGIN + '/user/index' } });
      assertAuthenticatedPage(index, '/user/index', 'user delete action');
      const root = parse(index.html) as unknown as HtmlNode;
      const rows = userDirectoryPage(index.html, 1).items.filter((entry) => entry.id === userId && normalizedLabel(entry.name) === normalizedLabel(userName));
      if (rows.length !== 1) throw new CongresError('The exact user row is no longer unique; no account action was taken.', 'contract');
      const deleteControls = walk(root).filter((node) => ['a', 'button'].includes(node.tagName ?? '') && attr(node, 'data-action') === 'delete')
        .map((node) => ({ node, raw: attr(node, 'data-url') ?? '' }))
        .filter(({ raw }) => {
          try {
            const url = new URL(raw, ORIGIN);
            return url.origin === ORIGIN && url.pathname === '/user/delete' && url.searchParams.size === 1 && url.searchParams.get('id') === userId;
          } catch { return false; }
        });
      if (deleteControls.length !== 1) throw new CongresError('The exact user row has no unique observed delete action; no account was deleted.', 'contract');
      const response = await request(new URL(deleteControls[0].raw, ORIGIN), { method: 'POST', headers: { ...csrfHeader(index.html), referer: indexUrl.href } }, 'json');
      if (response.response.status !== 200 || response.url.pathname !== '/user/delete') {
        throw new CongresError('User deletion outcome is uncertain. Inspect the directory before retrying; the request will not be repeated.', 'unavailable');
      }
      const active = await searchUsersWithRequest(request, { name: userName, status: 'active', page: 1 });
      const removed = await searchUsersWithRequest(request, { name: userName, status: 'removed', page: 1 });
      const remains = [...active.items, ...removed.items].some((entry) => entry.id === userId);
      if (remains) throw new CongresError('The account still appears in the directory after the delete action. Inspect its status before retrying.', 'unavailable');
      return { action: input.action, userId, submitted: true, verified: true, changedFields: ['account'] };
    });
  }

  async createUser(input: UserCreateInput, signal?: AbortSignal): Promise<UserCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before creating a user.', 'contract');
    return this.withAuthenticatedSession(signal, async (request) => {
      const cpf = normalizeCpf(input.cpf);
      if (cpf.length !== 11) throw new CongresError('Provide a valid 11-digit CPF for the new user.', 'contract');
      const email = input.email.trim().toLocaleLowerCase('en-US');
      const cpfMatches = await searchUsersWithRequest(request, { cpf: input.cpf, page: 1 });
      if (cpfMatches.items.length || cpfMatches.hasMore) throw new CongresError('A user already matches this CPF filter, or the result cannot be safely bounded; no account was created.', 'contract');
      const emailMatches = await searchUsersWithRequest(request, { email: input.email, page: 1 });
      if (emailMatches.hasMore || emailMatches.items.some((user) => user.email.toLocaleLowerCase('en-US') === email)) {
        throw new CongresError('A user already has this email; no account was created.', 'contract');
      }
      const formUrl = new URL('/user/create', ORIGIN);
      const result = await request(formUrl, { headers: { referer: ORIGIN + '/user/index' } });
      assertAuthenticatedPage(result, '/user/create', 'user creation form');
      const parsed = parseUserForm(result.html, '/user/create');
      const inputValues: Partial<Record<UserProfileField, string>> = {
        name: input.name, email: input.email, cpf: input.cpf, scope: input.scope, role: input.role, city: input.city,
        phone: input.phone, cellphone: input.cellphone, roleExtra: input.roleExtra, birthday: input.birthday,
        advisorName: input.advisorName, advisorEmail: input.advisorEmail, advisorCellphone: input.advisorCellphone, notes: input.notes,
      };
      const cityOption = await exactUserCityOption(request, input.city);
      const updatedFields = applyUserProfileValues(parsed, inputValues, cityOption);
      const formData = new FormData();
      parsed.fields.forEach((value, key) => formData.append(key, value));
      try { await request(parsed.action, { method: 'POST', body: formData, headers: { referer: parsed.action.href } }); }
      catch { /* Resolve a one-shot POST by read-back; never resend an uncertain account creation. */ }
      try {
        const created = await findUniqueUserWithRequest(request, { cpf: input.cpf });
        const profile = await readUserProfileWithRequest(request, created.id);
        const mismatched = compareUserProfile(profile, inputValues);
        if (mismatched.length) throw new Error(mismatched.join(','));
        return { userId: profile.id, name: profile.name, created: true, verified: true, verifiedFields: updatedFields };
      } catch {
        throw new CongresError('The account creation could not be confirmed by an independent user search and profile read. Inspect the directory before retrying; the POST will not be repeated.', 'unavailable');
      }
    });
  }

  async updateUser(input: UserUpdateInput, signal?: AbortSignal): Promise<UserUpdateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before updating a user.', 'contract');
    const targetCount = [input.userId, input.targetName, input.targetEmail, input.targetCpf].filter((value) => value !== undefined).length;
    if (targetCount !== 1) throw new CongresError('Identify exactly one user by userId, exact targetName, targetEmail, or targetCpf.', 'contract');
    const inputValues: Partial<Record<UserProfileField, string>> = {};
    for (const key of Object.keys(USER_PROFILE_FORM_FIELDS) as UserProfileField[]) {
      const value = input[key];
      if (value !== undefined) inputValues[key] = value;
    }
    if (!Object.keys(inputValues).length) throw new CongresError('Provide at least one user profile field to update.', 'contract');
    return this.withAuthenticatedSession(signal, async (request) => {
      const target = await findUniqueUserWithRequest(request, {
        userId: input.userId, name: input.targetName, email: input.targetEmail, cpf: input.targetCpf,
      });
      const formUrl = new URL('/user/update?id=' + encodeURIComponent(target.id), ORIGIN);
      const result = await request(formUrl, { headers: { referer: ORIGIN + '/user/view?id=' + encodeURIComponent(target.id) } });
      assertAuthenticatedPage(result, '/user/update', 'user update form');
      const parsed = parseUserForm(result.html, '/user/update', target.id);
      const cityOption = inputValues.city === undefined ? undefined : await exactUserCityOption(request, inputValues.city);
      const updatedFields = applyUserProfileValues(parsed, inputValues, cityOption);
      const formData = new FormData();
      parsed.fields.forEach((value, key) => formData.append(key, value));
      try { await request(parsed.action, { method: 'POST', body: formData, headers: { referer: parsed.action.href } }); }
      catch { /* Resolve a one-shot POST by read-back; never resend an uncertain profile update. */ }
      try {
        const profile = await readUserProfileWithRequest(request, target.id);
        const mismatched = compareUserProfile(profile, inputValues);
        if (mismatched.length) throw new Error(mismatched.join(','));
        return { userId: profile.id, name: profile.name, verified: true, updatedFields };
      } catch {
        throw new CongresError('The account update could not be confirmed by an independent profile read. Inspect this user before retrying; the POST will not be repeated.', 'unavailable');
      }
    });
  }

  async setScopeFilter(input: { page: ScopeFilterPage; scope: string; confirm: true }, signal?: AbortSignal): Promise<ScopeFilterResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before changing the scope filter.', 'contract');
    const path = SCOPE_FILTER_PAGE_PATHS[input.page];
    const scope = input.scope.trim();
    if (!path || !scope || scope.length > 160 || /[<>\u0000-\u001f\u007f]/.test(scope)) {
      throw new CongresError('Choose a fixed page and a bounded plain-text scope label.', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const pageUrl = new URL(path, ORIGIN);
      const readFilter = async () => {
        const result = await request(pageUrl, { headers: { referer: pageUrl.href } });
        assertAuthenticatedPage(result, path, 'scope filter page');
        return parseScopeFilterForm(result.html, path);
      };
      const initial = await readFilter();
      const targetMatches = initial.options.filter((option) => normalizedLabel(option.label) === normalizedLabel(scope));
      if (targetMatches.length !== 1) throw new CongresError('The scope label must match one current option on the selected page; no change was sent.', 'contract');
      const target = targetMatches[0];
      const changed = initial.selectedId !== target.id;
      if (changed) {
        const fields = new URLSearchParams(initial.fields);
        fields.set('scopeSelected', target.id);
        try {
          const result = await request(pageUrl, { method: 'POST', body: fields, headers: { referer: pageUrl.href } });
          assertAuthenticatedPage(result, path, 'scope filter update');
        } catch {
          if (signal?.aborted) throw signal.reason;
          // A fresh read resolves a lost response; never repeat the scope POST.
        }
      }
      const verified = await readFilter();
      if (verified.selectedId !== target.id || normalizedLabel(verified.selectedLabel) !== normalizedLabel(target.label)) {
        throw new CongresError('The scope filter could not be confirmed by a fresh GET. Inspect the selected page before retrying.', 'unavailable');
      }
      return { page: input.page, scope: verified.selectedLabel, changed, verified: true };
    });
  }

  async updateOwnProfile(input: OwnProfileUpdateInput, signal?: AbortSignal): Promise<OwnProfileUpdateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before updating the own profile.', 'contract');
    const changes = new Map<keyof typeof OWN_PROFILE_FORM_FIELDS, string>();
    for (const [key, formName] of Object.entries(OWN_PROFILE_FORM_FIELDS) as Array<[keyof typeof OWN_PROFILE_FORM_FIELDS, string]>) {
      const value = input[key];
      if (value === undefined) continue;
      const maximum = key === 'notes' ? 2_000 : key === 'advisorEmail' ? 254 : 160;
      const normalized = value.trim();
      if (normalized.length > maximum || /[<>\u0000-\u0008\u000b-\u001f\u007f]/.test(normalized)
        || key === 'name' && !normalized
        || key === 'advisorEmail' && normalized !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        throw new CongresError(`Provide valid bounded plain text for profile field ${key}.`, 'contract');
      }
      changes.set(key, normalized);
    }
    if (changes.size === 0) throw new CongresError('Provide at least one supported own-profile field to update.', 'contract');

    return this.withAuthenticatedSession(signal, async (request) => {
      const profileUrl = new URL('/user/me', ORIGIN);
      const readProfile = async () => {
        const result = await request(profileUrl, { headers: { referer: ORIGIN + '/task/task/mine' } });
        assertAuthenticatedPage(result, '/user/me', 'own-profile form');
        return ownProfileFormEntries(result.html);
      };
      const fields = await readProfile();
      const updatedFields: OwnProfileUpdateResult['updatedFields'] = [];
      for (const [key, value] of changes) {
        const formName = OWN_PROFILE_FORM_FIELDS[key];
        if (!fields.has(formName)) throw new CongresError('The requested own-profile field is unavailable in the current form; no update was sent.', 'contract');
        if (fields.get(formName) !== value) {
          fields.set(formName, value);
          updatedFields.push(key);
        }
      }
      fields.delete('User[password_old]');
      fields.delete('User[password_raw]');
      fields.delete('User[password_confirm]');
      fields.delete('Person[avatarUpload]');
      if (updatedFields.length) {
        try {
          await request(profileUrl, { method: 'POST', body: fields, headers: { referer: profileUrl.href } });
        } catch {
          if (signal?.aborted) throw signal.reason;
          // Read-back resolves uncertainty; never repeat a profile update automatically.
        }
      }
      const readback = await readProfile();
      for (const key of updatedFields) {
        if (readback.get(OWN_PROFILE_FORM_FIELDS[key]) !== changes.get(key)) {
          throw new CongresError('The own-profile update could not be confirmed by an independent read-back. Inspect the profile before retrying.', 'unavailable');
        }
      }
      return { updatedFields, verified: true };
    });
  }

  async getRoutines(signal?: AbortSignal): Promise<RoutineCatalog> {
    const html = await this.getList('/task/routine/index', signal);
    return { routines: parseRoutineIndex(html).routines.map(({ id: _id, ...routine }) => routine) };
  }

  async manageRoutines(input: RoutineMutationInput, signal?: AbortSignal): Promise<RoutineMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before changing a routine.', 'contract');
    const requireName = (value: string, label: string) => {
      const name = value?.trim();
      if (!name || name.length > 255 || /[\u0000-\u001f\u007f]/.test(name)) throw new CongresError(`Provide a bounded plain-text ${label}.`, 'contract');
      return name;
    };
    const routineName = requireName(input.action === 'create' ? input.routineName : input.routineName, 'routine name');
    const newName = input.action === 'update' && input.newName !== undefined ? requireName(input.newName, 'new routine name') : undefined;

    return this.withAuthenticatedSession(signal, async (request) => {
      const indexUrl = new URL('/task/routine/index', ORIGIN);
      const readIndex = async () => {
        const result = await request(indexUrl, { headers: { referer: indexUrl.href } });
        assertAuthenticatedPage(result, indexUrl.pathname, 'routine index');
        return { ...parseRoutineIndex(result.html), html: result.html };
      };
      const initial = await readIndex();
      const findByName = (routines: ParsedRoutine[], name: string) => {
        const matches = routines.filter((routine) => normalizedLabel(routine.name) === normalizedLabel(name));
        if (matches.length !== 1) throw new CongresError(matches.length ? 'More than one visible routine has that exact name.' : 'No visible routine has that exact name.', 'contract');
        return matches[0];
      };
      const post = async (path: string, body: Record<string, unknown> = {}) => {
        const url = new URL(path, ORIGIN);
        const result = await request(url, {
          method: 'POST',
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json', 'x-csrf-token': csrfMetaToken(initial.html), referer: indexUrl.href },
        }, 'json');
        if (result.response.status !== 200 || result.url.origin !== ORIGIN || result.url.pathname !== url.pathname) {
          throw new CongresError('The routine operation did not return the observed response; inspect the routine list before retrying.', 'unavailable');
        }
        return routineMutationPayload(result.html);
      };
      const readAfterPost = async () => {
        try { return await readIndex(); }
        catch { throw new CongresError('The routine operation outcome is uncertain. Inspect the routine list before retrying.', 'unavailable'); }
      };
      const idsBefore = new Set(initial.routines.map((routine) => routine.id));

      if (input.action === 'create') {
        if (initial.routines.some((routine) => normalizedLabel(routine.name) === normalizedLabel(routineName))) {
          throw new CongresError('A routine with that name already exists; no change was made.', 'contract');
        }
        if (!initial.createScopeId) throw new CongresError('The routine page no longer exposes its current creation scope; no routine was created.', 'contract');
        let createdId: string | undefined;
        let createdRoutine: ParsedRoutine | undefined;
        try {
          const payload = await post(`/task/routine/create?scope_id=${encodeURIComponent(initial.createScopeId)}`);
          const created = responseRoutine(payload);
          if (!idsBefore.has(created.id)) { createdId = created.id; createdRoutine = created; }
        } catch {
          const afterCreate = await readAfterPost();
          const added = afterCreate.routines.filter((routine) => !idsBefore.has(routine.id));
          if (added.length === 1) { createdId = added[0].id; createdRoutine = added[0]; }
          else throw new CongresError('Routine creation could not be confirmed. Inspect the routine list before retrying.', 'unavailable');
        }
        if (!createdId) {
          const afterCreate = await readAfterPost();
          const added = afterCreate.routines.filter((routine) => !idsBefore.has(routine.id));
          if (added.length === 1) { createdId = added[0].id; createdRoutine = added[0]; }
        }
        if (!createdId || !createdRoutine || idsBefore.has(createdId)) throw new CongresError('Routine creation did not yield one new routine; inspect the routine list before retrying.', 'unavailable');
        try {
          await post(`/task/routine/update?id=${encodeURIComponent(createdId)}`, {
            name: routineName,
            active: createdRoutine.active ? 1 : 0,
            shared: createdRoutine.shared ? 1 : 0,
          });
          const verified = await readAfterPost();
          const matches = verified.routines.filter((routine) => routine.id === createdId && normalizedLabel(routine.name) === normalizedLabel(routineName));
          if (matches.length !== 1) throw new Error('The new routine name was not confirmed.');
          return { action: input.action, routineName: matches[0].name, verified: true, updatedFields: ['name'] };
        } catch {
          try {
            await post(`/task/routine/delete?id=${encodeURIComponent(createdId)}`);
            const restored = await readIndex();
            if (!restored.routines.some((routine) => routine.id === createdId)) {
              throw new CongresError('Routine naming failed; the newly created routine was removed and verified.', 'unavailable');
            }
          } catch (error) {
            if (error instanceof CongresError && error.message.startsWith('Routine naming failed;')) throw error;
          }
          throw new CongresError('Routine creation may have completed without a confirmed name or cleanup. Inspect the routine list before retrying.', 'unavailable');
        }
      }

      if (input.action === 'clone') {
        const source = findByName(initial.routines, routineName);
        let responseReceived = false;
        try {
          const cloneUrl = new URL('/task/routine/clone?id=' + encodeURIComponent(source.id), ORIGIN);
          const response = await request(cloneUrl, { headers: { referer: indexUrl.href } });
          responseReceived = response.response.status >= 200 && response.response.status < 400
            && response.url.origin === ORIGIN && ['/task/routine/clone', '/task/routine/index'].includes(response.url.pathname);
        } catch {
          // A clone may complete before its response fails; read once and never repeat the GET action.
        }
        const after = await readAfterPost();
        const added = after.routines.filter((routine) => !idsBefore.has(routine.id));
        if (added.length !== 1) {
          const message = responseReceived ? 'The clone response did not produce one identifiable new routine.' : 'The routine clone result is uncertain.';
          throw new CongresError(`${message} Inspect the routine list before retrying; the clone action will not be repeated.`, 'unavailable');
        }
        return { action: input.action, routineName: added[0].name, verified: true, updatedFields: [] };
      }

      const existing = findByName(initial.routines, routineName);
      if (input.action === 'delete') {
        try { await post(`/task/routine/delete?id=${encodeURIComponent(existing.id)}`); }
        catch { /* The independent read below resolves a one-shot response error. */ }
        const after = await readAfterPost();
        if (after.routines.some((routine) => routine.id === existing.id || normalizedLabel(routine.name) === normalizedLabel(existing.name))) {
          throw new CongresError('The routine deletion was not confirmed; inspect the routine list before retrying.', 'unavailable');
        }
        return { action: input.action, routineName: existing.name, verified: true, updatedFields: [] };
      }

      const updatedFields: string[] = [];
      const targetName = newName ?? existing.name;
      if (normalizedLabel(targetName) !== normalizedLabel(existing.name)) {
        if (initial.routines.some((routine) => routine.id !== existing.id && normalizedLabel(routine.name) === normalizedLabel(targetName))) {
          throw new CongresError('The new routine name already exists; no update was sent.', 'contract');
        }
        updatedFields.push('name');
      }
      if (input.active !== undefined && input.active !== existing.active) updatedFields.push('active');
      if (input.shared !== undefined && input.shared !== existing.shared) updatedFields.push('shared');
      if (!updatedFields.length) throw new CongresError('Provide a changed routine name, active flag or shared flag.', 'contract');
      try {
        await post(`/task/routine/update?id=${encodeURIComponent(existing.id)}`, {
          name: targetName,
          active: (input.active ?? existing.active) ? 1 : 0,
          shared: (input.shared ?? existing.shared) ? 1 : 0,
        });
      } catch { /* The independent read below resolves a one-shot response error; the POST is never repeated. */ }
      const after = await readAfterPost();
      const updated = after.routines.find((routine) => routine.id === existing.id);
      if (!updated || normalizedLabel(updated.name) !== normalizedLabel(targetName)
        || updated.active !== (input.active ?? existing.active) || updated.shared !== (input.shared ?? existing.shared)) {
        throw new CongresError('The routine update was not confirmed by read-back; inspect the routine before retrying.', 'unavailable');
      }
      return { action: input.action, routineName: updated.name, verified: true, updatedFields };
    });
  }

  async manageReferenceCatalog(input: ReferenceCatalogMutationInput, signal?: AbortSignal): Promise<ReferenceCatalogMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before changing a Congres reference catalog.', 'contract');
    const requireName = (value: string, label: string) => {
      const name = value?.trim();
      if (!name || name.length > 255 || /[\u0000-\u001f\u007f]/.test(name)) {
        throw new CongresError(`Provide a bounded plain-text ${label}.`, 'contract');
      }
      return name;
    };
    const name = requireName(input.name, 'reference name');
    const newName = input.action === 'rename' ? requireName(input.newName, 'new reference name') : undefined;

    return this.withAuthenticatedSession(signal, async (request) => {
      const homeUrl = new URL('/task/task/mine', ORIGIN);
      const home = await request(homeUrl);
      assertAuthenticatedPage(home, '/task/task/mine', 'reference catalog write token');
      const csrf = csrfMetaToken(home.html);
      const catalogUrl = new URL(referencePath(input.catalog), ORIGIN);
      const readCatalog = async () => {
        const result = await request(catalogUrl, { headers: { referer: homeUrl.href } });
        assertAuthenticatedPage(result, catalogUrl.pathname, 'reference catalog');
        return { ...parseReferenceCatalog(result.html, input.catalog), html: result.html };
      };
      const initial = await readCatalog();
      const locate = (items: ParsedReferenceItem[], target: string) => {
        const matches = items.filter((item) => normalizedLabel(item.name) === normalizedLabel(target));
        if (matches.length !== 1) throw new CongresError(matches.length ? 'More than one reference has that exact name.' : 'No visible reference has that exact name.', 'contract');
        return matches[0];
      };
      const post = async (path: string, body: Record<string, unknown>, expectsModel: boolean) => {
        const url = new URL(path, ORIGIN);
        const result = await request(url, {
          method: 'POST',
          body: JSON.stringify(body),
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrf,
            referer: catalogUrl.href,
          },
        }, 'json');
        if (result.response.status !== 200 || result.url.origin !== ORIGIN || result.url.pathname !== url.pathname) {
          throw new CongresError('The reference operation did not return the observed response; inspect the catalog before retrying.', 'unavailable');
        }
        parseReferenceMutationResponse(result.html, expectsModel);
      };
      const postOnceAndRead = async (path: string, body: Record<string, unknown>, expectsModel: boolean) => {
        try { await post(path, body, expectsModel); }
        catch { /* A read-back resolves an uncertain one-shot request; never repeat a write. */ }
        try { return await readCatalog(); }
        catch { throw new CongresError('The reference operation outcome is uncertain. Inspect the catalog before retrying.', 'unavailable'); }
      };
      const path = input.action === 'create'
        ? referenceMutationPath(input.catalog, 'create')
        : referenceMutationPath(input.catalog, input.action === 'rename' ? 'update' : 'delete');

      if (input.action === 'create') {
        if (initial.items.some((item) => normalizedLabel(item.name) === normalizedLabel(name))) {
          throw new CongresError('A reference with that name already exists; no change was made.', 'contract');
        }
        const current = await postOnceAndRead(path, { name }, true);
        const matches = current.items.filter((item) => normalizedLabel(item.name) === normalizedLabel(name));
        if (matches.length !== 1 || matches[0].count !== 0) throw new CongresError('The new reference was not confirmed as one unused item; inspect the catalog before retrying.', 'unavailable');
        return { action: input.action, catalog: input.catalog, name, verified: true };
      }

      const existing = locate(initial.items, name);
      if (input.action === 'rename') {
        if (normalizedLabel(newName!) === normalizedLabel(existing.name)) throw new CongresError('The reference name is unchanged; no update was sent.', 'contract');
        if (initial.items.some((item) => item.id !== existing.id && normalizedLabel(item.name) === normalizedLabel(newName!))) {
          throw new CongresError('The new reference name already exists; no update was sent.', 'contract');
        }
        const current = await postOnceAndRead(`${path}?id=${encodeURIComponent(existing.id)}`, { name: newName! }, true);
        if (current.items.some((item) => normalizedLabel(item.name) === normalizedLabel(existing.name))
          || current.items.filter((item) => normalizedLabel(item.name) === normalizedLabel(newName!)).length !== 1) {
          throw new CongresError('The renamed reference was not confirmed; inspect the catalog before retrying.', 'unavailable');
        }
        return { action: input.action, catalog: input.catalog, name: newName!, verified: true };
      }

      if (existing.count !== 0) throw new CongresError('This reference is currently in use and cannot be deleted through this Tool.', 'contract');
      const current = await postOnceAndRead(`${path}?id=${encodeURIComponent(existing.id)}`, {}, false);
      if (current.items.some((item) => item.id === existing.id || normalizedLabel(item.name) === normalizedLabel(existing.name))) {
        throw new CongresError('The reference deletion was not confirmed; inspect the catalog before retrying.', 'unavailable');
      }
      return { action: input.action, catalog: input.catalog, name: existing.name, verified: true };
    });
  }

  async getProjectCreateFields(input: { manager?: string } = {}, signal?: AbortSignal): Promise<ProjectCreateFields> {
    const managerName = input.manager?.trim();
    if (input.manager !== undefined && (!managerName || managerName.length > 160 || /[\u0000-\u001f\u007f]/.test(managerName))) {
      throw new CongresError('Provide a visible project manager label from the creation form.', 'contract');
    }
    return this.withAuthenticatedSession(signal, async (request) => {
      const result = await request(new URL('/project/project/create', ORIGIN), { headers: { referer: ORIGIN + '/project/project/index' } });
      assertAuthenticatedPage(result, '/project/project/create', 'project creation fields');
      const form = parseProjectCreateForm(result.html);
      const managers = projectSelectOptions(form.managerSelect);
      const selectedManager = managerName ? optionForLabel(managers, managerName, 'manager') : undefined;
      let scopes: string[] | null = null;
      if (selectedManager) {
        const scopesUrl = new URL('/project/project/get-project-scopes-from-user', ORIGIN);
        scopesUrl.searchParams.set('user_id', selectedManager.id);
        const scopesResult = await request(scopesUrl, { headers: { referer: ORIGIN + '/project/project/create' } }, 'json');
        if (scopesResult.url.searchParams.get('user_id') !== selectedManager.id) throw new CongresError('Project scope options resolved for another manager.', 'contract');
        scopes = projectScopesFromResponse(scopesResult).map((option) => option.label);
      }
      return {
        statuses: projectStatusOptions(form.statusSelect).map((option) => option.status),
        priorities: projectPriorityOptions(form.prioritySelect).map((option) => option.priority),
        managers: managers.map((option) => option.label),
        scopes,
        groups: form.tagGroups.map(({ name, multiple, options, selected }) => ({ name, multiple, options, selected })),
      };
    });
  }

  async createProject(input: ProjectCreateInput, signal?: AbortSignal): Promise<ProjectCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before creating a project.', 'contract');
    const projectName = input.projectName?.trim();
    const descriptionInput = input.description?.trim();
    if ((input.description === undefined) === (input.descriptionHtml === undefined)) {
      throw new CongresError('Provide exactly one project description: plain-text description or formatted descriptionHtml.', 'contract');
    }
    if (!projectName || projectName.length < 2 || projectName.length > 200 || /[\u0000-\u001f\u007f]/.test(projectName)) {
      throw new CongresError('Provide a new project title (2–200 plain-text characters).', 'contract');
    }
    if (input.descriptionHtml !== undefined && (input.descriptionHtml.length > MAX_PROJECT_DESCRIPTION_CHARS
      || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input.descriptionHtml))) {
      throw new CongresError('Formatted project description must be at most 30,000 characters and contain no control characters.', 'contract');
    }
    if (input.description !== undefined && (!descriptionInput || descriptionInput.length > 12_000
      || /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(descriptionInput))) {
      throw new CongresError('Project description must be non-empty bounded plain text, without HTML markup.', 'contract');
    }
    const description = input.descriptionHtml !== undefined
      ? projectDescriptionHtmlWithStatus(input.descriptionHtml, input.status)
      : projectDescriptionWithStatus(descriptionInput!, input.status);
    if (description.length > (input.descriptionHtml !== undefined ? MAX_PROJECT_DESCRIPTION_CHARS : 12_000)) {
      throw new CongresError('Project description exceeds the supported size after adding its status line.', 'contract');
    }
    if (!input.manager?.trim() || input.manager.length > 160 || /[\u0000-\u001f\u007f]/.test(input.manager)
      || !input.scope?.trim() || input.scope.length > 160 || /[\u0000-\u001f\u007f]/.test(input.scope)) {
      throw new CongresError('Choose a project manager and scope from the current creation form.', 'contract');
    }
    const startDate = formDate(input.startDate);

    return this.withAuthenticatedSession(signal, async (request) => {
      if ((await findProjectMatches(request, projectName)).length) {
        throw new CongresError('A project with that exact title already exists; no project was created.', 'contract');
      }
      const createUrl = new URL('/project/project/create', ORIGIN);
      const createPage = await request(createUrl, { headers: { referer: ORIGIN + '/project/project/index' } });
      assertAuthenticatedPage(createPage, '/project/project/create', 'project creation form');
      const form = parseProjectCreateForm(createPage.html);
      const manager = optionForLabel(projectSelectOptions(form.managerSelect), input.manager, 'manager');
      const scopeUrl = new URL('/project/project/get-project-scopes-from-user', ORIGIN);
      scopeUrl.searchParams.set('user_id', manager.id);
      const scopeResult = await request(scopeUrl, { headers: { referer: createUrl.href } }, 'json');
      if (scopeResult.url.searchParams.get('user_id') !== manager.id) throw new CongresError('Project scope options resolved for another manager; no project was created.', 'contract');
      const scope = optionForLabel(projectScopesFromResponse(scopeResult), input.scope, 'scope');
      if (normalizedLabel(scope.label) === normalizedLabel(BANCO_PROJETOS_SECTOR)
        && normalizedLabel(manager.label) !== normalizedLabel(BANCO_PROJETOS_MANAGER)) {
        throw new CongresError(`Projects in ${BANCO_PROJETOS_SECTOR} must use ${BANCO_PROJETOS_MANAGER} as manager, regardless of project type; no project was created.`, 'contract');
      }
      const status = projectStatusOptions(form.statusSelect).find((option) => option.status === input.status);
      const priority = projectPriorityOptions(form.prioritySelect).find((option) => option.priority === input.priority);
      if (!status || !priority) throw new CongresError('The requested project status or priority is not available in the current form.', 'contract');

      form.fields.set('Project[name]', projectName);
      form.fields.set('Project[body]', description);
      form.fields.set('Project[start]', startDate);
      form.fields.set('Project[user_id]', manager.id);
      form.fields.set('Project[scope_id]', scope.id);
      form.fields.set('Project[status]', status.id);
      form.fields.set('Project[priority]', priority.id);
      const assignments = resolveProjectTagAssignments(form.tagGroups, input.groups ?? []);
      setProjectTagAssignments(form.fields, assignments);
      const allowed = new Set(OBSERVED_REQUEST_FIELDS['projects.create'].bodyFields ?? []);
      if ([...form.fields.keys()].some((name) => !allowed.has(name)
        && !/^TagGroup\[\d{1,12}\]\[inputTags\](?:\[\])?$/.test(name))) {
        throw new CongresError('The project creation form contains an unreviewed field; no project was created.', 'contract');
      }

      try { await request(createUrl, { method: 'POST', body: form.fields, headers: { referer: createUrl.href } }); }
      catch { /* Creation may complete before a network error; verify by exact title before reporting. */ }

      try {
        const matches = await findProjectMatches(request, projectName);
        if (matches.length !== 1) throw new Error('The created title is absent or duplicated.');
        const created = matches[0];
        const detailResult = await request(new URL('/project/project/view?id=' + encodeURIComponent(created.id), ORIGIN), { headers: { referer: createUrl.href } });
        assertAuthenticatedPage(detailResult, '/project/project/view', 'project creation read-back');
        const detail = projectDetails(detailResult.html, created.id);
        const expectedDescriptionText = text(parseFragment(description) as unknown as HtmlNode);
        if (normalizedLabel(detail.name) !== normalizedLabel(projectName)
          || normalizedLabel(projectDescriptionText(detail.descriptionHtml ?? '')) !== normalizedLabel(expectedDescriptionText)) {
          throw new Error('The created title or description did not match.');
        }
        const verifyUrl = new URL('/project/project/update?id=' + encodeURIComponent(created.id), ORIGIN);
        const verifyResult = await request(verifyUrl, { headers: { referer: detailResult.url.href } });
        assertAuthenticatedPage(verifyResult, '/project/project/update', 'project creation form read-back');
        const verified = parseProjectUpdateForm(verifyResult.html, created.id, created.name);
        if (verified.status !== input.status || verified.fields.get('Project[body]') === null
          || canonicalProjectBody(verified.fields.get('Project[body]')!) !== canonicalProjectBody(description)
          || verified.fields.get('Project[priority]') !== priority.id
          || verified.fields.get('Project[start]') !== startDate || verified.fields.get('Project[user_id]') !== manager.id
          || verified.fields.get('Project[scope_id]') !== scope.id) throw new Error('The created project fields did not match.');
        const assignmentsByGroup = new Map(assignments.map(({ group, selected }) => [
          normalizedLabel(group.name), selected.map((option) => normalizedLabel(option.label)).sort(),
        ]));
        const originalByGroup = new Map(form.tagGroups.map((group) => [normalizedLabel(group.name), group.selected.map(normalizedLabel).sort()]));
        for (const group of verified.tagGroups) {
          const expected = assignmentsByGroup.get(normalizedLabel(group.name)) ?? originalByGroup.get(normalizedLabel(group.name));
          const actual = group.selected.map(normalizedLabel).sort();
          if (!expected || expected.length !== actual.length || expected.some((value, index) => value !== actual[index])) {
            throw new Error('The created dynamic tags did not match.');
          }
        }
        return { projectName: created.name, status: verified.status, priority: input.priority, verified: true };
      } catch {
        throw new CongresError('Congres did not confirm project creation by independent reads. Read the exact title before trying again.', 'unavailable');
      }
    });
  }

  async updateProject(input: ProjectUpdateInput, signal?: AbortSignal): Promise<ProjectUpdateResult> {
    const projectId = input.projectId === undefined ? undefined : requireProjectId(input.projectId);
    const projectName = input.projectName?.trim();
    if (input.projectName !== undefined && (!projectName || projectName.length < 2 || projectName.length > 200 || /[\u0000-\u001f\u007f]/.test(projectName))) {
      throw new CongresError('Provide the exact visible project title (2–200 characters).', 'contract');
    }
    if (!projectId && !projectName) throw new CongresError('Provide a project id or an exact visible project title.', 'contract');
    const newName = input.newName?.trim();
    if (input.newName !== undefined && (!newName || newName.length < 2 || newName.length > 200 || /[<>\u0000-\u001f\u007f]/.test(newName))) {
      throw new CongresError('The new project title must be 2–200 characters of plain text without markup or control characters.', 'contract');
    }
    const managerName = input.manager?.trim();
    if (input.manager !== undefined && (!managerName || managerName.length > 160 || /[<>\u0000-\u001f\u007f]/.test(managerName))) {
      throw new CongresError('Provide the exact visible project manager label, without markup or control characters.', 'contract');
    }
    const scopeName = input.scope?.trim();
    if (input.scope !== undefined && (!scopeName || scopeName.length > 160 || /[<>\u0000-\u001f\u007f]/.test(scopeName))) {
      throw new CongresError('Provide the exact visible project scope label, without markup or control characters.', 'contract');
    }
    if (input.descriptionHtml !== undefined && (input.descriptionHtml.length > MAX_PROJECT_DESCRIPTION_CHARS
      || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input.descriptionHtml))) {
      throw new CongresError('Formatted project description must be at most 30,000 characters and contain no control characters.', 'contract');
    }
    const changeNames = ['newName', 'manager', 'scope', 'descriptionHtml', 'status', 'extensionMeters', 'pistaMeters', 'sidewalkMeters', 'pavingType', 'neighborhood', 'designer'] as const;
    if (!changeNames.some((key) => input[key] !== undefined)) throw new CongresError('Provide at least one supported project change.', 'contract');
    let formattedDescription: string | undefined;
    if (input.descriptionHtml !== undefined) {
      formattedDescription = sanitizeProjectDescriptionHtml(input.descriptionHtml);
      if (!projectDescriptionLines(formattedDescription).some(Boolean)) {
        throw new CongresError('Formatted project description must contain visible text.', 'contract');
      }
    }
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
      const project = projectId
        ? await readProjectDetailsById(request, projectId, ORIGIN + '/project/project/index')
        : await findUniqueProject(request, projectName!);
      if (projectName && normalizedLabel(project.name) !== normalizedLabel(projectName)) {
        throw new CongresError('The provided project id and title do not identify the same project; no update was sent.', 'contract');
      }
      const formUrl = new URL('/project/project/update?id=' + encodeURIComponent(project.id), ORIGIN);
      const formResult = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(project.id) } });
      assertAuthenticatedPage(formResult, '/project/project/update', 'project update form');
      const form = parseProjectUpdateForm(formResult.html, project.id, project.name);
      const targetName = newName ?? project.name;
      const targetManager = managerName === undefined
        ? form.manager
        : optionForLabel(projectSelectOptions(form.managerSelect), managerName, 'manager');
      let targetScope = form.scope;
      if (managerName !== undefined || scopeName !== undefined) {
        const scopesUrl = new URL('/project/project/get-project-scopes-from-user', ORIGIN);
        scopesUrl.searchParams.set('user_id', targetManager.id);
        const scopesResult = await request(scopesUrl, { headers: { referer: formUrl.href } }, 'json');
        if (scopesResult.url.searchParams.get('user_id') !== targetManager.id) {
          throw new CongresError('Project scope choices resolved for another manager; no update was sent.', 'contract');
        }
        const permittedScopes = projectScopesFromResponse(scopesResult);
        targetScope = optionForLabel(permittedScopes, scopeName ?? form.scope.label, 'scope');
        if (scopeName === undefined && targetScope.id !== form.scope.id) {
          throw new CongresError('The target manager does not have the current project scope; no update was sent.', 'contract');
        }
      }
      if ((managerName !== undefined || scopeName !== undefined) && normalizedLabel(targetScope.label) === normalizedLabel(BANCO_PROJETOS_SECTOR)
        && normalizedLabel(targetManager.label) !== normalizedLabel(BANCO_PROJETOS_MANAGER)) {
        throw new CongresError(`Projects in ${BANCO_PROJETOS_SECTOR} must use ${BANCO_PROJETOS_MANAGER} as manager, regardless of project type.`, 'contract');
      }
      form.fields.set('Project[name]', targetName);
      if (managerName !== undefined) form.fields.set('Project[user_id]', targetManager.id);
      if (scopeName !== undefined) form.fields.set('Project[scope_id]', targetScope.id);
      const oldBody = form.fields.get('Project[body]')!;
      const hasStructuredDescriptionChanges = input.extensionMeters !== undefined || input.pistaMeters !== undefined
        || input.sidewalkMeters !== undefined || input.pavingType !== undefined
        || input.neighborhood !== undefined || input.designer !== undefined;
      let newBody = oldBody;
      if (formattedDescription !== undefined) {
        newBody = projectDescriptionHtmlWithStatus(formattedDescription, input.status ?? form.status);
      }
      if (hasStructuredDescriptionChanges) {
        newBody = updateProjectDescription(newBody, input);
      }
      form.fields.set('Project[body]', newBody);
      if (input.status !== undefined) form.fields.set('Project[status]', optionValue(projectStatusOption(form.statusSelect, input.status)));

      const nameChanged = targetName !== project.name;
      const managerChanged = managerName !== undefined && targetManager.id !== form.manager.id;
      const scopeChanged = scopeName !== undefined && targetScope.id !== form.scope.id;
      const statusChanged = input.status !== undefined && input.status !== form.status;
      const bodyChanged = canonicalProjectBody(oldBody) !== canonicalProjectBody(newBody);
      if (nameChanged || managerChanged || scopeChanged || statusChanged || bodyChanged) {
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

      try {
        const detail = await readProjectDetailsById(request, project.id, formUrl.href);
        const detailDescriptionText = projectDescriptionText(detail.descriptionHtml ?? '');
        if (detail.name !== targetName || (expectedDescription.length > 0
          && (!detailDescriptionText || expectedDescription.some((value) => !normalizedLabel(detailDescriptionText).includes(normalizedLabel(value)))))
          || input.descriptionHtml !== undefined && normalizedLabel(detailDescriptionText) !== normalizedLabel(projectDescriptionText(newBody))) {
          throw new Error('Project detail read-back did not match the requested fields.');
        }

        let verifiedStatus = form.status;
        if (input.status !== undefined || managerName !== undefined || scopeName !== undefined || bodyChanged) {
          const statusFormResult = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(project.id) } });
          assertAuthenticatedPage(statusFormResult, '/project/project/update', 'project status read-back form');
          const statusForm = parseProjectUpdateForm(statusFormResult.html, project.id, targetName);
          if (input.status !== undefined && statusForm.status !== input.status) throw new Error('Project form status read-back did not match.');
          if (managerName !== undefined && normalizedLabel(statusForm.manager.label) !== normalizedLabel(targetManager.label)) {
            throw new Error('Project manager read-back did not match.');
          }
          if (managerName === undefined && statusForm.manager.id !== form.manager.id) throw new Error('Project manager changed unexpectedly.');
          if (scopeName !== undefined && statusForm.scope.id !== targetScope.id) throw new Error('Project scope read-back did not match.');
          if (scopeName === undefined && statusForm.scope.id !== form.scope.id) throw new Error('Project scope changed unexpectedly.');
          if (canonicalProjectBody(statusForm.fields.get('Project[body]') ?? '') !== canonicalProjectBody(newBody)) {
            throw new Error('Project description HTML read-back did not match.');
          }
          verifiedStatus = statusForm.status;
        }
        const updatedFields = [
          ...(input.newName !== undefined ? ['name'] : []),
          ...(managerName !== undefined ? ['manager'] : []),
          ...(scopeName !== undefined ? ['scope'] : []),
          ...(input.descriptionHtml !== undefined ? ['description'] : []),
          ...(input.status !== undefined ? ['status'] : []),
          ...(input.extensionMeters !== undefined ? ['description.extension'] : []),
          ...(input.pistaMeters !== undefined ? ['description.pista'] : []),
          ...(input.sidewalkMeters !== undefined ? ['description.sidewalk'] : []),
          ...(input.pavingType !== undefined ? ['description.pavingType'] : []),
          ...(input.neighborhood !== undefined ? ['description.neighborhood'] : []),
          ...(input.designer !== undefined ? ['description.designer'] : []),
        ];
        return { projectId: project.id, projectName: detail.name, status: verifiedStatus, verified: true, updatedFields };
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

    return this.withAuthenticatedSession(signal, async (request) => {
      const project = await findUniqueProject(request, projectName);
      const formUrl = new URL('/project/project/update?id=' + encodeURIComponent(project.id), ORIGIN);
      const formResult = await request(formUrl, { headers: { referer: ORIGIN + '/project/project/view?id=' + encodeURIComponent(project.id) } });
      assertAuthenticatedPage(formResult, '/project/project/update', 'project tag form');
      const form = parseProjectUpdateForm(formResult.html, project.id, project.name);
      const resolved = resolveProjectTagAssignments(form.tagGroups, input.groups);

      const hasChanges = resolved.some(({ group, selected }) => {
        const before = group.selectedIds.slice().sort();
        const after = selected.map((option) => option.id).sort();
        return before.length !== after.length || before.some((value, index) => value !== after[index]);
      });
      if (hasChanges) {
        setProjectTagAssignments(form.fields, resolved);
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

  async cloneProject(input: ProjectCloneInput, signal?: AbortSignal): Promise<ProjectCloneResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before copying a project.', 'contract');
    const projectName = input.projectName?.trim();
    const copyName = input.copyName?.trim();
    if (!projectName || projectName.length < 2 || projectName.length > 200 || /[\u0000-\u001f\u007f]/.test(projectName)
      || !copyName || copyName.length < 2 || copyName.length > 200 || /[\u0000-\u001f\u007f]/.test(copyName)) {
      throw new CongresError('Provide exact source and new project titles (2–200 plain-text characters).', 'contract');
    }
    if (normalizedLabel(projectName) === normalizedLabel(copyName)) throw new CongresError('The copy must have a different title from its source.', 'contract');
    const startDate = input.startDate === undefined ? undefined : formDate(input.startDate);
    if (input.scope !== undefined && (!input.scope.trim() || input.scope.length > 160 || /[\u0000-\u001f\u007f]/.test(input.scope))) {
      throw new CongresError('Choose a visible project scope from the copy form.', 'contract');
    }

    return this.withAuthenticatedSession(signal, async (request) => {
      const source = await findUniqueProject(request, projectName);
      if ((await findProjectMatches(request, copyName)).length) throw new CongresError('A project with the requested copy title already exists; no copy was made.', 'contract');
      const sourceDetailUrl = new URL('/project/project/view?id=' + encodeURIComponent(source.id), ORIGIN);
      const sourceDetailPage = await request(sourceDetailUrl, { headers: { referer: ORIGIN + '/project/project/index' } });
      assertAuthenticatedPage(sourceDetailPage, '/project/project/view', 'project copy source');
      const sourceDetail = projectDetails(sourceDetailPage.html, source.id);
      const sourceFormUrl = new URL('/project/project/update?id=' + encodeURIComponent(source.id), ORIGIN);
      const sourceFormPage = await request(sourceFormUrl, { headers: { referer: sourceDetailUrl.href } });
      assertAuthenticatedPage(sourceFormPage, '/project/project/update', 'project copy source form');
      const sourceForm = parseProjectUpdateForm(sourceFormPage.html, source.id, source.name);

      const clonePage = await request(new URL('/project/project/clone?id=' + encodeURIComponent(source.id), ORIGIN), {
        headers: { referer: ORIGIN + '/project/project/index' },
      });
      assertAuthenticatedPage(clonePage, '/project/project/clone', 'project copy form');
      const form = parseProjectCloneForm(clonePage.html, source.id);
      const scopeOptions = projectSelectOptions(form.scopeSelect);
      const selectedScope = input.scope ? undefined : selectedOption(form.scopeSelect);
      const scope = input.scope ? optionForLabel(scopeOptions, input.scope, 'scope')
        : selectedScope ? { id: optionValue(selectedScope).trim(), label: bounded(text(selectedScope), 160) } : undefined;
      if (!scope?.id || !scopeOptions.some((option) => option.id === scope.id)) throw new CongresError('The project copy form has no valid selected scope; no copy was sent.', 'contract');
      form.fields.set('CloneForm[name]', copyName);
      form.fields.set('CloneForm[scope_id]', scope.id);
      if (startDate) form.fields.set('CloneForm[start]', startDate);
      for (const name of ['CloneForm[withAttachments]', 'CloneForm[withTaskAttachments]', 'CloneForm[withTaskWeight]', 'CloneForm[withTaskToPanel]']) {
        form.fields.delete(name);
        form.fields.append(name, '0');
      }
      try { await request(form.action, { method: 'POST', body: form.fields, headers: { referer: form.action.href } }); }
      catch { /* A copy may complete before a network error; verify the exact new title before reporting. */ }

      try {
        const copies = await findProjectMatches(request, copyName);
        if (copies.length !== 1) throw new Error('The copied title is absent or duplicated.');
        const copied = copies[0];
        const currentSource = await findUniqueProject(request, projectName);
        if (currentSource.id !== source.id) throw new Error('The source project changed during copying.');
        const copiedDetailPage = await request(new URL('/project/project/view?id=' + encodeURIComponent(copied.id), ORIGIN), { headers: { referer: form.action.href } });
        assertAuthenticatedPage(copiedDetailPage, '/project/project/view', 'project copy read-back');
        const copiedDetail = projectDetails(copiedDetailPage.html, copied.id);
        if (normalizedLabel(copiedDetail.name) !== normalizedLabel(copyName)
          || normalizedLabel(copiedDetail.description ?? '') !== normalizedLabel(sourceDetail.description ?? '')) {
          throw new Error('The copied title or description did not match the source.');
        }
        const copiedFormPage = await request(new URL('/project/project/update?id=' + encodeURIComponent(copied.id), ORIGIN), { headers: { referer: copiedDetailPage.url.href } });
        assertAuthenticatedPage(copiedFormPage, '/project/project/update', 'project copy form read-back');
        const copiedForm = parseProjectUpdateForm(copiedFormPage.html, copied.id, copied.name);
        const mismatchedFields = [
          ...(copiedForm.fields.get('Project[priority]') !== sourceForm.fields.get('Project[priority]') ? ['priority'] : []),
          ...(copiedForm.fields.get('Project[scope_id]') !== scope.id ? ['scope'] : []),
          ...(startDate && copiedForm.fields.get('Project[start]') !== startDate ? ['start'] : []),
        ];
        if (mismatchedFields.length) throw new Error(`FIELDS:${mismatchedFields.join(',')}`);
        const copiedGroups = new Map(copiedForm.tagGroups.map((group) => [normalizedLabel(group.name), group.selected.map(normalizedLabel).sort()]));
        for (const group of sourceForm.tagGroups) {
          const expected = group.selected.map(normalizedLabel).sort();
          const actual = copiedGroups.get(normalizedLabel(group.name));
          if (!actual || expected.length !== actual.length || expected.some((value, index) => value !== actual[index])) {
            throw new Error('The copied project tag assignments did not match the source.');
          }
        }
        return { sourceProjectName: source.name, projectName: copied.name, status: copiedForm.status, verified: true };
      } catch (error) {
        const knownFailure = error instanceof Error && [
          'The copied title is absent or duplicated.',
          'The source project changed during copying.',
          'The copied title or description did not match.',
          'The copied project tag assignments did not match.',
        ].includes(error.message) ? ` ${error.message}` : '';
        const fieldFailure = error instanceof Error && /^FIELDS:(?:priority|scope|start)(?:,(?:priority|scope|start))*$/.test(error.message)
          ? ` Copied form fields differed: ${error.message.slice(7)}.` : '';
        throw new CongresError(`Congres did not confirm the project copy by independent reads.${knownFailure}${fieldFailure} Read both exact titles before trying again.`, 'unavailable');
      }
    });
  }

  async deleteProject(input: ProjectDeleteInput, signal?: AbortSignal): Promise<ProjectDeleteResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before deleting a project.', 'contract');
    const targetName = input.projectName?.trim();
    if (!targetName || targetName.length < 2 || targetName.length > 200 || /[\u0000-\u001f\u007f]/.test(targetName)) {
      throw new CongresError('Provide the exact visible title of the project to delete.', 'contract');
    }

    return this.withAuthenticatedSession(signal, async (request) => {
      const project = await findUniqueProject(request, targetName);
      const listingUrl = new URL(projectIndexPath(targetName, 1), ORIGIN);
      const listing = await request(listingUrl, { headers: { referer: ORIGIN + '/project/project/index' } });
      assertAuthenticatedPage(listing, '/project/project/index', 'project delete action');
      const root = parse(listing.html) as unknown as HtmlNode;
      const links = itemLinks(root, '/project/project/view').filter((link) => {
        const id = rowQueryId(itemRow(link), '/project/project/view') ?? rowQueryId(link, '/project/project/view');
        return id === project.id && normalizedLabel(projectName(link, project.id)) === normalizedLabel(project.name);
      });
      if (links.length !== 1) throw new CongresError('The exact project row no longer has one verified delete action; no deletion was sent.', 'contract');
      const row = itemRow(links[0]);
      const actions = walk(row).filter((node) => ['a', 'button'].includes(node.tagName ?? '') && attr(node, 'data-action') === 'delete');
      if (actions.length !== 1) throw new CongresError('The exact project row no longer has one verified delete action; no deletion was sent.', 'contract');
      const deleteUrl = new URL(attr(actions[0], 'data-url') ?? '', ORIGIN);
      const csrfParam = walk(root).find((node) => node.tagName === 'meta' && attr(node, 'name') === 'csrf-param');
      const csrfToken = walk(root).find((node) => node.tagName === 'meta' && attr(node, 'name') === 'csrf-token');
      const token = csrfToken ? attr(csrfToken, 'content') : undefined;
      if (deleteUrl.origin !== ORIGIN || deleteUrl.protocol !== 'https:' || deleteUrl.pathname !== '/project/project/delete'
        || deleteUrl.searchParams.get('id') !== project.id || !csrfParam || attr(csrfParam, 'content') !== '_csrf' || !token) {
        throw new CongresError('The observed project delete action or CSRF token changed; no deletion was sent.', 'contract');
      }
      try {
        await request(deleteUrl, { method: 'POST', headers: { 'X-CSRF-Token': token, referer: listingUrl.href } }, 'json');
      } catch {
        // A delete may complete before a network or response-shape error; only read-back can resolve it.
      }
      try {
        const remaining = await findProjectMatches(request, targetName);
        if (remaining.length !== 0) throw new Error('The exact project is still visible after delete.');
        return { projectName: project.name, deleted: true, verified: true };
      } catch {
        throw new CongresError('Congres did not confirm project deletion by an independent exact-title search. Read the title before trying again.', 'unavailable');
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

  private async withAuthenticatedSession<T>(signal: AbortSignal | undefined, operation: (request: UpstreamRequest) => Promise<T>, operationTimeoutMs = OPERATION_TIMEOUT_MS): Promise<T> {
    const credentials = configuredCongresCredentials(this.env);
    if (!credentials) throw new CongresError('Configure credenciais Congres válidas no ambiente seguro do servidor.', 'configuration');
    const operationSignal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(operationTimeoutMs)]);
    const jar = new CookieJar();
    const request: UpstreamRequest = async (url, init = {}, expectedType = 'html', maxResponseBytes = MAX_RESPONSE_BYTES, timeoutMs = REQUEST_TIMEOUT_MS, maxRedirects = 3) => {
      let currentUrl = url;
      let currentMethod = (init.method ?? 'GET').toUpperCase();
      let currentBody = init.body;
      for (let redirects = 0; redirects <= 3; redirects++) {
        if (currentUrl.origin !== ORIGIN || currentUrl.protocol !== 'https:') throw new CongresError('Congres redirected outside the configured origin; the observed contract must be reviewed.', 'contract');
        const headers = new Headers(init.headers);
        const fileUploadAjax = currentMethod === 'POST' && currentUrl.pathname === '/attachment/upload';
        headers.set('accept', fileUploadAjax ? 'application/json, text/javascript, */*; q=0.01'
          : expectedType === 'json' ? 'application/json' : expectedType === 'binary' ? '*/*' : 'text/html,application/xhtml+xml');
        headers.set('user-agent', 'congres-mcp/0.1.0');
        if (fileUploadAjax) headers.set('x-requested-with', 'XMLHttpRequest');
        const cookie = jar.header(currentUrl.pathname);
        if (cookie) headers.set('cookie', cookie);
        if (currentMethod === 'POST') {
          headers.set('origin', ORIGIN);
          if (!headers.has('referer')) headers.set('referer', ORIGIN + '/auth/login');
          if (currentBody instanceof URLSearchParams && !headers.has('content-type')) headers.set('content-type', 'application/x-www-form-urlencoded');
        }
        let response: Response;
        try {
          response = await this.fetcher(currentUrl, {
            method: currentMethod,
            headers,
            body: currentBody,
            redirect: 'manual',
            signal: AbortSignal.any([operationSignal, AbortSignal.timeout(timeoutMs)]),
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
          if (!location || redirects >= maxRedirects) throw new CongresError('Congres returned an unexpected redirect. Review the observed login flow.', 'contract');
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
        const normalizedContentType = contentType.toLowerCase().split(';')[0].trim();
        const contentTypeMatches = expectedType === 'json'
          ? normalizedContentType === 'application/json' || normalizedContentType.endsWith('+json')
          : expectedType === 'binary'
            ? Boolean(normalizedContentType) && normalizedContentType !== 'text/html' && normalizedContentType !== 'application/json'
            : normalizedContentType === 'text/html' || normalizedContentType === 'application/xhtml+xml';
        if (!contentTypeMatches) {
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
            if (size > maxResponseBytes) {
              await reader.cancel();
              throw new CongresError('Congres returned a response larger than the configured safety limit.', 'contract');
            }
            chunks.push(value);
          }
        }
        const bytes = Buffer.concat(chunks);
        return { response, url: currentUrl, html: expectedType === 'binary' ? '' : new TextDecoder().decode(bytes), ...(expectedType === 'binary' ? { bytes } : {}) };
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
      'LoginForm[username]': credentials.username,
      'LoginForm[password]': credentials.password,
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
  return configuredCongresCredentials(env) !== undefined;
}
