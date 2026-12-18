import {
  CongresError,
  canonicalProjectBody,
  projectDescriptionHtmlWithStatus,
  projectDescriptionWithStatus,
  sanitizeProjectDescriptionHtml,
  updateProjectDescription,
  type ProjectStatus,
  type ProjectUpdateInput,
  type ProjectTagCatalogMutationInput,
  type ProjectTagCatalogMutationResult,
  type ProjectOccurrenceResult,
  type TaskAuxiliaryActionResult,
  type ReferenceCatalogMutationInput,
  type ReferenceCatalogMutationResult,
  type MailTemplateMutationInput,
  type MailTemplateMutationResult,
  type ProjectTagFields,
  type TagCatalog,
  type TagCatalogModule,
  type ReferenceCatalog,
  type MailTemplateCatalog,
  type PageStructure,
  downloadProjectFileSource,
  validatedProjectFileSourceUrl,
} from './congres.ts';
import { createHash } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EnvHttpProxyAgent, fetch as undiciFetch, type Dispatcher } from 'undici';
import { currentMcpUserRequestContext } from './mcp-request-context.ts';

const ORIGIN = 'https://imbituba.congres.com.br';
const REQUEST_TIMEOUT_MS = 8_000;
const OPERATION_TIMEOUT_MS = 28_000;
const MAX_RESPONSE_BYTES = 4_000_000;
const MAX_ATTACHMENT_BYTES = 100_000_000;
const MAX_RESPONSE_HEADER_BYTES = 64 * 1024;
const MAX_REDIRECTS = 4;
const SESSION_CACHE_TTL_MS = 5 * 60_000;
const FILE_REQUEST_TIMEOUT_MS = 180_000;
const FILE_OPERATION_TIMEOUT_MS = 285_000;

type ObjectValue = Record<string, unknown>;
type Fetcher = (input: string | URL, init?: RequestInit) => Promise<Response>;
type V2Page = { component: string; props: ObjectValue; version?: string };
type V2Option = { id: string; label: string };
type V2TagGroup = Omit<TagCatalog['groups'][number], 'tags'> & {
  id: string;
  scopeName: string | null;
  active: boolean;
  untaggedCount: number | null;
  tags: Array<{ id: string | null; name: string; order: number | null; usageCount: number | null }>;
};

type V2ProjectAuxiliaryActionInput =
  | { action: 'share'; projectId: string; canSeeTaskInfo?: boolean; canInteractTask?: boolean; withAttachments?: boolean; withExpiredTasks?: boolean; withFinancialInfo?: boolean; withLogo?: boolean; withManagerContact?: boolean; withManager?: boolean; withNotes?: boolean; confirm: true }
  | { action: 'materialize'; projectId: string; start?: string; end?: string; withAttachments?: boolean; withFinancialInfo?: boolean; withIndex?: boolean; withLogo?: boolean; withManager?: boolean; withNotes?: boolean; withTaskAttachments?: boolean; taskAttributes?: string[]; confirm: true }
  | { action: 'toggle_favorite'; projectId: string; confirm: true }
  | { action: 'revoke_share'; projectId: string; shareLinkId: string; confirm: true };
type V2ProjectAuxiliaryActionResult = { action: V2ProjectAuxiliaryActionInput['action']; projectId: string; submitted: true; verified: boolean; changedFields: string[]; shareLinkId?: string };
type V2TaskAuxiliaryActionInput =
  | { action: 'pick'; taskId: string; taskName: string; confirm: true }
  | { action: 'upload_attachment'; taskId: string; taskName: string; fileName: string; contentBase64: string; mimeType?: string; confirm: true }
  | { action: 'send_email'; taskId: string; taskName?: string; to: string[]; subject: string; body: string; confirm: true };
type Session = { jar: CookieJar; csrfToken: string; inertiaVersion: string; expiresAt: number };
type V2MutationMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type V2MutationResult = { status: number; finalPath: string; response?: ObjectValue };
type V2BinaryResult = { bytes: Uint8Array; contentType: string; contentDisposition: string | null; finalPath: string };
type SessionCacheEntry = { session?: Session; pending?: Promise<Session> };
export type CongresV2Credentials = { username: string; password: string };
const defaultDispatcher = new EnvHttpProxyAgent({ maxHeaderSize: MAX_RESPONSE_HEADER_BYTES });

function credentialsSessionKey(username: string, password: string): string {
  return createHash('sha256').update(username).update('\0').update(password).digest('hex');
}

export function createV2Fetcher(dispatcher: Dispatcher = defaultDispatcher): Fetcher {
  return (input, init) => undiciFetch(input, { ...init, dispatcher } as Parameters<typeof undiciFetch>[1]) as unknown as Promise<Response>;
}
const v2Fetcher = createV2Fetcher();

export type V2PageResult<T> = {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
  items: T[];
};

export type V2ProjectSummary = {
  projectId: string;
  number: number;
  title: string;
  sector: string | null;
  managerName: string | null;
  status: string | null;
  priority: string | null;
  year: number | null;
  progress: number | null;
  strategicIndicator?: string | null;
};

export type V2ProjectCloneOptions = {
  projectId: string;
  projectName: string;
  targetScopes: string[];
  defaultScope: string | null;
  defaultStartDate: string;
  formFields: string[];
  cloneOptionsAccessible: true;
};

export type V2MailTemplateFormFields = {
  target: string;
  fields: string[];
  scopes: string[];
  types: Array<{ value: string; label: string }>;
  clipCount: number;
  canSelectGlobal: boolean;
};

export type V2MailTemplateDetails = {
  templateId: string;
  target: string;
  name: string;
  subject: string;
  bodyHtml: string;
  replyTo: string | null;
  type: string;
  recursive: boolean;
  scope: string | null;
  fixed: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canClone: boolean;
};

export type V2PerformanceModelSummary = {
  modelId: string;
  name: string;
  active: boolean | null;
  recurrence: string | null;
  indicatorCount: number | null;
  lastScore: number | null;
  lastScorePeriod: string | null;
};

export type V2PerformanceIndicator = {
  indicatorId: string;
  name: string;
  area: string | null;
  subarea: string | null;
  sector: string | null;
  score: number | null;
  compareScore: number | null;
  value: number | string | null;
  valueLabel: string | null;
  unit: string | null;
  weight: number | null;
  hasTarget: boolean | null;
};

export type V2PerformanceDashboard = {
  models: V2PerformanceModelSummary[];
  totalModels: number;
  modelsTruncated: boolean;
  selectedModel: V2PerformanceModelSummary | null;
  score: number | null;
  compareScore: number | null;
  totalIndicators: number | null;
  indicatorOffset: number;
  indicators: V2PerformanceIndicator[];
  indicatorsTruncated: boolean;
};

export type V2ProjectDetails = {
  projectId: string;
  number: number;
  title: string;
  sector: string | null;
  managerName: string | null;
  status: string | null;
  priority: string | null;
  start: string | null;
  expectedEnd: string | null;
  end: string | null;
  year: number | null;
  strategicIndicator: string | null;
  description: unknown;
  tags: string[];
  permissions: Record<string, boolean>;
};

export type V2ProjectStep = { stepId: string; name: string };
export type V2ProjectSteps = {
  projectId: string;
  projectName: string;
  canUpdate: boolean;
  steps: V2ProjectStep[];
};
export type V2ProjectStepMutationInput =
  | { action: 'create'; projectId: string; projectName: string; stepName: string; confirm: true }
  | { action: 'rename'; projectId: string; projectName: string; stepId: string; newName: string; confirm: true }
  | { action: 'reorder'; projectId: string; projectName: string; stepIds: string[]; confirm: true };
export type V2ProjectStepMutationResult = {
  action: V2ProjectStepMutationInput['action'];
  projectId: string;
  projectName: string;
  verified: true;
  stepId?: string;
  stepName?: string;
  orderedStepIds?: string[];
};

export type V2ProjectFiles = {
  projectId: string;
  projectName: string;
  files: Array<{ id: string; displayName: string; sizeBytes: null; previewType: null; createdAt: string | null }>;
  acceptedExtensions: string[];
  maxFileSizeKB: number | null;
  maxFileSizeBytes: number | null;
  maxFileCount: number | null;
  mcpUploadLimitBytes: number;
  mcpTransferLimitBytes: number;
};

export type V2ProjectFileDownload = {
  projectId: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  bytes: Uint8Array;
};

export type V2ProjectFileDeleteResult = { projectId: string; projectName: string; fileId: string; deleted: true; verified: true };

export type V2ProjectFileUploadInput = {
  projectId: string;
  fileName: string;
  contentBase64?: string;
  sourceUrl?: string;
  mimeType?: string;
  confirm: true;
};

export type V2ProjectFileUploadResult = {
  projectId: string;
  projectName: string;
  fileId: string;
  fileName: string;
  displayName: string;
  sizeBytes: number;
  uploaded: true;
  verified: true;
};

export type V2ProjectMutationResult = {
  projectId: string;
  projectName: string;
  status: ProjectStatus | null;
  priority: string | null;
  sector: string | null;
  managerName: string | null;
  verifiedFields: string[];
};

export type V2TaskSummary = {
  taskId: string;
  number: number;
  title: string;
  status: string | null;
  priority: string | null;
  projectName: string | null;
  sourceScope: string | null;
  destinationScope: string | null;
  deadline: string | null;
};

export type V2TaskDetails = V2TaskSummary & {
  description: string | null;
  permissions: Record<string, boolean>;
};

export type V2TaskMutationResult = {
  taskId: string;
  taskName: string;
  status: string | null;
  priority: string | null;
  verified: true;
  updatedFields: string[];
};

export type V2TaskCreateResult = {
  taskId: string;
  taskName: string;
  created: true;
  status: string | null;
  priority: string | null;
  verifiedFields: string[];
};

export type V2PersonalTaskCreateResult = { taskId: string; taskName: string; created: true; verified: true };
export type V2RoutineRecord = {
  routineId: string;
  name: string;
  scope: string | null;
  active: boolean;
  shared: boolean;
  itemCount: number | null;
  assigneeCount: number | null;
};
export type V2RoutineCatalog = V2PageResult<V2RoutineRecord>;
export type V2RoutineMutationInput =
  | { action: 'create'; routineName: string; scope: string; confirm: true }
  | { action: 'clone'; routineId: string; routineName: string; targetScope: string; confirm: true }
  | { action: 'update'; routineId: string; routineName: string; newName?: string; active?: boolean; shared?: boolean; confirm: true }
  | { action: 'delete'; routineId: string; routineName: string; confirm: true };
export type V2RoutineMutationResult = {
  action: V2RoutineMutationInput['action'];
  routineId: string;
  routineName: string;
  scope: string | null;
  verified: true;
  updatedFields: string[];
};

export type V2UserSummary = {
  userId: string;
  name: string;
  sector: string | null;
  situation: string | null;
  neverLogged: boolean | null;
  lastActivityAt: string | null;
  lastAccessVisible: boolean;
  mcpAccess: string | boolean | null;
};

export type V2AuditChangeField = { key: string | null; field: string | null; kind: string | null };
export type V2AuditHistoryEntry = {
  historyId: string;
  target: string | null;
  createdAt: string | null;
  author: string | null;
  type: 'change' | 'event' | 'other';
  changedFields: V2AuditChangeField[];
  eventKey: string | null;
  eventDetail: string | null;
};
export type V2AuditHistoryPage = V2PageResult<V2AuditHistoryEntry>;
export type V2UserChangeCount = {
  userId: string;
  totalRecords: number;
  changeCount: number;
  eventCount: number;
  otherCount: number;
  scannedRecords: number;
  scannedPages: number;
  totalPages: number;
  countComplete: boolean;
  recordsConsistent: boolean;
  targets: Array<{ target: string; count: number }>;
};
export type V2UserProjectChangeCheck = {
  userId: string;
  projectId: string;
  userName: string;
  changed: boolean;
  matchingChangeCount: number;
  completeScan: boolean;
  scannedPages: number;
  totalPages: number;
  matchedBy: 'exact_normalized_display_name';
  identityVerified: false;
  matches: Array<{ historyId: string; createdAt: string | null; changedFields: V2AuditChangeField[] }>;
};

export type V2UserDetails = {
  userId: string;
  name: string;
  identifier: string | null;
  email: string | null;
  sector: string | null;
  situation: string | null;
  neverLogged: boolean | null;
  lastActivityAt: string | null;
  canViewCpf: boolean;
  canViewLastAccess: boolean;
  phone: unknown;
  cellphone: unknown;
  role: string | null;
  roleExtra: string | null;
  city: string | null;
  birthday: string | null;
  advisorName: string | null;
  advisorEmail: string | null;
  advisorCellphone: string | null;
  notes: string | null;
  permissions: Record<string, boolean>;
};

export type V2UserMutationResult = {
  userId: string;
  name: string;
  updatedField: string;
  verified: true;
};

export type V2UserPermissionCatalog = {
  userId: string;
  currentModule: string | null;
  modules: Array<{
    module: 'calendar' | 'task' | 'project' | 'performance';
    name: string;
    total: number;
    hiddenCount: number;
    visible: boolean;
    page: number | null;
    perPage: number | null;
    totalPages: number | null;
    roleOptions: Array<{ value: string; label: string }>;
    extraKeysByRole: Record<string, string[]>;
    extraOptions: Record<string, Array<{ value: string; label: string }>>;
    entries: Array<{
      permissionId: string;
      module: 'calendar' | 'task' | 'project' | 'performance';
      scope: string | null;
      parentScope: string | null;
      role: string | null;
      roleValue: number | null;
      canEdit: boolean;
      canDelete: boolean;
      extra: Record<string, string | number | boolean | string[]>;
    }>;
  }>;
};

export type V2UserPermissionModule = 'calendar' | 'task' | 'project' | 'performance';
export type V2UserManagerOptions = {
  modules: Array<{
    module: V2UserPermissionModule;
    name: string;
    roleOptions: Array<{ value: string; label: string }>;
    extraKeysByRole: Record<string, string[]>;
    extraOptions: Record<string, Array<{ value: string; label: string }>>;
  }>;
};
export type V2ScopeFilterResult = { page: 'project_dashboard'; scope: string; changed: boolean; verified: true };

export type V2UserPermissionUpdateInput = {
  userId: string;
  userName: string;
  permissionId: string;
  module: 'calendar' | 'task' | 'project' | 'performance';
  field: string;
  value: string;
  confirm: true;
};
export type V2UserPermissionUpdateResult = {
  userId: string;
  permissionId: string;
  module: 'calendar' | 'task' | 'project' | 'performance';
  field: string;
  value: string;
  verified: true;
};

export type V2UserAdminActionInput =
  | { action: 'delete_permission'; userId: string; userName: string; permissionId: string; module: 'calendar' | 'task' | 'project' | 'performance'; confirm: true }
  | { action: 'inactivate_user' | 'reactivate_user' | 'grant_client_admin' | 'revoke_client_admin' | 'mark_key_person' | 'unmark_key_person' | 'grant_mcp_access' | 'revoke_mcp_access' | 'send_credentials'; userId: string; userName: string; confirm: true };
export type V2UserAdminActionResult = {
  action: V2UserAdminActionInput['action'];
  userId: string;
  userName: string;
  submitted: true;
  verified: boolean;
  verification: 'readback' | 'upstream_response';
  changedFields: string[];
};

export type V2OwnProfileMutationResult = {
  updatedFields: Array<'name' | 'phone' | 'cellphone' | 'advisorName' | 'advisorEmail' | 'advisorCellphone' | 'birthday' | 'notes'>;
  verified: true;
};

export type V2UserCreateResult = {
  userId: string;
  name: string;
  created: true;
  verified: true;
  verifiedFields: string[];
};

export type V2ProjectCreateFields = {
  fields: string[];
  scopes: V2Option[];
  managers: V2Option[];
  statuses: V2Option[];
  priorities: V2Option[];
  tags: V2Option[];
  cities: V2Option[];
  years: V2Option[];
  indicators: V2Option[];
  totalOptions: Record<string, number>;
  truncated: boolean;
};

export type V2TaskCreateFields = {
  fields: string[];
  scopesFrom: V2Option[];
  scopesTo: V2Option[];
  statuses: V2Option[];
  priorities: V2Option[];
  taskTypes: V2Option[];
  recurrenceOptions: string[];
  totalOptions: Record<string, number>;
  truncated: boolean;
};

export type V2UserCreateFields = {
  fields: string[];
  scopes: V2Option[];
  roles: V2Option[];
  totalOptions: Record<string, number>;
  truncated: boolean;
};

export type V2ScopeSummary = {
  scopeId: string;
  name: string;
  parentName: string | null;
  projectCount: number | null;
  taskCount: number | null;
  userCount: number | null;
  canReceiveTasksFromAll: boolean | null;
};

export type V2ScopeCreateFields = { parentScopes: string[] };
export type V2ScopeCreateResult = { scopeName: string; created: true; verified: true };
export type V2ScopeUpdateInput = {
  scopeId: string;
  currentName: string;
  newName?: string;
  canReceiveTasksFromAll?: boolean;
  confirm: true;
};
export type V2ScopeUpdateResult = {
  scopeId: string;
  scopeName: string;
  updatedField: 'name' | 'can_receive_task_from_all';
  verified: true;
};
export type V2TaskEmailOptions = {
  taskId: string;
  taskName: string;
  templates: Array<{ name: string; subject: string }>;
  templateCount: number;
  attachmentCount: number;
  clips: Array<{ label: string; tag: string }>;
  modes: Array<'individual' | 'coletivo'>;
};
export type V2CalendarConfigurationFields = {
  parentScopes: string[];
  levels: string[];
  cities: string[];
  personMatchCount: number | null;
};
export type V2CalendarConfigurationCreateInput = {
  scopeName: string;
  parentScope?: string;
  personName?: string;
  city: string;
  header?: string;
  replyTo?: string;
  level?: string;
  subjectLevel?: string;
  participantsLevel?: string;
  descriptionLevel?: string;
  attachmentsLevel?: string;
  seeInvites?: boolean;
  showBlocks?: boolean;
  seeSharedContacts?: boolean;
  confirm: true;
};
export type V2CalendarConfigurationCreateResult = {
  scopeName: string;
  created: true;
  verified: true;
  submittedFields: string[];
};

export type V2PersonRoleSummary = {
  roleId: string;
  name: string;
  active: boolean | null;
  userCount: number | null;
};

export type V2WorkQueueSummary = {
  recentProjects: number;
  recentTasks: number;
  favoriteTasks: number;
  calendarEvents: number;
  taskDeadlines: number;
  hasMoreFavorites: boolean;
};

export type V2WorkOverview = {
  projects: V2PageResult<V2ProjectSummary>;
  tasks: V2PageResult<V2TaskSummary>;
  queue: V2WorkQueueSummary;
};

export type V2GlobalSearchResult = {
  query: string;
  projects: Array<{ id: string; name: string }>;
  tasks: Array<{ id: string; title: string }>;
  truncated: { projects: boolean; tasks: boolean };
  otherResultCounts: { events: null; minutes: null };
};

type RequestResult = { response: Response; body: string; bytes: Uint8Array; url: URL };

class CookieJar {
  private readonly values = new Map<string, { value: string; path: string }>();

  add(headers: Headers): void {
    const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
    const values = getSetCookie?.call(headers) ?? splitCombinedCookies(headers.get('set-cookie') ?? '');
    for (const header of values) {
      const parts = header.split(';');
      const first = parts.shift()?.trim() ?? '';
      const equals = first.indexOf('=');
      if (equals < 1) continue;
      const name = first.slice(0, equals).trim();
      const value = first.slice(equals + 1).trim();
      const path = parts.map((part) => part.trim()).find((part) => /^path=/i.test(part))?.slice(5) || '/';
      this.values.set(name, { value, path });
    }
  }

  header(pathname: string): string {
    return [...this.values]
      .filter(([, cookie]) => pathname.startsWith(cookie.path.endsWith('/') ? cookie.path : `${cookie.path}/`) || pathname === cookie.path)
      .map(([name, cookie]) => `${name}=${cookie.value}`)
      .join('; ');
  }

  get(name: string): string | undefined {
    return this.values.get(name)?.value;
  }
}

function splitCombinedCookies(value: string): string[] {
  return value ? value.split(/,(?=\s*[^;,=]+=[^;,]*)/) : [];
}

function isObject(value: unknown): value is ObjectValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function object(value: unknown): ObjectValue {
  return isObject(value) ? value : {};
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function attachmentNameFromDisposition(value: string | null): string | null {
  if (!value) return null;
  const extended = value.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const quoted = value.match(/filename="([^"]*)"/i)?.[1];
  const plain = value.match(/filename=([^;]+)/i)?.[1]?.trim();
  let name = extended ?? quoted ?? plain;
  if (!name) return null;
  try { name = extended ? decodeURIComponent(name) : name; } catch { return null; }
  name = name.replace(/^"|"$/g, '').replace(/[\\/\u0000-\u001f\u007f]/g, '').trim();
  return name && name.length <= 200 ? name : null;
}

function nullableText(value: unknown): string | null {
  const result = text(value);
  return result?.slice(0, 30_000) ?? null;
}

function positiveInteger(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function nonNegativeIntegerOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

function optionLabel(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  const row = object(value);
  return text(row.name) ?? text(row.label) ?? text(row.title) ?? text(row.text);
}

function optionId(value: unknown): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  const row = object(value);
  return text(row.id) ?? text(row.uuid) ?? text(row.value);
}

function normalized(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR');
}

function optionsFrom(value: unknown): V2Option[] {
  return array(value).flatMap((item) => {
    const id = optionId(item);
    const label = optionLabel(item);
    return id && label ? [{ id, label: label.slice(0, 300) }] : [];
  });
}

function lookupOptionsFromText(body: string, field: string): V2Option[] {
  let parsed: unknown;
  try { parsed = JSON.parse(body) as unknown; }
  catch { throw new CongresError(`The V2 ${field} lookup returned invalid JSON.`, 'contract'); }
  const rows = Array.isArray(parsed) ? parsed : array(object(parsed).data);
  if (rows.length > 500) throw new CongresError(`The V2 ${field} lookup exceeded the safe option limit.`, 'contract');
  const options = rows.flatMap((value) => {
    const row = object(value);
    const id = text(row.uuid);
    const label = text(row.name);
    return id && isUuid(id) && label ? [{ id, label: label.slice(0, 300) }] : [];
  });
  if (options.length !== rows.length) throw new CongresError(`A V2 ${field} option did not match the observed UUID/name schema.`, 'contract');
  return options;
}

function calendarCreateForm(value: ObjectValue): { parents: V2Option[]; levels: V2Option[] } {
  const rules = object(value.validationRules);
  const required = ['name', 'parent_uuid', 'city_uuid', 'level', 'subject_level', 'participants_level', 'description_level', 'attachments_level', 'show_blocks', 'see_shared_contacts'];
  if (required.some((field) => !Array.isArray(rules[field]) || !array(rules[field]).some((rule) => text(object(rule).rule) === 'required'))) {
    throw new CongresError('The V2 calendar creation validation rules changed; no configuration was created.', 'contract');
  }
  const parentRows = array(value.parents);
  const levelRows = array(value.levels);
  const parents = optionsFrom(parentRows);
  const levels = optionsFrom(levelRows);
  if (!parentRows.length || parentRows.length > 500 || parents.length !== parentRows.length || parents.some((option) => !isUuid(option.id))
    || levelRows.length !== 5 || levels.length !== levelRows.length || !levels.some((option) => option.id === '0' && normalized(option.label) === normalized('Nenhum'))
    || levels.some((option) => !/^\d{1,4}$/.test(option.id))) {
    throw new CongresError('The V2 calendar creation options changed or are ambiguous; no configuration was created.', 'contract');
  }
  return { parents, levels };
}

type V2CalendarStructureEntry = { uuid: string; name: string; parentUuid: string | null };

function calendarStructureEntries(page: V2Page): V2CalendarStructureEntry[] {
  if (page.component !== 'Admin/CalendarStructure/Show' || !Array.isArray(page.props.structure)) {
    throw new CongresError('The V2 calendar structure page changed; no calendar configuration was read.', 'contract');
  }
  const rows = array(page.props.structure);
  if (rows.length > 5_000) throw new CongresError('The V2 calendar structure exceeded the safe read limit.', 'contract');
  const entries = rows.map((value) => {
    const row = object(value);
    const uuid = text(row.uuid);
    const name = text(row.name);
    if (!Object.hasOwn(row, 'parent_uuid')) {
      throw new CongresError('A V2 calendar structure entry did not contain its observed parent field.', 'contract');
    }
    const parentUuid = row.parent_uuid === null ? null : text(row.parent_uuid);
    if (!uuid || !isUuid(uuid) || !name || name.length > 255 || (parentUuid !== null && (!parentUuid || !isUuid(parentUuid)))) {
      throw new CongresError('A V2 calendar structure entry did not match the observed UUID/name/parent schema.', 'contract');
    }
    return { uuid, name, parentUuid };
  });
  if (new Set(entries.map(({ uuid }) => uuid)).size !== entries.length) {
    throw new CongresError('The V2 calendar structure contains duplicate identifiers.', 'contract');
  }
  return entries;
}

function calendarUuidFromMutation(result: V2MutationResult): string | null {
  const response = object(result.response);
  const agenda = object(response.agenda);
  const data = object(response.data);
  const candidate = text(response.uuid) ?? text(response.id) ?? text(agenda.uuid) ?? text(data.uuid) ?? text(data.id);
  return candidate && isUuid(candidate) ? candidate : null;
}

function resolveOptionId(options: unknown, requested: string, field: string): string {
  const needle = normalized(requested);
  const matches = array(options).filter((item) => {
    const label = optionLabel(item);
    const id = optionId(item);
    return label !== null && normalized(label) === needle || id !== null && normalized(id) === needle;
  });
  if (matches.length !== 1) throw new CongresError(`The requested ${field} is not a unique option available to this account. Read the current form options and use an exact label or ID.`, 'contract');
  const id = optionId(matches[0]);
  if (!id) throw new CongresError(`The current ${field} option has no usable identifier.`, 'contract');
  return id;
}

function projectStatusCode(value: string | null): ProjectStatus | null {
  const token = normalized(value ?? '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (['draft', 'rascunho', 'em_elaboracao'].includes(token)) return 'draft';
  if (['not_started', 'nao_iniciado', 'nao_iniciada', 'pendente'].includes(token)) return 'not_started';
  if (['in_progress', 'em_andamento', 'em_execucao'].includes(token)) return 'in_progress';
  if (['interrupted', 'interrompido', 'interrompida', 'suspenso', 'suspensa'].includes(token)) return 'interrupted';
  if (['finished', 'finalizado', 'finalizada', 'concluido', 'concluida', 'entregue'].includes(token)) return 'finished';
  if (['archived', 'arquivado', 'arquivada'].includes(token)) return 'archived';
  return null;
}

function priorityCode(value: string | null): 'low' | 'normal' | 'high' | null {
  const token = normalized(value ?? '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (['low', 'baixa', 'baixo'].includes(token)) return 'low';
  if (['normal', 'media', 'medio', 'medium'].includes(token)) return 'normal';
  if (['high', 'alta', 'alto'].includes(token)) return 'high';
  return null;
}

function taskStatusCode(value: string | null): string | null {
  const token = normalized(value ?? '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (['not_started', 'nao_iniciado', 'nao_iniciada'].includes(token)) return 'not_started';
  if (['in_progress', 'em_andamento', 'em_execucao'].includes(token)) return 'in_progress';
  if (['pending', 'pendente'].includes(token)) return 'pending';
  if (['ready_for_acceptance', 'aguardando_aceitacao', 'pronto_para_aceitacao'].includes(token)) return 'ready_for_acceptance';
  if (['accepted', 'aceito', 'aceita', 'homologado', 'homologada'].includes(token)) return 'accepted';
  if (['archived', 'arquivado', 'arquivada'].includes(token)) return 'archived';
  if (['discontinued', 'descontinuado', 'descontinuada'].includes(token)) return 'discontinued';
  return null;
}

function resolveSemanticOptionId(options: unknown, requested: string, field: string, map: (label: string | null) => string | null): string {
  const matches = array(options).filter((item) => {
    const id = optionId(item);
    const label = optionLabel(item);
    return id === requested || Boolean(label && normalized(label) === normalized(requested)) || map(label) === requested;
  });
  if (matches.length !== 1) throw new CongresError(`The requested ${field} is not a unique option available to this account. Read the current V2 form options and use an exact label or identifier.`, 'contract');
  const id = optionId(matches[0]);
  if (!id) throw new CongresError(`The current ${field} option has no usable identifier.`, 'contract');
  return id;
}

function recordName(value: unknown): string | null {
  if (typeof value === 'string') return value;
  return text(object(value).name) ?? text(object(value).label);
}

function projectIndicatorName(project: ObjectValue): string | null {
  if (!Object.hasOwn(project, 'indicator')) throw new CongresError('The V2 project detail omitted the observed indicator field.', 'contract');
  const value = project.indicator;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 300 || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new CongresError('The V2 project indicator changed its observed plain-text shape.', 'contract');
  }
  return value.trim() || null;
}

function optionMappedLabel(value: unknown, options: unknown): string | null {
  const id = optionId(value);
  if (id) {
    const match = array(options).find((item) => optionId(item) === id);
    if (match) return optionLabel(match);
  }
  const direct = recordName(value);
  if (direct) return direct;
  return text(value);
}

function permissionMap(value: unknown): Record<string, boolean> {
  return Object.fromEntries(Object.entries(object(value)).filter(([, flag]) => typeof flag === 'boolean')) as Record<string, boolean>;
}

function permissionChoiceOptions(value: unknown): Array<{ value: string; label: string }> {
  const entries = Array.isArray(value) ? value.map((entry, index) => [String(index), entry] as const) : Object.entries(object(value));
  return entries.flatMap(([choice, label]) => {
    const labelText = typeof label === 'string' ? label : recordName(label);
    return labelText && choice.length <= 128 && labelText.length <= 256
      ? [{ value: choice, label: labelText }]
      : [];
  }).slice(0, 100);
}

function parseV2UserPermissionCatalog(userId: string, response: ObjectValue): V2UserPermissionCatalog {
  const byModule = object(response.permissionsByModule);
  const modules = (['calendar', 'task', 'project', 'performance'] as const).flatMap((module) => {
    const source = object(byModule[module]);
    if (!Object.keys(source).length) return [];
    const permissions = source.permissions;
    const visible = isObject(permissions) && Array.isArray(permissions.data);
    const meta = object(object(permissions).meta);
    const roleOptionsRaw = object(source.roleOptions);
    const roleOptions = permissionChoiceOptions(roleOptionsRaw);
    const extraKeysByRole = Object.fromEntries(Object.entries(object(source.extraKeysByRole)).flatMap(([role, keys]) =>
      Array.isArray(keys) && keys.every((key) => typeof key === 'string' && /^[a-z][a-z0-9_]{0,63}$/i.test(key))
        ? [[role, keys.slice(0, 40) as string[]]]
        : [],
    ));
    const extraOptions = Object.fromEntries(Object.entries(object(source.extraOptions)).map(([key, choices]) => [key, permissionChoiceOptions(choices)]));
    const entries = visible ? array(object(permissions).data).slice(0, 100).map((item) => {
      const row = object(item);
      const permissionId = text(row.uuid);
      if (!permissionId || !isUuid(permissionId)) throw new CongresError('The V2 permission record has no valid UUID for its observed inline editor.', 'contract');
      const extra: Record<string, string | number | boolean | string[]> = {};
      for (const [key, value] of Object.entries(object(row.extra)).slice(0, 30)) {
        if (!/^[a-z][a-z0-9_]{0,63}$/i.test(key)) continue;
        if (typeof value === 'string' && value.length <= 256) extra[key] = value;
        else if (typeof value === 'number' && Number.isFinite(value)) extra[key] = value;
        else if (typeof value === 'boolean') extra[key] = value;
        else if (Array.isArray(value) && value.length <= 20 && value.every((entry) => typeof entry === 'string' && entry.length <= 256)) extra[key] = value as string[];
      }
      const roleKey = row.role === null || row.role === undefined ? '' : String(row.role);
      const numericRole = typeof row.role === 'number' ? row.role : Number(row.role);
      return {
        permissionId,
        module,
        scope: nullableText(row.scope_name),
        parentScope: nullableText(row.scope_parent_name),
        role: text(roleOptionsRaw[roleKey]),
        roleValue: Number.isSafeInteger(numericRole) ? numericRole : null,
        canEdit: row.can_edit === true,
        canDelete: row.can_delete === true,
        extra,
      };
    }) : [];
    return [{
      module,
      name: text(source.moduleLabel) ?? module,
      total: nonNegativeIntegerOrNull(source.total) ?? nonNegativeIntegerOrNull(meta.total) ?? 0,
      hiddenCount: nonNegativeIntegerOrNull(source.hiddenCount) ?? 0,
      visible,
      page: nonNegativeIntegerOrNull(meta.current_page),
      perPage: nonNegativeIntegerOrNull(meta.per_page),
      totalPages: nonNegativeIntegerOrNull(meta.last_page),
      roleOptions,
      extraKeysByRole,
      extraOptions,
      entries,
    }];
  });
  if (!modules.length) throw new CongresError('Congres returned no recognized user permission modules.', 'contract');
  return { userId, currentModule: nullableText(response.module), modules };
}

function yearFrom(value: unknown): number | null {
  const date = text(value);
  const match = date?.match(/(?:^|\D)(20\d{2})(?:\D|$)/);
  return match ? Number(match[1]) : null;
}

function extractPage(html: string): V2Page | null {
  const match = html.match(/<script\b(?=[^>]*\bdata-page(?:[=\s>]))[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as unknown;
    if (!isObject(parsed) || typeof parsed.component !== 'string' || !isObject(parsed.props)) return null;
    return { component: parsed.component, props: parsed.props, version: text(parsed.version) ?? undefined };
  } catch {
    return null;
  }
}

function csrfFrom(html: string): string | null {
  return html.match(/<meta[^>]+name=["']csrf-token["'][^>]+content=["']([^"']+)/i)?.[1]
    ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']csrf-token["']/i)?.[1]
    ?? null;
}

function safeDecode(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

function pageCollection(page: V2Page, key: string): { rows: unknown[]; meta: ObjectValue } {
  const value = object(page.props[key]);
  if (!Array.isArray(value.data) || !isObject(value.meta)) {
    throw new CongresError('Congres returned a list without the observed data and pagination structure.', 'contract');
  }
  return { rows: value.data, meta: value.meta };
}

function pageResult<T>(meta: ObjectValue, items: T[]): Omit<V2PageResult<T>, 'items'> & { items: T[] } {
  const page = positiveInteger(meta.current_page, 1);
  const perPage = positiveInteger(meta.per_page, items.length || 1);
  const total = positiveInteger(meta.total, 0);
  const totalPages = positiveInteger(meta.last_page, total === 0 ? 1 : Math.ceil(total / Math.max(perPage, 1)));
  return { page, perPage, total, totalPages, hasMore: page < totalPages, items };
}

function auditPlainText(value: unknown, maxLength: number): string | null {
  const valueText = text(value);
  return valueText?.replace(/[<>\u0000-\u001f\u007f]/g, ' ').slice(0, maxLength) ?? null;
}

function parseAuditHistoryPage(value: ObjectValue, requestedPage: number): V2AuditHistoryPage {
  const rows = value.data;
  const meta = object(value.meta);
  if (!Array.isArray(rows) || !isObject(value.meta)) throw new CongresError('Congres history did not match the observed data/meta page contract.', 'contract');
  if (positiveInteger(meta.current_page, 0) !== requestedPage) throw new CongresError('Congres history returned a different page than requested.', 'contract');
  const items = rows.slice(0, 100).map((item): V2AuditHistoryEntry => {
    const row = object(item);
    const historyId = text(row.uuid);
    if (!historyId || !isUuid(historyId)) throw new CongresError('Congres history contains an entry without its observed UUID.', 'contract');
    const event = object(row.event);
    const type = row.type === 'change' ? 'change' : row.type === 'event' ? 'event' : 'other';
    const changedFields = array(row.changes).slice(0, 50).flatMap((change): V2AuditChangeField[] => {
      const field = object(change);
      const key = auditPlainText(field.key, 160);
      const name = auditPlainText(field.field, 120);
      const kind = auditPlainText(field.kind, 60);
      return key || name || kind ? [{ key, field: name, kind }] : [];
    });
    return {
      historyId,
      target: auditPlainText(row.target, 80),
      createdAt: auditPlainText(row.created_at, 80),
      author: auditPlainText(row.author, 160),
      type,
      changedFields,
      eventKey: auditPlainText(event.key, 120),
      eventDetail: auditPlainText(event.detail, 300),
    };
  });
  return { ...pageResult(meta, items), items };
}

function routineBoolean(value: unknown, field: string): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 0 || value === '0') return false;
  if (value === 1 || value === '1') return true;
  throw new CongresError(`Congres returned an unrecognized routine ${field} value.`, 'contract');
}

function routineCount(row: ObjectValue, countKey: string, arrayKey: string): number | null {
  const count = nonNegativeIntegerOrNull(row[countKey]);
  if (count !== null) return count;
  return Array.isArray(row[arrayKey]) ? array(row[arrayKey]).length : null;
}

function parseRoutinePage(page: V2Page): V2PageResult<V2RoutineRecord> {
  if (page.component !== 'Task/Routines/Index') throw new CongresError('Congres returned a different page than the observed V2 routine index.', 'contract');
  const { rows, meta } = pageCollection(page, 'routines');
  const items = rows.map((value): V2RoutineRecord => {
    const row = object(value);
    const routineId = text(row.uuid);
    const name = text(row.name);
    if (!routineId || !isUuid(routineId) || !name) throw new CongresError('The V2 routine list contains an item without its observed UUID and name.', 'contract');
    return {
      routineId,
      name: name.slice(0, 255),
      scope: nullableText(row.scope_name) ?? recordName(row.scope),
      active: routineBoolean(row.active, 'active'),
      shared: routineBoolean(row.shared, 'sharing mode'),
      itemCount: routineCount(row, 'items_count', 'items'),
      assigneeCount: routineCount(row, 'users_count', 'users'),
    };
  });
  return pageResult(meta, items);
}

function routinePagePath(page: number, perPage: number): string {
  return `/task/routines?${new URLSearchParams({ page: String(page), per_page: String(perPage) }).toString()}`;
}

function setMulti(params: URLSearchParams, key: string, ids: string[]): void {
  for (const id of ids) params.append(`filter[${key}][]`, id);
}

function boundedOptionList(input: unknown, query: string | undefined, limit: number): { options: V2Option[]; total: number; truncated: boolean } {
  let options = optionsFrom(input);
  if (query) {
    const needle = normalized(query);
    options = options.filter((item) => normalized(item.label).includes(needle));
  }
  return { options: options.slice(0, limit), total: options.length, truncated: options.length > limit };
}

function jsonFields(value: unknown): string[] {
  return Object.keys(object(value)).filter((key) => !/(?:password|token|csrf|secret|cookie)/i.test(key)).sort();
}

function boundedDescription(value: unknown): unknown {
  if (typeof value === 'string') return value.slice(0, 30_000);
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value) || isObject(value)) {
    let serialized: string;
    try { serialized = JSON.stringify(value); } catch { return null; }
    if (Buffer.byteLength(serialized) > 30_000) throw new CongresError('The project description exceeds the configured response limit.', 'contract');
    return JSON.parse(serialized) as unknown;
  }
  return null;
}

export class CongresV2Client {
  private readonly fetcher: Fetcher;
  private readonly env: Record<string, string | undefined>;
  private readonly credentials?: CongresV2Credentials;
  private readonly requiresRequestCredentials: boolean;
  private readonly sessionCache = new Map<string, SessionCacheEntry>();

  constructor(fetcher: Fetcher = v2Fetcher, env: Record<string, string | undefined> = process.env, credentials?: CongresV2Credentials) {
    this.fetcher = fetcher;
    this.env = env;
    const requestContext = currentMcpUserRequestContext();
    this.requiresRequestCredentials = requestContext !== undefined;
    this.credentials = requestContext ? requestContext.congresCredentials : credentials;
  }

  async validateCredentials(signal?: AbortSignal): Promise<{ validated: true }> {
    return this.withSession(signal, async (getPage) => {
      await getPage('/dashboard');
      return { validated: true as const };
    });
  }

  async searchProjects(input: {
    query?: string; sector?: string; manager?: string; status?: string; priority?: string;
    year?: string; tag?: string; page: number; perPage: number; includeIndicatorDetails?: boolean;
  }, signal?: AbortSignal): Promise<V2PageResult<V2ProjectSummary>> {
    const includeIndicatorDetails = input.includeIndicatorDetails !== false;
    if (includeIndicatorDetails && input.perPage > 20) {
      throw new CongresError('Project search with indicator details is limited to 20 projects per page; use pagination for more results.', 'contract');
    }
    return this.withSession(signal, async (getPage, getJson) => {
      const first = await getPage('/project/projects');
      const opts = object(first.props.options);
      const params = new URLSearchParams();
      if (input.query) params.set('search', input.query);
      params.set('page', String(input.page));
      params.set('per_page', String(input.perPage));
      for (const [, key, values] of [
        ['sector', 'scope_uuids', input.sector ? [resolveOptionId(opts.scopes, input.sector, 'sector')] : []],
        ['manager', 'manager_uuids', input.manager ? [resolveOptionId(opts.managers, input.manager, 'manager')] : []],
        ['status', 'status', input.status ? [resolveSemanticOptionId(opts.statuses, input.status, 'status', (label) => projectStatusCode(label))] : []],
        ['priority', 'priority', input.priority ? [resolveSemanticOptionId(opts.priorities, input.priority, 'priority', (label) => priorityCode(label))] : []],
        ['year', 'years', input.year ? [resolveOptionId(opts.years, input.year, 'year')] : []],
        ['tag', 'tag_uuids', input.tag ? [resolveOptionId(opts.tags, input.tag, 'tag')] : []],
      ] as const) {
        if (values.length) setMulti(params, key, values);
      }
      const page = await getPage(`/project/projects?${params.toString()}`);
      const collection = pageCollection(page, 'collection');
      const currentOptions = object(page.props.options);
      const items = collection.rows.map((value) => {
        const row = object(value);
        return {
          projectId: text(row.uuid) ?? '',
          number: positiveInteger(row.number, 0),
          title: text(row.name) ?? '',
          sector: recordName(row.scope),
          managerName: recordName(row.manager),
          status: optionMappedLabel(row.status, currentOptions.statuses),
          priority: optionMappedLabel(row.priority, currentOptions.priorities),
          year: yearFrom(row.start),
          progress: finiteNumber(row.progress),
        };
      });
      if (!includeIndicatorDetails) return pageResult(collection.meta, items);
      if (items.length > input.perPage || items.length > 20) {
        throw new CongresError('The V2 project list returned more rows than the requested bounded page.', 'contract');
      }
      const enriched: V2ProjectSummary[] = [];
      for (let offset = 0; offset < items.length; offset += 5) {
        const batch = await Promise.all(items.slice(offset, offset + 5).map(async (item) => {
          if (!isUuid(item.projectId)) throw new CongresError('The V2 project list omitted a valid project UUID.', 'contract');
          const detail = await getJson(`/project/projects/${encodeURIComponent(item.projectId)}/data`);
          const project = object(detail.project);
          if (text(project.uuid) !== item.projectId) throw new CongresError('The V2 project detail did not match its search result UUID.', 'contract');
          return { ...item, strategicIndicator: projectIndicatorName(project) };
        }));
        enriched.push(...batch);
      }
      return pageResult(collection.meta, enriched);
    });
  }

  async getProjectDetails(input: { projectId: string }, signal?: AbortSignal): Promise<V2ProjectDetails> {
    return this.withSession(signal, async (getPage, getJson) => {
      const [listPage, data] = await Promise.all([
        getPage('/project/projects'),
        getJson(`/project/projects/${encodeURIComponent(input.projectId)}/data`),
      ]);
      const project = object(data.project);
      if (text(project.uuid) !== input.projectId) throw new CongresError('Congres returned a project that does not match the requested UUID.', 'contract');
      const form = object(data.form);
      const formProject = object(form.project);
      const options = { ...object(listPage.props.options), ...object(form.options) };
      const rawDescription = project.body ?? formProject.body ?? null;
      const tags = array(project.tags).flatMap((tag) => optionLabel(tag) ? [optionLabel(tag)!] : []);
      const description = boundedDescription(rawDescription);
      return {
        projectId: input.projectId,
        number: positiveInteger(project.number, 0),
        title: text(project.name) ?? '',
        sector: recordName(project.scope),
        managerName: recordName(project.manager),
        status: optionMappedLabel(project.status, options.statuses),
        priority: optionMappedLabel(project.priority, options.priorities),
        start: nullableText(project.start),
        expectedEnd: nullableText(project.end_expected),
        end: nullableText(project.end),
        year: yearFrom(project.start),
        strategicIndicator: projectIndicatorName(project),
        description: typeof description === 'string' ? sanitizeProjectDescriptionHtml(description) : description,
        tags: tags.slice(0, 100),
        permissions: permissionMap(data.permissions),
      };
    });
  }

  async getProjectSteps(input: { projectId: string }, signal?: AbortSignal): Promise<V2ProjectSteps> {
    if (!isUuid(input.projectId)) throw new CongresError('Use a project UUID returned by the V2 project search.', 'contract');
    return this.withSession(signal, async (getPage) => {
      const page = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`);
      const project = object(page.props.project);
      if (page.component !== 'Project/Projects/Show' || text(project.uuid) !== input.projectId) {
        throw new CongresError('Congres returned a different V2 project page than the requested UUID.', 'contract');
      }
      const permissions = object(page.props.permissions);
      if (typeof permissions.update !== 'boolean') throw new CongresError('The V2 project page did not expose the observed update permission.', 'contract');
      const stages = object(page.props.overview).stages;
      if (!Array.isArray(stages) || stages.length > 200) throw new CongresError('The V2 project stage summary changed shape or exceeds the bounded read.', 'contract');
      const steps = stages.map((value) => {
        const row = object(value);
        const stepId = text(row.uuid);
        const name = text(row.name);
        if (!stepId || !isUuid(stepId) || !name) throw new CongresError('The V2 project stage summary omitted its observed UUID or name.', 'contract');
        return { stepId, name };
      });
      if (new Set(steps.map((step) => step.stepId)).size !== steps.length) throw new CongresError('The V2 project stage summary contains duplicate UUIDs.', 'contract');
      return { projectId: input.projectId, projectName: text(project.name) ?? '', canUpdate: permissions.update, steps };
    });
  }

  async manageProjectSteps(input: V2ProjectStepMutationInput, signal?: AbortSignal): Promise<V2ProjectStepMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before changing a V2 project structure.', 'contract');
    if (!isUuid(input.projectId)) throw new CongresError('Use the project UUID returned by the V2 project search.', 'contract');
    if (!input.projectName.trim() || input.projectName.length > 200 || /[\u0000-\u001f\u007f]/.test(input.projectName)) {
      throw new CongresError('Provide the exact project title shown by V2 search.', 'contract');
    }
    const validName = (value: string) => {
      const name = value.trim();
      if (name.length < 2 || name.length > 160 || /[<>\u0000-\u001f\u007f]/.test(name)) throw new CongresError('Provide a plain-text stage name between 2 and 160 characters.', 'contract');
      return name;
    };
    if (input.action === 'rename' && !isUuid(input.stepId)) throw new CongresError('Use a stage UUID returned by congres_get_project_steps.', 'contract');
    if (input.action === 'create') validName(input.stepName);
    if (input.action === 'rename') validName(input.newName);
    if (input.action === 'reorder' && (!input.stepIds.length || input.stepIds.length > 200 || input.stepIds.some((id) => !isUuid(id)))) {
      throw new CongresError('Provide the complete ordered list of current stage UUIDs.', 'contract');
    }

    return this.withSession(signal, async (getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      const read = async (): Promise<V2ProjectSteps> => {
        const page = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`);
        const project = object(page.props.project);
        if (page.component !== 'Project/Projects/Show' || text(project.uuid) !== input.projectId) {
          throw new CongresError('Congres returned a different V2 project page than the requested UUID; inspect before retrying.', 'contract');
        }
        if (normalized(text(project.name) ?? '') !== normalized(input.projectName)) {
          throw new CongresError('The project UUID and exact title do not match; no project structure was changed.', 'contract');
        }
        const permissions = object(page.props.permissions);
        if (typeof permissions.update !== 'boolean') throw new CongresError('The V2 project page did not expose the observed update permission.', 'contract');
        const stages = object(page.props.overview).stages;
        if (!Array.isArray(stages) || stages.length > 200) throw new CongresError('The V2 project stage summary changed shape or exceeds the bounded read.', 'contract');
        const steps = stages.map((value) => {
          const row = object(value);
          const stepId = text(row.uuid);
          const name = text(row.name);
          if (!stepId || !isUuid(stepId) || !name) throw new CongresError('The V2 project stage summary omitted its observed UUID or name.', 'contract');
          return { stepId, name };
        });
        if (new Set(steps.map((step) => step.stepId)).size !== steps.length) throw new CongresError('The V2 project stage summary contains duplicate UUIDs.', 'contract');
        return { projectId: input.projectId, projectName: text(project.name) ?? '', canUpdate: permissions.update, steps };
      };

      const before = await read();
      if (!before.canUpdate) throw new CongresError('The current V2 account cannot update this project structure.', 'unavailable');
      const verifyAfterWrite = async (write: Promise<V2MutationResult>, verify: (after: V2ProjectSteps) => boolean, message: string): Promise<V2ProjectSteps> => {
        let writeError: unknown;
        try { await write; } catch (error) { writeError = error; }
        let after: V2ProjectSteps;
        try { after = await read(); }
        catch { throw new CongresError(`${message} The request may have been submitted; inspect this project before retrying.`, 'unavailable'); }
        if (verify(after)) return after;
        if (writeError) throw new CongresError(`${message} Read-back did not confirm the change. Inspect this project before retrying.`, 'unavailable');
        throw new CongresError(`${message} Read-back did not confirm the requested project state.`, 'unavailable');
      };

      if (input.action === 'create') {
        const stepName = validName(input.stepName);
        if (before.steps.some((step) => normalized(step.name) === normalized(stepName))) throw new CongresError('A stage with this exact name already exists in the project; no duplicate was created.', 'contract');
        const previousIds = new Set(before.steps.map((step) => step.stepId));
        const after = await verifyAfterWrite(
          mutate('POST', `/project/projects/${encodeURIComponent(input.projectId)}/steps`, { name: stepName, parent_uuid: null }),
          (state) => state.steps.filter((step) => !previousIds.has(step.stepId) && normalized(step.name) === normalized(stepName)).length === 1,
          'The V2 stage create request could not be verified.',
        );
        const created = after.steps.filter((step) => !previousIds.has(step.stepId) && normalized(step.name) === normalized(stepName));
        if (created.length !== 1) throw new CongresError('The create request was sent once, but a unique new stage UUID/name was not confirmed. Inspect the project before retrying.', 'unavailable');
        return { action: input.action, projectId: input.projectId, projectName: after.projectName, stepId: created[0]!.stepId, stepName: created[0]!.name, verified: true };
      }

      if (input.action === 'rename') {
        const current = before.steps.find((step) => step.stepId === input.stepId);
        if (!current) throw new CongresError('The stage UUID is not present in this project; no change was sent.', 'contract');
        const newName = validName(input.newName);
        if (before.steps.some((step) => step.stepId !== input.stepId && normalized(step.name) === normalized(newName))) throw new CongresError('Another stage already uses this exact name; no rename was sent.', 'contract');
        if (normalized(current.name) === normalized(newName)) return { action: input.action, projectId: input.projectId, projectName: before.projectName, stepId: current.stepId, stepName: current.name, verified: true };
        const after = await verifyAfterWrite(
          mutate('PATCH', `/project/projects/${encodeURIComponent(input.projectId)}/steps/${encodeURIComponent(input.stepId)}/field`, { field: 'name', value: newName }),
          (state) => state.steps.some((step) => step.stepId === input.stepId && normalized(step.name) === normalized(newName)),
          'The V2 stage rename request could not be verified.',
        );
        const updated = after.steps.find((step) => step.stepId === input.stepId);
        if (!updated || normalized(updated.name) !== normalized(newName)) throw new CongresError('The stage rename request was sent once but its UUID/name read-back did not match. Inspect before retrying.', 'unavailable');
        return { action: input.action, projectId: input.projectId, projectName: after.projectName, stepId: updated.stepId, stepName: updated.name, verified: true };
      }

      const currentIds = before.steps.map((step) => step.stepId);
      if (input.stepIds.length !== currentIds.length || new Set(input.stepIds).size !== input.stepIds.length || currentIds.some((id) => !input.stepIds.includes(id))) {
        throw new CongresError('Reordering requires each current stage UUID exactly once, with no missing or foreign stages.', 'contract');
      }
      if (input.stepIds.every((id, index) => id === currentIds[index])) {
        return { action: input.action, projectId: input.projectId, projectName: before.projectName, orderedStepIds: currentIds, verified: true };
      }
      const after = await verifyAfterWrite(
        mutate('PATCH', `/project/projects/${encodeURIComponent(input.projectId)}/steps/reorder`, { order: input.stepIds }),
        (state) => state.steps.every((step, index) => step.stepId === input.stepIds[index]),
        'The V2 stage reorder request could not be verified.',
      );
      const orderedStepIds = after.steps.map((step) => step.stepId);
      if (orderedStepIds.some((id, index) => id !== input.stepIds[index])) throw new CongresError('The stage reorder request was sent once but the V2 order read-back did not match. Inspect before retrying.', 'unavailable');
      return { action: input.action, projectId: input.projectId, projectName: after.projectName, orderedStepIds, verified: true };
    });
  }

  async getProjectCloneOptions(input: { projectId: string }, signal?: AbortSignal): Promise<V2ProjectCloneOptions> {
    if (!isUuid(input.projectId)) throw new CongresError('Use a project UUID returned by the V2 project search.', 'contract');
    const source = await this.getProjectDetails({ projectId: input.projectId }, signal);
    return this.withSession(signal, async (_getPage, getJson) => {
      const options = await getJson(`/project/projects/${encodeURIComponent(input.projectId)}/clone-options`);
      const defaults = object(options.defaults);
      const scopes = array(options.scopes);
      const rules = object(options.validationRules);
      const defaultScopeId = text(defaults.scope_uuid);
      const defaultStartDate = text(defaults.start);
      const targetScopes = scopes.map((value) => {
        const scope = object(value);
        const id = text(scope.uuid);
        const name = text(scope.name);
        if (!id || !name) throw new CongresError('The V2 project clone options returned an invalid sector option.', 'contract');
        return { id, name };
      });
      if (!targetScopes.length || !defaultScopeId || !defaultStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(defaultStartDate)
        || !['name', 'scope_uuid', 'start'].every((field) => field in rules)) {
        throw new CongresError('The V2 project clone options changed; no form metadata was returned.', 'contract');
      }
      const defaultScope = targetScopes.find((scope) => scope.id === defaultScopeId)?.name;
      if (!defaultScope) throw new CongresError('The V2 project clone default sector is absent from its current options.', 'contract');
      return {
        projectId: input.projectId,
        projectName: source.title,
        targetScopes: targetScopes.map(({ name }) => name),
        defaultScope,
        defaultStartDate,
        formFields: jsonFields(rules),
        cloneOptionsAccessible: true,
      };
    });
  }

  async cloneProject(input: {
    projectId?: string;
    projectName?: string;
    copyName: string;
    startDate?: string;
    scope?: string;
    confirm: true;
  }, signal?: AbortSignal): Promise<{ sourceProjectName: string; projectName: string; status: ProjectStatus; verified: true }> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before cloning a V2 project.', 'contract');
    const copyName = input.copyName.trim();
    if (copyName.length < 2 || copyName.length > 200 || /[\u0000-\u001f\u007f]/.test(copyName)) {
      throw new CongresError('Provide a new project title with 2–200 plain-text characters.', 'contract');
    }
    if (input.projectId !== undefined && !isUuid(input.projectId)) throw new CongresError('Use a project UUID returned by the V2 search.', 'contract');
    const sourceTitle = input.projectName?.trim();
    if (!input.projectId && (!sourceTitle || sourceTitle.length < 2 || sourceTitle.length > 200 || /[\u0000-\u001f\u007f]/.test(sourceTitle))) {
      throw new CongresError('Provide the source project UUID or its exact visible title.', 'contract');
    }
    if (input.startDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) throw new CongresError('Use a valid YYYY-MM-DD start date.', 'contract');
    if (input.scope !== undefined && (!input.scope.trim() || input.scope.length > 160 || /[\u0000-\u001f\u007f]/.test(input.scope))) {
      throw new CongresError('Choose a bounded exact sector name from the current clone form.', 'contract');
    }

    const prepared = await this.withSession(signal, async (getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const sourceId = input.projectId ?? await this.resolveProjectIdByExactTitle(sourceTitle!, signal);
      const [source, options] = await Promise.all([
        this.getProjectDetails({ projectId: sourceId }, signal),
        getJson(`/project/projects/${encodeURIComponent(sourceId)}/clone-options`),
      ]);
      if (sourceTitle && normalized(source.title) !== normalized(sourceTitle)) throw new CongresError('The source project UUID and exact title do not match; no clone was created.', 'contract');
      const defaults = object(options.defaults);
      const validationRules = object(options.validationRules);
      const scopes = array(options.scopes);
      const defaultName = text(defaults.name);
      const defaultScope = text(defaults.scope_uuid);
      const defaultStart = text(defaults.start);
      if (!defaultName || !defaultScope || !defaultStart || !('name' in validationRules) || !('scope_uuid' in validationRules) || !('start' in validationRules)
        || !scopes.length || scopes.some((scope) => !text(object(scope).uuid) || !text(object(scope).name))) {
        throw new CongresError('V2 clone form options or validation fields changed; no clone was created.', 'contract');
      }
      const scopeId = input.scope ? resolveOptionId(scopes, input.scope, 'project sector') : defaultScope;
      if (!scopes.some((scope) => text(object(scope).uuid) === scopeId)) throw new CongresError('The selected clone sector is not available in the current form.', 'contract');
      const start = input.startDate ?? defaultStart;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new CongresError('The V2 clone form returned an invalid start date.', 'contract');
      const exists = await this.searchProjects({ query: copyName, page: 1, perPage: 100, includeIndicatorDetails: false }, signal);
      if (exists.items.some((project) => normalized(project.title) === normalized(copyName))) throw new CongresError('A project with the requested exact copy title already exists; no clone was created.', 'contract');
      return { sourceId, source, scopeId, start, mutate };
    });

    await prepared.mutate('POST', `/project/projects/${encodeURIComponent(prepared.sourceId)}/clone`, {
      name: copyName,
      start: prepared.start,
      scope_uuid: prepared.scopeId,
      with_attachments: false,
      with_task_attachments: false,
      with_task_weight: false,
      with_task_destination: false,
    });

    const copied = await this.searchProjects({ query: copyName, page: 1, perPage: 100, includeIndicatorDetails: false }, signal);
    const exactCopies = copied.items.filter((project) => normalized(project.title) === normalized(copyName));
    if (exactCopies.length !== 1) throw new CongresError('The clone request was sent once, but the exact new project could not be confirmed. Inspect the project list before retrying.', 'unavailable');
    const [after, sourceAfter] = await Promise.all([
      this.getProjectDetails({ projectId: exactCopies[0]!.projectId }, signal),
      this.getProjectDetails({ projectId: prepared.sourceId }, signal),
    ]);
    if (after.projectId === prepared.sourceId || normalized(after.title) !== normalized(copyName)
      || normalized(sourceAfter.title) !== normalized(prepared.source.title)
      || normalized(typeof after.description === 'string' ? after.description : JSON.stringify(after.description ?? null))
        !== normalized(typeof prepared.source.description === 'string' ? prepared.source.description : JSON.stringify(prepared.source.description ?? null))) {
      throw new CongresError('The new project was found, but the independent V2 read-back did not match the source and requested title. Inspect both project UUIDs before retrying.', 'unavailable');
    }
    const status = projectStatusCode(after.status);
    if (!status) throw new CongresError('The cloned project exists, but its current status is outside the supported V2 status map.', 'unavailable');
    return { sourceProjectName: prepared.source.title, projectName: after.title, status, verified: true };
  }

  async addProjectOccurrence(input: { projectId: string; body: string; confirm: true }, signal?: AbortSignal): Promise<ProjectOccurrenceResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before adding a V2 project note.', 'contract');
    if (!isUuid(input.projectId)) throw new CongresError('Use the project UUID returned by the V2 search.', 'contract');
    const body = input.body.trim();
    if (!body || body.length > 2_000 || /[<>\u0000-\u0008\u000b-\u001f\u007f]/.test(body)) {
      throw new CongresError('Use plain-text project note content of 1–2,000 characters.', 'contract');
    }
    const prepared = await this.withSession(signal, async (getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      const page = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`);
      const project = object(page.props.project);
      if (page.component !== 'Project/Projects/Show' || text(project.uuid) !== input.projectId || !text(project.name)) {
        throw new CongresError('The V2 project detail did not match the requested UUID; no note was sent.', 'contract');
      }
      const notes = Array.isArray(page.props.notes) ? array(page.props.notes) : [];
      const existingMatches = notes.filter((note) => normalized(text(object(note).body) ?? '') === normalized(body)).length;
      return { projectName: text(project.name)!, existingMatches, mutate };
    });
    await prepared.mutate('POST', `/project/projects/${encodeURIComponent(input.projectId)}/notes`, { body });
    const after = await this.withSession(signal, async (getPage) => {
      const page = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`);
      const project = object(page.props.project);
      if (page.component !== 'Project/Projects/Show' || text(project.uuid) !== input.projectId) throw new CongresError('The project note was submitted, but the project detail could not be read back.', 'unavailable');
      const notes = Array.isArray(page.props.notes) ? array(page.props.notes) : [];
      return notes.filter((note) => normalized(text(object(note).body) ?? '') === normalized(body)).length;
    });
    if (after !== prepared.existingMatches + 1) throw new CongresError('The note was submitted once, but its persistence could not be confirmed; inspect the project before retrying.', 'unavailable');
    return { projectId: input.projectId, projectName: prepared.projectName, sent: true, verified: true };
  }

  async manageProjectAuxiliaryAction(input: V2ProjectAuxiliaryActionInput, signal?: AbortSignal): Promise<V2ProjectAuxiliaryActionResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before a V2 project action.', 'contract');
    if (!isUuid(input.projectId)) throw new CongresError('Use the project UUID returned by the V2 search.', 'contract');
    return this.withSession(signal, async (getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const readProject = async () => {
        const page = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`);
        const project = object(page.props.project);
        if (page.component !== 'Project/Projects/Show' || text(project.uuid) !== input.projectId || !text(project.name)) {
          throw new CongresError('The V2 project detail did not match the requested UUID.', 'contract');
        }
        return { page, project, name: text(project.name)! };
      };
      const path = `/project/projects/${encodeURIComponent(input.projectId)}`;

      if (input.action === 'toggle_favorite') {
        const before = await readProject();
        const currentFavorite = before.project.is_favorite === true || before.project.favorite === true;
        const targetFavorite = !currentFavorite;
        await mutate(targetFavorite ? 'PUT' : 'DELETE', `/favorites/project/${encodeURIComponent(input.projectId)}`);
        const after = await readProject();
        const verifiedFavorite = after.project.is_favorite === true || after.project.favorite === true;
        if (verifiedFavorite !== targetFavorite) throw new CongresError('The favorite action was sent once but could not be confirmed by the V2 project page.', 'unavailable');
        return { action: input.action, projectId: input.projectId, submitted: true, verified: true, changedFields: ['favorite'] };
      }

      if (input.action === 'share') {
        if (input.withExpiredTasks === true) throw new CongresError('The observed V2 share form has no with-expired-tasks option; no link was created.', 'unavailable');
        const before = await getJson(`${path}/share`);
        if (!Array.isArray(before.links) || typeof before.is_manager !== 'boolean') throw new CongresError('The V2 project share response changed; no share link was created.', 'contract');
        const options = {
          with_logo: input.withLogo ?? true,
          with_notes: input.withNotes ?? true,
          with_financial_info: input.withFinancialInfo ?? false,
          with_manager: input.withManager ?? true,
          with_manager_contact: input.withManagerContact ?? false,
          with_attachments: input.withAttachments ?? false,
          can_see_task_info: input.canSeeTaskInfo ?? true,
          can_interact_task: input.canInteractTask ?? false,
        };
        if (options.can_interact_task && !options.can_see_task_info) throw new CongresError('Task interaction cannot be shared unless task information is also shared.', 'contract');
        await mutate('POST', `${path}/share`, options);
        const after = await getJson(`${path}/share`);
        const oldLinkIds = new Set(array(before.links).map((link) => text(object(link).uuid)).filter((id): id is string => Boolean(id)));
        const addedLinks = array(after.links).filter((link) => {
          const id = text(object(link).uuid);
          return id !== null && !oldLinkIds.has(id);
        });
        if (!Array.isArray(after.links) || array(after.links).length !== array(before.links).length + 1 || addedLinks.length > 1) {
          throw new CongresError('The share request was sent once, but a new share link was not confirmed. Inspect the share panel before retrying.', 'unavailable');
        }
        const shareLinkId = text(object(addedLinks[0]).uuid);
        return { action: input.action, projectId: input.projectId, submitted: true, verified: true, changedFields: Object.keys(options), ...(shareLinkId && isUuid(shareLinkId) ? { shareLinkId } : {}) };
      }

      if (input.action === 'revoke_share') {
        const shareLinkId = input.shareLinkId?.trim();
        if (!shareLinkId || !isUuid(shareLinkId)) throw new CongresError('Use a share link UUID returned by the V2 share list.', 'contract');
        const before = await getJson(`${path}/share`);
        const links = array(before.links);
        if (!links.some((link) => text(object(link).uuid) === shareLinkId)) throw new CongresError('The selected share link does not belong to this project.', 'contract');
        await mutate('POST', `${path}/share/${encodeURIComponent(shareLinkId)}/revoke`);
        const after = await getJson(`${path}/share`);
        if (array(after.links).some((link) => text(object(link).uuid) === shareLinkId)) throw new CongresError('The share link revoke request was sent once but the selected link remains visible.', 'unavailable');
        return { action: input.action, projectId: input.projectId, shareLinkId, submitted: true, verified: true, changedFields: ['shareLink'] };
      }

      if (input.action === 'materialize') {
        const options = await getJson(`${path}/materialize`);
        const defaults = object(options.defaults);
        const rules = object(options.validationRules);
        const fields = ['start', 'end', 'with_logo', 'with_notes', 'with_manager', 'with_index', 'with_financial_info', 'with_attachments', 'with_task_attachments', 'task_attributes'];
        if (fields.some((key) => !(key in defaults)) || !('start' in rules) || !('end' in rules) || !Array.isArray(defaults.task_attributes)) {
          throw new CongresError('The V2 materialize options changed; no project tasks were generated.', 'contract');
        }
        const allowedAttributes = new Set(array(defaults.task_attributes).map((value) => text(value)).filter((value): value is string => Boolean(value)));
        const requestedAttributes = input.taskAttributes ?? array(defaults.task_attributes).flatMap((value) => text(value) ? [text(value)!] : []);
        if (requestedAttributes.some((name) => !allowedAttributes.has(name))) throw new CongresError('One or more materialize task attributes are not available in the current form.', 'contract');
        for (const date of [input.start, input.end]) if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new CongresError('Materialize dates must use YYYY-MM-DD.', 'contract');
        const payload = {
          start: input.start ?? text(defaults.start),
          end: input.end ?? text(defaults.end),
          with_logo: input.withLogo ?? defaults.with_logo === true,
          with_notes: input.withNotes ?? defaults.with_notes === true,
          with_manager: input.withManager ?? defaults.with_manager === true,
          with_index: input.withIndex ?? defaults.with_index === true,
          with_financial_info: input.withFinancialInfo ?? defaults.with_financial_info === true,
          with_attachments: input.withAttachments ?? defaults.with_attachments === true,
          with_task_attachments: input.withTaskAttachments ?? defaults.with_task_attachments === true,
          task_attributes: requestedAttributes,
        };
        await mutate('POST', `${path}/materialize`, payload);
        return { action: input.action, projectId: input.projectId, submitted: true, verified: false, changedFields: Object.keys(payload) };
      }

      throw new CongresError('This V2 project action is not supported.', 'contract');
    });
  }

  async getProjectFiles(input: { projectId: string }, signal?: AbortSignal): Promise<V2ProjectFiles> {
    if (!isUuid(input.projectId)) throw new CongresError('Informe o UUID do projeto retornado pela busca V2.', 'contract');
    return this.withSession(signal, async (getPage) => {
      const page = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`);
      const project = object(page.props.project);
      if (page.component !== 'Project/Projects/Show' || text(project.uuid) !== input.projectId) {
        throw new CongresError('O detalhe V2 não corresponde ao projeto solicitado; nenhum anexo foi consultado.', 'contract');
      }
      const attachments = array(page.props.attachments);
      const files = attachments.map((value) => {
        const attachment = object(value);
        const id = text(attachment.uuid);
        const displayName = text(attachment.name);
        if (!id || !isUuid(id) || !displayName) throw new CongresError('A lista de anexos V2 mudou do contrato observado.', 'contract');
        return { id, displayName, sizeBytes: null, previewType: null, createdAt: nullableText(attachment.created_at) };
      });
      return {
        projectId: input.projectId,
        projectName: text(project.name) ?? '',
        files: files.slice(0, 200),
        acceptedExtensions: [],
        maxFileSizeKB: null,
        maxFileSizeBytes: null,
        maxFileCount: null,
        mcpUploadLimitBytes: MAX_ATTACHMENT_BYTES,
        mcpTransferLimitBytes: 2_500_000,
      };
    });
  }

  async downloadProjectFile(input: { projectId: string; fileId: string }, signal?: AbortSignal): Promise<V2ProjectFileDownload> {
    if (!isUuid(input.projectId) || !isUuid(input.fileId)) throw new CongresError('Use os UUIDs V2 do projeto e do anexo.', 'contract');
    return this.withSession(signal, async (getPage, _getJson, _readText, _readInertiaPage, _mutate, getBinary) => {
      const page = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`);
      const project = object(page.props.project);
      if (page.component !== 'Project/Projects/Show' || text(project.uuid) !== input.projectId) throw new CongresError('O detalhe V2 não corresponde ao projeto solicitado.', 'contract');
      const attachment = array(page.props.attachments).map(object).find((value) => text(value.uuid) === input.fileId);
      const fileName = attachment ? text(attachment.name) : null;
      if (!fileName) throw new CongresError('O anexo não pertence ao projeto V2 selecionado; nenhum download foi feito.', 'contract');
      const result = await getBinary(`/attachments/${encodeURIComponent(input.fileId)}`, 2_500_000);
      if (result.finalPath !== `/attachments/${input.fileId}` || !result.bytes.byteLength
        || ['text/html', 'application/json', 'application/xhtml+xml'].includes(result.contentType.toLowerCase())) {
        throw new CongresError('A rota V2 não retornou um arquivo compatível com o anexo selecionado.', 'contract');
      }
      const resolvedName = attachmentNameFromDisposition(result.contentDisposition) ?? fileName;
      return {
        projectId: input.projectId,
        fileId: input.fileId,
        fileName: resolvedName,
        mimeType: result.contentType || 'application/octet-stream',
        sizeBytes: result.bytes.byteLength,
        bytes: result.bytes,
      };
    });
  }

  async uploadProjectFile(input: V2ProjectFileUploadInput, signal?: AbortSignal): Promise<V2ProjectFileUploadResult> {
    if (input.confirm !== true) throw new CongresError('É necessária confirmação explícita antes de enviar um anexo V2.', 'contract');
    if (!isUuid(input.projectId)) throw new CongresError('Informe o UUID V2 do projeto.', 'contract');
    const fileName = input.fileName?.trim();
    if (!fileName || fileName.length > 200 || /[\\/\u0000-\u001f\u007f]/.test(fileName) || fileName === '.' || fileName === '..') {
      throw new CongresError('Informe um nome de arquivo simples, sem caminho, com até 200 caracteres.', 'contract');
    }
    const hasBase64 = typeof input.contentBase64 === 'string';
    const hasSourceUrl = typeof input.sourceUrl === 'string';
    if (hasBase64 === hasSourceUrl) throw new CongresError('Informe exatamente uma origem: contentBase64 ou URL HTTPS temporária.', 'contract');
    if (input.mimeType !== undefined && (input.mimeType.length > 127 || !/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(input.mimeType))) {
      throw new CongresError('Informe um MIME type válido.', 'contract');
    }
    const sourceUrl = hasSourceUrl ? validatedProjectFileSourceUrl(input.sourceUrl!) : undefined;
    if (input.sourceUrl && input.sourceUrl.length > 4096) throw new CongresError('A URL de origem excede 4096 caracteres.', 'contract');
    const base64 = input.contentBase64;
    let bytes: Buffer | undefined;
    if (base64 !== undefined) {
      if (base64.length < 4 || base64.length > Math.ceil(2_500_000 / 3) * 4
        || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
        throw new CongresError('O Base64 inline deve ser canônico e conter no máximo 2.500.000 bytes; use URL HTTPS temporária para arquivos maiores.', 'contract');
      }
      bytes = Buffer.from(base64, 'base64');
      if (!bytes.length || bytes.length > 2_500_000 || bytes.toString('base64') !== base64) throw new CongresError('O conteúdo Base64 está vazio, inválido ou acima do limite inline.', 'contract');
    }

    const fileOperationSignal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(FILE_OPERATION_TIMEOUT_MS)]);
    const directory = await mkdtemp(join(tmpdir(), 'congres-v2-upload-'));
    const filePath = join(directory, 'attachment');
    try {
      let fileInfo: { sizeBytes: number; sha256: string; mimeType: string };
      if (bytes) {
        const handle = await open(filePath, 'wx');
        try { await handle.writeFile(bytes); } finally { await handle.close(); }
        fileInfo = { sizeBytes: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'), mimeType: input.mimeType ?? 'application/octet-stream' };
      } else {
        fileInfo = await downloadProjectFileSource(sourceUrl!, filePath, MAX_ATTACHMENT_BYTES, fileOperationSignal);
      }
      if (!fileInfo.sizeBytes || fileInfo.sizeBytes > MAX_ATTACHMENT_BYTES) throw new CongresError('O arquivo ultrapassa o limite V2 observado de 100.000.000 bytes.', 'contract');
      const mimeType = input.mimeType ?? fileInfo.mimeType;

      return await this.withSession(fileOperationSignal, async (getPage, _getJson, _readText, _readInertiaPage, _mutate, getBinary, mutateForm) => {
        const beforePage = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`);
        const beforeProject = object(beforePage.props.project);
        if (beforePage.component !== 'Project/Projects/Show' || text(beforeProject.uuid) !== input.projectId) throw new CongresError('O detalhe V2 não corresponde ao projeto; nenhum upload foi enviado.', 'contract');
        if (object(beforePage.props.permissions).manageAttachments !== true) throw new CongresError('A conta autenticada não pode gerenciar anexos deste projeto V2.', 'unavailable');
        const beforeFiles = array(beforePage.props.attachments).map((value) => {
          const row = object(value);
          return { id: text(row.uuid), name: text(row.name) };
        });
        if (beforeFiles.some((file) => normalized(file.name ?? '') === normalized(fileName))) throw new CongresError('Já existe um anexo com esse nome neste projeto V2; nenhum upload foi enviado.', 'contract');
        const form = new FormData();
        const blob = await openAsBlob(filePath, { type: mimeType });
        form.append('files', blob, fileName);
        let writeError: unknown;
        try { await mutateForm(`/attachments/project/${encodeURIComponent(input.projectId)}`, form); }
        catch (error) { writeError = error; }

        let afterPage: V2Page;
        try { afterPage = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`); }
        catch { throw new CongresError('O resultado do upload V2 é incerto; consulte os anexos do projeto antes de tentar novamente.', 'unavailable'); }
        const afterProject = object(afterPage.props.project);
        if (afterPage.component !== 'Project/Projects/Show' || text(afterProject.uuid) !== input.projectId) {
          throw new CongresError('O retorno do upload não pôde ser associado ao projeto; não repita a chamada antes de verificar os anexos.', 'unavailable');
        }
        const added = array(afterPage.props.attachments).map((value) => {
          const row = object(value);
          return { id: text(row.uuid), name: text(row.name) };
        }).filter((file) => file.id && !beforeFiles.some((before) => before.id === file.id));
        if (added.length !== 1 || !added[0]?.id || normalized(added[0].name ?? '') !== normalized(fileName)) {
          if (writeError) throw writeError;
          throw new CongresError('Congres V2 não confirmou exatamente o novo anexo. Inspecione o projeto antes de tentar novamente.', 'unavailable');
        }
        let readBack: V2BinaryResult;
        try { readBack = await getBinary(`/attachments/${encodeURIComponent(added[0].id)}`, MAX_ATTACHMENT_BYTES); }
        catch { throw new CongresError('O anexo V2 apareceu no projeto, mas seu conteúdo não pôde ser conferido. Não repita o upload; verifique este UUID.', 'unavailable'); }
        const readBackHash = createHash('sha256').update(readBack.bytes).digest('hex');
        if (readBack.finalPath !== `/attachments/${added[0].id}` || readBack.bytes.byteLength !== fileInfo.sizeBytes || readBackHash !== fileInfo.sha256) {
          throw new CongresError('O anexo V2 apareceu, mas tamanho ou SHA-256 diferem da origem. Não repita; verifique este anexo.', 'unavailable');
        }
        return {
          projectId: input.projectId,
          projectName: text(afterProject.name) ?? '',
          fileId: added[0].id,
          fileName,
          displayName: added[0].name ?? fileName,
          sizeBytes: fileInfo.sizeBytes,
          uploaded: true,
          verified: true,
        };
      }, FILE_OPERATION_TIMEOUT_MS);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  async deleteProjectFile(input: { projectId: string; fileId: string; confirm: true }, signal?: AbortSignal): Promise<V2ProjectFileDeleteResult> {
    if (input.confirm !== true) throw new CongresError('É necessária confirmação explícita antes de excluir um anexo V2.', 'contract');
    if (!isUuid(input.projectId) || !isUuid(input.fileId)) throw new CongresError('Use os UUIDs V2 do projeto e do anexo.', 'contract');
    const before = await this.withSession(signal, async (getPage) => {
      const page = await getPage(`/project/projects/${encodeURIComponent(input.projectId)}`);
      const project = object(page.props.project);
      if (page.component !== 'Project/Projects/Show' || text(project.uuid) !== input.projectId) throw new CongresError('O detalhe V2 não corresponde ao projeto solicitado; nenhum anexo foi excluído.', 'contract');
      const attachment = array(page.props.attachments).map(object).find((value) => text(value.uuid) === input.fileId);
      if (!attachment) throw new CongresError('O anexo não pertence ao projeto V2 selecionado; nenhuma exclusão foi enviada.', 'contract');
      if (object(page.props.permissions).manageAttachments !== true) throw new CongresError('A conta autenticada não pode gerenciar anexos deste projeto no Congres V2.', 'unavailable');
      return { projectName: text(project.name) ?? '' };
    });
    await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      await mutate('DELETE', `/attachments/${encodeURIComponent(input.fileId)}`);
    });
    const remaining = await this.getProjectFiles({ projectId: input.projectId }, signal);
    if (remaining.files.some((file) => file.id === input.fileId)) throw new CongresError('Congres V2 não confirmou a remoção do anexo. Consulte o projeto antes de tentar novamente.', 'unavailable');
    return { projectId: input.projectId, projectName: remaining.projectName || before.projectName, fileId: input.fileId, deleted: true, verified: true };
  }

  async createProject(input: {
    projectName: string; description?: string; descriptionHtml?: string; startDate: string;
    manager: string; scope: string; status: ProjectStatus; priority: 'low' | 'normal' | 'high';
    tags?: string[];
    confirm: true;
  }, signal?: AbortSignal): Promise<V2ProjectMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before creating a project.', 'contract');
    const title = input.projectName.trim();
    if (title.length < 2 || title.length > 200 || /[<>\u0000-\u001f\u007f]/.test(title)) throw new CongresError('Provide a new V2 project title using plain text.', 'contract');
    if ((input.description === undefined) === (input.descriptionHtml === undefined)) throw new CongresError('Provide exactly one project description.', 'contract');
    if (input.status !== 'draft') throw new CongresError('Congres V2 creates projects with its default “Em elaboração” status; choose draft here, then use the separate V2 update operation if the record permissions allow a status change. No project was created.', 'unavailable');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || !Number.isFinite(Date.parse(`${input.startDate}T00:00:00Z`))) throw new CongresError('Provide the project start date as a valid YYYY-MM-DD value.', 'contract');
    const manager = input.manager.trim();
    const scope = input.scope.trim();
    if (!manager || !scope || manager.length > 160 || scope.length > 160 || /[<>\u0000-\u001f\u007f]/.test(manager + scope)) throw new CongresError('Choose an exact manager and sector label from the current V2 form.', 'contract');
    if (normalized(scope) === 'banco de projetos' && normalized(manager) !== 'hecson rodovalho faria') throw new CongresError('Projects in Banco de Projetos must use Hecson Rodovalho Faria as manager; no project was created.', 'contract');
    const body = input.descriptionHtml !== undefined
      ? projectDescriptionHtmlWithStatus(input.descriptionHtml, input.status)
      : projectDescriptionWithStatus(input.description!.trim(), input.status);
    if (!body.trim()) throw new CongresError('The project description must contain visible text.', 'contract');

    const prepared = await this.withSession(signal, async (getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const [list, form] = await Promise.all([getPage('/project/projects'), getJson('/project/projects/create')]);
      if (list.props.can_create !== true) throw new CongresError('The authenticated account cannot create projects in Congres V2.', 'unavailable');
      const opts = object(list.props.options);
      const rules = object(form.validationRules);
      const requiredFields = ['name', 'body', 'start', 'manager_uuid', 'scope_uuid', 'priority'];
      if (requiredFields.some((field) => !(field in rules))) throw new CongresError('The V2 project creation validation fields changed; no project was created.', 'contract');
      const scopes = array(opts.scopes);
      const managers = array(form.managers);
      const priorities = array(form.priorities);
      const managerId = resolveOptionId(managers, manager, 'project manager');
      const scopeId = resolveOptionId(scopes, scope, 'project sector');
      const allowedScopes = array(form.adminScopeUuids).map((id) => text(id)).filter(Boolean);
      if (allowedScopes.length && !allowedScopes.includes(scopeId)) throw new CongresError('The selected project sector is not available to the authenticated V2 account.', 'unavailable');
      const priorityId = resolveSemanticOptionId(priorities, input.priority, 'project priority', (label) => priorityCode(label));
      const tagOptions = array(opts.tags);
      if (input.tags?.some((tag) => !tag.trim())) throw new CongresError('Project tag labels must be non-empty.', 'contract');
      const tagIds = [...new Set((input.tags ?? []).map((tag) => resolveOptionId(tagOptions, tag, 'project tag')))];
      const response = await getPage(`/project/projects?search=${encodeURIComponent(title)}&page=1&per_page=100`);
      const before = pageCollection(response, 'collection').rows.filter((row) => normalized(text(object(row).name) ?? '') === normalized(title));
      if (before.length) throw new CongresError('A project with this exact title already exists; no project was created.', 'contract');
      return {
        payload: { name: title, body, start: input.startDate, manager_uuid: managerId, scope_uuid: scopeId, priority: priorityId, ...(tagIds.length ? { tag_uuids: tagIds } : {}) },
        mutate,
      };
    });

    let writeError: unknown;
    try { await prepared.mutate('POST', '/project/projects', prepared.payload); } catch (error) { writeError = error; }
    const matches = await this.findExactProjects(title, signal);
    if (matches.length !== 1) {
      if (writeError) throw writeError;
      throw new CongresError('Congres V2 did not confirm project creation by title; inspect the project list before retrying.', 'unavailable');
    }
    const created = matches[0];
    try {
      let details = await this.getProjectDetails({ projectId: created.projectId }, signal);
      const descriptionMatches = typeof details.description === 'string' && canonicalProjectBody(details.description) === canonicalProjectBody(body);
      const actualTags = new Set(details.tags.map(normalized));
      const tagsMatch = (input.tags ?? []).every((tag) => actualTags.has(normalized(tag)));
      if (details.title !== title || details.sector !== scope || details.managerName !== manager || priorityCode(details.priority) !== input.priority
        || projectStatusCode(details.status) !== input.status || details.start !== input.startDate || !descriptionMatches || !tagsMatch) {
        throw new Error('The created project fields did not match the submitted values.');
      }
      return {
        projectId: created.projectId,
        projectName: details.title,
        status: input.status,
        priority: details.priority,
        sector: details.sector,
        managerName: details.managerName,
        verifiedFields: ['title', 'description', 'startDate', 'manager', 'sector', 'status', 'priority', ...(input.tags?.length ? ['tags'] : [])],
      };
    } catch (error) {
      let canDelete = false;
      try { canDelete = (await this.getProjectDetails({ projectId: created.projectId }, signal)).permissions.delete; } catch { /* Preserve the created identifier in the error below. */ }
      if (!canDelete) throw new CongresError(`The V2 project ${created.projectId} (${title}) was created but did not pass read-back, and this account cannot delete it. Do not retry creation; an account with project-delete permission must remove this exact test record.`, 'unavailable');
      try { await this.deleteProject({ projectId: created.projectId, projectName: title, confirm: true }, signal); }
      catch { throw new CongresError(`The V2 project ${created.projectId} (${title}) was created but could not be removed after failed verification. Do not retry creation; inspect this exact record.`, 'unavailable'); }
      throw new CongresError('The V2 project did not match its submitted values and was removed by the MCP.', error instanceof CongresError ? error.code : 'contract');
    }
  }

  async updateProject(input: ProjectUpdateInput & { projectId: string; confirm: true }, signal?: AbortSignal): Promise<V2ProjectMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before updating a project.', 'contract');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.projectId)) throw new CongresError('Provide the project UUID returned by the V2 project search.', 'contract');
    const fields = ['newName', 'manager', 'scope', 'descriptionHtml', 'status', 'extensionMeters', 'pistaMeters', 'sidewalkMeters', 'pavingType', 'neighborhood', 'designer'] as const;
    if (!fields.some((key) => input[key] !== undefined)) throw new CongresError('Provide at least one supported project field to update.', 'contract');
    const prepared = await this.withSession(signal, async (getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const path = `/project/projects/${encodeURIComponent(input.projectId)}/data`;
      const [listPage, current] = await Promise.all([getPage('/project/projects'), getJson(path)]);
      const project = object(current.project);
      if (text(project.uuid) !== input.projectId) throw new CongresError('Congres returned a different project UUID; no update was sent.', 'contract');
      if (input.projectName !== undefined && normalized(text(project.name) ?? '') !== normalized(input.projectName)) throw new CongresError('The provided project UUID and title do not identify the same V2 project; no update was sent.', 'contract');
      if (object(current.permissions).update !== true) throw new CongresError('The authenticated account cannot update this project in Congres V2.', 'unavailable');
      const form = object(current.form);
      const formProject = object(form.project);
      const options = { ...object(listPage.props.options), ...object(form.options) };
      if (typeof formProject.name !== 'string' || typeof formProject.body !== 'string') throw new CongresError('The V2 project edit form changed; no update was sent.', 'contract');
      const updated = { ...formProject };
      if (input.newName !== undefined) updated.name = input.newName.trim();
      if (input.descriptionHtml !== undefined) {
        const safeBody = sanitizeProjectDescriptionHtml(input.descriptionHtml);
        if (!safeBody.trim()) throw new CongresError('The formatted description must contain visible text.', 'contract');
        updated.body = safeBody;
      }
      const descriptionChanges = input.extensionMeters !== undefined || input.pistaMeters !== undefined || input.sidewalkMeters !== undefined
        || input.pavingType !== undefined || input.neighborhood !== undefined || input.designer !== undefined;
      if (descriptionChanges) updated.body = updateProjectDescription(String(updated.body), input);
      if (input.status !== undefined) updated.status = resolveSemanticOptionId(options.statuses, input.status, 'project status', (label) => projectStatusCode(label));
      if (input.manager !== undefined) updated.manager_uuid = resolveOptionId(options.managers ?? form.managers, input.manager, 'project manager');
      if (input.scope !== undefined) updated.scope_uuid = resolveOptionId(options.scopes ?? form.scopes, input.scope, 'project sector');
      const targetScope = input.scope ?? recordName(project.scope);
      const targetManager = input.manager ?? recordName(project.manager);
      if (normalized(targetScope ?? '') === 'banco de projetos' && normalized(targetManager ?? '') !== 'hecson rodovalho faria') {
        throw new CongresError('Projects in Banco de Projetos must use Hecson Rodovalho Faria as manager; no update was sent.', 'contract');
      }
      const validation = object(form.validationRules);
      const allowed = new Set(Object.keys(validation).map((name) => name.split('.')[0]));
      const payload = Object.fromEntries(Object.entries(updated).filter(([name]) => allowed.has(name)));
      for (const required of ['name', 'body', 'manager_uuid', 'scope_uuid', 'priority']) {
        if (!(required in payload)) throw new CongresError(`The V2 edit form no longer includes required field ${required}; no update was sent.`, 'contract');
      }
      return { payload, path: `/project/projects/${encodeURIComponent(input.projectId)}`, mutate };
    });
    await prepared.mutate('PUT', prepared.path, prepared.payload);
    const verified = await this.getProjectDetails({ projectId: input.projectId }, signal);
    if (input.newName !== undefined && verified.title !== input.newName.trim()) throw new CongresError('Congres V2 did not confirm the new project title.', 'unavailable');
    if (input.manager !== undefined && normalized(verified.managerName ?? '') !== normalized(input.manager)) throw new CongresError('Congres V2 did not confirm the project manager.', 'unavailable');
    if (input.scope !== undefined && normalized(verified.sector ?? '') !== normalized(input.scope)) throw new CongresError('Congres V2 did not confirm the project sector.', 'unavailable');
    if (input.status !== undefined && projectStatusCode(verified.status) !== input.status) throw new CongresError('Congres V2 did not confirm the project status.', 'unavailable');
    if ((input.descriptionHtml !== undefined || input.extensionMeters !== undefined || input.pistaMeters !== undefined || input.sidewalkMeters !== undefined || input.pavingType !== undefined || input.neighborhood !== undefined || input.designer !== undefined)
      && (typeof verified.description !== 'string' || canonicalProjectBody(verified.description) !== canonicalProjectBody(String(prepared.payload.body)))) throw new CongresError('Congres V2 did not confirm the formatted project description.', 'unavailable');
    return {
      projectId: input.projectId,
      projectName: verified.title,
      status: projectStatusCode(verified.status),
      priority: verified.priority,
      sector: verified.sector,
      managerName: verified.managerName,
      verifiedFields: fields.filter((key) => input[key] !== undefined),
    };
  }

  async deleteProject(input: { projectId: string; projectName?: string; confirm: true }, signal?: AbortSignal): Promise<{ projectId: string; projectName: string; deleted: true; verified: true }> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before deleting a project.', 'contract');
    const current = await this.getProjectDetails({ projectId: input.projectId }, signal);
    if (input.projectName !== undefined && normalized(current.title) !== normalized(input.projectName)) throw new CongresError('The supplied project title does not match its V2 UUID; no deletion was sent.', 'contract');
    if (!current.permissions.delete) throw new CongresError('The authenticated account cannot delete this project in Congres V2.', 'unavailable');
    await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      await mutate('DELETE', `/project/projects/${encodeURIComponent(input.projectId)}`);
    });
    const matches = await this.findExactProjects(current.title, signal);
    if (matches.some((project) => project.projectId === input.projectId)) throw new CongresError('Congres V2 did not confirm project deletion; inspect the exact UUID before retrying.', 'unavailable');
    return { projectId: input.projectId, projectName: current.title, deleted: true, verified: true };
  }

  async resolveProjectIdByExactTitle(title: string, signal?: AbortSignal): Promise<string> {
    const matches = await this.findExactProjects(title, signal);
    if (matches.length !== 1) throw new CongresError(matches.length ? 'The exact V2 project title matches multiple records; provide a project UUID.' : 'No V2 project matches the exact title.', 'contract');
    return matches[0]!.projectId;
  }

  private async findExactProjects(title: string, signal?: AbortSignal): Promise<V2ProjectSummary[]> {
    const first = await this.searchProjects({ query: title, page: 1, perPage: 100, includeIndicatorDetails: false }, signal);
    if (first.totalPages > 20) throw new CongresError('The V2 title search is too broad to verify safely; refine the exact title before retrying.', 'contract');
    const matches = [...first.items.filter((item) => normalized(item.title) === normalized(title))];
    for (let page = 2; page <= first.totalPages; page++) {
      const next = await this.searchProjects({ query: title, page, perPage: 100, includeIndicatorDetails: false }, signal);
      matches.push(...next.items.filter((item) => normalized(item.title) === normalized(title)));
    }
    return matches;
  }

  async getProjectCreateFields(input: { query?: string; limit: number }, signal?: AbortSignal): Promise<V2ProjectCreateFields> {
    return this.withSession(signal, async (getPage, getJson) => {
      const [page, form] = await Promise.all([
        getPage('/project/projects'),
        getJson('/project/projects/create'),
      ]);
      const options = object(page.props.options);
      const allowedScopes = new Set(array(form.adminScopeUuids).map((id) => text(id)).filter((id): id is string => Boolean(id)));
      const scopeOptions = array(options.scopes).filter((item) => !allowedScopes.size || allowedScopes.has(optionId(item) ?? ''));
      const sourceOptions: Record<string, unknown[]> = {
        scopes: scopeOptions,
        managers: array(form.managers),
        statuses: array(options.statuses),
        priorities: array(form.priorities),
        tags: array(options.tags),
        cities: array(options.cities),
        years: array(options.years),
        indicators: array(form.indicators),
      };
      const lists = Object.fromEntries(Object.entries(sourceOptions).map(([key, value]) => [key, boundedOptionList(value, input.query, input.limit)]));
      const optionFields = ['scopes', 'managers', 'statuses', 'priorities', 'tags', 'cities', 'years', 'indicators'] as const;
      const totalOptions = Object.fromEntries(optionFields.map((key) => [key, lists[key].total]));
      return {
        fields: jsonFields(form.validationRules),
        scopes: lists.scopes.options,
        managers: lists.managers.options,
        statuses: lists.statuses.options,
        priorities: lists.priorities.options,
        tags: lists.tags.options,
        cities: lists.cities.options,
        years: lists.years.options,
        indicators: lists.indicators.options,
        totalOptions,
        truncated: optionFields.some((key) => lists[key].truncated),
      };
    });
  }

  async getTagCatalog(input: { module: TagCatalogModule }, signal?: AbortSignal): Promise<TagCatalog> {
    const groups = await this.readTagGroups(input.module, signal);
    return {
      module: input.module,
      minRoleOptions: [...new Set(groups.map(({ minRole }) => minRole).filter(Boolean))].sort(),
      groups: groups.map(({ tags, ...group }) => ({ ...group, tags: tags.map(({ name, order }) => ({ name, order })) })),
    };
  }

  async manageProjectTagCatalog(input: ProjectTagCatalogMutationInput, signal?: AbortSignal): Promise<ProjectTagCatalogMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before changing the V2 project tag catalog.', 'contract');
    const clean = (value: string, label: string) => {
      const result = value.trim();
      if (!result || result.length > 160 || /[\u0000-\u001f\u007f]/.test(result)) throw new CongresError(`Provide a bounded plain-text ${label}.`, 'contract');
      return result;
    };
    const minRoleCode = (value: string) => {
      const role = normalized(value);
      const codes: Record<string, string> = { '1': '1', admin: '1', administrator: '1', administrador: '1', '2': '2', manager: '2', gerente: '2', '3': '3', editor: '3', edita: '3' };
      const code = codes[role];
      if (!code) throw new CongresError('Use one of the V2 tag roles: 1/admin, 2/manager, or 3/editor.', 'contract');
      return code;
    };
    const findGroup = (groups: V2TagGroup[], name: string) => {
      const matches = groups.filter((group) => normalized(group.name) === normalized(name));
      if (matches.length !== 1) throw new CongresError(matches.length ? 'The exact V2 tag group name is ambiguous.' : 'The exact V2 tag group does not exist.', 'contract');
      return matches[0]!;
    };
    const verifyGroups = async (expected: V2TagGroup[], action: string, groupName: string, tagName?: string, newName?: string) => {
      const actual = await this.readTagGroups('project', signal);
      const expectedIds = expected.map((group) => group.id);
      const actualIds = actual.map((group) => group.id);
      if (action === 'delete_group') {
        const target = expected.find((group) => normalized(group.name) === normalized(groupName));
        if (!target || actualIds.length !== expectedIds.length - 1 || expectedIds.some((id) => id !== target.id && !actualIds.includes(id))
          || actual.some((group) => normalized(group.name) === normalized(groupName))) throw new CongresError('The V2 group deletion was sent once but the expected catalog change was not confirmed.', 'unavailable');
      } else if (action === 'create_group') {
        const matches = actual.filter((group) => normalized(group.name) === normalized(groupName));
        if (matches.length !== 1 || actualIds.length !== expectedIds.length + 1 || expectedIds.some((id) => !actualIds.includes(id))) throw new CongresError('The V2 group creation was sent once but the expected catalog change was not confirmed.', 'unavailable');
        const match = matches[0]!;
        const expectedRole = minRoleCode('minRole' in input ? input.minRole ?? '3' : '3');
        if (match.required !== ('required' in input ? input.required : false) || match.multiple !== ('multiple' in input ? input.multiple : false)
          || match.recursive !== ('recursive' in input ? input.recursive : false) || match.minRole !== expectedRole) {
          throw new CongresError('The new V2 tag group exists, but its settings did not match the requested values.', 'unavailable');
        }
      } else if (action === 'reorder_group') {
        const wanted = 'orderedGroupNames' in input ? input.orderedGroupNames.map(normalized) : [];
        if (actualIds.length !== expectedIds.length || expectedIds.some((id) => !actualIds.includes(id)) || actual.some((group, index) => normalized(group.name) !== wanted[index])) {
          throw new CongresError('The V2 group reorder was sent once but the requested order was not confirmed.', 'unavailable');
        }
      } else {
        if (actualIds.length !== expectedIds.length || expectedIds.some((id) => !actualIds.includes(id))) throw new CongresError('The V2 tag operation changed an unexpected group; inspect the catalog before retrying.', 'unavailable');
        const verifiedGroupName = action === 'update_group' ? newName ?? groupName : groupName;
        const group = actual.find((value) => normalized(value.name) === normalized(verifiedGroupName));
        if (!group) throw new CongresError('The V2 tag catalog no longer contains the target group after the action.', 'unavailable');
        if (action === 'update_group' && ('newName' in input) && input.newName && normalized(group.name) !== normalized(input.newName)) {
          throw new CongresError('The V2 group rename was sent once but the new name was not confirmed.', 'unavailable');
        }
        if (action === 'create_tag' && tagName && !group.tags.some((tag) => normalized(tag.name) === normalized(tagName))) {
          throw new CongresError('The V2 tag creation was sent once but the new tag is not visible.', 'unavailable');
        }
        if (action === 'update_tag' && tagName && newName && !group.tags.some((tag) => normalized(tag.name) === normalized(newName))) {
          throw new CongresError('The V2 tag rename was sent once but the new label is not visible.', 'unavailable');
        }
        if (action === 'delete_tag' && tagName && group.tags.some((tag) => normalized(tag.name) === normalized(tagName))) {
          throw new CongresError('The V2 tag deletion was sent once but the tag remains visible.', 'unavailable');
        }
      }
      return actual;
    };

    const groupName = 'groupName' in input ? clean(input.groupName, 'group name') : '';
    const tagName = 'tagName' in input ? clean(input.tagName, 'tag name') : undefined;
    const newName = 'newName' in input && input.newName !== undefined ? clean(input.newName, input.action === 'update_tag' ? 'tag name' : 'group name') : undefined;
    return this.withSession(signal, async (getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      const page = await getPage('/admin/tags/project');
      if (page.component !== 'Admin/Tags/Index' || page.props.target !== 'project') throw new CongresError('The V2 project tag administration page changed; no tag action was sent.', 'contract');
      const before = await this.readTagGroups('project', signal);
      const target = input.action === 'create_group' ? undefined : findGroup(before, groupName || ('orderedGroupNames' in input ? input.orderedGroupNames[0] ?? '' : ''));
      const variant = text(page.props.variant);

      if (input.action === 'create_group') {
        const name = clean(input.groupName, 'group name');
        if (before.some((group) => normalized(group.name) === normalized(name))) throw new CongresError('A project tag group with that exact name already exists.', 'contract');
        if (page.props.scopeSelected == null && page.props.canSelectGlobal !== true && array(page.props.scopes).length === 0) {
          throw new CongresError('The current V2 account cannot create a tag group at the selected global/scope level.', 'unavailable');
        }
        const payload: ObjectValue = { target: 'project', name };
        if (variant) payload.variant = variant;
        if (text(page.props.scopeSelected)) payload.scope_uuid = text(page.props.scopeSelected);
        await mutate('POST', '/admin/tags/project/groups', payload);
        const afterCreate = await this.readTagGroups('project', signal);
        const created = afterCreate.filter((group) => normalized(group.name) === normalized(name));
        if (created.length !== 1) throw new CongresError('The group create request was sent once, but the new group could not be resolved. Inspect the catalog before retrying.', 'unavailable');
        await mutate('PUT', `/admin/tags/groups/${encodeURIComponent(created[0]!.id)}`, {
          name,
          order: created[0]!.order,
          required: input.required,
          multiple: input.multiple,
          recursive: input.recursive,
          min_role: minRoleCode(input.minRole),
          active: created[0]!.active,
        });
        await verifyGroups(before, input.action, name);
        return { action: input.action, groupName: name, verified: true };
      }

      if (input.action === 'update_group') {
        const group = target!;
        const updatedName = newName ?? group.name;
        if (updatedName !== group.name && before.some((other) => other.id !== group.id && normalized(other.name) === normalized(updatedName))) throw new CongresError('A V2 group with the requested new name already exists.', 'contract');
        const roleCode = input.minRole === undefined ? group.minRole : minRoleCode(input.minRole);
        await mutate('PUT', `/admin/tags/groups/${encodeURIComponent(group.id)}`, {
          name: updatedName, order: group.order,
          required: input.required ?? group.required, multiple: input.multiple ?? group.multiple,
          recursive: input.recursive ?? group.recursive, min_role: roleCode, active: group.active,
        });
        await verifyGroups(before, input.action, group.name, undefined, updatedName);
        const updated = findGroup(await this.readTagGroups('project', signal), updatedName);
        if (updated.required !== (input.required ?? group.required) || updated.multiple !== (input.multiple ?? group.multiple)
          || updated.recursive !== (input.recursive ?? group.recursive) || updated.minRole !== roleCode) throw new CongresError('The V2 group settings did not match the requested values.', 'unavailable');
        return { action: input.action, groupName: updated.name, verified: true };
      }

      if (input.action === 'delete_group') {
        const group = target!;
        if (group.untaggedCount === null || group.untaggedCount > 0 || group.tags.some((tag) => tag.usageCount === null || tag.usageCount > 0)) {
          throw new CongresError('The group contains tags or projects in use; the V2 catalog deletion is blocked to avoid losing associations.', 'unavailable');
        }
        await mutate('DELETE', `/admin/tags/groups/${encodeURIComponent(group.id)}`);
        await verifyGroups(before, input.action, group.name);
        return { action: input.action, groupName: group.name, verified: true };
      }

      if (input.action === 'reorder_group') {
        const orderedNames = input.orderedGroupNames.map((name) => clean(name, 'group name'));
        const ids = orderedNames.map((name) => findGroup(before, name).id);
        if (ids.length !== before.length || new Set(ids).size !== before.length) throw new CongresError('Reordering requires the exact complete current group list, with no duplicates.', 'contract');
        await mutate('PATCH', '/admin/tags/project/groups/reorder', { order: ids, ...(variant ? { variant } : {}) });
        await verifyGroups(before, input.action, groupName);
        return { action: input.action, groupName: target?.name ?? orderedNames[0]!, verified: true };
      }

      const group = target!;
      const currentTag = group.tags.find((tag) => normalized(tag.name) === normalized(tagName ?? ''));
      if (input.action !== 'create_tag' && (!currentTag || !currentTag.id || !isUuid(currentTag.id))) throw new CongresError('The exact V2 tag name is missing, ambiguous, or lacks a usable UUID.', 'contract');
      if (input.action === 'create_tag') {
        if (group.tags.some((tag) => normalized(tag.name) === normalized(tagName!))) throw new CongresError('A tag with that exact name already exists in this group.', 'contract');
        await mutate('POST', `/admin/tags/groups/${encodeURIComponent(group.id)}/tags`, { name: tagName! });
        await verifyGroups(before, input.action, group.name, tagName);
        return { action: input.action, groupName: group.name, tagName, verified: true };
      }
      if (input.action === 'update_tag') {
        if (group.tags.some((tag) => tag.id !== currentTag!.id && normalized(tag.name) === normalized(newName!))) throw new CongresError('A tag with the requested new name already exists in this group.', 'contract');
        await mutate('PUT', `/admin/tags/tags/${encodeURIComponent(currentTag!.id!)}`, { name: newName! });
        await verifyGroups(before, input.action, group.name, tagName, newName);
        return { action: input.action, groupName: group.name, tagName: newName, verified: true };
      }
      if (currentTag!.usageCount === null || currentTag!.usageCount > 0) throw new CongresError('The tag is in use or its usage count is unavailable; deletion is blocked to preserve existing assignments.', 'unavailable');
      await mutate('DELETE', `/admin/tags/tags/${encodeURIComponent(currentTag!.id!)}`);
      await verifyGroups(before, input.action, group.name, tagName);
      return { action: input.action, groupName: group.name, tagName, verified: true };
    });
  }

  async getProjectTagFields(input: { projectId?: string; projectName?: string }, signal?: AbortSignal): Promise<ProjectTagFields> {
    const title = input.projectName?.trim();
    if (input.projectId !== undefined && !isUuid(input.projectId)) throw new CongresError('Provide a project UUID returned by V2 search.', 'contract');
    if (!input.projectId && (!title || title.length < 2 || title.length > 200)) throw new CongresError('Provide a project UUID or exact visible V2 project title.', 'contract');
    const match = input.projectId ?? await this.resolveProjectIdByExactTitle(title!, signal);
    const [data, catalog] = await Promise.all([
      this.withSession(signal, async (_getPage, getJson) => getJson(`/project/projects/${encodeURIComponent(match)}/data`)),
      this.readTagGroups('project', signal),
    ]);
    const project = object(data.project);
    if (text(project.uuid) !== match || (title && normalized(text(project.name) ?? '') !== normalized(title))) throw new CongresError('The V2 project data does not match the requested UUID/title.', 'contract');
    const selected = new Set(array(project.tags).map(optionId).filter((id): id is string => Boolean(id)));
    const knownIds = new Set(catalog.flatMap((group) => group.tags.map((tag) => tag.id).filter((id): id is string => Boolean(id))));
    if ([...selected].some((id) => !knownIds.has(id))) throw new CongresError('The project has tag assignments outside the V2 catalog visible to this account.', 'unavailable');
    const groups = catalog.map((group) => ({
      name: group.name,
      multiple: group.multiple,
      options: group.tags.map((tag) => tag.name),
      selected: group.tags.filter((tag) => tag.id && selected.has(tag.id)).map((tag) => tag.name),
    }));
    return { projectName: text(project.name) ?? title ?? '', groups };
  }

  async getReferenceCatalog(input: { catalog: 'event_types' | 'person_roles' }, signal?: AbortSignal): Promise<ReferenceCatalog> {
    if (input.catalog === 'event_types') throw new CongresError('The event-type catalog has no V2 read contract confirmed for this account.', 'unavailable');
    const first = await this.listPersonRoles({ page: 1, perPage: 100 }, signal);
    if (first.totalPages > 10) throw new CongresError('The V2 person-role catalog exceeds the bounded catalog read.', 'contract');
    const items = [...first.items.map(({ name }) => name)];
    for (let page = 2; page <= first.totalPages; page++) {
      const next = await this.listPersonRoles({ page, perPage: 100 }, signal);
      items.push(...next.items.map(({ name }) => name));
    }
    return { catalog: 'person_roles', items };
  }

  async getMailTemplates(signal?: AbortSignal): Promise<MailTemplateCatalog> {
    return this.withSession(signal, async (getPage) => {
      const path = '/admin/mail-templates/task';
      const first = await getPage(path);
      if (first.component !== 'Admin/MailTemplates/Index' || first.props.target !== 'task') {
        throw new CongresError('The V2 task email template catalog changed; no names were returned.', 'contract');
      }
      const firstCollection = pageCollection(first, 'templates');
      const lastPage = positiveInteger(firstCollection.meta.last_page, 1);
      if (lastPage > 10) throw new CongresError('The V2 task email template catalog exceeds the bounded read.', 'contract');
      const rows = [...firstCollection.rows];
      for (let pageNumber = 2; pageNumber <= lastPage; pageNumber++) {
        const page = await getPage(`${path}?page=${pageNumber}`);
        if (page.component !== 'Admin/MailTemplates/Index' || page.props.target !== 'task') {
          throw new CongresError('The V2 task email template catalog changed during pagination.', 'contract');
        }
        rows.push(...pageCollection(page, 'templates').rows);
      }
      const distinct = new Map<string, string>();
      for (const value of rows) {
        const name = text(object(value).name);
        if (!name) throw new CongresError('A V2 task email template did not include its observed name.', 'contract');
        const key = normalized(name);
        if (!distinct.has(key)) distinct.set(key, name);
      }
      if (distinct.size > 50) throw new CongresError('The V2 task email template catalog exceeds the MCP output limit.', 'contract');
      return { templates: [...distinct.values()] };
    });
  }

  async getMailTemplateFormFields(input: { target: 'task' }, signal?: AbortSignal): Promise<V2MailTemplateFormFields> {
    return this.withSession(signal, async (getPage) => {
      const page = await getPage(`/admin/mail-templates/${encodeURIComponent(input.target)}`);
      if (page.component !== 'Admin/MailTemplates/Index' || text(page.props.target) !== input.target) {
        throw new CongresError('The V2 mail-template index did not match the requested target.', 'contract');
      }
      const validationRules = object(page.props.validationRules);
      const storeRules = object(validationRules.store);
      const fields = jsonFields(storeRules);
      const expected = ['body', 'name', 'recursive', 'reply_to', 'scope_uuid', 'subject', 'type'];
      if (expected.some((field) => !fields.includes(field))) throw new CongresError('The V2 mail-template create form contract changed.', 'contract');
      const scopeRows = array(page.props.scopes);
      const scopes = scopeRows.flatMap((value) => {
        const row = object(value);
        const name = text(row.name);
        return name ? [name] : [];
      });
      const rawTypes = page.props.types;
      const types = Array.isArray(rawTypes)
        ? rawTypes.flatMap((value) => {
          const row = object(value);
          const valueName = optionId(row);
          const label = optionLabel(row);
          return valueName && label ? [{ value: valueName, label }] : [];
        })
        : Object.entries(object(rawTypes)).flatMap(([value, label]) => {
          const textLabel = optionLabel(label);
          return textLabel ? [{ value, label: textLabel }] : [];
        });
      const clips = page.props.clips;
      if (!scopes.length || !types.length || !Array.isArray(clips) || typeof page.props.canSelectGlobal !== 'boolean') {
        throw new CongresError('The V2 mail-template form options changed; no fields were returned.', 'contract');
      }
      return {
        target: input.target,
        fields,
        scopes: scopes.slice(0, 200),
        types: types.slice(0, 20),
        clipCount: clips.length,
        canSelectGlobal: page.props.canSelectGlobal,
      };
    });
  }

  async getMailTemplateDetails(input: { templateId?: string; templateName?: string }, signal?: AbortSignal): Promise<V2MailTemplateDetails> {
    if ((input.templateId === undefined) === (input.templateName === undefined)) {
      throw new CongresError('Provide exactly one V2 template UUID or exact template name.', 'contract');
    }
    let templateId = input.templateId;
    if (templateId !== undefined && !isUuid(templateId)) throw new CongresError('Use a template UUID returned by the current V2 template list.', 'contract');
    if (input.templateName !== undefined) {
      const name = input.templateName.trim();
      if (name.length < 1 || name.length > 200) throw new CongresError('Provide an exact template name of 1–200 characters.', 'contract');
      const matches = (await this.readTaskMailTemplateRows(signal)).filter((row) => row.name === name);
      if (matches.length !== 1) throw new CongresError(matches.length ? 'The exact V2 template name is ambiguous; use its UUID.' : 'No V2 task mail template matched the exact name.', 'unavailable');
      templateId = matches[0]!.id;
    }
    const selectedTemplateId = templateId!;
    return this.withSession(signal, async (_getPage, getJson) => {
      const data = await getJson(`/admin/mail-templates/${encodeURIComponent(selectedTemplateId)}`);
      const template = object(data.template);
      const abilities = object(data.abilities);
      const uuid = text(template.uuid);
      const name = text(template.name);
      const target = text(template.target);
      const subject = text(template.subject);
      const bodyHtml = text(template.body);
      const type = text(template.type);
      if (uuid !== selectedTemplateId || !name || target !== 'task' || subject === null || bodyHtml === null || bodyHtml.length > 30_000 || !type
        || typeof template.recursive !== 'boolean' || typeof template.fixed !== 'boolean'
        || typeof abilities.can_update !== 'boolean' || typeof abilities.can_delete !== 'boolean' || typeof abilities.can_clone !== 'boolean') {
        throw new CongresError('The V2 mail-template detail did not match the observed response contract.', 'contract');
      }
      return {
        templateId: uuid,
        target,
        name,
        subject,
        bodyHtml,
        replyTo: nullableText(template.reply_to),
        type,
        recursive: template.recursive,
        scope: nullableText(template.scope_name),
        fixed: template.fixed,
        canUpdate: abilities.can_update,
        canDelete: abilities.can_delete,
        canClone: abilities.can_clone,
      };
    });
  }

  async getPerformanceDashboard(input: {
    modelId?: string;
    modelName?: string;
    indicatorOffset: number;
    indicatorLimit: number;
  }, signal?: AbortSignal): Promise<V2PerformanceDashboard> {
    if (input.modelId && !isUuid(input.modelId)) throw new CongresError('Use a model UUID returned by the V2 performance catalog.', 'contract');
    if (input.modelName !== undefined && (input.modelName.trim().length < 1 || input.modelName.trim().length > 200)) {
      throw new CongresError('Provide an exact model name of 1–200 characters.', 'contract');
    }
    if (!Number.isInteger(input.indicatorOffset) || input.indicatorOffset < 0 || input.indicatorOffset > 100_000
      || !Number.isInteger(input.indicatorLimit) || input.indicatorLimit < 1 || input.indicatorLimit > 100) {
      throw new CongresError('The V2 performance indicator page is outside the supported bounds.', 'contract');
    }
    if (input.modelId && input.modelName) throw new CongresError('Provide either modelId or modelName, not both.', 'contract');

    return this.withSession(signal, async (getPage) => {
      const path = '/performance/models';
      const first = await getPage(path);
      if (first.component !== 'Performance/Models/Index') throw new CongresError('The V2 performance model catalog changed; no dashboard data was returned.', 'contract');
      const firstCollection = pageCollection(first, 'models');
      const totalPages = positiveInteger(firstCollection.meta.last_page, 1);
      if (totalPages > 10) throw new CongresError('The V2 performance model catalog exceeds the bounded read.', 'contract');
      const modelRows = [...firstCollection.rows];
      for (let pageNumber = 2; pageNumber <= totalPages; pageNumber++) {
        const page = await getPage(`${path}?page=${pageNumber}`);
        if (page.component !== 'Performance/Models/Index') throw new CongresError('The V2 performance model catalog changed during pagination.', 'contract');
        modelRows.push(...pageCollection(page, 'models').rows);
      }
      if (modelRows.length > 1000) throw new CongresError('The V2 performance model catalog exceeds the output limit.', 'contract');
      const models: V2PerformanceModelSummary[] = modelRows.map((value) => {
        const row = object(value);
        const modelId = text(row.uuid);
        const name = auditPlainText(row.name, 200);
        if (!modelId || !isUuid(modelId) || !name) throw new CongresError('A V2 performance model is missing its observed UUID or name.', 'contract');
        return {
          modelId,
          name,
          active: typeof row.active === 'boolean' ? row.active : null,
          recurrence: auditPlainText(row.recurrence_label ?? row.recurrence, 100),
          indicatorCount: nonNegativeIntegerOrNull(row.indicators_count),
          lastScore: finiteNumber(row.last_score),
          lastScorePeriod: auditPlainText(row.last_score_period, 100),
        };
      });
      const totalModels = positiveInteger(firstCollection.meta.total, models.length);
      if (!input.modelId && !input.modelName) return {
        models, totalModels, modelsTruncated: totalModels > models.length,
        selectedModel: null, score: null, compareScore: null, totalIndicators: null,
        indicatorOffset: 0, indicators: [], indicatorsTruncated: false,
      };

      const matches = input.modelId
        ? models.filter((model) => model.modelId === input.modelId)
        : models.filter((model) => normalized(model.name) === normalized(input.modelName!));
      if (matches.length !== 1) throw new CongresError(matches.length ? 'The exact V2 performance model is ambiguous.' : 'The V2 performance model was not found in the accessible catalog.', 'unavailable');
      const selectedModel = matches[0]!;
      const dashboardPage = await getPage(`/performance/dashboard/${encodeURIComponent(selectedModel.modelId)}`);
      if (dashboardPage.component !== 'Performance/Models/Dashboard') throw new CongresError('The V2 performance dashboard page changed.', 'contract');
      const dashboard = object(dashboardPage.props.dashboard);
      if (!Array.isArray(dashboard.indicators) || !('score' in dashboard) || !('compareScore' in dashboard)) {
        throw new CongresError('The V2 performance dashboard response changed; no indicator values were returned.', 'contract');
      }
      const allIndicators = dashboard.indicators;
      const indicators: V2PerformanceIndicator[] = allIndicators.slice(input.indicatorOffset, input.indicatorOffset + input.indicatorLimit).map((value) => {
        const row = object(value);
        const indicatorId = text(row.uuid);
        const name = auditPlainText(row.name, 300);
        if (!indicatorId || !isUuid(indicatorId) || !name) throw new CongresError('A V2 performance indicator is missing its observed UUID or name.', 'contract');
        const rawValue = row.value;
        const safeValue = typeof rawValue === 'string' ? auditPlainText(rawValue, 500) : finiteNumber(rawValue);
        return {
          indicatorId, name,
          area: auditPlainText(row.area, 200),
          subarea: auditPlainText(row.subarea, 200),
          sector: auditPlainText(row.sector, 200),
          score: finiteNumber(row.score),
          compareScore: finiteNumber(row.compare_score),
          value: safeValue,
          valueLabel: auditPlainText(row.value_label, 500),
          unit: auditPlainText(row.unit, 100),
          weight: finiteNumber(row.weight),
          hasTarget: typeof row.has_target === 'boolean' ? row.has_target : null,
        };
      });
      return {
        models, totalModels, modelsTruncated: totalModels > models.length, selectedModel,
        score: finiteNumber(dashboard.score), compareScore: finiteNumber(dashboard.compareScore),
        totalIndicators: allIndicators.length, indicatorOffset: input.indicatorOffset, indicators,
        indicatorsTruncated: input.indicatorOffset + indicators.length < allIndicators.length,
      };
    });
  }

  private async readTaskMailTemplateRows(signal?: AbortSignal): Promise<Array<{ id: string; name: string; scopeId: string | null; fixed: boolean; canClone: boolean | null }>> {
    return this.withSession(signal, async (getPage) => {
      const path = '/admin/mail-templates/task';
      const first = await getPage(path);
      if (first.component !== 'Admin/MailTemplates/Index' || first.props.target !== 'task') throw new CongresError('The V2 task mail-template page changed.', 'contract');
      const firstCollection = pageCollection(first, 'templates');
      const lastPage = positiveInteger(firstCollection.meta.last_page, 1);
      if (lastPage > 10) throw new CongresError('The task mail-template list exceeds the bounded V2 operation.', 'contract');
      const rows = [...firstCollection.rows];
      for (let pageNumber = 2; pageNumber <= lastPage; pageNumber++) {
        const page = await getPage(`${path}?page=${pageNumber}`);
        if (page.component !== 'Admin/MailTemplates/Index' || page.props.target !== 'task') throw new CongresError('The V2 task mail-template page changed while reading it.', 'contract');
        rows.push(...pageCollection(page, 'templates').rows);
      }
      return rows.map((value) => {
        const row = object(value);
        const id = text(row.uuid);
        const name = text(row.name);
        if (!id || !isUuid(id) || !name) throw new CongresError('A V2 task mail template is missing its UUID or name.', 'contract');
        return { id, name, scopeId: nullableText(row.scope_uuid), fixed: row.fixed === true, canClone: typeof row.can_clone === 'boolean' ? row.can_clone : null };
      });
    });
  }

  async manageMailTemplates(input: MailTemplateMutationInput, signal?: AbortSignal): Promise<MailTemplateMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before changing a V2 mail template.', 'contract');
    const templateName = input.templateName.trim();
    if (!templateName || templateName.length > 200 || /[\u0000-\u001f\u007f]/.test(templateName)) throw new CongresError('Provide the exact bounded task mail-template name.', 'contract');
    const before = await this.readTaskMailTemplateRows(signal);
    const matches = before.filter((template) => normalized(template.name) === normalized(templateName));
    if (matches.length !== 1) throw new CongresError(matches.length ? 'The exact mail-template name is ambiguous.' : 'The exact task mail template was not found.', 'contract');
    const target = matches[0]!;
    if (input.action === 'delete' && target.fixed) throw new CongresError('The V2 mail template is fixed and cannot be deleted.', 'unavailable');
    if (input.action === 'clone' && target.canClone === false) throw new CongresError('The V2 mail template does not expose clone permission.', 'unavailable');
    if (input.action === 'clone') {
      await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => {
        await mutate('POST', `/admin/mail-templates/${encodeURIComponent(target.id)}/clone`, { scope_uuid: target.scopeId });
      });
      const after = await this.readTaskMailTemplateRows(signal);
      const additions = after.filter((template) => !before.some((old) => old.id === template.id));
      if (additions.length !== 1 || after.some((template) => template.id === target.id && normalized(template.name) !== normalized(target.name))) {
        throw new CongresError('The clone request was sent once, but exactly one new V2 template could not be confirmed. Inspect the catalog before retrying.', 'unavailable');
      }
      return { action: input.action, templateName: additions[0]!.name, verified: true };
    }
    await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      await mutate('DELETE', `/admin/mail-templates/${encodeURIComponent(target.id)}`);
    });
    const after = await this.readTaskMailTemplateRows(signal);
    if (after.some((template) => template.id === target.id)) throw new CongresError('The delete request was sent once but the selected V2 mail template remains visible.', 'unavailable');
    return { action: input.action, templateName: target.name, verified: true };
  }

  async manageReferenceCatalog(input: ReferenceCatalogMutationInput, signal?: AbortSignal): Promise<ReferenceCatalogMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before changing a V2 reference catalog.', 'contract');
    if (input.catalog !== 'person_roles') throw new CongresError('The event-type catalog has no V2 read or write contract available to this account.', 'unavailable');
    const name = input.name.trim();
    if (!name || name.length > 255 || /[\u0000-\u001f\u007f]/.test(name)) throw new CongresError('Provide a bounded plain-text role name.', 'contract');
    const allRoles = async () => {
      const first = await this.listPersonRoles({ page: 1, perPage: 100 }, signal);
      if (first.totalPages > 10) throw new CongresError('The V2 role catalog exceeds the bounded operation.', 'contract');
      const roles = [...first.items];
      for (let page = 2; page <= first.totalPages; page++) roles.push(...(await this.listPersonRoles({ page, perPage: 100 }, signal)).items);
      return roles;
    };
    const before = await allRoles();
    const matches = before.filter((role) => normalized(role.name) === normalized(name));
    if (input.action === 'create') {
      if (matches.length) throw new CongresError('A V2 role with that exact name already exists.', 'contract');
      await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => { await mutate('POST', '/admin/person-roles', { name }); });
      const after = await allRoles();
      const created = after.filter((role) => normalized(role.name) === normalized(name));
      if (created.length !== 1) throw new CongresError('The role creation was sent once but the exact new role could not be confirmed. Inspect the role list before retrying.', 'unavailable');
      return { action: input.action, catalog: input.catalog, name: created[0]!.name, verified: true };
    }
    if (matches.length !== 1) throw new CongresError(matches.length ? 'The exact V2 role name is ambiguous.' : 'The exact V2 role name was not found.', 'contract');
    const target = matches[0]!;
    if (input.action === 'rename') {
      const newName = input.newName.trim();
      if (!newName || newName.length > 255 || /[\u0000-\u001f\u007f]/.test(newName)) throw new CongresError('Provide a bounded plain-text replacement role name.', 'contract');
      if (before.some((role) => role.roleId !== target.roleId && normalized(role.name) === normalized(newName))) throw new CongresError('A V2 role with that replacement name already exists.', 'contract');
      await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => { await mutate('PUT', `/admin/person-roles/${encodeURIComponent(target.roleId)}`, { name: newName }); });
      const after = await allRoles();
      const renamed = after.filter((role) => role.roleId === target.roleId && normalized(role.name) === normalized(newName));
      if (renamed.length !== 1) throw new CongresError('The role rename was sent once but the new name could not be confirmed. Inspect the role list before retrying.', 'unavailable');
      return { action: input.action, catalog: input.catalog, name: renamed[0]!.name, verified: true };
    }
    if (target.userCount !== 0) throw new CongresError('The V2 role is in use or its usage count is unavailable; deletion is blocked.', 'unavailable');
    await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => { await mutate('DELETE', `/admin/person-roles/${encodeURIComponent(target.roleId)}`); });
    const after = await allRoles();
    if (after.some((role) => role.roleId === target.roleId)) throw new CongresError('The role deletion was sent once but the selected V2 role remains visible.', 'unavailable');
    return { action: input.action, catalog: input.catalog, name: target.name, verified: true };
  }

  async getPageStructure(input: { kind: string }, signal?: AbortSignal): Promise<PageStructure> {
    if (input.kind === 'panels') {
      return this.withSession(signal, async (getPage) => {
        const page = await getPage('/admin/panel-structure');
        if (page.component !== 'Admin/PanelStructure/Show') throw new CongresError('The V2 panel-structure page changed; no structure was returned.', 'contract');
        if (page.props.canViewList !== true) throw new CongresError('The current account does not have permission to view the V2 panel structure.', 'unavailable');
        const rows = array(page.props.structure);
        const columns = rows.length
          ? Object.keys(object(rows[0])).filter((key) => /^[a-z][a-z0-9_]{0,63}$/i.test(key)).slice(0, 40)
          : [];
        return {
          kind: 'panels', title: 'Estrutura dos painéis', headings: [],
          tables: [{ columns, rowCount: rows.length }], formFields: [],
        };
      });
    }
    if (input.kind === 'calendars') {
      return this.withSession(signal, async (getPage) => {
        const page = await getPage('/admin/calendar-structure');
        const rows = array(page.props.structure);
        calendarStructureEntries(page);
        const columns = rows.length
          ? Object.keys(object(rows[0])).filter((key) => /^[a-z][a-z0-9_]{0,63}$/i.test(key)).slice(0, 40)
          : [];
        return {
          kind: 'calendars', title: 'Estrutura dos calendários', headings: [],
          tables: [{ columns, rowCount: rows.length }], formFields: [],
        };
      });
    }
    if (input.kind !== 'user_directory') throw new CongresError(`The ${input.kind} page has no accessible V2 structure contract for this account.`, 'unavailable');
    return this.withSession(signal, async (getPage) => {
      const page = await getPage('/admin/users');
      if (page.component !== 'Admin/Users/Index') throw new CongresError('The V2 user directory page changed; no structure was returned.', 'contract');
      const users = object(page.props.users);
      const rows = array(users.data).slice(0, 100);
      const columns = rows.length ? Object.keys(object(rows[0])).filter((key) => /^[a-z][a-z0-9_]{0,63}$/i.test(key)).slice(0, 40) : [];
      return {
        kind: 'user_directory', title: 'Usuários', headings: [],
        tables: [{ columns, rowCount: rows.length }], formFields: [],
      };
    });
  }

  async getRoutines(input: { page: number; perPage: number }, signal?: AbortSignal): Promise<V2RoutineCatalog> {
    if (!Number.isInteger(input.page) || input.page < 1 || input.page > 500 || !Number.isInteger(input.perPage) || input.perPage < 1 || input.perPage > 100) {
      throw new CongresError('Routine pagination must use page 1–500 and perPage 1–100.', 'contract');
    }
    return this.withSession(signal, async (getPage) => parseRoutinePage(await getPage(routinePagePath(input.page, input.perPage))));
  }

  async manageRoutines(input: V2RoutineMutationInput, signal?: AbortSignal): Promise<V2RoutineMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before changing a V2 routine.', 'contract');
    const routineId = 'routineId' in input ? input.routineId : undefined;
    if (routineId && !isUuid(routineId)) throw new CongresError('Use the routine UUID returned by the V2 routine list.', 'contract');
    const expectedName = 'routineName' in input ? input.routineName.trim() : '';
    if ('routineName' in input && (!expectedName || expectedName.length > 255 || /[\u0000-\u001f\u007f]/.test(expectedName))) {
      throw new CongresError('Provide the exact routine name shown by the V2 routine list.', 'contract');
    }

    return this.withSession(signal, async (getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const readAll = async (): Promise<V2RoutineRecord[]> => {
        const first = parseRoutinePage(await getPage(routinePagePath(1, 100)));
        if (first.totalPages > 10) throw new CongresError('The routine list is too large for bounded verification; no routine mutation was sent.', 'contract');
        const items = [...first.items];
        for (let page = 2; page <= first.totalPages; page++) items.push(...parseRoutinePage(await getPage(routinePagePath(page, 100))).items);
        return items;
      };
      const readDetail = async (id: string, name?: string): Promise<{ routine: ObjectValue; scope: string | null }> => {
        const data = await getJson(`/task/routines/${encodeURIComponent(id)}/data`);
        const routine = object(data.routine);
        if (text(routine.uuid) !== id || (name !== undefined && normalized(text(routine.name) ?? '') !== normalized(name))) {
          throw new CongresError('The V2 routine detail does not match the exact requested UUID and name.', 'contract');
        }
        if (data.canEdit !== true) throw new CongresError('The current Congres V2 account cannot edit this routine.', 'unavailable');
        const scope = nullableText(routine.scope_name) ?? recordName(routine.scope);
        return { routine, scope };
      };
      const validateCreatedId = (result: V2MutationResult, path: string): string => {
        const id = text(object(result.response).uuid) ?? text(object(object(result.response).routine).uuid);
        if (!id || !isUuid(id) || result.finalPath !== path) {
          throw new CongresError('The V2 routine write was sent once but did not return its observed UUID. Inspect the routine list before retrying.', 'unavailable');
        }
        return id;
      };
      const verifyTargetScope = (routine: ObjectValue, expected: string): void => {
        const actual = text(routine.scope_uuid) ?? text(object(routine.scope).uuid);
        if (!actual || actual !== expected) throw new CongresError('The V2 routine appeared, but its scope could not be confirmed. Inspect it before retrying.', 'unavailable');
      };

      if (input.action === 'create') {
        const page = await getPage('/task/routines');
        if (page.component !== 'Task/Routines/Index' || !Array.isArray(page.props.scopes)) throw new CongresError('The current V2 routine form no longer exposes its scope options.', 'contract');
        const scopeUuid = resolveOptionId(page.props.scopes, input.scope, 'routine scope');
        const before = await readAll();
        if (before.some((item) => normalized(item.name) === normalized(expectedName) && item.scope === input.scope)) {
          throw new CongresError('A routine with this exact name is already visible in the selected scope; no duplicate was created.', 'contract');
        }
        const result = await mutate('POST', '/task/routines', { scope_uuid: scopeUuid, name: expectedName });
        const createdId = validateCreatedId(result, '/task/routines');
        const created = await readDetail(createdId, expectedName);
        verifyTargetScope(created.routine, scopeUuid);
        return { action: input.action, routineId: createdId, routineName: expectedName, scope: created.scope ?? input.scope, verified: true, updatedFields: ['name', 'scope'] };
      }

      if (input.action === 'clone') {
        const source = await readDetail(input.routineId, expectedName);
        const cloneOptions = await getJson(`/task/routines/${encodeURIComponent(input.routineId)}/clone-options`);
        const scopeUuid = resolveOptionId(cloneOptions.scopes, input.targetScope, 'clone target scope');
        const result = await mutate('POST', `/task/routines/${encodeURIComponent(input.routineId)}/clone`, { target_scope_uuid: scopeUuid });
        const createdId = validateCreatedId(result, `/task/routines/${input.routineId}/clone`);
        if (createdId === input.routineId) throw new CongresError('The V2 clone response reused the source UUID; inspect both routines before retrying.', 'unavailable');
        const created = await readDetail(createdId);
        verifyTargetScope(created.routine, scopeUuid);
        if (source.routine.uuid !== input.routineId) throw new CongresError('The routine clone source changed during verification.', 'contract');
        return { action: input.action, routineId: createdId, routineName: text(created.routine.name) ?? expectedName, scope: created.scope ?? input.targetScope, verified: true, updatedFields: ['clone'] };
      }

      if (input.action === 'update') {
        const requestedFields = [input.newName !== undefined, input.active !== undefined, input.shared !== undefined].filter(Boolean).length;
        if (requestedFields !== 1) throw new CongresError('Update exactly one V2 routine field per call: newName, active, or shared.', 'contract');
        const current = await readDetail(input.routineId, expectedName);
        const field = input.newName !== undefined ? 'name' : input.active !== undefined ? 'active' : 'shared';
        const value = input.newName !== undefined ? input.newName.trim() : input.active !== undefined ? String(input.active) : String(input.shared ? 1 : 0);
        if (!value || value.length > 255 || /[\u0000-\u001f\u007f]/.test(value)) throw new CongresError('Provide a valid V2 routine field value.', 'contract');
        await mutate('PATCH', `/task/routines/${encodeURIComponent(input.routineId)}/inline`, { field, value, _method: 'patch' });
        const verified = await readDetail(input.routineId);
        const actual = field === 'name' ? text(verified.routine.name)
          : field === 'active' ? String(routineBoolean(verified.routine.active, 'active'))
            : String(routineBoolean(verified.routine.shared, 'sharing mode') ? 1 : 0);
        if (actual !== value) throw new CongresError('The V2 routine update was sent once but read-back did not match. Inspect the routine before retrying.', 'unavailable');
        return { action: input.action, routineId: input.routineId, routineName: text(verified.routine.name) ?? expectedName, scope: verified.scope ?? current.scope, verified: true, updatedFields: [field] };
      }

      const current = await readDetail(input.routineId, expectedName);
      const itemsCount = routineCount(current.routine, 'items_count', 'items');
      const usersCount = routineCount(current.routine, 'users_count', 'users');
      if ((itemsCount ?? 0) > 0 || (usersCount ?? 0) > 0) throw new CongresError('Deleting a V2 routine with items or assigned users is blocked to preserve its structure.', 'unavailable');
      await mutate('DELETE', `/task/routines/${encodeURIComponent(input.routineId)}`);
      if ((await readAll()).some((item) => item.routineId === input.routineId)) throw new CongresError('The V2 routine delete was sent once but the UUID remains in the list. Inspect it before retrying.', 'unavailable');
      return { action: input.action, routineId: input.routineId, routineName: expectedName, scope: current.scope, verified: true, updatedFields: ['deleted'] };
    });
  }

  async createPersonalTask(input: { taskName: string; confirm: true }, signal?: AbortSignal): Promise<V2PersonalTaskCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before creating a V2 personal task.', 'contract');
    const taskName = input.taskName.trim();
    if (taskName.length < 2 || taskName.length > 120 || /[<>\u0000-\u001f\u007f]/.test(taskName)) throw new CongresError('Provide a plain-text personal task title between 2 and 120 characters.', 'contract');
    const first = await this.searchTasks({ query: taskName, page: 1, perPage: 100 }, signal);
    if (first.totalPages > 10) throw new CongresError('The task-title preflight is too broad to verify safely; no personal task was created.', 'contract');
    const matches = [...first.items];
    for (let page = 2; page <= first.totalPages; page++) matches.push(...(await this.searchTasks({ query: taskName, page, perPage: 100 }, signal)).items);
    if (matches.some((task) => normalized(task.title) === normalized(taskName))) throw new CongresError('A task with this exact title already exists; no duplicate personal task was created.', 'contract');

    return this.withSession(signal, async (getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const page = await getPage('/task/personal-tasks/create');
      if (page.component !== 'Task/Tasks/Index' || object(page.props.permissions).can_create !== true) {
        throw new CongresError('The current V2 account cannot create personal tasks.', 'unavailable');
      }
      const form = await getJson('/task/personal-tasks/create');
      const draftToken = text(form.draftToken);
      if (!draftToken || !Array.isArray(object(form.validationRules).name)) throw new CongresError('The V2 personal-task form changed; no task was created.', 'contract');
      const result = await mutate('POST', '/task/personal-tasks', {
        name: taskName,
        deadline_at: null,
        priority: 1,
        description: '',
        recurrence_days: 0,
        due_date: null,
        draft_token: draftToken,
      });
      const taskId = text(object(result.response).uuid) ?? text(object(object(result.response).task).uuid);
      if (!taskId || !isUuid(taskId) || result.finalPath !== '/task/personal-tasks') {
        throw new CongresError('The personal-task create request was sent once but returned no confirmed UUID. Inspect the task list before retrying.', 'unavailable');
      }
      const data = await getJson(`/task/tasks/${encodeURIComponent(taskId)}/data`);
      const task = object(data.task);
      const variant = text(task.variant) ?? text(object(task.source).variant);
      if (text(task.uuid) !== taskId || normalized(text(task.name) ?? '') !== normalized(taskName) || variant !== 'task_personal') {
        throw new CongresError('The personal task appeared, but its UUID, title, or V2 personal-task type did not pass read-back. Do not retry; inspect this exact task.', 'unavailable');
      }
      return { taskId, taskName, created: true, verified: true };
    });
  }

  async manageTaskAuxiliaryAction(input: V2TaskAuxiliaryActionInput, signal?: AbortSignal): Promise<TaskAuxiliaryActionResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before a V2 task action.', 'contract');
    if (!isUuid(input.taskId)) throw new CongresError('Use the task UUID returned by the V2 search.', 'contract');
    if (input.action === 'send_email') throw new CongresError('The V2 email composer requires its current template, recipient and delivery-mode options; the older subject/body contract cannot safely represent them. No email was sent.', 'unavailable');

    if (input.action === 'pick') {
      const prepared = await this.withSession(signal, async (_getPage, getJson, _readText, _readInertiaPage, mutate) => {
        const data = await getJson(`/task/tasks/${encodeURIComponent(input.taskId)}/data`);
        const task = object(data.task);
        if (text(task.uuid) !== input.taskId || normalized(text(task.name) ?? '') !== normalized(input.taskName)) throw new CongresError('The V2 task detail did not match the requested UUID and title; no assignment was changed.', 'contract');
        const permissions = object(data.permissions);
        if (permissions.pick === false || permissions.canPick === false) throw new CongresError('The current V2 task record does not allow the authenticated user to assume it.', 'unavailable');
        return { mutate };
      });
      await prepared.mutate('POST', `/task/tasks/${encodeURIComponent(input.taskId)}/pick`);
      const details = await this.getTaskDetails({ taskId: input.taskId }, signal);
      if (details.taskId !== input.taskId) throw new CongresError('The pick request was sent once, but the task could not be re-read.', 'unavailable');
      return { action: input.action, taskId: input.taskId, submitted: true, verified: false };
    }

    const fileName = input.fileName.trim().replace(/[\\/\u0000-\u001f\u007f]/g, '').slice(0, 200);
    if (!fileName || fileName === '.' || fileName === '..' || fileName.length > 200) throw new CongresError('Provide a safe bounded task attachment filename.', 'contract');
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.contentBase64) || input.contentBase64.length > 3_333_336) {
      throw new CongresError('The task attachment must be valid Base64 under the configured 2.5 MB transfer limit.', 'contract');
    }
    const bytes = Buffer.from(input.contentBase64, 'base64');
    if (bytes.length > 2_500_000 || bytes.toString('base64') !== input.contentBase64) throw new CongresError('The task attachment exceeds the configured 2.5 MB transfer limit.', 'contract');
    const mimeType = input.mimeType?.trim() || 'application/octet-stream';
    if (mimeType.length > 127 || !/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(mimeType)) throw new CongresError('Provide a valid MIME type for the task attachment.', 'contract');

    const before = await this.withSession(signal, async (_getPage, getJson) => {
      const data = await getJson(`/task/tasks/${encodeURIComponent(input.taskId)}/data`);
      const task = object(data.task);
      if (text(task.uuid) !== input.taskId || normalized(text(task.name) ?? '') !== normalized(input.taskName)) throw new CongresError('The V2 task detail did not match the requested UUID and title; no file was uploaded.', 'contract');
      const permissions = object(data.permissions);
      if (permissions.manageAttachments === false || permissions.attach === false) throw new CongresError('The V2 task does not allow attachment changes for this account.', 'unavailable');
      const rows = Array.isArray(data.attachments) ? array(data.attachments) : Array.isArray(task.attachments) ? array(task.attachments) : null;
      if (!rows) throw new CongresError('The V2 task detail does not expose an attachment list for read-back; no file was uploaded.', 'unavailable');
      const files = rows.map((row) => ({ id: text(object(row).uuid), name: text(object(row).name) })).filter((item): item is { id: string; name: string } => Boolean(item.id && item.name));
      if (files.length !== rows.length || files.some((file) => !isUuid(file.id))) throw new CongresError('The V2 task attachment list changed from the observed UUID contract.', 'contract');
      return files;
    });
    await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, _mutate, _getBinary, mutateForm) => {
      const form = new FormData();
      form.append('files', new Blob([bytes], { type: mimeType }), fileName);
      await mutateForm(`/attachments/task/${encodeURIComponent(input.taskId)}`, form);
    }, FILE_OPERATION_TIMEOUT_MS);
    const after = await this.withSession(signal, async (_getPage, getJson) => {
      const data = await getJson(`/task/tasks/${encodeURIComponent(input.taskId)}/data`);
      const task = object(data.task);
      if (text(task.uuid) !== input.taskId) throw new CongresError('The task attachment upload was submitted, but the task could not be read back.', 'unavailable');
      const rows = Array.isArray(data.attachments) ? array(data.attachments) : Array.isArray(task.attachments) ? array(task.attachments) : null;
      if (!rows) throw new CongresError('The task attachment upload was submitted, but its attachment list is unavailable for verification.', 'unavailable');
      return rows.map((row) => ({ id: text(object(row).uuid), name: text(object(row).name) })).filter((item): item is { id: string; name: string } => Boolean(item.id && item.name));
    });
    const added = after.filter((file) => !before.some((item) => item.id === file.id));
    if (added.length !== 1 || added[0]!.name !== fileName) throw new CongresError('The task attachment upload was sent once, but the exact new file could not be confirmed. Inspect the task before retrying.', 'unavailable');
    return { action: input.action, taskId: input.taskId, submitted: true, verified: true, fileName, sizeBytes: bytes.byteLength };
  }

  async updateProjectTags(input: {
    projectId: string; projectName?: string; groups: Array<{ group: string; tags: string[] }>; confirm: true;
  }, signal?: AbortSignal): Promise<{ projectName: string; verified: true; updatedGroups: Array<{ group: string; tags: string[] }> }> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before changing V2 project tags.', 'contract');
    if (!isUuid(input.projectId)) throw new CongresError('Provide a project UUID returned by V2 search.', 'contract');
    if (!input.groups.length || input.groups.length > 20) throw new CongresError('Provide one to twenty V2 tag groups.', 'contract');
    const data = await this.withSession(signal, async (_getPage, getJson) => getJson(`/project/projects/${encodeURIComponent(input.projectId)}/data`));
    const project = object(data.project);
    if (text(project.uuid) !== input.projectId) throw new CongresError('The V2 project response does not match the requested UUID.', 'contract');
    const projectName = text(project.name) ?? '';
    if (input.projectName && normalized(input.projectName) !== normalized(projectName)) throw new CongresError('The project UUID and exact title do not match; no tags were changed.', 'contract');
    if (object(data.permissions).update !== true) throw new CongresError('The authenticated account cannot update this V2 project.', 'unavailable');
    const form = object(data.form);
    const rules = object(form.validationRules);
    if (!('tag_uuids' in rules) && !('tag_uuids.*' in rules)) throw new CongresError('The V2 project edit form does not expose the observed tag_uuids contract; no update was sent.', 'contract');

    const catalog = await this.readTagGroups('project', signal);
    const requested = new Map<string, string[]>();
    for (const entry of input.groups) {
      const key = normalized(entry.group);
      if (requested.has(key)) throw new CongresError('Each V2 tag group may be provided only once.', 'contract');
      const matches = catalog.filter((group) => normalized(group.name) === key);
      if (matches.length !== 1) throw new CongresError(`V2 tag group “${entry.group}” is not a unique current option.`, 'contract');
      const group = matches[0]!;
      const tags = entry.tags.map((name) => {
        const matchesForTag = group.tags.filter((tag) => normalized(tag.name) === normalized(name));
        if (matchesForTag.length !== 1) throw new CongresError(`V2 tag “${name}” is not a unique current option in group “${group.name}”.`, 'contract');
        return matchesForTag[0]!.name;
      });
      if (new Set(tags.map(normalized)).size !== tags.length) throw new CongresError(`V2 tag group “${group.name}” contains duplicate selections.`, 'contract');
      if (group.required && !tags.length) throw new CongresError(`V2 tag group “${group.name}” is required and cannot be cleared.`, 'contract');
      if (!group.multiple && tags.length > 1) throw new CongresError(`V2 tag group “${group.name}” accepts only one selection.`, 'contract');
      requested.set(key, tags);
    }

    const existing = array(project.tags).map((value) => ({ id: optionId(value), name: optionLabel(value) })).filter((tag): tag is { id: string; name: string } => Boolean(tag.id && tag.name));
    const assignedIds = new Set<string>();
    const knownTagIds = catalog.flatMap((group) => group.tags.flatMap((tag) => tag.id ? [tag.id] : []));
    if (existing.some((tag) => !knownTagIds.includes(tag.id))) throw new CongresError('The current project contains tags outside the V2 catalog visible to this account; no update was sent.', 'contract');
    for (const group of catalog) {
      const selected = requested.get(normalized(group.name));
      if (!selected) {
        for (const tag of group.tags) if (tag.id && existing.some((value) => value.id === tag.id)) assignedIds.add(tag.id);
        continue;
      }
      for (const name of selected) {
        const id = group.tags.find((tag) => normalized(tag.name) === normalized(name))?.id;
        if (!id) throw new CongresError(`V2 project tag “${name}” has no assignable UUID; no update was sent.`, 'contract');
        assignedIds.add(id);
      }
    }
    const newIds = [...assignedIds].sort();
    if (input.groups.some((entry) => entry.tags.length) && !newIds.length) throw new CongresError('The V2 tag selections have no assignable UUIDs; no update was sent.', 'contract');

    await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      await mutate('PUT', `/project/projects/${encodeURIComponent(input.projectId)}`, { tag_uuids: newIds });
    });
    const verified = await this.withSession(signal, async (_getPage, getJson) => getJson(`/project/projects/${encodeURIComponent(input.projectId)}/data`));
    const verifiedProject = object(verified.project);
    if (text(verifiedProject.uuid) !== input.projectId) throw new CongresError('The tag update read-back returned a different V2 project.', 'unavailable');
    const actualIds = array(verifiedProject.tags).map(optionId).filter((id): id is string => Boolean(id)).sort();
    if (actualIds.length !== newIds.length || actualIds.some((id, index) => id !== newIds[index])) throw new CongresError('Congres V2 did not confirm the requested tag UUIDs; inspect the project before retrying.', 'unavailable');
    const updatedGroups = input.groups.map((entry) => ({
      group: catalog.find((group) => normalized(group.name) === normalized(entry.group))!.name,
      tags: entry.tags,
    }));
    return { projectName, verified: true, updatedGroups };
  }

  private async readTagGroups(module: TagCatalogModule, signal?: AbortSignal): Promise<V2TagGroup[]> {
    const target = module === 'project' ? 'project' : 'task';
    return this.withSession(signal, async (getPage) => {
      const page = await getPage(`/admin/tags/${target}`);
      if (page.component !== 'Admin/Tags/Index' || !Array.isArray(page.props.groups)) throw new CongresError('The V2 tag catalog response changed; no catalog was returned.', 'contract');
      return array(page.props.groups).map((value) => {
        const row = object(value);
        const id = text(row.uuid);
        const name = text(row.name);
        const order = nonNegativeIntegerOrNull(row.order);
        if (!id || !isUuid(id) || !name || order === null || !Array.isArray(row.tags)) throw new CongresError('A V2 tag group did not match the observed catalog contract.', 'contract');
        const tags = array(row.tags).map((tagValue) => {
          const tag = object(tagValue);
          const tagName = text(tag.name);
          const tagOrder = nonNegativeIntegerOrNull(tag.order);
          if (!tagName) throw new CongresError('A V2 tag option did not match the observed catalog contract.', 'contract');
          return { id: optionId(tag), name: tagName, order: tagOrder, usageCount: nonNegativeIntegerOrNull(tag.usage_count) };
        });
        return {
          id, name, order,
          scopeName: nullableText(row.scope_name),
          active: row.active === true || row.active === 1,
          untaggedCount: nonNegativeIntegerOrNull(row.untagged_count),
          required: row.required === true || row.required === 1,
          minRole: row.min_role === null || row.min_role === undefined ? '' : String(row.min_role),
          multiple: row.multiple === true || row.multiple === 1,
          recursive: row.recursive === true || row.recursive === 1,
          tags,
        };
      });
    });
  }

  async searchTasks(input: { query?: string; status?: string; page: number; perPage: number }, signal?: AbortSignal): Promise<V2PageResult<V2TaskSummary>> {
    return this.withSession(signal, async (getPage) => {
      const first = await getPage('/task/tasks');
      const options = object(first.props.options);
      const params = new URLSearchParams({ page: String(input.page), per_page: String(input.perPage) });
      if (input.query) params.set('search', input.query);
      if (input.status) setMulti(params, 'status', [resolveSemanticOptionId(options.statuses, input.status, 'task status', (label) => taskStatusCode(label))]);
      const page = await getPage(`/task/tasks?${params.toString()}`);
      const collection = pageCollection(page, 'collection');
      const currentOptions = object(page.props.options);
      const items = collection.rows.map((value) => {
        const row = object(value);
        return {
          taskId: text(row.uuid) ?? '',
          number: positiveInteger(row.number, 0),
          title: text(row.name) ?? '',
          status: optionMappedLabel(row.status, currentOptions.statuses),
          priority: optionMappedLabel(row.priority, currentOptions.priorities),
          projectName: recordName(row.source) ?? recordName(row.project),
          sourceScope: recordName(row.scope_from),
          destinationScope: recordName(row.scope_to),
          deadline: nullableText(row.deadline_at),
        };
      });
      return pageResult(collection.meta, items);
    });
  }

  async searchGlobal(query: string, signal?: AbortSignal): Promise<V2GlobalSearchResult> {
    const term = query.trim();
    if (term.length < 2 || term.length > 120 || /[\u0000-\u001f\u007f]/.test(term)) throw new CongresError('Provide a plain-text V2 global search term between 2 and 120 characters.', 'contract');
    const [projects, tasks] = await Promise.all([
      this.searchProjects({ query: term, page: 1, perPage: 20, includeIndicatorDetails: false }, signal),
      this.searchTasks({ query: term, page: 1, perPage: 20 }, signal),
    ]);
    return {
      query: term,
      projects: projects.items.map(({ projectId: id, title: name }) => ({ id, name })),
      tasks: tasks.items.map(({ taskId: id, title }) => ({ id, title })),
      truncated: { projects: projects.hasMore, tasks: tasks.hasMore },
      otherResultCounts: { events: null, minutes: null },
    };
  }

  async getTaskDetails(input: { taskId: string }, signal?: AbortSignal): Promise<V2TaskDetails> {
    return this.withSession(signal, async (_getPage, getJson) => {
      const data = await getJson(`/task/tasks/${encodeURIComponent(input.taskId)}/data`);
      const task = object(data.task);
      if (text(task.uuid) !== input.taskId) throw new CongresError('Congres returned a task that does not match the requested UUID.', 'contract');
      return {
        taskId: input.taskId,
        number: positiveInteger(task.number, 0),
        title: text(task.name) ?? '',
        status: optionMappedLabel(task.status, data.statuses),
        priority: optionMappedLabel(task.priority, data.priorities),
        projectName: nullableText(task.project_name),
        sourceScope: recordName(task.scope_from),
        destinationScope: recordName(task.scope_to),
        deadline: nullableText(task.deadline_at),
        description: nullableText(task.description),
        permissions: permissionMap(data.permissions),
      };
    });
  }

  async getTaskEmailOptions(input: { taskId: string }, signal?: AbortSignal): Promise<V2TaskEmailOptions> {
    if (!isUuid(input.taskId)) throw new CongresError('Use a task UUID returned by V2 task search.', 'contract');
    return this.withSession(signal, async (_getPage, getJson) => {
      const detail = await getJson(`/task/tasks/${encodeURIComponent(input.taskId)}/data`);
      const task = object(detail.task);
      if (text(task.uuid) !== input.taskId) throw new CongresError('Congres returned a different V2 task than the requested UUID.', 'contract');
      if (object(detail.permissions).sendEmail !== true) throw new CongresError('The task does not expose the V2 email capability for this account.', 'unavailable');

      const options = await getJson(`/task/tasks/${encodeURIComponent(input.taskId)}/email/options`);
      const templates = options.templates;
      const attachments = options.attachments;
      const clips = options.clips;
      if (!Array.isArray(templates) || templates.length > 50 || !Array.isArray(attachments) || attachments.length > 500 || !Array.isArray(clips) || clips.length > 100) {
        throw new CongresError('The V2 task email options changed shape or exceed bounded limits.', 'contract');
      }
      const safeTemplates = templates.map((value) => {
        const row = object(value);
        const name = text(row.name);
        const subject = row.subject === '' ? '' : text(row.subject);
        if (!text(row.uuid) || !name || subject === null) throw new CongresError('A V2 task email template omitted its observed UUID, name, or subject.', 'contract');
        return { name, subject };
      });
      const safeClips = clips.map((value) => {
        const row = object(value);
        const label = text(row.label);
        const tag = row.tag === null || row.tag === undefined ? '' : text(row.tag);
        if (!label || tag === null) throw new CongresError('A V2 task email clip omitted its observed label or tag.', 'contract');
        return { label, tag };
      });
      return {
        taskId: input.taskId,
        taskName: text(task.name) ?? '',
        templates: safeTemplates,
        templateCount: safeTemplates.length,
        attachmentCount: attachments.length,
        clips: safeClips,
        modes: ['individual', 'coletivo'],
      };
    });
  }

  async updateTask(input: {
    taskId: string; status?: string; priority?: string; description?: string; deadline?: string; confirm: true;
  }, signal?: AbortSignal): Promise<V2TaskMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before updating a task.', 'contract');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.taskId)) throw new CongresError('Provide the task UUID returned by the V2 task search.', 'contract');
    const requestedFields = ['status', 'priority', 'description', 'deadline'].filter((field) => input[field as 'status' | 'priority' | 'description' | 'deadline'] !== undefined);
    if (requestedFields.length !== 1) throw new CongresError('Update exactly one task field per V2 request so that each change can be independently verified.', 'contract');
    const field = requestedFields[0]!;
    const prepared = await this.withSession(signal, async (_getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const data = await getJson(`/task/tasks/${encodeURIComponent(input.taskId)}/data`);
      const task = object(data.task);
      if (text(task.uuid) !== input.taskId) throw new CongresError('Congres returned a different task UUID; no update was sent.', 'contract');
      const permissions = permissionMap(data.permissions);
      if (field === 'status' ? permissions.changeStatus !== true : permissions.edit !== true) {
        throw new CongresError('The authenticated account cannot update this task field in Congres V2.', 'unavailable');
      }
      let value: string;
      if (field === 'status') value = resolveSemanticOptionId(data.statuses, input.status!, 'task status', taskStatusCode);
      else if (field === 'priority') value = resolveSemanticOptionId(data.priorities, input.priority!, 'task priority', priorityCode);
      else if (field === 'description') value = input.description!;
      else value = input.deadline!;
      if (field === 'description' && value.length > 12_000) throw new CongresError('Task description exceeds the supported V2 length.', 'contract');
      if (field === 'deadline' && /[\u0000-\u001f\u007f]/.test(value)) throw new CongresError('Task deadline contains unsupported control characters.', 'contract');
      return { path: `/task/tasks/${encodeURIComponent(input.taskId)}/field`, key: field === 'deadline' ? 'deadline_at' : field, value, mutate };
    });
    await prepared.mutate('PATCH', prepared.path, { field: prepared.key, value: prepared.value });
    const verified = await this.getTaskDetails({ taskId: input.taskId }, signal);
    const actual = field === 'status' ? taskStatusCode(verified.status)
      : field === 'priority' ? priorityCode(verified.priority)
        : field === 'description' ? verified.description
          : verified.deadline;
    const expected = field === 'status' ? taskStatusCode(input.status!)
      : field === 'priority' ? priorityCode(input.priority!)
        : field === 'description' ? input.description!
          : input.deadline!;
    if (actual !== expected) throw new CongresError(`Congres V2 did not confirm the task ${field} update; inspect this task UUID before retrying.`, 'unavailable');
    return { taskId: input.taskId, taskName: verified.title, status: verified.status, priority: verified.priority, verified: true, updatedFields: [field] };
  }

  async getTaskCreateFields(input: { query?: string; limit: number }, signal?: AbortSignal): Promise<V2TaskCreateFields> {
    return this.withSession(signal, async (_getPage, getJson) => {
      const form = await getJson('/task/tasks/create');
      const sourceOptions: Record<string, unknown[]> = {
        scopesFrom: array(form.scopesFrom),
        scopesTo: array(form.scopesTo),
        statuses: array(form.statuses),
        priorities: array(form.priorities),
        taskTypes: array(form.taskTypes),
      };
      const lists = Object.fromEntries(Object.entries(sourceOptions).map(([key, value]) => [key, boundedOptionList(value, input.query, input.limit)]));
      const optionFields = ['scopesFrom', 'scopesTo', 'statuses', 'priorities', 'taskTypes'] as const;
      return {
        fields: jsonFields(form.validationRules),
        scopesFrom: lists.scopesFrom.options,
        scopesTo: lists.scopesTo.options,
        statuses: lists.statuses.options,
        priorities: lists.priorities.options,
        taskTypes: lists.taskTypes.options,
        recurrenceOptions: array(form.recurrenceOptions).flatMap((item) => optionLabel(item) ? [optionLabel(item)!] : []).slice(0, input.limit),
        totalOptions: Object.fromEntries(optionFields.map((key) => [key, lists[key].total])),
        truncated: optionFields.some((key) => lists[key].truncated) || array(form.recurrenceOptions).length > input.limit,
      };
    });
  }

  async createTask(input: {
    taskName: string; sourceScope: string; destinationScope: string; status: string; priority: string;
    description?: string; deadline?: string; taskType?: string; confirm: true;
  }, signal?: AbortSignal): Promise<V2TaskCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before creating a task.', 'contract');
    const title = input.taskName.trim();
    if (title.length < 2 || title.length > 120 || /[<>\u0000-\u001f\u007f]/.test(title)) throw new CongresError('Provide a new V2 task title using plain text.', 'contract');
    const prepared = await this.withSession(signal, async (getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const [listPage, form] = await Promise.all([getPage('/task/tasks'), getJson('/task/tasks/create')]);
      if (listPage.props.can_create !== true) throw new CongresError('The authenticated account cannot create tasks in Congres V2.', 'unavailable');
      const validation = object(form.validationRules);
      const allowed = new Set(Object.keys(validation).map((name) => name.split('.')[0]));
      const required = ['name', 'scope_from_uuid', 'scope_to_uuid', 'status', 'priority'];
      if (required.some((field) => !allowed.has(field))) throw new CongresError('The V2 task creation form changed or does not validate the observed field contract; no task was created.', 'contract');
      if (input.description !== undefined && !allowed.has('description')) throw new CongresError('The V2 task form does not accept the requested description field.', 'contract');
      if (input.deadline !== undefined && !allowed.has('deadline_at')) throw new CongresError('The V2 task form does not accept the requested deadline field.', 'contract');
      if (input.taskType !== undefined && !allowed.has('task_type_uuid')) throw new CongresError('The V2 task form does not accept the requested task type field.', 'contract');
      if (allowed.has('task_type_uuid') && input.taskType === undefined) throw new CongresError('The V2 task form requires an explicit taskType; read current options first.', 'contract');
      const titlePage = await getPage(`/task/tasks?${new URLSearchParams({ search: title, page: '1', per_page: '100' }).toString()}`);
      const pageCollectionResult = pageCollection(titlePage, 'collection');
      if (pageCollectionResult.rows.some((row) => normalized(text(object(row).name) ?? '') === normalized(title))) throw new CongresError('A task with this exact title already exists; no task was created.', 'contract');
      const payload: ObjectValue = {
        name: title,
        scope_from_uuid: resolveOptionId(form.scopesFrom, input.sourceScope, 'task source sector'),
        scope_to_uuid: resolveOptionId(form.scopesTo, input.destinationScope, 'task destination sector'),
        status: resolveSemanticOptionId(form.statuses, input.status, 'task status', taskStatusCode),
        priority: resolveSemanticOptionId(form.priorities, input.priority, 'task priority', priorityCode),
      };
      if (input.description !== undefined) payload.description = input.description;
      if (input.deadline !== undefined) payload.deadline_at = input.deadline;
      if (input.taskType !== undefined) payload.task_type_uuid = resolveOptionId(form.taskTypes, input.taskType, 'task type');
      const draftToken = text(form.draftToken);
      if (draftToken) payload.draftToken = draftToken;
      return { payload, mutate };
    });
    let writeError: unknown;
    try { await prepared.mutate('POST', '/task/tasks', prepared.payload); } catch (error) { writeError = error; }
    const matches = await this.findExactTasks(title, signal);
    if (matches.length !== 1) {
      if (writeError) throw writeError;
      throw new CongresError('Congres V2 did not confirm task creation by exact title; inspect the task list before retrying.', 'unavailable');
    }
    const created = matches[0]!;
    try {
      const details = await this.getTaskDetails({ taskId: created.taskId }, signal);
      if (details.title !== title || taskStatusCode(details.status) !== taskStatusCode(input.status) || priorityCode(details.priority) !== priorityCode(input.priority)
        || normalized(details.sourceScope ?? '') !== normalized(input.sourceScope) || normalized(details.destinationScope ?? '') !== normalized(input.destinationScope)
        || (input.description !== undefined && details.description !== input.description)
        || (input.deadline !== undefined && details.deadline !== input.deadline)) throw new Error('The created task did not match the submitted values.');
      return {
        taskId: created.taskId,
        taskName: details.title,
        created: true,
        status: details.status,
        priority: details.priority,
        verifiedFields: ['title', 'sourceScope', 'destinationScope', 'status', 'priority', ...(input.description !== undefined ? ['description'] : []), ...(input.deadline !== undefined ? ['deadline'] : [])],
      };
    } catch (error) {
      let canDelete = false;
      try { canDelete = (await this.getTaskDetails({ taskId: created.taskId }, signal)).permissions.delete === true; } catch { /* Keep the exact created UUID for cleanup. */ }
      if (!canDelete) throw new CongresError(`The V2 task ${created.taskId} (${title}) was created but did not pass read-back, and this account cannot delete it. Do not retry; ask an authorized administrator to remove this exact task.`, 'unavailable');
      try {
        await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => mutate('DELETE', `/task/tasks/${encodeURIComponent(created.taskId)}`));
      } catch {
        throw new CongresError(`The V2 task ${created.taskId} (${title}) was created but could not be removed after failed verification. Do not retry; inspect this exact task.`, 'unavailable');
      }
      throw new CongresError('The V2 task did not match its submitted values and was removed by the MCP.', error instanceof CongresError ? error.code : 'contract');
    }
  }

  private async findExactTasks(title: string, signal?: AbortSignal): Promise<V2TaskSummary[]> {
    const first = await this.searchTasks({ query: title, page: 1, perPage: 100 }, signal);
    if (first.totalPages > 20) throw new CongresError('The V2 task title search is too broad to verify safely; refine the exact title before retrying.', 'contract');
    const matches = [...first.items.filter((item) => normalized(item.title) === normalized(title))];
    for (let page = 2; page <= first.totalPages; page++) {
      const next = await this.searchTasks({ query: title, page, perPage: 100 }, signal);
      matches.push(...next.items.filter((item) => normalized(item.title) === normalized(title)));
    }
    return matches;
  }

  async searchUsers(input: { query?: string; sector?: string; situation?: 'active' | 'removed'; inactive35Days?: boolean; page: number; perPage: number }, signal?: AbortSignal): Promise<V2PageResult<V2UserSummary>> {
    return this.withSession(signal, async (getPage) => {
      const first = await getPage('/admin/users');
      const scopes = array(first.props.scopes);
      const canViewLastAccess = first.props.canViewLastAccess === true;
      if (input.inactive35Days && !canViewLastAccess) throw new CongresError('The authenticated account cannot filter users by last access.', 'unavailable');
      const params = new URLSearchParams({ page: String(input.page), per_page: String(input.perPage) });
      if (input.query) params.set('search', input.query);
      if (input.sector) params.set('filter[scope_uuid]', resolveOptionId(scopes, input.sector, 'user sector'));
      if (input.situation) params.set('filter[situation]', input.situation);
      if (input.inactive35Days) params.set('filter[inactive_35d]', '1');
      const page = await getPage(`/admin/users?${params.toString()}`);
      const collection = pageCollection(page, 'users');
      const maySeeLastAccess = page.props.canViewLastAccess === true;
      const items = collection.rows.map((value) => {
        const row = object(value);
        const lastActivityAt = maySeeLastAccess ? nullableText(row.last_activity_at) : null;
        return {
          userId: text(row.uuid) ?? '',
          name: text(row.name) ?? '',
          sector: nullableText(row.scope_name),
          situation: nullableText(row.situation),
          neverLogged: maySeeLastAccess ? row.last_activity_at == null : null,
          lastActivityAt,
          lastAccessVisible: maySeeLastAccess,
          mcpAccess: typeof row.mcp_access === 'boolean' || typeof row.mcp_access === 'string' ? row.mcp_access : null,
        };
      });
      return pageResult(collection.meta, items);
    });
  }

  async getUserHistory(input: { userId: string; page: number }, signal?: AbortSignal): Promise<V2AuditHistoryPage> {
    if (!isUuid(input.userId) || !Number.isSafeInteger(input.page) || input.page < 1 || input.page > 1000) {
      throw new CongresError('Use a user UUID returned by the V2 directory and a history page from 1 to 1000.', 'contract');
    }
    return this.withSession(signal, async (_getPage, getJson) =>
      parseAuditHistoryPage(await getJson(`/history/user/${encodeURIComponent(input.userId)}?page=${input.page}`), input.page));
  }

  async getProjectHistory(input: { projectId: string; page: number }, signal?: AbortSignal): Promise<V2AuditHistoryPage> {
    if (!isUuid(input.projectId) || !Number.isSafeInteger(input.page) || input.page < 1 || input.page > 1000) {
      throw new CongresError('Use a project UUID returned by the V2 directory and a history page from 1 to 1000.', 'contract');
    }
    return this.withSession(signal, async (_getPage, getJson) =>
      parseAuditHistoryPage(await getJson(`/project/projects/${encodeURIComponent(input.projectId)}/history?page=${input.page}`), input.page));
  }

  async countUserChanges(input: { userId: string; maxPages: number }, signal?: AbortSignal): Promise<V2UserChangeCount> {
    if (!isUuid(input.userId) || !Number.isSafeInteger(input.maxPages) || input.maxPages < 1 || input.maxPages > 50) {
      throw new CongresError('Use a user UUID returned by the V2 directory and maxPages from 1 to 50.', 'contract');
    }
    return this.withSession(signal, async (_getPage, getJson) => {
      const first = parseAuditHistoryPage(await getJson(`/history/user/${encodeURIComponent(input.userId)}?page=1`), 1);
      const totalPages = first.totalPages;
      const pagesToRead = Math.min(totalPages, input.maxPages);
      let changeCount = 0;
      let eventCount = 0;
      let otherCount = 0;
      let scannedRecords = 0;
      const targets = new Map<string, number>();
      for (let currentPage = 1; currentPage <= pagesToRead; currentPage++) {
        const current = currentPage === 1 ? first : parseAuditHistoryPage(
          await getJson(`/history/user/${encodeURIComponent(input.userId)}?page=${currentPage}`), currentPage,
        );
        if (current.total !== first.total || current.totalPages !== totalPages) throw new CongresError('Congres history pagination changed during the count; inspect again before relying on a total.', 'unavailable');
        scannedRecords += current.items.length;
        for (const item of current.items) {
          if (item.type === 'change') changeCount++;
          else if (item.type === 'event') eventCount++;
          else otherCount++;
          if (item.target) targets.set(item.target, (targets.get(item.target) ?? 0) + 1);
        }
      }
      const countComplete = pagesToRead === totalPages;
      return {
        userId: input.userId,
        totalRecords: first.total,
        changeCount,
        eventCount,
        otherCount,
        scannedRecords,
        scannedPages: pagesToRead,
        totalPages,
        countComplete,
        recordsConsistent: countComplete && scannedRecords === first.total,
        targets: [...targets].map(([target, count]) => ({ target, count })).sort((a, b) => a.target.localeCompare(b.target)),
      };
    });
  }

  async checkUserChangedProject(input: { userId: string; projectId: string; maxPages: number }, signal?: AbortSignal): Promise<V2UserProjectChangeCheck> {
    if (!isUuid(input.userId) || !isUuid(input.projectId) || !Number.isSafeInteger(input.maxPages) || input.maxPages < 1 || input.maxPages > 50) {
      throw new CongresError('Use V2 user/project UUIDs and maxPages from 1 to 50.', 'contract');
    }
    const user = await this.getUserDetails({ userId: input.userId }, signal);
    const requestedName = normalized(user.name);
    if (!requestedName) throw new CongresError('The selected user has no visible display name for matching project history.', 'contract');
    return this.withSession(signal, async (_getPage, getJson) => {
      const path = (page: number) => `/project/projects/${encodeURIComponent(input.projectId)}/history?page=${page}`;
      const first = parseAuditHistoryPage(await getJson(path(1)), 1);
      const pagesToRead = Math.min(first.totalPages, input.maxPages);
      const matches: Array<{ historyId: string; createdAt: string | null; changedFields: V2AuditChangeField[] }> = [];
      let matchingChangeCount = 0;
      for (let currentPage = 1; currentPage <= pagesToRead; currentPage++) {
        const current = currentPage === 1 ? first : parseAuditHistoryPage(await getJson(path(currentPage)), currentPage);
        if (current.total !== first.total || current.totalPages !== first.totalPages) throw new CongresError('Project history pagination changed during the check; inspect again before relying on a negative result.', 'unavailable');
        for (const item of current.items) {
          if (item.type !== 'change' || !item.author || normalized(item.author) !== requestedName) continue;
          matchingChangeCount++;
          if (matches.length < 20) matches.push({ historyId: item.historyId, createdAt: item.createdAt, changedFields: item.changedFields });
        }
      }
      return {
        userId: input.userId,
        projectId: input.projectId,
        userName: user.name,
        changed: matchingChangeCount > 0,
        matchingChangeCount,
        completeScan: pagesToRead === first.totalPages,
        scannedPages: pagesToRead,
        totalPages: first.totalPages,
        matchedBy: 'exact_normalized_display_name',
        identityVerified: false,
        matches,
      };
    });
  }

  async getUserDetails(input: { userId: string }, signal?: AbortSignal): Promise<V2UserDetails> {
    return this.withSession(signal, async (getPage, getJson) => {
      const listing = await getPage('/admin/users');
      const canViewCpf = listing.props.canViewCpf === true;
      const canViewLastAccess = listing.props.canViewLastAccess === true;
      const data = await getJson(`/admin/users/${encodeURIComponent(input.userId)}/data`);
      const user = object(data.user);
      if (text(user.uuid) !== input.userId) throw new CongresError('Congres returned a user that does not match the requested UUID.', 'contract');
      const audit = object(user.audit);
      return {
        userId: input.userId,
        name: text(user.name) ?? '',
        identifier: canViewCpf ? nullableText(user.username) : null,
        email: nullableText(user.email),
        sector: nullableText(user.scope_name),
        situation: nullableText(user.situation),
        neverLogged: canViewLastAccess && typeof user.never_logged === 'boolean' ? user.never_logged : null,
        lastActivityAt: canViewLastAccess ? nullableText(audit.last_activity_at) : null,
        canViewCpf,
        canViewLastAccess,
        phone: boundedDescription(user.phone),
        cellphone: boundedDescription(user.cellphone),
        role: optionMappedLabel(user.role_uuid, data.personRoles),
        roleExtra: nullableText(user.role_extra),
        city: nullableText(user.city_name),
        birthday: nullableText(user.birthday),
        advisorName: nullableText(user.advisor_name),
        advisorEmail: nullableText(user.advisor_email),
        advisorCellphone: nullableText(user.advisor_cellphone),
        notes: nullableText(user.obs),
        permissions: Object.fromEntries(Object.entries(data).filter(([key, value]) => /^can[A-Z]/.test(key) && typeof value === 'boolean')) as Record<string, boolean>,
      };
    });
  }

  async getUserPermissions(input: { userId: string }, signal?: AbortSignal): Promise<V2UserPermissionCatalog> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.userId)) throw new CongresError('Provide the user UUID returned by the V2 directory.', 'contract');
    return this.withSession(signal, async (_getPage, getJson) => parseV2UserPermissionCatalog(
      input.userId,
      await getJson(`/admin/users/${encodeURIComponent(input.userId)}/permissions`),
    ));
  }

  async getUserManagerOptions(input: { module?: V2UserPermissionModule } = {}, signal?: AbortSignal): Promise<V2UserManagerOptions> {
    const requestedModules: V2UserPermissionModule[] = input.module
      ? [input.module]
      : ['calendar', 'task', 'project', 'performance'];
    return this.withSession(signal, async (getPage) => {
      const modules: V2UserManagerOptions['modules'] = [];
      for (const module of requestedModules) {
        const page = await getPage(`/admin/users/module/${module}`);
        if (page.component !== 'Admin/Users/ModuleUsers' || text(page.props.module) !== module) {
          throw new CongresError('The V2 user-module permission page changed; no legacy manager-assignment route was called.', 'contract');
        }
        const moduleLabel = text(page.props.moduleLabel);
        const rolesRaw = object(page.props.roleOptions);
        const roleOptions = permissionChoiceOptions(rolesRaw);
        if (!moduleLabel || !Object.keys(rolesRaw).length || roleOptions.length !== Object.keys(rolesRaw).length
          || Object.keys(rolesRaw).some((role) => !/^\d{1,4}$/.test(role))) {
          throw new CongresError('The V2 user-module role options no longer match the observed label map.', 'contract');
        }

        const extraKeysRaw = object(page.props.extraKeysByRole);
        const extraKeysByRole = Object.fromEntries(Object.entries(extraKeysRaw).flatMap(([role, keys]) =>
          /^\d{1,4}$/.test(role) && Array.isArray(keys) && keys.length <= 40
            && keys.every((key) => typeof key === 'string' && /^[a-z][a-z0-9_]{0,63}$/i.test(key))
            ? [[role, keys as string[]]]
            : [],
        ));
        const knownRoles = new Set(roleOptions.map(({ value }) => value));
        if (Object.keys(extraKeysByRole).length !== Object.keys(extraKeysRaw).length
          || Object.keys(extraKeysByRole).some((role) => !knownRoles.has(role))) {
          throw new CongresError('The V2 user-module extra-field map changed; no legacy manager-assignment route was called.', 'contract');
        }

        const extraRaw = object(page.props.extraOptions);
        if (Object.keys(extraRaw).length > 40) throw new CongresError('The V2 user-module exposed too many extra permission fields.', 'contract');
        const extraOptions = Object.fromEntries(Object.entries(extraRaw).map(([key, options]) => {
          if (!/^[a-z][a-z0-9_]{0,63}$/i.test(key)) throw new CongresError('The V2 user-module extra-field key is invalid.', 'contract');
          const parsed = permissionChoiceOptions(options);
          const optionCount = Array.isArray(options) ? options.length : Object.keys(object(options)).length;
          if (parsed.length !== optionCount) throw new CongresError('The V2 user-module extra-field options changed shape.', 'contract');
          return [key, parsed];
        }));
        if (Object.values(extraKeysByRole).flat().some((key) => !Object.hasOwn(extraOptions, key))) {
          throw new CongresError('The V2 user-module role refers to an extra field without current options.', 'contract');
        }
        modules.push({ module, name: moduleLabel, roleOptions, extraKeysByRole, extraOptions });
      }
      return { modules };
    });
  }

  async setScopeFilter(input: { page: 'project_dashboard'; scope: string; confirm: true }, signal?: AbortSignal): Promise<V2ScopeFilterResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before changing the Congres V2 project-dashboard scope preference.', 'contract');
    const requested = input.scope.trim();
    if (!requested || requested.length > 160 || /[<>\u0000-\u001f\u007f]/.test(requested)) {
      throw new CongresError('Provide an exact visible V2 project-dashboard scope name or UUID.', 'contract');
    }
    return this.withSession(signal, async (getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      const readDashboardScope = async () => {
        const page = await getPage('/project/dashboard/scope');
        if (page.component !== 'Project/Dashboard/Index') throw new CongresError('The V2 project-dashboard scope page changed; no preference was updated.', 'contract');
        const scopeRows = array(page.props.scopes);
        const scopes = scopeRows.flatMap((value) => {
          const row = object(value);
          const id = text(row.uuid);
          const name = text(row.name);
          return id && name ? [{ id, name }] : [];
        });
        if (!scopeRows.length || scopes.length !== scopeRows.length || scopes.length > 500) {
          throw new CongresError('The V2 project-dashboard scope choices changed shape; no preference was updated.', 'contract');
        }
        const selected = text(page.props.scopeSelected);
        if (!selected || !scopes.some((scope) => scope.id === selected)) {
          throw new CongresError('The current V2 project-dashboard scope is missing or outside the available scope choices.', 'contract');
        }
        return { scopes, selected };
      };

      const before = await readDashboardScope();
      const scopeId = resolveOptionId(before.scopes, requested, 'project-dashboard scope');
      const target = before.scopes.find((scope) => scope.id === scopeId)!;
      if (before.selected === scopeId) return { page: 'project_dashboard', scope: target.name, changed: false, verified: true };

      await mutate('PATCH', '/account/field', { field: 'dashboard_project_scope_uuid', value: scopeId });
      const after = await readDashboardScope();
      if (after.selected !== scopeId) {
        throw new CongresError('The V2 scope preference update was sent once but the selected dashboard scope did not match on read-back. Inspect the setting before retrying.', 'unavailable');
      }
      return { page: 'project_dashboard', scope: target.name, changed: true, verified: true };
    });
  }

  async updateUserPermission(input: V2UserPermissionUpdateInput, signal?: AbortSignal): Promise<V2UserPermissionUpdateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before changing a V2 user permission.', 'contract');
    if (!isUuid(input.userId) || !isUuid(input.permissionId)) throw new CongresError('Use the user and permission UUIDs returned by the V2 permission catalog.', 'contract');
    if (!['calendar', 'task', 'project', 'performance'].includes(input.module)) throw new CongresError('Choose a module shown by the V2 permission catalog.', 'contract');
    if (!input.userName.trim() || input.userName.length > 160 || /[\u0000-\u001f\u007f]/.test(input.userName)) throw new CongresError('Provide the exact user name shown by the V2 directory.', 'contract');
    if (input.value.length > 256 || /[\u0000-\u001f\u007f]/.test(input.value)) throw new CongresError('Provide one exact value from the V2 permission editor.', 'contract');
    const extraKey = input.field.startsWith('extra.') ? input.field.slice(6) : null;
    if (input.field !== 'role' && (!extraKey || !/^[a-z][a-z0-9_]{0,63}$/i.test(extraKey))) throw new CongresError('The V2 permission editor supports only the role field or an observed extra.<field>.', 'contract');

    return this.withSession(signal, async (_getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const userData = await getJson(`/admin/users/${encodeURIComponent(input.userId)}/data`);
      const user = object(userData.user);
      if (text(user.uuid) !== input.userId || normalized(text(user.name) ?? '') !== normalized(input.userName)) {
        throw new CongresError('The V2 user UUID and exact name do not identify the same account; no permission was changed.', 'contract');
      }
      const before = parseV2UserPermissionCatalog(input.userId, await getJson(`/admin/users/${encodeURIComponent(input.userId)}/permissions`));
      const module = before.modules.find((item) => item.module === input.module);
      const target = module?.entries.find((item) => item.permissionId === input.permissionId);
      if (!module?.visible || !target) throw new CongresError('The exact V2 permission is not visible in the selected user/module page; no change was sent.', 'unavailable');
      if (!target.canEdit) throw new CongresError('The V2 permission row does not allow editing for this account.', 'unavailable');

      let serverValue: string | number;
      let selectedLabel: string;
      if (input.field === 'role') {
        const choices = module.roleOptions.filter((choice) => normalized(choice.label) === normalized(input.value));
        if (choices.length !== 1) throw new CongresError('Choose one exact, unique role label from the V2 permission catalog.', 'contract');
        selectedLabel = choices[0]!.label;
        serverValue = /^\d+$/.test(choices[0]!.value) ? Number(choices[0]!.value) : choices[0]!.value;
      } else {
        const allowedKeys = module.extraKeysByRole[String(target.roleValue)] ?? [];
        if (!extraKey || !allowedKeys.includes(extraKey)) throw new CongresError('The selected extra field is not editable for the current V2 permission role.', 'contract');
        const choices = (module.extraOptions[extraKey] ?? []).filter((choice) => normalized(choice.label) === normalized(input.value));
        if (choices.length !== 1) throw new CongresError('Choose one exact, unique value from the V2 permission field options.', 'contract');
        selectedLabel = choices[0]!.label;
        serverValue = /^\d+$/.test(choices[0]!.value) ? Number(choices[0]!.value) : choices[0]!.value;
      }

      await mutate('PATCH', `/admin/permissions/${encodeURIComponent(input.permissionId)}/inline-update`, { field: input.field, value: serverValue });
      const after = parseV2UserPermissionCatalog(input.userId, await getJson(`/admin/users/${encodeURIComponent(input.userId)}/permissions`));
      const updated = after.modules.find((item) => item.module === input.module)?.entries.find((item) => item.permissionId === input.permissionId);
      const actual = input.field === 'role' ? updated?.roleValue : (extraKey ? updated?.extra[extraKey] : undefined);
      if (!updated || (Array.isArray(actual) ? actual.length !== 1 || String(actual[0]) !== String(serverValue) : String(actual) !== String(serverValue))) {
        throw new CongresError('The V2 permission update was sent once but could not be confirmed by a fresh permission read. Inspect the record before retrying.', 'unavailable');
      }
      return { userId: input.userId, permissionId: input.permissionId, module: input.module, field: input.field, value: selectedLabel, verified: true };
    });
  }

  async manageUserAdminAction(input: V2UserAdminActionInput, signal?: AbortSignal): Promise<V2UserAdminActionResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before performing this V2 user action.', 'contract');
    if (!isUuid(input.userId) || !input.userName.trim() || input.userName.length > 160 || /[\u0000-\u001f\u007f]/.test(input.userName)) {
      throw new CongresError('Provide the exact user UUID and name shown by the V2 directory.', 'contract');
    }
    if (input.action === 'delete_permission' && !isUuid(input.permissionId)) throw new CongresError('Use the permission UUID returned by the user permission catalog.', 'contract');

    return this.withSession(signal, async (getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const userData = await getJson(`/admin/users/${encodeURIComponent(input.userId)}/data`);
      const user = object(userData.user);
      if (text(user.uuid) !== input.userId || normalized(text(user.name) ?? '') !== normalized(input.userName)) {
        throw new CongresError('The V2 user UUID and exact name do not identify the same account; no action was sent.', 'contract');
      }

      if (input.action === 'delete_permission') {
        const before = parseV2UserPermissionCatalog(input.userId, await getJson(`/admin/users/${encodeURIComponent(input.userId)}/permissions`));
        const module = before.modules.find((item) => item.module === input.module);
        const target = module?.entries.find((item) => item.permissionId === input.permissionId);
        if (!module?.visible || !target) throw new CongresError('The exact V2 permission is not visible in the selected user/module page; nothing was deleted.', 'unavailable');
        if (!target.canDelete) throw new CongresError('The selected V2 permission row does not allow deletion for this account.', 'unavailable');
        await mutate('DELETE', `/admin/permissions/${encodeURIComponent(input.permissionId)}`);
        const after = parseV2UserPermissionCatalog(input.userId, await getJson(`/admin/users/${encodeURIComponent(input.userId)}/permissions`));
        if (after.modules.find((item) => item.module === input.module)?.entries.some((item) => item.permissionId === input.permissionId)) {
          throw new CongresError('The V2 permission deletion was sent once but the permission remains visible. Inspect it before retrying.', 'unavailable');
        }
        return { action: input.action, userId: input.userId, userName: text(user.name) ?? input.userName, submitted: true, verified: true, verification: 'readback', changedFields: ['permission'] };
      }

      const page = await getPage(`/admin/users/${encodeURIComponent(input.userId)}`);
      const targetPageUser = object(page.props.user);
      if (page.component !== 'Admin/Users/UserCompleteView' || text(targetPageUser.uuid) !== input.userId) {
        throw new CongresError('The V2 user detail page changed; no administrative action was sent.', 'contract');
      }
      const authUser = object(object(page.props.auth).user);
      const permissionFlags = object(userData);
      const actionConfig: Record<Exclude<V2UserAdminActionInput['action'], 'delete_permission'>, {
        method: V2MutationMethod;
        path: string;
        permission: string;
        resultField?: string;
        resultValue?: string | boolean;
        changedField: string;
      }> = {
        inactivate_user: { method: 'POST', path: `/admin/users/${input.userId}/inactivate`, permission: 'canToggleStatus', resultField: 'situation', resultValue: 'removed', changedField: 'situation' },
        reactivate_user: { method: 'POST', path: `/admin/users/${input.userId}/reactivate`, permission: 'canToggleStatus', resultField: 'situation', resultValue: 'active', changedField: 'situation' },
        grant_client_admin: { method: 'POST', path: `/admin/users/${input.userId}/client-admin`, permission: 'canToggleClientAdmin', resultField: 'is_client_admin', resultValue: true, changedField: 'clientAdmin' },
        revoke_client_admin: { method: 'DELETE', path: `/admin/users/${input.userId}/client-admin`, permission: 'canToggleClientAdmin', resultField: 'is_client_admin', resultValue: false, changedField: 'clientAdmin' },
        mark_key_person: { method: 'POST', path: `/admin/users/${input.userId}/key-person`, permission: 'canToggleKeyPerson', resultField: 'key_person', resultValue: true, changedField: 'keyPerson' },
        unmark_key_person: { method: 'DELETE', path: `/admin/users/${input.userId}/key-person`, permission: 'canToggleKeyPerson', resultField: 'key_person', resultValue: false, changedField: 'keyPerson' },
        grant_mcp_access: { method: 'POST', path: `/admin/users/${input.userId}/mcp-access`, permission: 'canToggleMcpAccess', resultField: 'has_mcp', resultValue: true, changedField: 'mcpAccess' },
        revoke_mcp_access: { method: 'DELETE', path: `/admin/users/${input.userId}/mcp-access`, permission: 'canToggleMcpAccess', resultField: 'has_mcp', resultValue: false, changedField: 'mcpAccess' },
        send_credentials: { method: 'POST', path: `/admin/users/${input.userId}/send-credentials`, permission: 'canSendCredentials', changedField: 'credentialsEmail' },
      };
      const config = actionConfig[input.action];
      if (!config) throw new CongresError('This administrative operation has no validated V2 equivalent.', 'unavailable');
      if (permissionFlags[config.permission] !== true) throw new CongresError(`The V2 user record does not grant ${config.permission}; no action was sent.`, 'unavailable');
      if (input.action === 'inactivate_user' && text(authUser.uuid) === input.userId) throw new CongresError('The V2 interface does not allow inactivating the currently authenticated user.', 'unavailable');

      if (input.action === 'inactivate_user' && text(user.situation) !== 'active') throw new CongresError('The selected V2 user is not active; no inactivation was sent.', 'contract');
      if (input.action === 'reactivate_user' && text(user.situation) !== 'removed') throw new CongresError('The selected V2 user is not inactive; no reactivation was sent.', 'contract');

      const mutation = await mutate(config.method, config.path);
      if (mutation.finalPath !== config.path) throw new CongresError('The V2 administrative action redirected; inspect its result before retrying.', 'unavailable');

      if (input.action === 'send_credentials') {
        const kind = text(mutation.response?.type);
        if (kind !== 'welcome' && kind !== 'recovery') throw new CongresError('The V2 credentials-email request was accepted without a recognized welcome/recovery acknowledgement. Do not retry until checking the account.', 'unavailable');
        return { action: input.action, userId: input.userId, userName: text(user.name) ?? input.userName, submitted: true, verified: false, verification: 'upstream_response', changedFields: ['credentialsEmail'] };
      }

      if (input.action === 'inactivate_user' || input.action === 'reactivate_user') {
        const after = await getJson(`/admin/users/${encodeURIComponent(input.userId)}/data`);
        if (text(object(after.user).situation) !== config.resultValue) throw new CongresError('The V2 user status action was sent once but a fresh profile read did not confirm the requested status. Inspect the account before retrying.', 'unavailable');
        return { action: input.action, userId: input.userId, userName: text(user.name) ?? input.userName, submitted: true, verified: true, verification: 'readback', changedFields: [config.changedField] };
      }

      if (input.action === 'grant_mcp_access' || input.action === 'revoke_mcp_access') {
        const query = new URLSearchParams({ search: input.userName, page: '1', per_page: '100' });
        const afterPage = await getPage(`/admin/users?${query.toString()}`);
        if (afterPage.component !== 'Admin/Users/Index') throw new CongresError('The V2 user list changed; MCP access cannot be verified safely.', 'contract');
        const rows = pageCollection(afterPage, 'users').rows.map(object);
        const matches = rows.filter((row) => text(row.uuid) === input.userId && normalized(text(row.name) ?? '') === normalized(input.userName));
        const access = matches.length === 1 ? matches[0]!.mcp_access : undefined;
        const expected = config.resultValue === true;
        const actual = typeof access === 'boolean' ? access : access === 1 || access === '1' || access === 'true' ? true : access === 0 || access === '0' || access === 'false' ? false : null;
        if (actual !== expected) throw new CongresError('The V2 MCP access action was sent once but the directory does not confirm its requested state. Inspect the account before retrying.', 'unavailable');
        return { action: input.action, userId: input.userId, userName: text(user.name) ?? input.userName, submitted: true, verified: true, verification: 'readback', changedFields: [config.changedField] };
      }

      const resultFlag = mutation.response?.[config.resultField ?? ''];
      if (typeof resultFlag !== 'boolean' || resultFlag !== config.resultValue) {
        throw new CongresError('The V2 administrative action was sent once but its response did not confirm the requested access state. Inspect the account before retrying.', 'unavailable');
      }
      return { action: input.action, userId: input.userId, userName: text(user.name) ?? input.userName, submitted: true, verified: true, verification: 'upstream_response', changedFields: [config.changedField] };
    });
  }

  async inspectUserPermissionsShape(userId: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) throw new CongresError('Provide a V2 user UUID.', 'contract');
    return this.withSession(signal, async (_getPage, getJson) => {
      const data = await getJson(`/admin/users/${encodeURIComponent(userId)}/permissions`);
      return {
        keys: Object.keys(data).sort(),
        valueTypes: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value])),
        arrayKeys: Object.fromEntries(Object.entries(data).filter(([, value]) => Array.isArray(value)).map(([key, value]) => [key, array(value).slice(0, 2).map((row) => Object.keys(object(row)).sort())])),
        modules: Object.fromEntries(Object.entries(object(data.permissionsByModule)).map(([module, value]) => [module, {
          type: Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value,
          keys: Object.keys(object(value)).sort(),
          rows: array(value).slice(0, 2).map((row) => Object.keys(object(row)).sort()),
          fields: Object.fromEntries(Object.entries(object(value)).map(([key, field]) => [key, {
            type: Array.isArray(field) ? 'array' : field === null ? 'null' : typeof field,
            count: Array.isArray(field) ? field.length : undefined,
            rowKeys: array(field).slice(0, 2).map((row) => Object.keys(object(row)).sort()),
            objectKeys: Object.keys(object(field)).sort(),
          }])),
          permissionRows: array(object(object(value).permissions).data).slice(0, 2).map((row) => Object.keys(object(row)).sort()),
          permissionSampleTypes: Object.fromEntries(Object.entries(object(array(object(object(value).permissions).data)[0])).map(([key, field]) => [key, Array.isArray(field) ? 'array' : field === null ? 'null' : typeof field])),
          permissionMetaKeys: Object.keys(object(object(object(value).permissions).meta)).sort(),
        }])),
      };
    });
  }

  async updateUser(input: {
    userId: string;
    field: 'name' | 'email' | 'username' | 'scope' | 'role' | 'phone' | 'cellphone' | 'roleExtra' | 'birthday'
      | 'advisorName' | 'advisorEmail' | 'advisorCellphone' | 'notes';
    value: string;
    confirm: true;
  }, signal?: AbortSignal): Promise<V2UserMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before updating a Congres V2 user.', 'contract');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.userId)) throw new CongresError('Provide the user UUID returned by the V2 directory.', 'contract');
    const value = input.value.trim();
    if (value.length > (input.field === 'notes' ? 4000 : 254) || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(value)) throw new CongresError('Provide a bounded plain-text V2 user field value.', 'contract');
    if (!value && !['phone', 'cellphone', 'roleExtra', 'birthday', 'advisorName', 'advisorEmail', 'advisorCellphone', 'notes'].includes(input.field)) {
      throw new CongresError('This V2 user field cannot be cleared with an empty value.', 'contract');
    }
    if (input.field === 'email' || input.field === 'advisorEmail') {
      if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new CongresError('Provide a valid email address.', 'contract');
    }
    const fieldNames: Record<typeof input.field, string> = {
      name: 'name', email: 'email', username: 'username', scope: 'scope_uuid', role: 'role_uuid', phone: 'phone',
      cellphone: 'cellphone', roleExtra: 'role_extra', birthday: 'birthday', advisorName: 'advisor_name',
      advisorEmail: 'advisor_email', advisorCellphone: 'advisor_cellphone', notes: 'obs',
    };
    const upstreamField = fieldNames[input.field];
    const prepared = await this.withSession(signal, async (_getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const current = await getJson(`/admin/users/${encodeURIComponent(input.userId)}/data`);
      const currentUser = object(current.user);
      if (text(currentUser.uuid) !== input.userId) throw new CongresError('Congres returned a user that does not match the requested UUID; no update was sent.', 'contract');
      const permissions = object(current);
      if (permissions.canEdit !== true) throw new CongresError('The authenticated account cannot edit this user in Congres V2.', 'unavailable');
      if (input.field === 'scope' && permissions.canEditScope !== true) throw new CongresError('The authenticated account cannot change this user’s sector in Congres V2.', 'unavailable');
      if (input.field === 'username' && permissions.canEditUsername !== true) throw new CongresError('The authenticated account cannot change this user’s identifier in Congres V2.', 'unavailable');
      const form = await getJson('/admin/users/create');
      const validation = object(form.validationRules);
      if (!(upstreamField in validation)) throw new CongresError(`The V2 user form does not accept ${upstreamField}; no update was sent.`, 'contract');
      let upstreamValue: string = value;
      if (input.field === 'scope' || input.field === 'role') {
        const options = input.field === 'scope' ? form.scopes : form.personRoles;
        upstreamValue = resolveOptionId(options, value, input.field === 'scope' ? 'user sector' : 'user role');
      }
      return { mutate, upstreamField, upstreamValue };
    });
    await prepared.mutate('PATCH', `/admin/users/${encodeURIComponent(input.userId)}/inline-update`, { field: prepared.upstreamField, value: prepared.upstreamValue });
    const verified = await this.getUserDetails({ userId: input.userId }, signal);
    const actual: Record<typeof input.field, unknown> = {
      name: verified.name, email: verified.email, username: verified.identifier, scope: verified.sector, role: verified.role,
      phone: verified.phone, cellphone: verified.cellphone, roleExtra: verified.roleExtra, birthday: verified.birthday,
      advisorName: verified.advisorName, advisorEmail: verified.advisorEmail, advisorCellphone: verified.advisorCellphone, notes: verified.notes,
    };
    const actualValue = actual[input.field];
    if (input.field === 'username' && !verified.canViewCpf) throw new CongresError(`The updated V2 identifier is not visible for read-back; inspect user ${input.userId} before retrying.`, 'unavailable');
    if (actualValue === null || actualValue === undefined) {
      if (value !== '' || !['phone', 'cellphone', 'roleExtra', 'birthday', 'advisorName', 'advisorEmail', 'advisorCellphone', 'notes'].includes(input.field)) {
        throw new CongresError(`The updated V2 field ${input.field} is not visible for read-back; inspect user ${input.userId} before retrying.`, 'unavailable');
      }
    } else if (normalized(String(actualValue)) !== normalized(value)) {
      throw new CongresError(`Congres V2 did not confirm the requested user field ${input.field}; inspect user ${input.userId} before retrying.`, 'unavailable');
    }
    return { userId: input.userId, name: verified.name, updatedField: input.field, verified: true };
  }

  async updateOwnProfile(input: {
    name?: string; phone?: string; cellphone?: string; advisorName?: string; advisorEmail?: string;
    advisorCellphone?: string; birthday?: string; notes?: string; confirm: true;
  }, signal?: AbortSignal): Promise<V2OwnProfileMutationResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before updating the V2 account profile.', 'contract');
    const fields = ['name', 'phone', 'cellphone', 'advisorName', 'advisorEmail', 'advisorCellphone', 'birthday', 'notes'] as const;
    const requested = fields.filter((field) => input[field] !== undefined);
    if (requested.length !== 1) throw new CongresError('Update exactly one account profile field per V2 call.', 'contract');
    const field = requested[0]!;
    const value = String(input[field]).trim();
    if (value.length > (field === 'notes' ? 4000 : 254) || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(value)) throw new CongresError('Provide a bounded plain-text account profile value.', 'contract');
    if (field === 'name' && !value) throw new CongresError('The account name cannot be empty.', 'contract');
    if ((field === 'advisorEmail' && value) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new CongresError('Provide a valid advisor email address.', 'contract');
    const upstreamField: Record<typeof field, string> = {
      name: 'name', phone: 'phone', cellphone: 'cellphone', advisorName: 'advisor_name',
      advisorEmail: 'advisor_email', advisorCellphone: 'advisor_cellphone', birthday: 'birthday', notes: 'obs',
    };
    const key = upstreamField[field];
    const profilePath = '/account/profile';
    const current = await this.withSession(signal, async (_getPage, getJson) => {
      const response = await getJson(profilePath);
      if (response.canEdit !== true) throw new CongresError('The authenticated account cannot edit its profile in Congres V2.', 'unavailable');
      const user = object(response.user);
      const currentValue = user[key];
      if (typeof currentValue !== 'string' && currentValue !== null && currentValue !== undefined) throw new CongresError('The V2 account profile field has an unexpected type; no update was sent.', 'contract');
      return currentValue;
    });
    if (String(current ?? '') === value) return { updatedFields: [field], verified: true };
    await this.withSession(signal, async (_getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      await mutate('PATCH', '/account/field', { field: key, value });
    });
    const actual = await this.withSession(signal, async (_getPage, getJson) => {
      const response = await getJson(profilePath);
      const user = object(response.user);
      return user[key];
    });
    if ((actual === null || actual === undefined) ? value !== '' : normalized(String(actual)) !== normalized(value)) {
      throw new CongresError(`Congres V2 did not confirm the account profile field ${field}; inspect the profile before retrying.`, 'unavailable');
    }
    return { updatedFields: [field], verified: true };
  }

  async getUserCreateFields(input: { query?: string; limit: number }, signal?: AbortSignal): Promise<V2UserCreateFields> {
    return this.withSession(signal, async (_getPage, getJson) => {
      const form = await getJson('/admin/users/create');
      const scopes = boundedOptionList(form.scopes, input.query, input.limit);
      const roles = boundedOptionList(form.personRoles, input.query, input.limit);
      return {
        fields: jsonFields(form.validationRules),
        scopes: scopes.options,
        roles: roles.options,
        totalOptions: { scopes: scopes.total, roles: roles.total },
        truncated: scopes.truncated || roles.truncated,
      };
    });
  }

  async createUser(input: {
    name: string; email: string; username: string; scope?: string; role?: string;
    phone?: string; cellphone?: string; roleExtra?: string; birthday?: string;
    advisorName?: string; advisorEmail?: string; advisorCellphone?: string; notes?: string; confirm: true;
  }, signal?: AbortSignal): Promise<V2UserCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before creating a Congres V2 user.', 'contract');
    const name = input.name.trim();
    const email = input.email.trim();
    const username = input.username.trim();
    if (name.length < 1 || name.length > 160 || username.length < 1 || username.length > 160
      || /[<>\u0000-\u001f\u007f]/.test(name + username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new CongresError('Provide a plain-text name and username and a valid email for the new V2 user.', 'contract');
    }
    const optionalFields = {
      phone: input.phone, cellphone: input.cellphone, role_extra: input.roleExtra, birthday: input.birthday,
      advisor_name: input.advisorName, advisor_email: input.advisorEmail, advisor_cellphone: input.advisorCellphone, obs: input.notes,
    };
    for (const [field, value] of Object.entries(optionalFields)) {
      if (value !== undefined && (value.length > (field === 'obs' ? 4000 : 254) || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(value))) {
        throw new CongresError(`The V2 user field ${field} is too long or contains control characters.`, 'contract');
      }
    }
    if (input.advisorEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.advisorEmail)) throw new CongresError('Provide a valid advisor email address.', 'contract');
    const prepared = await this.withSession(signal, async (getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const directory = await getPage('/admin/users');
      if (directory.props.administersUsers !== true) throw new CongresError('The authenticated account cannot administer users in Congres V2.', 'unavailable');
      const form = await getJson('/admin/users/create');
      const validation = object(form.validationRules);
      const requiredContract = ['name', 'username', 'email'];
      if (requiredContract.some((field) => !(field in validation))) throw new CongresError('The V2 user creation form changed; no account was created.', 'contract');
      const fields: Record<string, unknown> = { name, username, email };
      if (input.scope !== undefined) fields.scope_uuid = resolveOptionId(form.scopes, input.scope, 'user sector');
      if (input.role !== undefined) fields.role_uuid = resolveOptionId(form.personRoles, input.role, 'user role');
      for (const [field, value] of Object.entries(optionalFields)) if (value !== undefined) fields[field] = value;
      for (const [field, rules] of Object.entries(validation)) {
        if (/\brequired(?:\b|:|\|)/.test(Array.isArray(rules) ? rules.join('|') : String(rules)) && fields[field] === undefined) {
          throw new CongresError(`The V2 user form requires ${field}, which this tool does not have a verified value for; no account was created.`, 'contract');
        }
      }
      const matches = await this.findUsersByEmail(email, signal);
      if (matches.length) throw new CongresError('A V2 user with this exact email already exists; no account was created.', 'contract');
      return { payload: fields, mutate };
    });
    let writeError: unknown;
    try { await prepared.mutate('POST', '/admin/users', prepared.payload); } catch (error) { writeError = error; }
    const matches = await this.findUsersByEmail(email, signal);
    if (matches.length !== 1) {
      if (writeError) throw writeError;
      throw new CongresError('Congres V2 did not confirm user creation by exact email. Do not retry until the directory is checked.', 'unavailable');
    }
    const created = matches[0]!;
    const details = await this.getUserDetails({ userId: created.userId }, signal);
    const verified: string[] = ['name', 'email'];
    if (details.name !== name || normalized(details.email ?? '') !== normalized(email)) throw new CongresError(`User ${created.userId} appeared after creation but its name or email did not match. Do not retry; inspect this exact account.`, 'unavailable');
    if (!details.canViewCpf || normalized(details.identifier ?? '') !== normalized(username)) throw new CongresError(`User ${created.userId} appeared after creation but its username could not be verified. Do not retry; inspect this exact account.`, 'unavailable');
    verified.push('username');
    if (input.scope !== undefined) {
      if (normalized(details.sector ?? '') !== normalized(input.scope)) throw new CongresError(`User ${created.userId} appeared after creation but its sector did not match. Do not retry; inspect this exact account.`, 'unavailable');
      verified.push('scope');
    }
    if (input.role !== undefined) {
      if (normalized(details.role ?? '') !== normalized(input.role)) throw new CongresError(`User ${created.userId} appeared after creation but its role did not match. Do not retry; inspect this exact account.`, 'unavailable');
      verified.push('role');
    }
    const optionalReadBack: Array<[string, string | undefined, unknown]> = [
      ['phone', input.phone, details.phone], ['cellphone', input.cellphone, details.cellphone], ['roleExtra', input.roleExtra, details.roleExtra],
      ['birthday', input.birthday, details.birthday], ['advisorName', input.advisorName, details.advisorName],
      ['advisorEmail', input.advisorEmail, details.advisorEmail], ['advisorCellphone', input.advisorCellphone, details.advisorCellphone], ['notes', input.notes, details.notes],
    ];
    for (const [field, expected, actual] of optionalReadBack) {
      if (expected === undefined) continue;
      if ((actual === null || actual === undefined) ? expected !== '' : normalized(String(actual)) !== normalized(expected)) {
        throw new CongresError(`User ${created.userId} appeared after creation but field ${field} did not match. Do not retry; inspect this exact account.`, 'unavailable');
      }
      verified.push(field);
    }
    return { userId: created.userId, name: details.name, created: true, verified: true, verifiedFields: verified };
  }

  private async findUsersByEmail(email: string, signal?: AbortSignal): Promise<V2UserSummary[]> {
    const first = await this.searchUsers({ query: email, page: 1, perPage: 100 }, signal);
    if (first.totalPages > 10) throw new CongresError('The V2 email lookup is too broad to verify safely; no user account was created.', 'contract');
    const candidates = [...first.items];
    for (let page = 2; page <= first.totalPages; page++) candidates.push(...(await this.searchUsers({ query: email, page, perPage: 100 }, signal)).items);
    const matches: V2UserSummary[] = [];
    for (const candidate of candidates) {
      const detail = await this.getUserDetails({ userId: candidate.userId }, signal);
      if (normalized(detail.email ?? '') === normalized(email)) matches.push(candidate);
    }
    return matches;
  }

  async listScopes(input: { page: number; perPage: number }, signal?: AbortSignal): Promise<V2PageResult<V2ScopeSummary>> {
    return this.withSession(signal, async (getPage) => {
      const params = new URLSearchParams({ page: String(input.page), per_page: String(input.perPage) });
      const page = await getPage(`/admin/scopes?${params.toString()}`);
      if (page.component !== 'Admin/Scopes/Index') throw new CongresError('Congres returned a different page than the observed scope directory.', 'contract');
      const collection = pageCollection(page, 'scopes');
      const items = collection.rows.map((value) => {
        const row = object(value);
        const scopeId = text(row.uuid);
        const name = text(row.name);
        if (!scopeId || !name) throw new CongresError('Congres returned a scope without its observed UUID and name.', 'contract');
        return {
          scopeId,
          name,
          parentName: nullableText(row.parent_name),
          projectCount: nonNegativeIntegerOrNull(row.projects_count),
          taskCount: nonNegativeIntegerOrNull(row.tasks_count),
          userCount: nonNegativeIntegerOrNull(row.users_count),
          canReceiveTasksFromAll: typeof row.can_receive_task_from_all === 'boolean' ? row.can_receive_task_from_all : null,
        };
      });
      return pageResult(collection.meta, items);
    });
  }

  async getScopeCreateFields(signal?: AbortSignal): Promise<V2ScopeCreateFields> {
    return this.withSession(signal, async (getPage) => {
      const page = await getPage('/admin/scopes');
      if (page.component !== 'Admin/Scopes/Index') throw new CongresError('Congres returned a different page than the observed V2 scope directory.', 'contract');
      const parents = array(page.props.parentScopes);
      return { parentScopes: parents.flatMap((item) => optionLabel(item) ? [optionLabel(item)!] : []).slice(0, 100) };
    });
  }

  async createScope(input: { scopeName: string; parentScope?: string; confirm: true }, signal?: AbortSignal): Promise<V2ScopeCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit confirmation is required before creating a Congres V2 sector.', 'contract');
    const name = input.scopeName.trim();
    if (name.length < 2 || name.length > 160 || /[<>\u0000-\u001f\u007f]/.test(name)) throw new CongresError('Provide a plain-text sector name between 2 and 160 characters.', 'contract');
    const prepared = await this.withSession(signal, async (getPage, _getJson, _readText, _readInertiaPage, mutate) => {
      const page = await getPage('/admin/scopes');
      if (page.component !== 'Admin/Scopes/Index') throw new CongresError('Congres returned a different page than the observed V2 scope directory; no sector was created.', 'contract');
      if (page.props.administersUsers !== true) throw new CongresError('The authenticated account cannot administer sectors in Congres V2.', 'unavailable');
      const parents = array(page.props.parentScopes);
      const parentUuid = input.parentScope === undefined ? null : resolveOptionId(parents, input.parentScope, 'parent sector');
      const before = await this.findExactScopes(name, signal);
      if (before.length) throw new CongresError('A V2 sector with this exact name already exists; no sector was created.', 'contract');
      return { parentUuid, mutate };
    });
    let writeError: unknown;
    try {
      await prepared.mutate('POST', '/admin/scopes', {
        name, parent_uuid: prepared.parentUuid, acting_as_uuid: null, can_receive_task_from_all: false,
      });
    } catch (error) { writeError = error; }
    const matches = await this.findExactScopes(name, signal);
    if (matches.length !== 1) {
      if (writeError) throw writeError;
      throw new CongresError('Congres V2 did not confirm sector creation by exact name. Do not retry until the sector directory is checked.', 'unavailable');
    }
    if (input.parentScope !== undefined && normalized(matches[0]!.parentName ?? '') !== normalized(input.parentScope)) {
      throw new CongresError(`Sector ${matches[0]!.scopeId} was created but its parent did not match. Do not retry; inspect this exact sector.`, 'unavailable');
    }
    return { scopeName: name, created: true, verified: true };
  }

  async updateScope(input: V2ScopeUpdateInput, signal?: AbortSignal): Promise<V2ScopeUpdateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit approval is required before updating a Congres V2 sector.', 'contract');
    if (!isUuid(input.scopeId)) throw new CongresError('Use a sector UUID returned by the V2 sector directory.', 'contract');
    if (!input.currentName.trim() || input.currentName.length > 160 || /[\u0000-\u001f\u007f]/.test(input.currentName)) {
      throw new CongresError('Provide the exact current sector name shown by V2.', 'contract');
    }
    const requestedFields = [input.newName !== undefined, input.canReceiveTasksFromAll !== undefined].filter(Boolean).length;
    if (requestedFields !== 1) throw new CongresError('Update exactly one confirmed V2 sector field: newName or canReceiveTasksFromAll.', 'contract');
    const newName = input.newName?.trim();
    if (newName !== undefined && (newName.length < 2 || newName.length > 160 || /[<>\u0000-\u001f\u007f]/.test(newName))) {
      throw new CongresError('Provide a plain-text sector name between 2 and 160 characters.', 'contract');
    }

    return this.withSession(signal, async (_getPage, getJson, _readText, _readInertiaPage, mutate) => {
      const path = `/admin/scopes/${encodeURIComponent(input.scopeId)}`;
      const before = await getJson(path);
      if (text(before.uuid) !== input.scopeId || normalized(text(before.name) ?? '') !== normalized(input.currentName)) {
        throw new CongresError('The sector UUID and exact current name do not match; no update was sent.', 'contract');
      }
      if (object(before.permissions).can_update !== true) throw new CongresError('The current V2 account cannot update this sector.', 'unavailable');

      let field: V2ScopeUpdateResult['updatedField'];
      let value: string | boolean;
      if (newName !== undefined) {
        field = 'name';
        value = newName;
        if (normalized(text(before.name) ?? '') === normalized(newName)) return { scopeId: input.scopeId, scopeName: text(before.name)!, updatedField: field, verified: true };
        const duplicates = await this.findExactScopes(newName, signal);
        if (duplicates.some((scope) => scope.scopeId !== input.scopeId)) throw new CongresError('Another V2 sector already uses this exact name; no update was sent.', 'contract');
      } else {
        field = 'can_receive_task_from_all';
        value = input.canReceiveTasksFromAll!;
        if (before.can_receive_task_from_all === value) return { scopeId: input.scopeId, scopeName: text(before.name)!, updatedField: field, verified: true };
      }

      let writeError: unknown;
      try {
        // The V2 inline editor sends the changed field as a top-level JSON property.
        await mutate('PATCH', `${path}/inline-update`, { [field]: value });
      } catch (error) { writeError = error; }
      let after: ObjectValue;
      try { after = await getJson(path); }
      catch { throw new CongresError('The V2 sector update may have been submitted, but its read-back failed. Inspect this sector before retrying.', 'unavailable'); }
      const verified = text(after.uuid) === input.scopeId && (field === 'name'
        ? normalized(text(after.name) ?? '') === normalized(String(value))
        : after.can_receive_task_from_all === value);
      if (!verified) {
        if (writeError) throw new CongresError('The V2 sector update was not confirmed by read-back. Inspect this sector before retrying.', 'unavailable');
        throw new CongresError('The V2 sector update response was received, but its requested field did not match on read-back.', 'unavailable');
      }
      return { scopeId: input.scopeId, scopeName: text(after.name) ?? input.currentName, updatedField: field, verified: true };
    });
  }

  private async findExactScopes(name: string, signal?: AbortSignal): Promise<V2ScopeSummary[]> {
    const first = await this.listScopes({ page: 1, perPage: 100 }, signal);
    if (first.totalPages > 20) throw new CongresError('The V2 sector directory is too large to verify safely.', 'contract');
    const matches = [...first.items.filter((scope) => normalized(scope.name) === normalized(name))];
    for (let page = 2; page <= first.totalPages; page++) {
      const next = await this.listScopes({ page, perPage: 100 }, signal);
      matches.push(...next.items.filter((scope) => normalized(scope.name) === normalized(name)));
    }
    return matches;
  }

  async getCalendarConfigurationFields(input: { cityQuery?: string; personName?: string } = {}, signal?: AbortSignal): Promise<V2CalendarConfigurationFields> {
    if (input.cityQuery !== undefined && (input.cityQuery.trim().length < 3 || input.cityQuery.length > 200 || /[\u0000-\u001f\u007f]/.test(input.cityQuery))) {
      throw new CongresError('Use at least three plain-text characters to search V2 cities.', 'contract');
    }
    if (input.personName !== undefined && (input.personName.trim().length < 2 || input.personName.length > 160 || /[\u0000-\u001f\u007f]/.test(input.personName))) {
      throw new CongresError('Provide a bounded exact calendar owner name.', 'contract');
    }
    return this.withSession(signal, async (getPage, getJson, readText) => {
      const [calendarPage, formValue] = await Promise.all([getPage('/admin/calendar-structure'), getJson('/calendar/agendas/create')]);
      const structure = calendarStructureEntries(calendarPage);
      const { parents, levels } = calendarCreateForm(formValue);
      if (parents.some((parent) => !structure.some((entry) => entry.uuid === parent.id && normalized(entry.name) === normalized(parent.label)))) {
        throw new CongresError('The V2 calendar form options did not match the current calendar structure.', 'contract');
      }
      const cities = input.cityQuery
        ? lookupOptionsFromText(await readText(`/cities/lookup?search=${encodeURIComponent(input.cityQuery.trim())}`), 'city').map(({ label }) => label)
        : [];
      const personMatchCount = input.personName
        ? lookupOptionsFromText(await readText(`/calendar/agendas/owners?search=${encodeURIComponent(input.personName.trim())}`), 'calendar owner')
          .filter(({ label }) => normalized(label) === normalized(input.personName!)).length
        : null;
      return {
        parentScopes: parents.map(({ label }) => label),
        levels: levels.map(({ label }) => label),
        cities,
        personMatchCount,
      };
    });
  }

  async createCalendarConfiguration(input: V2CalendarConfigurationCreateInput, signal?: AbortSignal): Promise<V2CalendarConfigurationCreateResult> {
    if (input.confirm !== true) throw new CongresError('Explicit user approval is required before creating a V2 calendar configuration.', 'contract');
    const name = input.scopeName.trim();
    const personName = input.personName?.trim();
    const cityName = input.city.trim();
    const optionalText: Array<{ value: string | undefined; maxLength: number }> = [
      { value: input.parentScope, maxLength: 255 }, { value: input.header, maxLength: 65_535 },
      { value: input.replyTo, maxLength: 255 }, { value: input.level, maxLength: 255 },
      { value: input.subjectLevel, maxLength: 255 }, { value: input.participantsLevel, maxLength: 255 },
      { value: input.descriptionLevel, maxLength: 255 }, { value: input.attachmentsLevel, maxLength: 255 },
    ];
    if (!name || name.length > 255 || /[\u0000-\u001f\u007f]/.test(name)
      || (personName !== undefined && (personName.length < 2 || personName.length > 160 || /[\u0000-\u001f\u007f]/.test(personName)))
      || cityName.length < 3 || cityName.length > 200 || /[\u0000-\u001f\u007f]/.test(cityName)
      || optionalText.some(({ value, maxLength }) => value !== undefined && (value.length > maxLength || /[\u0000-\u001f\u007f]/.test(value)))) {
      throw new CongresError('Provide bounded plain-text values matching the current V2 calendar form.', 'contract');
    }
    const prepared = await this.withSession(signal, async (getPage, getJson, readText, _readInertiaPage, mutate) => {
      const admin = await getPage('/admin/calendar-structure');
      if (typeof admin.props.canCreate !== 'boolean') {
        throw new CongresError('The V2 calendar administration permission page changed; no configuration was created.', 'contract');
      }
      if (admin.props.canCreate !== true) throw new CongresError('The authenticated account cannot create calendar configurations in Congres V2.', 'unavailable');
      const structure = calendarStructureEntries(admin);
      const form = calendarCreateForm(await getJson('/calendar/agendas/create'));
      if (form.parents.some((parent) => !structure.some((entry) => entry.uuid === parent.id && normalized(entry.name) === normalized(parent.label)))) {
        throw new CongresError('The V2 calendar form options did not match the current calendar structure; no configuration was created.', 'contract');
      }
      const parent = input.parentScope === undefined
        ? form.parents.length === 1 ? form.parents[0] : undefined
        : form.parents.find(({ label }) => normalized(label) === normalized(input.parentScope!));
      if (!parent || (input.parentScope !== undefined && form.parents.filter(({ label }) => normalized(label) === normalized(input.parentScope!)).length !== 1)) {
        throw new CongresError('Choose one exact parent agenda from congres_get_calendar_configuration_fields; no configuration was created.', 'contract');
      }
      const [cityOptions, ownerOptions] = await Promise.all([
        readText(`/cities/lookup?search=${encodeURIComponent(cityName)}`).then((body) => lookupOptionsFromText(body, 'city')),
        personName
          ? readText(`/calendar/agendas/owners?search=${encodeURIComponent(personName)}`).then((body) => lookupOptionsFromText(body, 'calendar owner'))
          : Promise.resolve([] as V2Option[]),
      ]);
      const cityUuid = resolveOptionId(cityOptions, cityName, 'calendar city');
      const personUuid = personName ? resolveOptionId(ownerOptions, personName, 'calendar owner') : null;
      const levelNumber = (requested: string | undefined, field: string) => {
        const id = resolveOptionId(form.levels, requested ?? 'Nenhum', field);
        const value = Number(id);
        if (!Number.isSafeInteger(value) || value < 0) throw new CongresError(`The V2 ${field} option has an invalid numeric identifier.`, 'contract');
        return value;
      };
      const payload: ObjectValue = {
        name,
        parent_uuid: parent.id,
        person_uuid: personUuid,
        logo: null,
        header: input.header ?? '',
        city_uuid: cityUuid,
        reply_to: input.replyTo ?? '',
        level: levelNumber(input.level, 'calendar visibility'),
        subject_level: levelNumber(input.subjectLevel, 'subject visibility'),
        participants_level: levelNumber(input.participantsLevel, 'participant visibility'),
        description_level: levelNumber(input.descriptionLevel, 'description visibility'),
        attachments_level: levelNumber(input.attachmentsLevel, 'attachment visibility'),
        see_invites: input.seeInvites ?? true,
        show_blocks: input.showBlocks ?? true,
        see_shared_contacts: input.seeSharedContacts ?? false,
      };
      const duplicates = structure.filter((entry) => entry.parentUuid === parent.id && normalized(entry.name) === normalized(name));
      if (duplicates.length) throw new CongresError('A calendar with this exact name already exists under the selected parent; no configuration was created.', 'contract');
      return { payload, parentName: parent.label, cityName, personName, mutate };
    });

    let mutationResult: V2MutationResult;
    try { mutationResult = await prepared.mutate('POST', '/calendar/agendas', prepared.payload); }
    catch {
      throw new CongresError('The V2 calendar creation POST did not confirm success. Inspect the calendar before retrying to avoid a duplicate.', 'unavailable');
    }
    let calendarUuid = calendarUuidFromMutation(mutationResult);
    if (!calendarUuid) {
      let entries: V2CalendarStructureEntry[];
      try {
        entries = await this.withSession(signal, async (getPage) => calendarStructureEntries(await getPage('/admin/calendar-structure')));
      } catch {
        throw new CongresError('The V2 calendar creation outcome is uncertain because its independent read-back failed. Inspect the calendar before retrying.', 'unavailable');
      }
      const parent = prepared.payload.parent_uuid;
      const matches = entries.filter((entry) => entry.parentUuid === parent && normalized(entry.name) === normalized(name));
      if (matches.length !== 1) {
        throw new CongresError('The V2 calendar creation outcome is uncertain; inspect the calendar before retrying to avoid a duplicate.', 'unavailable');
      }
      calendarUuid = matches[0]!.uuid;
    }
    let data: ObjectValue;
    try {
      data = await this.withSession(signal, async (_getPage, getJson) => getJson(`/calendar/agendas/${encodeURIComponent(calendarUuid!)}/edit`));
    } catch {
      throw new CongresError('The calendar was created, but its agenda settings could not be independently verified. Inspect it before retrying.', 'unavailable');
    }
    const agenda = object(data.agenda);
    const values = object(data.values);
    const city = object(values.city);
    const person = object(values.person);
    const personMatches = prepared.payload.person_uuid === null
      ? values.person === null || values.person === undefined || !text(person.uuid)
      : text(person.uuid) === prepared.payload.person_uuid && normalized(text(person.name) ?? '') === normalized(prepared.personName ?? '');
    const valueMatches = text(agenda.uuid) === calendarUuid && normalized(text(agenda.name) ?? '') === normalized(name)
      && normalized(text(values.name) ?? '') === normalized(name)
      && text(values.parent_uuid) === prepared.payload.parent_uuid
      && text(city.uuid) === prepared.payload.city_uuid && normalized(text(city.name) ?? '') === normalized(prepared.cityName)
      && personMatches
      && ['level', 'subject_level', 'participants_level', 'description_level', 'attachments_level'].every((field) => values[field] === prepared.payload[field])
      && ['see_invites', 'show_blocks', 'see_shared_contacts'].every((field) => values[field] === prepared.payload[field])
      && (text(values.header) ?? '') === prepared.payload.header
      && (text(values.reply_to) ?? '') === prepared.payload.reply_to;
    if (!valueMatches) throw new CongresError('The calendar exists, but its saved settings do not match the requested values. Inspect it before retrying.', 'unavailable');
    return { scopeName: name, created: true, verified: true, submittedFields: Object.keys(prepared.payload).sort() };
  }

  async listPersonRoles(input: { page: number; perPage: number }, signal?: AbortSignal): Promise<V2PageResult<V2PersonRoleSummary>> {
    return this.withSession(signal, async (getPage) => {
      const params = new URLSearchParams({ page: String(input.page), per_page: String(input.perPage) });
      const page = await getPage(`/admin/person-roles?${params.toString()}`);
      if (page.component !== 'Admin/PersonRoles/Index') throw new CongresError('Congres returned a different page than the observed role directory.', 'contract');
      const collection = pageCollection(page, 'personRoles');
      const items = collection.rows.map((value) => {
        const row = object(value);
        const roleId = text(row.uuid);
        const name = text(row.name);
        if (!roleId || !name) throw new CongresError('Congres returned a person role without its observed UUID and name.', 'contract');
        return {
          roleId,
          name,
          active: typeof row.active === 'boolean' ? row.active : null,
          userCount: nonNegativeIntegerOrNull(row.count),
        };
      });
      return pageResult(collection.meta, items);
    });
  }

  async getWorkQueueSummary(signal?: AbortSignal): Promise<V2WorkQueueSummary> {
    return this.withSession(signal, async (getPage) => {
      const page = await getPage('/dashboard');
      if (page.component !== 'WorkQueue/Index') throw new CongresError('Congres returned a different dashboard page than the observed work queue.', 'contract');
      const queue = object(page.props.queueSidebar);
      const queueArrays = ['recentProjects', 'recentTasks', 'favoriteTasks', 'calendarEvents', 'taskDeadlines'];
      if (queueArrays.some((key) => !Array.isArray(queue[key]))) throw new CongresError('Congres returned an unexpected work queue summary.', 'contract');
      return {
        recentProjects: array(queue.recentProjects).length,
        recentTasks: array(queue.recentTasks).length,
        favoriteTasks: array(queue.favoriteTasks).length,
        calendarEvents: array(queue.calendarEvents).length,
        taskDeadlines: array(queue.taskDeadlines).length,
        hasMoreFavorites: queue.hasMoreFavorites === true,
      };
    });
  }

  async getWorkOverview(input: {
    query?: string;
    sector?: string;
    manager?: string;
    projectStatus?: string;
    taskStatus?: string;
    priority?: string;
    year?: string;
    tag?: string;
    page: number;
    perPage: number;
  }, signal?: AbortSignal): Promise<V2WorkOverview> {
    const [projects, tasks, queue] = await Promise.all([
      this.searchProjects({
        query: input.query,
        sector: input.sector,
        manager: input.manager,
        status: input.projectStatus,
        priority: input.priority,
        year: input.year,
        tag: input.tag,
        page: input.page,
        perPage: input.perPage,
        includeIndicatorDetails: false,
      }, signal),
      this.searchTasks({
        query: input.query,
        status: input.taskStatus,
        page: input.page,
        perPage: input.perPage,
      }, signal),
      this.getWorkQueueSummary(signal),
    ]);
    return { projects, tasks, queue };
  }

  async inspectFrontendAssets(pageName:
    | 'dashboard' | 'projects' | 'project-create' | 'tasks' | 'task-create' | 'users' | 'user-create' | 'scopes', signal?: AbortSignal,
  ): Promise<string[]> {
    const pagePaths = {
      dashboard: '/dashboard',
      projects: '/project/projects',
      'project-create': '/project/projects/create',
      tasks: '/task/tasks',
      'task-create': '/task/tasks/create',
      users: '/admin/users',
      'user-create': '/admin/users/create',
      scopes: '/admin/scopes',
    } as const;
    return this.withSession(signal, async (_getPage, _getJson, readText) => {
      const html = await readText(pagePaths[pageName]);
      const paths: string[] = [];
      for (const tag of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
        const reference = tag[0].match(/(?:src|href)=["']([^"']+)["']/i)?.[1];
        if (!reference) continue;
        const url = new URL(reference, ORIGIN);
        if (url.origin === ORIGIN && url.pathname.endsWith('.js') && !url.pathname.includes('..')) paths.push(url.pathname);
      }
      return [...new Set(paths)];
    });
  }

  async inspectFrontendAsset(path: string, signal?: AbortSignal): Promise<string> {
    if (!/^\/(?:build|assets)\/[a-zA-Z0-9_./-]+\.js$/.test(path) || path.includes('..')) {
      throw new CongresError('The requested frontend asset path is not an observed safe asset.', 'contract');
    }
    return this.withSession(signal, async (_getPage, _getJson, readText) => readText(path));
  }

  async inspectInertiaPage(pageName:
    | 'project-create' | 'task-create' | 'user-create', signal?: AbortSignal,
  ): Promise<{ component: string | null; propNames: string[]; status: number }> {
    const pagePaths = {
      'project-create': '/project/projects/create',
      'task-create': '/task/tasks/create',
      'user-create': '/admin/users/create',
    } as const;
    return this.withSession(signal, async (_getPage, _getJson, _readText, readInertiaPage) => readInertiaPage(pagePaths[pageName]));
  }

  async inspectWriteForm(pageName: 'project-create' | 'task-create' | 'user-create', signal?: AbortSignal): Promise<Record<string, unknown>> {
    const formPaths = { 'project-create': '/project/projects/create', 'task-create': '/task/tasks/create', 'user-create': '/admin/users/create' } as const;
    return this.withSession(signal, async (_getPage, getJson) => {
      const form = await getJson(formPaths[pageName]);
      const nested = Object.fromEntries(Object.entries(form).filter(([, value]) => isObject(value)).map(([key, value]) => [key, Object.keys(object(value)).sort()]));
      const counts = Object.fromEntries(Object.entries(form).filter(([, value]) => Array.isArray(value)).map(([key, value]) => [key, (value as unknown[]).length]));
      return { keys: Object.keys(form).sort(), nestedKeys: nested, optionCounts: counts, validationFields: Object.keys(object(form.validationRules)).sort() };
    });
  }

  async inspectPageCapabilities(pageName: 'projects' | 'tasks' | 'users' | 'scopes', signal?: AbortSignal): Promise<Record<string, unknown>> {
    const pagePaths = { projects: '/project/projects', tasks: '/task/tasks', users: '/admin/users', scopes: '/admin/scopes' } as const;
    const collectionKeys = { projects: 'collection', tasks: 'collection', users: 'users', scopes: 'scopes' } as const;
    return this.withSession(signal, async (getPage) => {
      const page = await getPage(pagePaths[pageName]);
      const collection = object(page.props[collectionKeys[pageName]]);
      const rows = array(collection.data);
      const capabilities = Object.fromEntries(Object.entries(object(page.props.permissions)).filter(([, value]) => typeof value === 'boolean'));
      const rowAbilities = Object.fromEntries(Object.entries(object(object(rows[0]).abilities)).filter(([, value]) => typeof value === 'boolean'));
      const topLevelFlags = Object.fromEntries(Object.entries(page.props).filter(([, value]) => typeof value === 'boolean'));
      return { component: page.component, capabilityFlags: capabilities, rowAbilityFlags: rowAbilities, topLevelFlags };
    });
  }

  private async withSession<T>(signal: AbortSignal | undefined, operation: (
    getPage: (path: string) => Promise<V2Page>,
    getJson: (path: string) => Promise<ObjectValue>,
    readText: (path: string) => Promise<string>,
    readInertiaPage: (path: string) => Promise<{ component: string | null; propNames: string[]; status: number }>,
    mutate: (method: V2MutationMethod, path: string, data?: ObjectValue) => Promise<V2MutationResult>,
    getBinary: (path: string, maxBytes: number) => Promise<V2BinaryResult>,
    mutateForm: (path: string, form: FormData) => Promise<V2MutationResult>,
  ) => Promise<T>, operationTimeoutMs = OPERATION_TIMEOUT_MS): Promise<T> {
    const username = this.credentials !== undefined
      ? this.credentials.username.trim()
      : this.requiresRequestCredentials
        ? ''
        : this.env.USUARIO_CONGRES?.trim() || this.env.CONGRES_USERNAME?.trim();
    const password = this.credentials !== undefined
      ? this.credentials.password
      : this.requiresRequestCredentials
        ? undefined
        : this.env.PASSWORD_CONGRES || this.env.CONGRES_PASSWORD;
    if (this.requiresRequestCredentials && (!username || !password)) {
      throw new CongresError('No validated Congres account is linked to this MCP identity. Link one in the account settings and try again.', 'authentication');
    }
    if (!username || !password) throw new CongresError('Configure as credenciais do Congres nas variáveis seguras do servidor.', 'configuration');
    const operationSignal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(operationTimeoutMs)]);
    const createRequester = (jar: CookieJar) => async (path: string, init: RequestInit = {}, maxBytes = MAX_RESPONSE_BYTES, timeoutMs = REQUEST_TIMEOUT_MS): Promise<RequestResult> => {
      let url = new URL(path, ORIGIN);
      let method = (init.method ?? 'GET').toUpperCase();
      let body = init.body;
      for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
        if (url.origin !== ORIGIN || url.protocol !== 'https:') throw new CongresError('Congres redirected outside its configured HTTPS origin.', 'contract');
        const headers = new Headers(init.headers);
        headers.set('accept', headers.get('accept') ?? 'text/html,application/xhtml+xml');
        headers.set('user-agent', 'congres-mcp/0.2.0');
        const cookie = jar.header(url.pathname);
        if (cookie) headers.set('cookie', cookie);
        if (method !== 'GET' && method !== 'HEAD') headers.set('origin', ORIGIN);
        let response: Response;
        try {
          response = await this.fetcher(url, {
            method,
            headers,
            body,
            redirect: 'manual',
            signal: AbortSignal.any([operationSignal, AbortSignal.timeout(timeoutMs)]),
          });
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') throw error;
          if (error instanceof DOMException && error.name === 'TimeoutError') throw new CongresError('A consulta ao Congres V2 expirou; tente novamente mais tarde.', 'unavailable');
          throw new CongresError('Não foi possível acessar o Congres V2 pela rede configurada.', 'unavailable');
        }
        jar.add(response.headers);
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('location');
          await response.body?.cancel();
          if (!location || redirects === MAX_REDIRECTS) throw new CongresError('Congres retornou um redirecionamento inesperado.', 'contract');
          const next = new URL(location, url);
          if (next.origin !== ORIGIN || next.protocol !== 'https:') throw new CongresError('Congres redirecionou para fora da origem HTTPS configurada.', 'contract');
          if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === 'POST')) {
            method = 'GET';
            body = undefined;
          }
          url = next;
          continue;
        }
        const responseBytes = await this.readBody(response, maxBytes);
        return { response, body: new TextDecoder().decode(responseBytes), bytes: responseBytes, url };
      }
      throw new CongresError('Congres retornou redirecionamentos demais.', 'contract');
    };

    const sessionKey = credentialsSessionKey(username, password);
    const session = await this.getSession(sessionKey, async () => {
      const jar = new CookieJar();
      const request = createRequester(jar);
      const login = await request('/login', { headers: { accept: 'text/html' } });
      if (login.response.status !== 200) throw new CongresError('A página de login do Congres V2 não está disponível.', 'unavailable');
      const loginPage = extractPage(login.body);
      const csrf = csrfFrom(login.body);
      const xsrf = jar.get('XSRF-TOKEN');
      if (!csrf || !loginPage?.version || !xsrf) throw new CongresError('O formulário de login do Congres V2 mudou; a integração precisa ser revisada.', 'contract');
      const loginResult = await request('/login', {
        method: 'POST',
        headers: {
          accept: 'application/json, text/plain, */*',
          'content-type': 'application/json',
          'x-requested-with': 'XMLHttpRequest',
          'x-inertia': 'true',
          'x-inertia-version': loginPage.version,
          'x-csrf-token': csrf,
          'x-xsrf-token': safeDecode(xsrf),
          referer: `${ORIGIN}/login`,
        },
        body: JSON.stringify({ username, password, remember: false }),
      });
      if (loginResult.response.status === 429) throw new CongresError('O Congres V2 limitou temporariamente novas autenticações; aguarde alguns minutos antes de tentar novamente.', 'unavailable');
      const authenticatedPage = extractPage(loginResult.body);
      if (loginResult.response.status !== 200 || loginResult.url.pathname === '/login' || authenticatedPage?.component === 'Auth/Login') {
        throw new CongresError('A autenticação no Congres V2 falhou; confira as credenciais seguras e o acesso da conta.', 'authentication');
      }
      return { jar, csrfToken: csrf, inertiaVersion: loginPage.version, expiresAt: Date.now() + SESSION_CACHE_TTL_MS };
    });
    const request = createRequester(session.jar);

    const getPage = async (path: string): Promise<V2Page> => {
      const result = await request(path, { headers: { accept: 'text/html,application/xhtml+xml' } });
      if (result.response.status === 401 || result.response.status === 403) throw new CongresError('A conta autenticada não tem acesso a esta área do Congres V2.', 'unavailable');
      if (result.response.status !== 200) throw new CongresError('A leitura da área do Congres V2 não foi concluída.', 'unavailable');
      const currentCsrf = csrfFrom(result.body);
      if (currentCsrf) session.csrfToken = currentCsrf;
      const page = extractPage(result.body);
      if (!page || page.component === 'Auth/Login' || result.url.pathname === '/login') {
        this.invalidateSession(sessionKey, session.jar);
        throw new CongresError('A sessão autenticada do Congres V2 expirou ou a resposta mudou.', 'authentication');
      }
      return page;
    };
    const getJson = async (path: string): Promise<ObjectValue> => {
      const result = await request(path, { headers: { accept: 'application/json, text/html', 'x-requested-with': 'XMLHttpRequest' } });
      if (result.response.status === 401 || result.response.status === 403) throw new CongresError('A conta autenticada não tem acesso a esta área do Congres V2.', 'unavailable');
      if (result.response.status !== 200) throw new CongresError('O formulário ou detalhe do Congres V2 não pôde ser lido.', 'unavailable');
      const contentType = result.response.headers.get('content-type')?.toLowerCase().split(';')[0].trim();
      if (contentType !== 'application/json' && !contentType?.endsWith('+json')) {
        if (extractPage(result.body)?.component === 'Auth/Login' || result.url.pathname === '/login') {
          this.invalidateSession(sessionKey, session.jar);
          throw new CongresError('A sessão autenticada do Congres V2 expirou.', 'authentication');
        }
        throw new CongresError('Congres V2 retornou um formato diferente do JSON observado.', 'contract');
      }
      let parsed: unknown;
      try { parsed = JSON.parse(result.body) as unknown; } catch { throw new CongresError('Congres V2 retornou um JSON inválido.', 'contract'); }
      if (!isObject(parsed)) throw new CongresError('Congres V2 retornou uma estrutura JSON inesperada.', 'contract');
      return parsed;
    };
    const readText = async (path: string): Promise<string> => {
      const result = await request(path, { headers: { accept: '*/*' } });
      if (result.response.status !== 200) throw new CongresError('A leitura do recurso estático do Congres V2 não foi concluída.', 'unavailable');
      return result.body;
    };
    const getBinary = async (path: string, maxBytes: number): Promise<V2BinaryResult> => {
      if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_ATTACHMENT_BYTES) throw new CongresError('O limite de transferência do anexo V2 é inválido.', 'contract');
      const result = await request(path, { headers: { accept: '*/*', 'x-requested-with': 'XMLHttpRequest' } }, maxBytes, FILE_REQUEST_TIMEOUT_MS);
      if (result.response.status === 401 || result.response.status === 403) throw new CongresError('A conta autenticada não tem acesso a este anexo V2.', 'unavailable');
      if (result.response.status !== 200) throw new CongresError('O download do anexo V2 não foi concluído.', 'unavailable');
      return {
        bytes: result.bytes,
        contentType: result.response.headers.get('content-type')?.split(';')[0].trim() ?? 'application/octet-stream',
        contentDisposition: result.response.headers.get('content-disposition'),
        finalPath: result.url.pathname,
      };
    };
    const readInertiaPage = async (path: string) => {
      const result = await request(path, { headers: {
        accept: 'text/html,application/xhtml+xml',
        'x-requested-with': 'XMLHttpRequest',
        'x-inertia': 'true',
        'x-inertia-version': session.inertiaVersion,
      } });
      let value: unknown;
      try { value = JSON.parse(result.body) as unknown; } catch { value = extractPage(result.body); }
      const page = object(value);
      return { component: text(page.component), propNames: Object.keys(object(page.props)).sort(), status: result.response.status };
    };
    const mutate = async (method: V2MutationMethod, path: string, data?: ObjectValue): Promise<V2MutationResult> => {
      if (!path.startsWith('/') || path.startsWith('//') || path.includes('..')) throw new CongresError('The Congres V2 route is outside the fixed same-origin path.', 'contract');
      const xsrf = session.jar.get('XSRF-TOKEN');
      if (!xsrf || !session.csrfToken) throw new CongresError('The authenticated V2 session has no current CSRF token.', 'authentication');
      const result = await request(path, { method, headers: {
        accept: 'text/html,application/xhtml+xml,application/json',
        'content-type': 'application/json',
        'x-requested-with': 'XMLHttpRequest',
        'x-inertia': 'true',
        'x-inertia-version': session.inertiaVersion,
        'x-csrf-token': session.csrfToken,
        'x-xsrf-token': safeDecode(xsrf),
        referer: `${ORIGIN}${path}`,
      }, ...(method === 'DELETE' ? {} : { body: JSON.stringify(data ?? {}) }) });
      if (result.response.status >= 400) {
        let fields: string[] = [];
        try {
          const parsed = object(JSON.parse(result.body) as unknown);
          fields = Object.keys(object(parsed.errors));
        } catch {
          const page = extractPage(result.body);
          fields = Object.keys(object(page?.props.errors));
        }
        const suffix = fields.length ? ` Invalid fields: ${fields.slice(0, 20).join(', ')}.` : '';
        throw new CongresError(`The Congres V2 ${method} request was rejected (HTTP ${result.response.status}).${suffix}`, result.response.status === 401 ? 'authentication' : result.response.status === 403 ? 'unavailable' : 'contract');
      }
      let response: ObjectValue = {};
      try { response = object(JSON.parse(result.body) as unknown); } catch { /* HTML responses are verified by an independent read. */ }
      return { status: result.response.status, finalPath: result.url.pathname, response };
    };
    const mutateForm = async (path: string, form: FormData): Promise<V2MutationResult> => {
      if (!path.startsWith('/') || path.startsWith('//') || path.includes('..')) throw new CongresError('The Congres V2 route is outside the fixed same-origin path.', 'contract');
      const xsrf = session.jar.get('XSRF-TOKEN');
      if (!xsrf || !session.csrfToken) throw new CongresError('The authenticated V2 session has no current CSRF token.', 'authentication');
      const result = await request(path, { method: 'POST', headers: {
        accept: 'text/html,application/xhtml+xml,application/json',
        'x-requested-with': 'XMLHttpRequest',
        'x-inertia': 'true',
        'x-inertia-version': session.inertiaVersion,
        'x-csrf-token': session.csrfToken,
        'x-xsrf-token': safeDecode(xsrf),
        referer: `${ORIGIN}${path}`,
      }, body: form }, MAX_RESPONSE_BYTES, FILE_REQUEST_TIMEOUT_MS);
      if (result.response.status >= 400) {
        let fields: string[] = [];
        try { fields = Object.keys(object(object(JSON.parse(result.body) as unknown).errors)); }
        catch { fields = Object.keys(object(extractPage(result.body)?.props.errors)); }
        const suffix = fields.length ? ` Invalid fields: ${fields.slice(0, 20).join(', ')}.` : '';
        throw new CongresError(`O upload multipart V2 foi rejeitado (HTTP ${result.response.status}).${suffix}`, result.response.status === 401 ? 'authentication' : result.response.status === 403 ? 'unavailable' : 'contract');
      }
      return { status: result.response.status, finalPath: result.url.pathname };
    };
    return operation(getPage, getJson, readText, readInertiaPage, mutate, getBinary, mutateForm);
  }

  private async getSession(key: string, create: () => Promise<Session>): Promise<Session> {
    const cache = this.sessionCache;
    for (const [cachedKey, cached] of cache) {
      if (!cached.pending && cached.session && cached.session.expiresAt <= Date.now()) cache.delete(cachedKey);
    }
    let entry = cache.get(key);
    if (!entry) {
      entry = {};
      cache.set(key, entry);
    } else {
      cache.delete(key);
      cache.set(key, entry);
    }
    if (entry.session && entry.session.expiresAt > Date.now()) return entry.session;
    if (entry.pending) return entry.pending;
    const pending = create();
    entry.pending = pending;
    try {
      const session = await pending;
      entry.session = session;
      return session;
    } finally {
      entry.pending = undefined;
    }
  }

  private invalidateSession(key: string, jar: CookieJar): void {
    const entry = this.sessionCache.get(key);
    if (entry?.session?.jar === jar) entry.session = undefined;
  }

  private async readBody(response: Response, maxBytes: number): Promise<Uint8Array> {
    const reader = response.body?.getReader();
    if (!reader) return new Uint8Array();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new CongresError('Congres V2 retornou dados acima do limite de leitura configurado.', 'contract');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }
}
