import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Agent } from 'undici';
import { CongresError } from '../src/congres.ts';
import { CongresV2Client, createV2Fetcher } from '../src/congres-v2.ts';

const env = { USUARIO_CONGRES: '000.000.000-00', PASSWORD_CONGRES: 'synthetic-test-password' };
const PROJECT_UUID = '123e4567-e89b-12d3-a456-426614174000';
const TASK_UUID = '223e4567-e89b-12d3-a456-426614174000';
const USER_UUID = '323e4567-e89b-12d3-a456-426614174000';
const SCOPE_UUID = '423e4567-e89b-12d3-a456-426614174000';
const ROLE_UUID = '523e4567-e89b-12d3-a456-426614174000';
const NEW_SCOPE_UUID = '623e4567-e89b-12d3-a456-426614174000';
const NEW_CALENDAR_UUID = '013e4567-e89b-12d3-a456-426614174099';
const CALENDAR_CITY_UUID = '023e4567-e89b-12d3-a456-426614174099';
const CALENDAR_OWNER_UUID = '033e4567-e89b-12d3-a456-426614174099';
const ATTACHMENT_UUID = '723e4567-e89b-12d3-a456-426614174000';
const TAG_GROUP_UUID = '823e4567-e89b-12d3-a456-426614174000';
const TAG_ONE_UUID = '923e4567-e89b-12d3-a456-426614174000';
const TAG_TWO_UUID = 'a23e4567-e89b-12d3-a456-426614174000';
const NEW_TAG_UUID = 'b23e4567-e89b-12d3-a456-426614174000';
const NEW_TAG_GROUP_UUID = 'c23e4567-e89b-12d3-a456-426614174000';
const TEMPLATE_ONE_UUID = 'd23e4567-e89b-12d3-a456-426614174000';
const TEMPLATE_TWO_UUID = 'e23e4567-e89b-12d3-a456-426614174000';
const NEW_TEMPLATE_UUID = 'f23e4567-e89b-12d3-a456-426614174000';
const NEW_ROLE_UUID = '023e4567-e89b-12d3-a456-426614174001';
const NEW_PROJECT_UUID = '123e4567-e89b-12d3-a456-426614174001';
const NEW_PROJECT_STEP_UUID = '133e4567-e89b-12d3-a456-426614174001';
const SHARE_LINK_UUID = '223e4567-e89b-12d3-a456-426614174001';
const PERSONAL_TASK_UUID = '323e4567-e89b-12d3-a456-426614174001';
const ROUTINE_UUID = '423e4567-e89b-12d3-a456-426614174001';
const NEW_ROUTINE_UUID = '523e4567-e89b-12d3-a456-426614174001';
const CLONED_ROUTINE_UUID = '623e4567-e89b-12d3-a456-426614174001';
const PERMISSION_UUID = '723e4567-e89b-12d3-a456-426614174001';
const AUTH_USER_UUID = '823e4567-e89b-12d3-a456-426614174001';
const MODEL_UUID = '923e4567-e89b-12d3-a456-426614174001';

test('V2 fetcher accepts the observed 20 KB response headers with a bounded limit', async () => {
  const server = createServer((_request, response) => {
    response.setHeader('x-contract-probe', 'x'.repeat(20_000));
    response.end('ok');
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert(address && typeof address !== 'string');
  const dispatcher = new Agent({ maxHeaderSize: 64 * 1024 });
  try {
    const response = await createV2Fetcher(dispatcher)(`http://127.0.0.1:${address.port}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-contract-probe')?.length, 20_000);
    assert.equal(await response.text(), 'ok');
  } finally {
    await dispatcher.close();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('V2 validates a supplied Congres account only through login and the semantic dashboard read', async () => {
  const fixture = credentialValidationFixture(true);
  const client = new CongresV2Client(fixture.fetcher, {
    USUARIO_CONGRES: 'server-service-user',
    PASSWORD_CONGRES: 'server-service-password',
  }, { username: 'google-user-congres', password: 'user-congres-password' });
  assert.deepEqual(await client.validateCredentials(), { validated: true });
  assert.deepEqual(fixture.postedCredentials, { username: 'google-user-congres', password: 'user-congres-password', remember: false });
  assert.deepEqual(fixture.calls.map(({ method, path }) => `${method} ${path}`), [
    'GET /login', 'POST /login', 'GET /dashboard', 'GET /dashboard',
  ]);
  assert.equal(fixture.calls.some(({ method }) => ['PUT', 'PATCH', 'DELETE'].includes(method)), false);
});

test('V2 rejects invalid supplied credentials without falling back to the shared server account', async () => {
  const fixture = credentialValidationFixture(false);
  const client = new CongresV2Client(fixture.fetcher, {
    USUARIO_CONGRES: 'server-service-user',
    PASSWORD_CONGRES: 'server-service-password',
  }, { username: 'invalid-google-user-congres', password: 'invalid-user-password' });
  await assert.rejects(client.validateCredentials(), (error: unknown) => error instanceof CongresError && error.code === 'authentication');
  assert.equal(fixture.postedCredentials.username, 'invalid-google-user-congres');
  assert.equal(fixture.postedCredentials.password, 'invalid-user-password');
  assert.equal(fixture.calls.some(({ path }) => path === '/dashboard'), false);
});

test('V2 authenticated sessions are scoped to one client instance and never shared between requests', async () => {
  const fixture = credentialValidationFixture(true);
  const credentials = { username: 'member', password: 'member-password' };
  await new CongresV2Client(fixture.fetcher, {}, credentials).validateCredentials();
  await new CongresV2Client(fixture.fetcher, {}, credentials).validateCredentials();
  assert.equal(fixture.calls.filter(({ path, method }) => path === '/login' && method === 'POST').length, 2);
});

function page(component: string, props: Record<string, unknown>, version = 'v2-fixture'): string {
  return `<html><script data-page type="application/json">${JSON.stringify({ component, props, version })}</script></html>`;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}

function credentialValidationFixture(valid: boolean) {
  const calls: Call[] = [];
  let postedCredentials: { username?: string; password?: string; remember?: boolean } = {};
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? init.body : undefined;
    calls.push({ path: url.pathname, method, search: url.search, headers, body });
    if (url.pathname === '/login' && method === 'GET') {
      const responseHeaders = new Headers({ 'content-type': 'text/html; charset=utf-8' });
      responseHeaders.append('set-cookie', 'XSRF-TOKEN=xsrf-validation; Path=/; Secure; SameSite=Lax');
      return new Response(`<meta name="csrf-token" content="csrf-validation">${page('Auth/Login', {})}`, { status: 200, headers: responseHeaders });
    }
    if (url.pathname === '/login' && method === 'POST') {
      postedCredentials = JSON.parse(body ?? '{}') as { username?: string; password?: string; remember?: boolean };
      return valid
        ? new Response('', { status: 302, headers: { location: '/dashboard', 'set-cookie': 'congres-session=valid-fixture; Path=/; Secure; HttpOnly' } })
        : new Response(page('Auth/Login', {}), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (url.pathname === '/dashboard' && method === 'GET') return new Response(page('WorkQueue/Index', {}), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    throw new Error(`Unexpected synthetic request: ${method} ${url.pathname}`);
  };
  return { fetcher, calls, get postedCredentials() { return postedCredentials; } };
}

type Call = { path: string; method: string; search: string; headers: Headers; body: string | undefined };

function userManagerOptionsFixture(options: { wrongComponent?: boolean } = {}) {
  const calls: Call[] = [];
  let loginPosts = 0;
  const roleOptions = { '1': 'Administrador', '2': 'Gestor', '3': 'Editor', '4': 'Visualizador' };
  const moduleData: Record<string, Record<string, unknown>> = {
    calendar: { extraOptions: { level: ['Nenhum', 'Nível 1'], person: { SemAcesso: 'Sem acesso', Editor: 'Editor' } }, extraKeysByRole: { '1': [], '4': ['level', 'person'] } },
    task: { extraOptions: { task_routine: ['Sem acesso', 'Editor'] }, extraKeysByRole: { '1': [], '3': ['task_routine'] } },
    project: { extraOptions: { project_editor: ['Apenas projetos que é gerente', 'Todos os projetos do setor'] }, extraKeysByRole: { '1': [], '3': ['project_editor'] } },
    performance: { extraOptions: { fills_snapshots: ['Não', 'Sim'] }, extraKeysByRole: { '1': ['fills_snapshots'], '4': [] } },
  };
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? init.body : undefined;
    calls.push({ path: url.pathname, method, search: url.search, headers, body });
    if (url.pathname === '/login' && method === 'GET') {
      const responseHeaders = new Headers({ 'content-type': 'text/html; charset=utf-8' });
      responseHeaders.append('set-cookie', 'XSRF-TOKEN=xsrf-fixture; Path=/; Secure; SameSite=Lax');
      responseHeaders.append('set-cookie', 'congres-session=session-fixture; Path=/; Secure; HttpOnly; SameSite=Lax');
      return new Response(`<meta name="csrf-token" content="csrf-fixture">${page('Auth/Login', {})}`, { status: 200, headers: responseHeaders });
    }
    if (url.pathname === '/login' && method === 'POST') {
      loginPosts++;
      return new Response('', { status: 302, headers: { location: '/dashboard', 'set-cookie': 'congres-session=authenticated-fixture; Path=/; Secure; HttpOnly' } });
    }
    if (url.pathname === '/dashboard' && method === 'GET') return new Response(page('WorkQueue/Index', {}), { status: 200, headers: { 'content-type': 'text/html' } });
    const match = url.pathname.match(/^\/admin\/users\/module\/(calendar|task|project|performance)$/);
    if (match && method === 'GET') {
      const module = match[1]!;
      const data = moduleData[module]!;
      return new Response(page(options.wrongComponent ? 'Admin/Users/Index' : 'Admin/Users/ModuleUsers', {
        module, moduleLabel: `Módulo ${module}`, roleOptions,
        extraOptions: data.extraOptions,
        extraKeysByRole: data.extraKeysByRole,
        permissions: { data: [{ uuid: 'private-permission', user_name: 'Usuário sigiloso' }], meta: { total: 1 } },
      }), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    throw new Error(`Unexpected synthetic request: ${method} ${url.pathname}`);
  };
  return { fetcher, calls, get loginPosts() { return loginPosts; } };
}

function scopeFilterFixture(options: { ignorePatch?: boolean; initialScope?: string } = {}) {
  const calls: Call[] = [];
  let loginPosts = 0;
  let selectedScope = options.initialScope ?? SCOPE_UUID;
  const scopes = [{ uuid: SCOPE_UUID, name: 'GAB' }, { uuid: NEW_SCOPE_UUID, name: 'Banco de Projetos' }];
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? init.body : undefined;
    calls.push({ path: url.pathname, method, search: url.search, headers, body });
    if (url.pathname === '/login' && method === 'GET') {
      const responseHeaders = new Headers({ 'content-type': 'text/html; charset=utf-8' });
      responseHeaders.append('set-cookie', 'XSRF-TOKEN=xsrf-fixture; Path=/; Secure; SameSite=Lax');
      responseHeaders.append('set-cookie', 'congres-session=session-fixture; Path=/; Secure; HttpOnly; SameSite=Lax');
      return new Response(`<meta name="csrf-token" content="csrf-fixture">${page('Auth/Login', {})}`, { status: 200, headers: responseHeaders });
    }
    if (url.pathname === '/login' && method === 'POST') {
      loginPosts++;
      return new Response('', { status: 302, headers: { location: '/dashboard', 'set-cookie': 'congres-session=authenticated-fixture; Path=/; Secure; HttpOnly' } });
    }
    if (url.pathname === '/dashboard' && method === 'GET') return new Response(page('WorkQueue/Index', {}), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/project/dashboard/scope' && method === 'GET') return new Response(page('Project/Dashboard/Index', { scopeSelected: selectedScope, scopes }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/account/field' && method === 'PATCH') {
      const payload = JSON.parse(body ?? '{}') as { field?: string; value?: unknown };
      assert.deepEqual(payload, { field: 'dashboard_project_scope_uuid', value: NEW_SCOPE_UUID });
      if (!options.ignorePatch) selectedScope = NEW_SCOPE_UUID;
      return json({ value: payload.value });
    }
    throw new Error(`Unexpected synthetic request: ${method} ${url.pathname}`);
  };
  return { fetcher, calls, get loginPosts() { return loginPosts; }, get selectedScope() { return selectedScope; } };
}

function fixtureFetch(options: { denyPath?: string; canViewCpf?: boolean; canViewLastAccess?: boolean; mismatchedProjectId?: boolean; projectIndicator?: string | null; omitProjectIndicator?: boolean; taskCanEdit?: boolean; taskCanSendEmail?: boolean; projectCanUpdate?: boolean; scopeCanUpdate?: boolean; userCanEdit?: boolean; userCanEditScope?: boolean; userCanEditUsername?: boolean; administersUsers?: boolean; canCreateCalendar?: boolean; canViewPanelStructure?: boolean; permissionCanEdit?: boolean; permissionCanDelete?: boolean; canToggleStatus?: boolean; canToggleClientAdmin?: boolean; canToggleKeyPerson?: boolean; canToggleMcpAccess?: boolean; canSendCredentials?: boolean; authUserId?: string } = {}) {
  const calls: Call[] = [];
  let loginPosts = 0;
  const scopes = [{ id: 'scope-1', uuid: 'scope-1', name: 'GAB' }, { id: 'scope-2', uuid: 'scope-2', name: 'Banco de Projetos' }];
  const scopeRows: Array<Record<string, unknown>> = [{ uuid: SCOPE_UUID, name: 'GAB', parent_name: 'Prefeitura', projects_count: 12, tasks_count: 5, users_count: 3, can_receive_task_from_all: true }];
  let scopeName = 'GAB';
  let scopeReceivesAllTasks = true;
  const scopePermissions = { can_update: options.scopeCanUpdate ?? true, can_delete: true, can_view_history: true };
  const projectStages: Array<{ uuid: string; name: string }> = [
    { uuid: '143e4567-e89b-12d3-a456-426614174001', name: 'Etapa sintética A' },
    { uuid: '153e4567-e89b-12d3-a456-426614174001', name: 'Etapa sintética B' },
  ];
  const calendarStructureRows: Array<Record<string, unknown>> = [{ uuid: SCOPE_UUID, name: 'GAB', parent_uuid: null, acting_as_uuid: null, can_receive_task_from_all: true }];
  const personRoles: Array<Record<string, unknown>> = [{ uuid: ROLE_UUID, name: 'Gerente', active: true, count: 4 }];
  const projectOptions = {
    scopes,
    managers: [{ id: 'manager-1', uuid: 'manager-1', name: 'Hecson Rodovalho Faria' }],
    statuses: [{ id: 'status-1', name: 'Não iniciado' }],
    priorities: [{ id: 2, name: 'Normal' }],
    years: [{ id: 2026, name: '2026' }],
    tags: [{ id: 'tag-1', name: 'Pavimentação' }],
    cities: [],
  };
  const projectRow = {
    uuid: PROJECT_UUID, number: 148, name: 'Rua de teste', scope: { uuid: 'scope-1', name: 'GAB' },
    manager: { uuid: 'manager-1', name: 'Hecson Rodovalho Faria' }, status: 'status-1', priority: 2,
    start: '2026-01-02', progress: 0, tags: [] as Array<{ id: string; name: string }>,
  };
  const taskRecord = {
    uuid: TASK_UUID, number: 52, name: 'Tarefa sintética', description: '<p>Descrição externa</p>',
    status: 'task-status-1', priority: 2, project_name: null, scope_from: { name: 'GAB' },
    scope_to: { name: 'Banco de Projetos' }, deadline_at: null as string | null,
  };
  const taskAttachments: Array<Record<string, unknown>> = [];
  const projectListing = { collection: { data: [projectRow], meta: { current_page: 1, last_page: 4, per_page: 5, total: 17 } }, options: projectOptions };
  const userListing = {
    users: { data: [{ uuid: USER_UUID, name: 'Usuário sintético', username: '00000000000', email: 'synthetic@example.invalid', scope_name: 'GAB', situation: 'active', last_activity_at: null, mcp_access: false }], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 } },
    scopes,
    administersUsers: options.administersUsers ?? true,
    canViewCpf: options.canViewCpf ?? false,
    canViewLastAccess: options.canViewLastAccess ?? false,
  };
  const userHistoryPages = [
    [
      { uuid: '018e4567-e89b-12d3-a456-426614174010', target: 'user', created_at: '2026-12-16T16:26:08-03:00', author: 'Usuário sintético', type: 'change', changes: [{ key: 'app.user.scope_id', field: 'scope_id', kind: 'field', before: 'sensitive-before-value', after: 'sensitive-after-value' }], note: 'sensitive-note' },
      { uuid: '018e4567-e89b-12d3-a456-426614174011', target: 'user_permission', created_at: '2026-12-16T16:25:08-03:00', author: 'Usuário sintético', type: 'event', event: { key: 'permission_changed', detail: 'Projeto, Editor, GAB' }, replies: [{ body: 'sensitive-reply' }] },
    ],
    [{ uuid: '018e4567-e89b-12d3-a456-426614174012', target: 'project', created_at: '2026-12-15T10:00:00-03:00', author: 'Usuário sintético', type: 'change', changes: [{ key: 'app.project.name', field: 'name', kind: 'field', before: 'old title', after: 'new title' }] }],
  ];
  const projectHistoryPages = [
    [
      { uuid: '018e4567-e89b-12d3-a456-426614174020', target: 'project', created_at: '2026-12-16T16:26:08-03:00', author: 'Usuário sintético', type: 'change', changes: [{ key: 'app.project.body', field: 'body', kind: 'field', before: 'old description', after: 'new description' }] },
      { uuid: '018e4567-e89b-12d3-a456-426614174021', target: 'project', created_at: '2026-12-16T14:26:08-03:00', author: 'Outro usuário', type: 'change', changes: [{ key: 'app.project.status', field: 'status', kind: 'field' }] },
    ],
    [{ uuid: '018e4567-e89b-12d3-a456-426614174022', target: 'project', created_at: '2026-12-15T10:00:00-03:00', author: 'Usuário sintético', type: 'change', changes: [{ key: 'app.project.scope_id', field: 'scope_id', kind: 'field' }] }],
  ];
  const userRecord = {
    uuid: USER_UUID, name: 'Usuário sintético', username: '00000000000', email: 'synthetic@example.invalid',
    scope_name: 'GAB' as string | null, situation: 'active', never_logged: true, audit: { last_activity_at: '2026-01-01T00:00:00Z' },
    phone: null as string | null, cellphone: null as string | null, role_uuid: 'role-1', role_extra: null as string | null,
    city_name: null as string | null, birthday: null as string | null, advisor_name: null as string | null,
    advisor_email: null as string | null, advisor_cellphone: null as string | null, obs: null as string | null,
  };
  const permissionRecord = {
    uuid: PERMISSION_UUID, module: 'task', scope_uuid: 'scope-internal-id', scope_name: 'GAB', scope_parent_name: 'Prefeitura', role: 3 as number,
    extra: { task_routine: 'read' as string | number }, can_edit: options.permissionCanEdit ?? true, can_delete: options.permissionCanDelete ?? false,
    created_by: 'person-private', created_at: 'private-date',
  };
  let permissionDeleted = false;
  let mcpAccess = false;
  const attachmentBytes = new Map<string, Uint8Array>([[ATTACHMENT_UUID, Buffer.from('synthetic attachment')]]);
  const attachments: Array<Record<string, unknown>> = [{ uuid: ATTACHMENT_UUID, name: 'fixture.txt', created_at: '2026-12-07T10:00:00Z' }];
  const calendarAgendas = new Map<string, Record<string, unknown>>();
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? init.body : undefined;
    calls.push({ path: url.pathname, method, search: url.search, headers, body });

    if (options.denyPath === url.pathname && method === 'GET') return new Response('denied', { status: 403, headers: { 'content-type': 'text/plain' } });
    if (url.pathname === '/login' && method === 'GET') {
      const responseHeaders = new Headers({ 'content-type': 'text/html; charset=utf-8' });
      responseHeaders.append('set-cookie', 'XSRF-TOKEN=xsrf-fixture; Path=/; Secure; SameSite=Lax');
      responseHeaders.append('set-cookie', 'congres-session=session-fixture; Path=/; Secure; HttpOnly; SameSite=Lax');
      return new Response(`<meta name="csrf-token" content="csrf-fixture">${page('Auth/Login', {})}`, { status: 200, headers: responseHeaders });
    }
    if (url.pathname === '/login' && method === 'POST') {
      loginPosts++;
      assert.deepEqual(JSON.parse(body ?? '{}'), { username: env.USUARIO_CONGRES, password: env.PASSWORD_CONGRES, remember: false });
      assert.equal(headers.get('x-csrf-token'), 'csrf-fixture');
      assert.equal(headers.get('x-xsrf-token'), 'xsrf-fixture');
      assert.match(headers.get('cookie') ?? '', /congres-session=session-fixture/);
      return new Response('', { status: 302, headers: { location: '/dashboard', 'set-cookie': 'congres-session=authenticated-fixture; Path=/; Secure; HttpOnly' } });
    }
    if (url.pathname === '/dashboard' && method === 'GET') return new Response(page('WorkQueue/Index', {
      queueSidebar: { recentProjects: [{ name: 'Do not expose' }], recentTasks: [{ name: 'Do not expose' }, {}], favoriteTasks: [], calendarEvents: [{}], taskDeadlines: [{}, {}], hasMoreFavorites: false },
      modules: { project: true, task: true, performance: false }, mapboxToken: 'must-not-escape', vapidPublicKey: 'must-not-escape',
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/project/projects' && method === 'GET') {
      const requestedPage = Number(url.searchParams.get('page')) || 1;
      const requestedPerPage = Number(url.searchParams.get('per_page')) || 5;
      const listing = { ...projectListing, collection: { ...projectListing.collection, meta: { ...projectListing.collection.meta, current_page: requestedPage, per_page: requestedPerPage } } };
      return new Response(page('Project/Projects/Index', listing), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (url.pathname === '/admin/tags/project' && method === 'GET') return new Response(page('Admin/Tags/Index', {
      groups: [{ id: 'group-1', name: 'Tipo', order: 1, required: false, min_role: 3, multiple: false, recursive: false,
        tags: [{ uuid: 'tag-1', group_uuid: 'group-1', name: 'Pavimentação', usage_count: 1 }, { uuid: 'tag-2', group_uuid: 'group-1', name: 'Edificação', usage_count: 0 }] }],
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/admin/tags/task' && method === 'GET') return new Response(page('Admin/Tags/Index', { groups: [] }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/admin/mail-templates/task' && method === 'GET') return new Response(page('Admin/MailTemplates/Index', {
      target: 'task',
      templates: { data: [{ uuid: 'template-1', name: 'Modelo sintético' }, { uuid: 'template-2', name: 'MODELO SINTÉTICO' }], meta: { current_page: 1, last_page: 1, per_page: 10, total: 2 } },
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === `/project/projects/${PROJECT_UUID}` && method === 'GET') return new Response(page('Project/Projects/Show', {
      project: { uuid: PROJECT_UUID, name: 'Projeto de teste de anexos' },
      overview: { stages: projectStages.map((stage) => ({ ...stage, total: 0 })) },
      attachments: attachments.map((item) => ({ ...item })),
      permissions: { update: options.projectCanUpdate ?? true, manageAttachments: true },
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === `/project/projects/${PROJECT_UUID}/steps` && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      assert.deepEqual(payload, { name: 'Etapa sintética C', parent_uuid: null });
      projectStages.push({ uuid: NEW_PROJECT_STEP_UUID, name: String(payload.name) });
      return json({ ok: true }, 201);
    }
    if (url.pathname === `/project/projects/${PROJECT_UUID}/steps/reorder` && method === 'PATCH') {
      const payload = JSON.parse(body ?? '{}') as { order?: string[] };
      assert.ok(Array.isArray(payload.order));
      projectStages.sort((left, right) => payload.order!.indexOf(left.uuid) - payload.order!.indexOf(right.uuid));
      return json({ ok: true });
    }
    const projectStepFieldMatch = url.pathname.match(new RegExp(`^/project/projects/${PROJECT_UUID}/steps/([0-9a-f-]+)/field$`, 'i'));
    if (projectStepFieldMatch && method === 'PATCH') {
      const step = projectStages.find((value) => value.uuid === projectStepFieldMatch[1]);
      const payload = JSON.parse(body ?? '{}') as { field?: string; value?: unknown };
      if (step && payload.field === 'name') step.name = String(payload.value);
      return json({ field: payload.field, value: payload.value });
    }
    if (url.pathname.startsWith('/attachments/') && method === 'GET') {
      const id = url.pathname.slice('/attachments/'.length);
      const file = attachmentBytes.get(id);
      if (!file) return new Response('not found', { status: 404 });
      return new Response(new Blob([Uint8Array.from(file)]), { status: 200, headers: { 'content-type': 'text/plain', 'content-disposition': 'attachment; filename="fixture.txt"' } });
    }
    if (url.pathname === `/attachments/project/${PROJECT_UUID}` && method === 'POST') {
      assert.ok(init.body instanceof FormData, 'the V2 attachment endpoint must receive multipart/form-data');
      const file = init.body.get('files');
      assert.ok(file instanceof Blob);
      const data = new Uint8Array(await file.arrayBuffer());
      attachmentBytes.set(ATTACHMENT_UUID.replace('723e', '823e'), data);
      attachments.push({ uuid: ATTACHMENT_UUID.replace('723e', '823e'), name: file instanceof File ? file.name : 'uploaded.bin', created_at: '2026-12-07T10:01:00Z' });
      return json({ ok: true });
    }
    if (url.pathname.startsWith('/attachments/') && method === 'DELETE') {
      const id = url.pathname.slice('/attachments/'.length);
      attachmentBytes.delete(id);
      const index = attachments.findIndex((item) => item.uuid === id);
      if (index >= 0) attachments.splice(index, 1);
      return json({ ok: true });
    }
    if (url.pathname === '/project/projects/create' && method === 'GET') return json({
      adminScopeUuids: ['scope-1'],
      managers: [{ uuid: 'manager-1', name: 'Hecson Rodovalho Faria' }],
      priorities: [{ id: 2, name: 'Normal' }],
      indicators: [{ uuid: 'indicator-1', label: 'Indicador sintético' }],
      validationRules: { name: [], body: [], scope_uuid: [], manager_uuid: [], password: [] },
    });
    if (url.pathname === `/project/projects/${PROJECT_UUID}` && method === 'PUT') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      if (Array.isArray(payload.tag_uuids)) projectRow.tags = payload.tag_uuids.flatMap((id) => {
        const tag = [{ id: 'tag-1', name: 'Pavimentação' }, { id: 'tag-2', name: 'Edificação' }].find((entry) => entry.id === id);
        return tag ? [tag] : [];
      });
      return json({ ok: true });
    }
    if (url.pathname === `/project/projects/${PROJECT_UUID}/data`) return json({
      project: { ...projectRow, ...(!options.omitProjectIndicator ? { indicator: options.projectIndicator ?? null } : {}), ...(options.mismatchedProjectId ? { uuid: '423e4567-e89b-12d3-a456-426614174000' } : {}), body: '<p><strong>Descrição colorida</strong></p>', end_expected: '2027-01-01', end: null },
      form: { project: { body: '<p><strong>Descrição colorida</strong></p>' }, options: { statuses: projectOptions.statuses, priorities: projectOptions.priorities }, validationRules: { tag_uuids: [], 'tag_uuids.*': [] } },
      permissions: { update: options.projectCanUpdate ?? true, delete: false, manageAttachments: true },
    });
    if (url.pathname === '/task/tasks' && method === 'GET') {
      const row = { ...taskRecord, source: null, project: null, deadline_at: taskRecord.deadline_at ?? '2026-12-07' };
      const search = url.searchParams.get('search');
      const rows = !search || taskRecord.name.includes(search) ? [row] : [];
      return new Response(page('Task/Tasks/Index', { can_create: true, collection: { data: rows, meta: { current_page: 1, last_page: 1, per_page: 100, total: rows.length } }, options: { statuses: [{ id: 'task-status-1', name: 'Pendente' }, { id: 'task-status-2', name: 'Em andamento' }], priorities: [{ id: 2, name: 'Normal' }, { id: 3, name: 'Alta' }] } }), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (url.pathname === `/task/tasks/${TASK_UUID}/data` && method === 'GET') return json({
      task: { ...taskRecord },
      attachments: taskAttachments.map((attachment) => ({ ...attachment })),
      statuses: [{ id: 'task-status-1', name: 'Pendente' }, { id: 'task-status-2', name: 'Em andamento' }],
      priorities: [{ id: 2, name: 'Normal' }, { id: 3, name: 'Alta' }],
      permissions: { edit: options.taskCanEdit ?? true, changeStatus: options.taskCanEdit ?? true, sendEmail: options.taskCanSendEmail ?? true, delete: false, pick: true, manageAttachments: true },
    });
    if (url.pathname === `/task/tasks/${TASK_UUID}/email/options` && method === 'GET') return json({
      templates: [{ uuid: TEMPLATE_ONE_UUID, name: 'Aviso sintético', subject: 'Atualização da tarefa', body: '<p>Conteúdo não exposto pela Tool</p>' }],
      attachments: [], clips: [{ label: 'Identificação', tag: 'identificacao' }],
    });
    if (url.pathname === `/task/tasks/${TASK_UUID}/pick` && method === 'POST') return json({ ok: true });
    if (url.pathname === `/attachments/task/${TASK_UUID}` && method === 'POST') {
      assert.ok(init.body instanceof FormData, 'task attachments use the observed multipart V2 contract');
      const file = init.body.get('files');
      assert.ok(file instanceof Blob);
      taskAttachments.push({ uuid: NEW_TAG_UUID, name: file instanceof File ? file.name : 'uploaded.bin' });
      return json({ ok: true });
    }
    if (url.pathname === `/task/tasks/${TASK_UUID}/field` && method === 'PATCH') {
      const payload = JSON.parse(body ?? '{}') as { field?: string; value?: unknown };
      if (payload.field === 'status' && typeof payload.value === 'string') taskRecord.status = payload.value;
      else if (payload.field === 'priority' && typeof payload.value === 'number') taskRecord.priority = payload.value;
      else if (payload.field === 'description' && typeof payload.value === 'string') taskRecord.description = payload.value;
      else if (payload.field === 'deadline_at' && typeof payload.value === 'string') taskRecord.deadline_at = payload.value;
      return json({ value: payload.value });
    }
    if (url.pathname === '/task/tasks/create' && method === 'GET') return json({
      draftToken: 'must-not-escape', scopesFrom: scopes, scopesTo: [{ id: 'scope-1', name: 'GAB' }, { id: 'scope-2', name: 'Banco de Projetos' }],
      statuses: [{ id: 'task-status-1', name: 'Pendente' }], priorities: [{ id: 2, name: 'Normal' }],
      taskTypes: [], recurrenceOptions: ['Nunca'], validationRules: { name: [], description: [], scope_from_uuid: [], scope_to_uuid: [], status: [], priority: [], draftToken: [] },
    });
    if (url.pathname === '/task/tasks' && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      taskRecord.name = String(payload.name);
      taskRecord.description = String(payload.description ?? '');
      taskRecord.status = String(payload.status);
      taskRecord.priority = payload.priority === '3' ? 3 : 2;
      taskRecord.scope_from = { name: payload.scope_from_uuid === 'scope-1' ? 'GAB' : 'Outro setor' };
      taskRecord.scope_to = { name: payload.scope_to_uuid === 'scope-2' ? 'Banco de Projetos' : 'GAB' };
      taskRecord.deadline_at = typeof payload.deadline_at === 'string' ? payload.deadline_at : null;
      return json({ uuid: TASK_UUID }, 201);
    }
    if (url.pathname === '/admin/users' && method === 'GET') {
      const query = url.searchParams.get('search')?.toLocaleLowerCase() ?? '';
      const rows = !query || [userRecord.name, userRecord.email, userRecord.username].some((field) => field.toLocaleLowerCase().includes(query))
        ? [{ uuid: userRecord.uuid, name: userRecord.name, username: userRecord.username, email: userRecord.email, scope_name: userRecord.scope_name, situation: userRecord.situation, last_activity_at: null, mcp_access: mcpAccess }]
        : [];
      const listing = { ...userListing, users: { data: rows, meta: { current_page: Number(url.searchParams.get('page')) || 1, last_page: 1, per_page: Number(url.searchParams.get('per_page')) || 20, total: rows.length } } };
      return new Response(page('Admin/Users/Index', listing), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (url.pathname === `/history/user/${USER_UUID}` && method === 'GET') {
      const currentPage = Number(url.searchParams.get('page')) || 1;
      if (currentPage < 1 || currentPage > userHistoryPages.length) return json({ data: [], meta: { current_page: currentPage, last_page: 2, per_page: 2, total: 3 } });
      return json({ data: userHistoryPages[currentPage - 1], links: {}, meta: { current_page: currentPage, last_page: 2, per_page: 2, total: 3 } });
    }
    if (url.pathname === `/project/projects/${PROJECT_UUID}/history` && method === 'GET') {
      const currentPage = Number(url.searchParams.get('page')) || 1;
      if (currentPage < 1 || currentPage > projectHistoryPages.length) return json({ data: [], meta: { current_page: currentPage, last_page: 2, per_page: 2, total: 3 } });
      return json({ data: projectHistoryPages[currentPage - 1], links: {}, meta: { current_page: currentPage, last_page: 2, per_page: 2, total: 3 } });
    }
    if (url.pathname === '/admin/calendar-structure' && method === 'GET') return new Response(page('Admin/CalendarStructure/Show', {
      canCreate: options.canCreateCalendar ?? true,
      structure: calendarStructureRows,
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/admin/panel-structure' && method === 'GET') return new Response(page('Admin/PanelStructure/Show', {
      canViewList: options.canViewPanelStructure ?? true,
      structure: [{ uuid: SCOPE_UUID, name: 'Painel sintético', parent_uuid: null, acting_as_uuid: null, can_receive_task_from_all: false }],
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/performance/models' && method === 'GET') return new Response(page('Performance/Models/Index', {
      models: { data: [{ uuid: MODEL_UUID, name: 'Modelo sintético', active: true, recurrence: 'monthly', recurrence_label: 'Mensal', indicators_count: 2, last_score: 87, last_score_period: '2026-12' }], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 } },
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === `/performance/dashboard/${MODEL_UUID}` && method === 'GET') return new Response(page('Performance/Models/Dashboard', {
      dashboard: {
        score: 87, compareScore: 82, indicators: [
          { uuid: TAG_ONE_UUID, name: 'Indicador sintético', area: 'Área', subarea: 'Subárea', sector: 'GAB', score: 87, compare_score: 82, value: 10, value_label: '10', unit: 'un', weight: 1, has_target: true },
          { uuid: TAG_TWO_UUID, name: 'Outro indicador', area: null, subarea: null, sector: null, score: null, compare_score: null, value: 'n/a', value_label: 'Sem dado', unit: null, weight: null, has_target: false },
        ],
      },
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/admin/panel-structure' && method === 'GET') return new Response(page('Admin/PanelStructure/Show', {
      structure: [{ uuid: SCOPE_UUID, name: 'Painel sintético', parent_uuid: null, acting_as_uuid: null, can_receive_task_from_all: false }],
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/performance/models' && method === 'GET') return new Response(page('Performance/Models/Index', {
      models: { data: [{ uuid: MODEL_UUID, name: 'Modelo sintético', active: true, recurrence: 'monthly', recurrence_label: 'Mensal', indicators_count: 2, last_score: 87, last_score_period: '2026-12' }], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 } },
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === `/performance/dashboard/${MODEL_UUID}` && method === 'GET') return new Response(page('Performance/Models/Dashboard', {
      dashboard: {
        score: 87, compareScore: 82, indicators: [
          { uuid: TAG_ONE_UUID, name: 'Indicador sintético', area: 'Área', subarea: 'Subárea', sector: 'GAB', score: 87, compare_score: 82, value: 10, value_label: '10', unit: 'un', weight: 1, has_target: true },
          { uuid: TAG_TWO_UUID, name: 'Outro indicador', area: null, subarea: null, sector: null, score: null, compare_score: null, value: 'n/a', value_label: 'Sem dado', unit: null, weight: null, has_target: false },
        ],
      },
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/calendar/agendas/create' && method === 'GET') return json({
      parents: [{ uuid: SCOPE_UUID, name: 'GAB', parent_uuid: null }],
      levels: [{ id: 0, name: 'Nenhum' }, { id: 1, name: 'Nível 1' }, { id: 2, name: 'Nível 2' }, { id: 3, name: 'Nível 3' }, { id: 4, name: 'Nível 4' }],
      validationRules: Object.fromEntries(['name', 'parent_uuid', 'city_uuid', 'level', 'subject_level', 'participants_level', 'description_level', 'attachments_level', 'show_blocks', 'see_shared_contacts'].map((field) => [field, [{ rule: 'required' }]])),
    });
    if (url.pathname === '/cities/lookup' && method === 'GET') return json([{ uuid: CALENDAR_CITY_UUID, name: 'Imbituba' }]);
    if (url.pathname === '/calendar/agendas/owners' && method === 'GET') return json([{ uuid: CALENDAR_OWNER_UUID, name: 'Titular sintético', role_full: 'Gerente' }]);
    if (url.pathname === '/calendar/agendas' && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      const name = String(payload.name);
      calendarStructureRows.push({ uuid: NEW_CALENDAR_UUID, name, parent_uuid: payload.parent_uuid, acting_as_uuid: null, can_receive_task_from_all: false });
      calendarAgendas.set(NEW_CALENDAR_UUID, {
        agenda: { uuid: NEW_CALENDAR_UUID, name, is_root: false, public_url: 'https://example.invalid/agenda' },
        values: {
          name, parent_uuid: payload.parent_uuid,
          person: payload.person_uuid ? { uuid: payload.person_uuid, name: 'Titular sintético' } : null,
          city: { uuid: payload.city_uuid, name: 'Imbituba' },
          header: payload.header, reply_to: payload.reply_to,
          level: payload.level, subject_level: payload.subject_level, participants_level: payload.participants_level,
          description_level: payload.description_level, attachments_level: payload.attachments_level,
          see_invites: payload.see_invites, show_blocks: payload.show_blocks, see_shared_contacts: payload.see_shared_contacts,
        },
      });
      return json({ uuid: NEW_CALENDAR_UUID }, 201);
    }
    const calendarEditMatch = url.pathname.match(/^\/calendar\/agendas\/([^/]+)\/edit$/);
    if (calendarEditMatch && method === 'GET') {
      const entry = calendarAgendas.get(calendarEditMatch[1]!);
      return entry ? json(entry) : new Response('not found', { status: 404 });
    }
    if (url.pathname === '/admin/scopes' && method === 'GET') {
      const requestedPage = Number(url.searchParams.get('page')) || 1;
      const requestedPerPage = Number(url.searchParams.get('per_page')) || 20;
      return new Response(page('Admin/Scopes/Index', {
        scopes: { data: scopeRows, meta: { current_page: requestedPage, last_page: requestedPerPage >= 100 ? 1 : 2, per_page: requestedPerPage, total: requestedPerPage >= 100 ? scopeRows.length : 25 } },
        parentScopes: [{ uuid: SCOPE_UUID, name: 'GAB' }],
        administersUsers: options.administersUsers ?? true,
      }), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (url.pathname === `/admin/scopes/${SCOPE_UUID}` && method === 'GET') return json({
      uuid: SCOPE_UUID, name: scopeName, parent_uuid: null, can_receive_task_from_all: scopeReceivesAllTasks,
      counts: { projects: 12, tasks: 5, users: 3 }, permissions: scopePermissions,
    });
    if (url.pathname === `/admin/scopes/${SCOPE_UUID}/inline-update` && method === 'PATCH') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      if (typeof payload.name === 'string') { scopeName = payload.name; scopeRows[0]!.name = scopeName; }
      if (typeof payload.can_receive_task_from_all === 'boolean') scopeReceivesAllTasks = payload.can_receive_task_from_all;
      return json({ ok: true });
    }
    if (url.pathname === '/admin/scopes' && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      const parentUuid = payload.parent_uuid;
      const parent = scopeRows.find((scope) => scope.uuid === parentUuid);
      scopeRows.push({ uuid: NEW_SCOPE_UUID, name: String(payload.name), parent_name: parent?.name ?? null, projects_count: 0, tasks_count: 0, users_count: 0, can_receive_task_from_all: false });
      return json({ uuid: NEW_SCOPE_UUID }, 201);
    }
    if (url.pathname === '/admin/person-roles' && method === 'GET') {
      const requestedPage = Number(url.searchParams.get('page')) || 1;
      const requestedPerPage = Number(url.searchParams.get('per_page')) || 20;
      return new Response(page('Admin/PersonRoles/Index', {
        personRoles: { data: personRoles.map((role) => ({ ...role })), meta: { current_page: requestedPage, last_page: 1, per_page: requestedPerPage, total: personRoles.length } },
      }), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (url.pathname === '/admin/person-roles' && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      personRoles.push({ uuid: NEW_ROLE_UUID, name: String(payload.name), active: true, count: 0 });
      return json({ uuid: NEW_ROLE_UUID }, 201);
    }
    const personRolePath = url.pathname.match(/^\/admin\/person-roles\/([0-9a-f-]+)$/i);
    if (personRolePath && method === 'PUT') {
      const role = personRoles.find((value) => value.uuid === personRolePath[1]);
      if (role) role.name = String((JSON.parse(body ?? '{}') as Record<string, unknown>).name);
      return json({ ok: true });
    }
    if (personRolePath && method === 'DELETE') {
      const index = personRoles.findIndex((value) => value.uuid === personRolePath[1]);
      if (index >= 0) personRoles.splice(index, 1);
      return json({ ok: true });
    }
    if (url.pathname === `/admin/users/${USER_UUID}/data`) return json({
      user: { ...userRecord },
      personRoles: [{ id: 'role-1', uuid: 'role-1', name: 'Cargo sintético' }],
      canEdit: options.userCanEdit ?? true, canEditScope: options.userCanEditScope ?? true,
      canEditUsername: options.userCanEditUsername ?? true, canViewCpf: options.canViewCpf ?? false,
      canViewLastAccess: options.canViewLastAccess ?? false,
      canToggleStatus: options.canToggleStatus ?? true, canToggleClientAdmin: options.canToggleClientAdmin ?? true,
      canToggleKeyPerson: options.canToggleKeyPerson ?? true, canToggleMcpAccess: options.canToggleMcpAccess ?? true,
      canSendCredentials: options.canSendCredentials ?? true,
    });
    if (url.pathname === `/admin/users/${USER_UUID}/permissions`) return json({
      module: 'task',
      permissionsByModule: Object.fromEntries(['calendar', 'task', 'project', 'performance'].map((module) => [module, {
        moduleLabel: module === 'task' ? 'Tarefas' : module,
        total: module === 'task' && !permissionDeleted ? 1 : 0,
        hiddenCount: module === 'project' ? 2 : 0,
        roleOptions: { '3': 'Editor', '4': 'Administrador' },
        extraOptions: { task_routine: { read: 'Leitura', write: 'Edição' } }, extraKeysByRole: { '3': ['task_routine'], '4': ['task_routine'] },
        permissions: module === 'task' ? {
          data: permissionDeleted ? [] : [{ ...permissionRecord }],
          meta: { current_page: 1, last_page: 1, per_page: 10, total: permissionDeleted ? 0 : 1 },
        } : null,
      }])),
    });
    if (url.pathname === `/admin/users/${USER_UUID}` && method === 'GET') return new Response(page('Admin/Users/UserCompleteView', {
      user: { uuid: USER_UUID, name: userRecord.name, situation: userRecord.situation }, auth: { user: { uuid: options.authUserId ?? AUTH_USER_UUID } },
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === `/admin/permissions/${PERMISSION_UUID}/inline-update` && method === 'PATCH') {
      const payload = JSON.parse(body ?? '{}') as { field?: string; value?: unknown };
      if (payload.field === 'role') permissionRecord.role = Number(payload.value);
      else if (payload.field === 'extra.task_routine') permissionRecord.extra.task_routine = payload.value as string | number;
      return json({ field: payload.field, value: payload.value, changed: true });
    }
    if (url.pathname === `/admin/permissions/${PERMISSION_UUID}` && method === 'DELETE') { permissionDeleted = true; return json({ deleted: 1 }); }
    if (url.pathname === `/admin/users/${USER_UUID}/inactivate` && method === 'POST') { userRecord.situation = 'removed'; return json({ situation: 'removed' }); }
    if (url.pathname === `/admin/users/${USER_UUID}/reactivate` && method === 'POST') { userRecord.situation = 'active'; return json({ situation: 'active' }); }
    if (url.pathname === `/admin/users/${USER_UUID}/mcp-access` && method === 'POST') { mcpAccess = true; return json({ has_mcp: true }); }
    if (url.pathname === `/admin/users/${USER_UUID}/mcp-access` && method === 'DELETE') { mcpAccess = false; return json({ has_mcp: false }); }
    if (url.pathname === `/admin/users/${USER_UUID}/client-admin` && method === 'POST') return json({ is_client_admin: true });
    if (url.pathname === `/admin/users/${USER_UUID}/client-admin` && method === 'DELETE') return json({ is_client_admin: false });
    if (url.pathname === `/admin/users/${USER_UUID}/key-person` && method === 'POST') return json({ key_person: true });
    if (url.pathname === `/admin/users/${USER_UUID}/key-person` && method === 'DELETE') return json({ key_person: false });
    if (url.pathname === `/admin/users/${USER_UUID}/send-credentials` && method === 'POST') return json({ type: 'recovery' });
    if (url.pathname === '/admin/users/create') return json({
      scopes, personRoles: [{ uuid: 'role-1', name: 'Cargo sintético' }],
      validationRules: { name: [], email: [], username: [], scope_uuid: [], role_uuid: [], phone: [], cellphone: [], role_extra: [], birthday: [], advisor_name: [], advisor_email: [], advisor_cellphone: [], obs: [] },
    });
    if (url.pathname === '/admin/users' && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      userRecord.name = String(payload.name ?? '');
      userRecord.username = String(payload.username ?? '');
      userRecord.email = String(payload.email ?? '');
      userRecord.scope_name = payload.scope_uuid === 'scope-2' ? 'Banco de Projetos' : payload.scope_uuid === 'scope-1' ? 'GAB' : null;
      userRecord.role_uuid = String(payload.role_uuid ?? '');
      userRecord.phone = typeof payload.phone === 'string' ? payload.phone : null;
      return json({ user: { uuid: USER_UUID } }, 201);
    }
    if (url.pathname === `/admin/users/${USER_UUID}/inline-update` && method === 'PATCH') {
      const payload = JSON.parse(body ?? '{}') as { field?: string; value?: unknown };
      const fieldMap: Record<string, keyof typeof userRecord> = {
        name: 'name', email: 'email', username: 'username', phone: 'phone', cellphone: 'cellphone', role_extra: 'role_extra',
        birthday: 'birthday', advisor_name: 'advisor_name', advisor_email: 'advisor_email', advisor_cellphone: 'advisor_cellphone', obs: 'obs',
      };
      if (payload.field === 'scope_uuid') userRecord.scope_name = payload.value === 'scope-1' ? 'GAB' : payload.value === 'scope-2' ? 'Banco de Projetos' : 'Outro setor';
      else if (payload.field === 'role_uuid') userRecord.role_uuid = String(payload.value);
      else if (payload.field && fieldMap[payload.field]) userRecord[fieldMap[payload.field]] = payload.value as never;
      return json({ value: payload.value });
    }
    if (url.pathname === '/account/profile' && method === 'GET') return json({ user: { ...userRecord }, canEdit: true });
    if (url.pathname === '/account/field' && method === 'PATCH') {
      const payload = JSON.parse(body ?? '{}') as { field?: string; value?: unknown };
      const fieldMap: Record<string, keyof typeof userRecord> = {
        name: 'name', phone: 'phone', cellphone: 'cellphone', advisor_name: 'advisor_name',
        advisor_email: 'advisor_email', advisor_cellphone: 'advisor_cellphone', birthday: 'birthday', obs: 'obs',
      };
      if (payload.field && fieldMap[payload.field]) userRecord[fieldMap[payload.field]] = payload.value as never;
      return json({ value: payload.value });
    }
    throw new Error(`Unexpected synthetic request: ${method} ${url.pathname}`);
  };
  return { fetcher, calls, get loginPosts() { return loginPosts; } };
}

function personalRoutineFixture() {
  const calls: Call[] = [];
  let loginPosts = 0;
  let task: Record<string, unknown> | null = null;
  let nextRoutineId = 0;
  const routines = new Map<string, Record<string, unknown>>([[ROUTINE_UUID, {
    uuid: ROUTINE_UUID, name: 'Rotina sintética fonte', scope_uuid: SCOPE_UUID, scope_name: 'GAB', active: true, shared: 0,
    items: [], users: [], items_count: 0, users_count: 0,
  }]]);
  const authPage = () => {
    const headers = new Headers({ 'content-type': 'text/html; charset=utf-8' });
    headers.append('set-cookie', 'XSRF-TOKEN=xsrf-fixture; Path=/; Secure; SameSite=Lax');
    headers.append('set-cookie', 'congres-session=session-fixture; Path=/; Secure; HttpOnly; SameSite=Lax');
    return new Response(`<meta name="csrf-token" content="csrf-fixture">${page('Auth/Login', {})}`, { status: 200, headers });
  };
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? init.body : undefined;
    calls.push({ path: url.pathname, method, search: url.search, headers, body });
    if (url.pathname === '/login' && method === 'GET') return authPage();
    if (url.pathname === '/login' && method === 'POST') {
      loginPosts++;
      return new Response('', { status: 302, headers: { location: '/dashboard', 'set-cookie': 'congres-session=authenticated-fixture; Path=/; Secure; HttpOnly' } });
    }
    if (url.pathname === '/task/tasks' && method === 'GET') {
      const query = url.searchParams.get('search')?.toLocaleLowerCase() ?? '';
      const rows = task && (!query || String(task.name).toLocaleLowerCase().includes(query))
        ? [{ ...task, source: { variant: task.variant }, project: null }]
        : [];
      return new Response(page('Task/Tasks/Index', {
        collection: { data: rows, meta: { current_page: Number(url.searchParams.get('page')) || 1, last_page: 1, per_page: Number(url.searchParams.get('per_page')) || 100, total: rows.length } },
        options: { statuses: [], priorities: [] },
      }), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (url.pathname === '/task/personal-tasks/create' && method === 'GET') {
      if (headers.get('accept')?.includes('application/json')) return json({ draftToken: 'synthetic-draft-token', validationRules: { name: [{ rule: 'required' }] } });
      return new Response(page('Task/Tasks/Index', { permissions: { can_create: true } }), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (url.pathname === '/task/personal-tasks' && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      task = { uuid: PERSONAL_TASK_UUID, name: String(payload.name), variant: 'task_personal', source: { variant: 'task_personal' }, description: payload.description };
      return json({ uuid: PERSONAL_TASK_UUID }, 201);
    }
    if (url.pathname === `/task/tasks/${PERSONAL_TASK_UUID}/data` && method === 'GET') return json({ task: task ?? {} });
    if (url.pathname === '/task/routines' && method === 'GET') {
      const all = [...routines.values()];
      const pageNumber = Number(url.searchParams.get('page')) || 1;
      const perPage = Number(url.searchParams.get('per_page')) || 20;
      const start = (pageNumber - 1) * perPage;
      return new Response(page('Task/Routines/Index', {
        routines: { data: all.slice(start, start + perPage), meta: { current_page: pageNumber, last_page: Math.max(1, Math.ceil(all.length / perPage)), per_page: perPage, total: all.length } },
        scopes: [{ uuid: SCOPE_UUID, name: 'GAB', parent_uuid: null }, { uuid: NEW_SCOPE_UUID, name: 'Banco de Projetos', parent_uuid: SCOPE_UUID }],
        distributionModes: [{ id: 0, name: 'Pessoal' }, { id: 1, name: 'Compartilhada' }], validationRules: { name: [], scope_uuid: [] },
      }), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    const routineDataPath = url.pathname.match(/^\/task\/routines\/([0-9a-f-]+)\/data$/i);
    if (routineDataPath && method === 'GET') {
      const routine = routines.get(routineDataPath[1]);
      return routine ? json({ routine: { ...routine }, canEdit: true, priorities: [], validationRules: { item_store: {}, item_update: {}, assign: {} } }) : new Response('not found', { status: 404 });
    }
    const cloneOptionsPath = url.pathname.match(/^\/task\/routines\/([0-9a-f-]+)\/clone-options$/i);
    if (cloneOptionsPath && method === 'GET') return json({ scopes: [{ uuid: SCOPE_UUID, name: 'GAB' }, { uuid: NEW_SCOPE_UUID, name: 'Banco de Projetos' }], validationRules: { target_scope_uuid: [] } });
    if (url.pathname === '/task/routines' && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      const id = nextRoutineId++ === 0 ? NEW_ROUTINE_UUID : CLONED_ROUTINE_UUID;
      const scopeUuid = String(payload.scope_uuid);
      routines.set(id, { uuid: id, name: payload.name, scope_uuid: scopeUuid, scope_name: scopeUuid === SCOPE_UUID ? 'GAB' : 'Banco de Projetos', active: true, shared: 0, items: [], users: [], items_count: 0, users_count: 0 });
      return json({ uuid: id }, 201);
    }
    const routineClonePath = url.pathname.match(/^\/task\/routines\/([0-9a-f-]+)\/clone$/i);
    if (routineClonePath && method === 'POST') {
      const source = routines.get(routineClonePath[1]);
      if (!source) return new Response('not found', { status: 404 });
      const targetScope = String((JSON.parse(body ?? '{}') as Record<string, unknown>).target_scope_uuid);
      routines.set(CLONED_ROUTINE_UUID, { ...source, uuid: CLONED_ROUTINE_UUID, scope_uuid: targetScope, scope_name: targetScope === SCOPE_UUID ? 'GAB' : 'Banco de Projetos' });
      return json({ uuid: CLONED_ROUTINE_UUID }, 201);
    }
    const routineInlinePath = url.pathname.match(/^\/task\/routines\/([0-9a-f-]+)\/inline$/i);
    if (routineInlinePath && method === 'PATCH') {
      const routine = routines.get(routineInlinePath[1]);
      if (!routine) return new Response('not found', { status: 404 });
      const payload = JSON.parse(body ?? '{}') as { field?: string; value?: unknown };
      if (payload.field === 'name') routine.name = payload.value;
      if (payload.field === 'active') routine.active = payload.value === 'true';
      if (payload.field === 'shared') routine.shared = Number(payload.value);
      return json({ field: payload.field, value: payload.value });
    }
    const routinePath = url.pathname.match(/^\/task\/routines\/([0-9a-f-]+)$/i);
    if (routinePath && method === 'DELETE') {
      routines.delete(routinePath[1]);
      return json({ ok: true });
    }
    if (url.pathname === '/task/routines' && method !== 'GET') return new Response('unexpected', { status: 405 });
    if (url.pathname === '/dashboard') return new Response(page('WorkQueue/Index', {}), { status: 200, headers: { 'content-type': 'text/html' } });
    throw new Error(`Unexpected synthetic request: ${method} ${url.pathname}`);
  };
  return { fetcher, calls, routines, get loginPosts() { return loginPosts; } };
}

test('V2 personal task creation uses the current draft token and verifies the task type by UUID', async () => {
  const fixture = personalRoutineFixture();
  const result = await new CongresV2Client(fixture.fetcher, env).createPersonalTask({ taskName: 'Tarefa pessoal sintética', confirm: true });
  assert.deepEqual(result, { taskId: PERSONAL_TASK_UUID, taskName: 'Tarefa pessoal sintética', created: true, verified: true });
  const post = fixture.calls.find((call) => call.path === '/task/personal-tasks' && call.method === 'POST');
  assert.ok(post);
  assert.deepEqual(JSON.parse(post.body ?? '{}'), {
    name: 'Tarefa pessoal sintética', deadline_at: null, priority: 1, description: '', recurrence_days: 0,
    due_date: null, draft_token: 'synthetic-draft-token',
  });
  assert.equal(JSON.stringify(result).includes('synthetic-draft-token'), false);
  assert.equal(fixture.calls.filter((call) => call.path === '/task/personal-tasks' && call.method === 'POST').length, 1);
});

test('V2 routines list, create, clone, update, and delete use UUIDs with independent read-back', async () => {
  const fixture = personalRoutineFixture();
  const client = new CongresV2Client(fixture.fetcher, env);
  const listed = await client.getRoutines({ page: 1, perPage: 100 });
  assert.equal(listed.total, 1);
  assert.deepEqual(listed.items[0], {
    routineId: ROUTINE_UUID, name: 'Rotina sintética fonte', scope: 'GAB', active: true, shared: false, itemCount: 0, assigneeCount: 0,
  });

  const created = await client.manageRoutines({ action: 'create', routineName: 'Rotina MCP sintética', scope: 'GAB', confirm: true });
  assert.equal(created.routineId, NEW_ROUTINE_UUID);
  assert.equal(created.verified, true);
  const createPost = fixture.calls.find((call) => call.path === '/task/routines' && call.method === 'POST');
  assert.ok(createPost);
  assert.deepEqual(JSON.parse(createPost.body ?? '{}'), { scope_uuid: SCOPE_UUID, name: 'Rotina MCP sintética' });

  const renamed = await client.manageRoutines({ action: 'update', routineId: NEW_ROUTINE_UUID, routineName: 'Rotina MCP sintética', newName: 'Rotina MCP renomeada', confirm: true });
  assert.deepEqual(renamed.updatedFields, ['name']);
  const active = await client.manageRoutines({ action: 'update', routineId: NEW_ROUTINE_UUID, routineName: 'Rotina MCP renomeada', active: false, confirm: true });
  assert.deepEqual(active.updatedFields, ['active']);
  const shared = await client.manageRoutines({ action: 'update', routineId: NEW_ROUTINE_UUID, routineName: 'Rotina MCP renomeada', shared: true, confirm: true });
  assert.deepEqual(shared.updatedFields, ['shared']);
  const inlinePatch = fixture.calls.filter((call) => call.path === `/task/routines/${NEW_ROUTINE_UUID}/inline` && call.method === 'PATCH');
  assert.deepEqual(inlinePatch.map((call) => JSON.parse(call.body ?? '{}')), [
    { field: 'name', value: 'Rotina MCP renomeada', _method: 'patch' },
    { field: 'active', value: 'false', _method: 'patch' },
    { field: 'shared', value: '1', _method: 'patch' },
  ]);

  const cloned = await client.manageRoutines({ action: 'clone', routineId: ROUTINE_UUID, routineName: 'Rotina sintética fonte', targetScope: 'Banco de Projetos', confirm: true });
  assert.equal(cloned.routineId, CLONED_ROUTINE_UUID);
  const clonePost = fixture.calls.find((call) => call.path === `/task/routines/${ROUTINE_UUID}/clone` && call.method === 'POST');
  assert.ok(clonePost);
  assert.deepEqual(JSON.parse(clonePost.body ?? '{}'), { target_scope_uuid: NEW_SCOPE_UUID });

  const deleted = await client.manageRoutines({ action: 'delete', routineId: NEW_ROUTINE_UUID, routineName: 'Rotina MCP renomeada', confirm: true });
  assert.equal(deleted.verified, true);
  assert.equal(fixture.routines.has(NEW_ROUTINE_UUID), false);
  assert.equal(fixture.calls.some((call) => call.path === `/task/routines/${NEW_ROUTINE_UUID}` && call.method === 'DELETE'), true);
});

test('V2 routine deletion refuses records that contain items or assigned users', async () => {
  const fixture = personalRoutineFixture();
  const routine = fixture.routines.get(ROUTINE_UUID);
  assert.ok(routine);
  routine.items = [{ uuid: 'item-internal' }];
  routine.items_count = 1;
  await assert.rejects(
    new CongresV2Client(fixture.fetcher, env).manageRoutines({ action: 'delete', routineId: ROUTINE_UUID, routineName: 'Rotina sintética fonte', confirm: true }),
    (error: unknown) => error instanceof CongresError && error.code === 'unavailable',
  );
  assert.equal(fixture.calls.some((call) => call.path === `/task/routines/${ROUTINE_UUID}` && call.method === 'DELETE'), false);
});

test('V2 project search uses confirmed filters and returns upstream pagination totals', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const result = await client.searchProjects({
    query: 'Rua de teste', sector: 'GAB', manager: 'Hecson Rodovalho Faria', status: 'Não iniciado',
    priority: 'Normal', year: '2026', tag: 'Pavimentação', page: 2, perPage: 5,
  });
  assert.equal(result.total, 17);
  assert.equal(result.totalPages, 4);
  assert.equal(result.page, 2);
  assert.equal(result.items[0]?.status, 'Não iniciado');
  assert.equal(result.items[0]?.managerName, 'Hecson Rodovalho Faria');
  assert.equal(result.items[0]?.strategicIndicator, null);
  assert.equal(fixture.calls.filter((call) => call.path === `/project/projects/${PROJECT_UUID}/data` && call.method === 'GET').length, 1);
  const url = new URL(fixture.calls.find((call) => call.path === '/project/projects' && call.search.includes('search='))!.path + fixture.calls.find((call) => call.path === '/project/projects' && call.search.includes('search='))!.search, 'https://imbituba.congres.com.br');
  assert.equal(url.searchParams.get('search'), 'Rua de teste');
  assert.equal(url.searchParams.get('page'), '2');
  assert.equal(url.searchParams.get('per_page'), '5');
  assert.equal(url.searchParams.get('filter[scope_uuids][]'), 'scope-1');
  assert.equal(url.searchParams.get('filter[manager_uuids][]'), 'manager-1');
  assert.equal(url.searchParams.get('filter[status][]'), 'status-1');
  assert.equal(url.searchParams.get('filter[priority][]'), '2');
  assert.equal(url.searchParams.get('filter[years][]'), '2026');
  assert.equal(url.searchParams.get('filter[tag_uuids][]'), 'tag-1');

  await client.searchProjects({ query: 'outra consulta', page: 1, perPage: 5 });
  assert.equal(fixture.loginPosts, 1, 'a V2 session should be reused across tool calls in the same runtime');
});

test('V2 project search resolves the visible strategic indicator and fails closed if its field is missing', async () => {
  const linked = fixtureFetch({ projectIndicator: 'Indicador sintético' });
  const result = await new CongresV2Client(linked.fetcher, env).searchProjects({ page: 1, perPage: 1 });
  assert.equal(result.items[0]?.strategicIndicator, 'Indicador sintético');
  assert.equal(linked.calls.some((call) => call.path === `/project/projects/${PROJECT_UUID}/data` && call.method === 'GET'), true);

  const changedShape = fixtureFetch({ omitProjectIndicator: true });
  await assert.rejects(new CongresV2Client(changedShape.fetcher, env).searchProjects({ page: 1, perPage: 1 }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
});

test('V2 project search bounds indicator enrichment before authentication', async () => {
  const fixture = fixtureFetch();
  await assert.rejects(new CongresV2Client(fixture.fetcher, env).searchProjects({ page: 1, perPage: 21 }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(fixture.calls.length, 0);
});

test('V2 global search composes only confirmed project and task lists and marks unsupported counts unknown', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).searchGlobal('Rua');
  assert.deepEqual(result.projects, [{ id: PROJECT_UUID, name: 'Rua de teste' }]);
  assert.deepEqual(result.tasks, []);
  assert.deepEqual(result.otherResultCounts, { events: null, minutes: null });
  assert.equal(result.truncated.projects, true);
});

test('V2 project detail preserves rich description content and permission flags', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).getProjectDetails({ projectId: PROJECT_UUID });
  assert.equal(result.description, '<p><strong>Descrição colorida</strong></p>');
  assert.deepEqual(result.permissions, { update: true, delete: false, manageAttachments: true });
  assert.equal(result.sector, 'GAB');
  assert.equal(result.strategicIndicator, null);
  const linked = fixtureFetch({ projectIndicator: 'Indicador sintético' });
  assert.equal((await new CongresV2Client(linked.fetcher, env).getProjectDetails({ projectId: PROJECT_UUID })).strategicIndicator, 'Indicador sintético');
});

test('V2 project stages are readable and create, rename, and reorder use observed contracts with read-back', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const before = await client.getProjectSteps({ projectId: PROJECT_UUID });
  assert.equal(before.canUpdate, true);
  assert.deepEqual(before.steps.map(({ name }) => name), ['Etapa sintética A', 'Etapa sintética B']);

  const created = await client.manageProjectSteps({
    action: 'create', projectId: PROJECT_UUID, projectName: 'Projeto de teste de anexos', stepName: 'Etapa sintética C', confirm: true,
  });
  assert.deepEqual(created, {
    action: 'create', projectId: PROJECT_UUID, projectName: 'Projeto de teste de anexos',
    stepId: NEW_PROJECT_STEP_UUID, stepName: 'Etapa sintética C', verified: true,
  });
  const post = fixture.calls.find((call) => call.path === `/project/projects/${PROJECT_UUID}/steps` && call.method === 'POST');
  assert.ok(post);
  assert.deepEqual(JSON.parse(post.body ?? '{}'), { name: 'Etapa sintética C', parent_uuid: null });

  const renamed = await client.manageProjectSteps({
    action: 'rename', projectId: PROJECT_UUID, projectName: 'Projeto de teste de anexos',
    stepId: NEW_PROJECT_STEP_UUID, newName: 'Etapa sintética C renomeada', confirm: true,
  });
  assert.equal(renamed.stepName, 'Etapa sintética C renomeada');
  const rename = fixture.calls.find((call) => call.path === `/project/projects/${PROJECT_UUID}/steps/${NEW_PROJECT_STEP_UUID}/field` && call.method === 'PATCH');
  assert.ok(rename);
  assert.deepEqual(JSON.parse(rename.body ?? '{}'), { field: 'name', value: 'Etapa sintética C renomeada' });

  const orderedIds = [NEW_PROJECT_STEP_UUID, before.steps[0]!.stepId, before.steps[1]!.stepId];
  const reordered = await client.manageProjectSteps({
    action: 'reorder', projectId: PROJECT_UUID, projectName: 'Projeto de teste de anexos', stepIds: orderedIds, confirm: true,
  });
  assert.equal(reordered.verified, true);
  assert.deepEqual(reordered.orderedStepIds, orderedIds);
  const reorder = fixture.calls.find((call) => call.path === `/project/projects/${PROJECT_UUID}/steps/reorder` && call.method === 'PATCH');
  assert.ok(reorder);
  assert.deepEqual(JSON.parse(reorder.body ?? '{}'), { order: orderedIds });
  assert.equal(fixture.calls.filter((call) => call.path.startsWith(`/project/projects/${PROJECT_UUID}/steps`) && call.method !== 'GET').length, 3);
});

test('V2 project stage mutations require the exact project, explicit confirmation, and update permission', async () => {
  const denied = fixtureFetch({ projectCanUpdate: false });
  await assert.rejects(new CongresV2Client(denied.fetcher, env).manageProjectSteps({
    action: 'create', projectId: PROJECT_UUID, projectName: 'Projeto de teste de anexos', stepName: 'Etapa sem autorização', confirm: true,
  }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(denied.calls.some((call) => call.path.endsWith('/steps') && call.method === 'POST'), false);

  const wrongName = fixtureFetch();
  await assert.rejects(new CongresV2Client(wrongName.fetcher, env).manageProjectSteps({
    action: 'create', projectId: PROJECT_UUID, projectName: 'Projeto diferente', stepName: 'Etapa não enviada', confirm: true,
  }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(wrongName.calls.some((call) => call.path.endsWith('/steps') && call.method === 'POST'), false);

  const unconfirmed = fixtureFetch();
  await assert.rejects(new CongresV2Client(unconfirmed.fetcher, env).manageProjectSteps({
    action: 'create', projectId: PROJECT_UUID, projectName: 'Projeto de teste de anexos', stepName: 'Etapa não enviada', confirm: false,
  } as never), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(unconfirmed.calls.length, 0);
});

test('V2 tag catalog returns confirmed groups without exposing internal UUIDs', async () => {
  const fixture = projectMutationFixture();
  const result = await new CongresV2Client(fixture.fetcher, env).getTagCatalog({ module: 'project' });
  assert.deepEqual(result, {
    module: 'project', minRoleOptions: ['3'],
    groups: [{ id: TAG_GROUP_UUID, name: 'Tipo', order: 1, required: false, minRole: '3', multiple: false, recursive: false, scopeName: 'GAB', active: true, untaggedCount: 0,
      tags: [{ name: 'Pavimentação', order: null }, { name: 'Edificação', order: null }] }],
  });
});

test('V2 task email template list returns distinct names without UUIDs or content', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).getMailTemplates();
  assert.deepEqual(result, { templates: ['Modelo sintético'] });
  assert.deepEqual(fixture.calls.filter((call) => call.path === '/admin/mail-templates/task').map((call) => call.method), ['GET']);
});

test('V2 project clone options expose the current form without creating a copy', async () => {
  const fixture = projectMutationFixture();
  const result = await new CongresV2Client(fixture.fetcher, env).getProjectCloneOptions({ projectId: PROJECT_UUID });
  assert.deepEqual(result, {
    projectId: PROJECT_UUID, projectName: 'Projeto sintético', targetScopes: ['GAB', 'Banco de Projetos'],
    defaultScope: 'GAB', defaultStartDate: '2026-12-01', formFields: ['name', 'scope_uuid', 'start'], cloneOptionsAccessible: true,
  });
  assert.equal(fixture.calls.some((call) => call.path === `/project/projects/${PROJECT_UUID}/clone-options` && call.method === 'GET'), true);
  assert.equal(fixture.calls.some((call) => call.path.includes('/clone') && call.method !== 'GET'), false);
});

test('V2 mail template form and details use read-only contracts and resolve one exact name', async () => {
  const fixture = projectMutationFixture();
  const client = new CongresV2Client(fixture.fetcher, env);
  const form = await client.getMailTemplateFormFields({ target: 'task' });
  assert.deepEqual(form, {
    target: 'task', fields: ['body', 'name', 'recursive', 'reply_to', 'scope_uuid', 'subject', 'type'],
    scopes: ['GAB', 'Banco de Projetos'], types: [{ value: 'email', label: 'Email' }], clipCount: 1, canSelectGlobal: true,
  });
  const details = await client.getMailTemplateDetails({ templateName: 'Modelo sintético' });
  assert.equal(details.templateId, TEMPLATE_ONE_UUID);
  assert.equal(details.name, 'Modelo sintético');
  assert.equal(details.bodyHtml, '<p>Conteúdo sintético</p>');
  assert.deepEqual([details.canUpdate, details.canDelete, details.canClone], [true, false, true]);
  assert.equal(fixture.calls.some((call) => call.path === `/admin/mail-templates/${TEMPLATE_ONE_UUID}` && call.method === 'GET'), true);
  assert.equal(fixture.calls.some((call) => call.path.startsWith('/admin/mail-templates/') && call.method !== 'GET'), false);
});

test('V2 performance dashboard lists models and returns a bounded page for an exact model', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const catalog = await client.getPerformanceDashboard({ indicatorOffset: 0, indicatorLimit: 50 });
  assert.equal(catalog.totalModels, 1);
  assert.equal(catalog.models[0]?.modelId, MODEL_UUID);
  assert.equal(catalog.selectedModel, null);
  const dashboard = await client.getPerformanceDashboard({ modelName: 'Modelo sintético', indicatorOffset: 1, indicatorLimit: 1 });
  assert.equal(dashboard.selectedModel?.name, 'Modelo sintético');
  assert.equal(dashboard.score, 87);
  assert.equal(dashboard.compareScore, 82);
  assert.equal(dashboard.totalIndicators, 2);
  assert.equal(dashboard.indicators.length, 1);
  assert.equal(dashboard.indicators[0]?.name, 'Outro indicador');
  assert.equal(dashboard.indicatorsTruncated, false);
  assert.equal(fixture.calls.filter((call) => call.path.startsWith('/performance/') && call.method !== 'GET').length, 0);
  await assert.rejects(client.getPerformanceDashboard({ modelName: 'modelo', indicatorOffset: 0, indicatorLimit: 10 }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
});

test('V2 project tag fields bind selected values to a unique project UUID', async () => {
  const fixture = projectMutationFixture();
  const result = await new CongresV2Client(fixture.fetcher, env).getProjectTagFields({ projectName: 'Projeto sintético' });
  assert.deepEqual(result, { projectName: 'Projeto sintético', groups: [{ name: 'Tipo', multiple: false, options: ['Pavimentação', 'Edificação'], selected: ['Pavimentação'] }] });
});

test('V2 project tag updates preserve omitted groups and verify UUID assignments', async () => {
  const fixture = projectMutationFixture();
  const result = await new CongresV2Client(fixture.fetcher, env).updateProjectTags({
    projectId: PROJECT_UUID, projectName: 'Projeto sintético', groups: [{ group: 'Tipo', tags: ['Edificação'] }], confirm: true,
  });
  assert.deepEqual(result, { projectName: 'Projeto sintético', verified: true, updatedGroups: [{ group: 'Tipo', tags: ['Edificação'] }] });
  const put = fixture.calls.find((call) => call.path === `/project/projects/${PROJECT_UUID}` && call.method === 'PUT');
  assert.ok(put);
  assert.deepEqual(JSON.parse(put.body ?? '{}'), { tag_uuids: [TAG_TWO_UUID] });
});

test('V2 project attachments list exposes UUID metadata without inventing upstream limits', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).getProjectFiles({ projectId: PROJECT_UUID });
  assert.equal(result.projectId, PROJECT_UUID);
  assert.equal(result.files[0]?.id, ATTACHMENT_UUID);
  assert.equal(result.files[0]?.displayName, 'fixture.txt');
  assert.equal(result.maxFileSizeBytes, null);
  assert.equal(result.maxFileCount, null);
  assert.equal(result.mcpUploadLimitBytes, 100_000_000);
  assert.equal(result.mcpTransferLimitBytes, 2_500_000);
  assert.equal(fixture.calls.some((call) => call.path === `/project/projects/${PROJECT_UUID}`), true);
});

test('V2 attachment download checks project membership and returns only the selected bytes', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).downloadProjectFile({ projectId: PROJECT_UUID, fileId: ATTACHMENT_UUID });
  assert.equal(result.fileId, ATTACHMENT_UUID);
  assert.equal(result.fileName, 'fixture.txt');
  assert.equal(Buffer.from(result.bytes).toString(), 'synthetic attachment');
  await assert.rejects(
    new CongresV2Client(fixture.fetcher, env).downloadProjectFile({ projectId: PROJECT_UUID, fileId: NEW_SCOPE_UUID }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
  assert.equal(fixture.calls.filter((call) => call.path.startsWith('/attachments/') && call.method === 'GET').length, 1);
});

test('V2 attachment upload sends one multipart file and confirms exact bytes by read-back', async () => {
  const fixture = fixtureFetch();
  const contentBase64 = Buffer.from('synthetic upload bytes').toString('base64');
  const result = await new CongresV2Client(fixture.fetcher, env).uploadProjectFile({
    projectId: PROJECT_UUID, fileName: 'uploaded.txt', contentBase64, mimeType: 'text/plain', confirm: true,
  });
  assert.equal(result.uploaded, true);
  assert.equal(result.verified, true);
  assert.equal(result.sizeBytes, Buffer.from(contentBase64, 'base64').byteLength);
  assert.equal(result.fileName, 'uploaded.txt');
  const upload = fixture.calls.find((call) => call.path === `/attachments/project/${PROJECT_UUID}` && call.method === 'POST');
  assert.ok(upload);
  assert.equal(fixture.calls.filter((call) => call.path === `/attachments/project/${PROJECT_UUID}` && call.method === 'POST').length, 1);
});

test('V2 attachment delete requires confirmation and verifies removal from the project', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).deleteProjectFile({ projectId: PROJECT_UUID, fileId: ATTACHMENT_UUID, confirm: true });
  assert.deepEqual(result, { projectId: PROJECT_UUID, projectName: 'Projeto de teste de anexos', fileId: ATTACHMENT_UUID, deleted: true, verified: true });
  assert.equal(fixture.calls.filter((call) => call.path === `/attachments/${ATTACHMENT_UUID}` && call.method === 'DELETE').length, 1);
  await assert.rejects(
    new CongresV2Client(fixture.fetcher, env).deleteProjectFile({ projectId: PROJECT_UUID, fileId: ATTACHMENT_UUID, confirm: false } as never),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
});

test('V2 task list, detail, and create fields retain page totals and omit form tokens', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const pageResult = await client.searchTasks({ query: 'Tarefa sintética', status: 'Pendente', page: 1, perPage: 5 });
  assert.equal(pageResult.total, 1);
  assert.equal(pageResult.items[0]?.status, 'Pendente');
  const details = await client.getTaskDetails({ taskId: TASK_UUID });
  assert.equal(details.description, '<p>Descrição externa</p>');
  assert.equal(details.permissions.edit, true);
  const fields = await client.getTaskCreateFields({ limit: 10 });
  assert.ok(fields.fields.includes('name'));
  assert.equal(JSON.stringify(fields).includes('must-not-escape'), false);
  assert.equal(JSON.stringify(fields).includes('draftToken'), false);
});

test('V2 task email options require the per-task permission and return only safe labels', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).getTaskEmailOptions({ taskId: TASK_UUID });
  assert.deepEqual(result, {
    taskId: TASK_UUID, taskName: 'Tarefa sintética',
    templates: [{ name: 'Aviso sintético', subject: 'Atualização da tarefa' }], templateCount: 1,
    attachmentCount: 0, clips: [{ label: 'Identificação', tag: 'identificacao' }], modes: ['individual', 'coletivo'],
  });
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(TEMPLATE_ONE_UUID), false);
  assert.equal(serialized.includes('Conteúdo não exposto pela Tool'), false);
  assert.deepEqual(fixture.calls.filter((call) => call.path.includes('/email/options')).map(({ method }) => method), ['GET']);

  const denied = fixtureFetch({ taskCanSendEmail: false });
  await assert.rejects(new CongresV2Client(denied.fetcher, env).getTaskEmailOptions({ taskId: TASK_UUID }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(denied.calls.some((call) => call.path.endsWith('/email/options')), false);
});

test('V2 task update uses the observed single-field PATCH contract and verifies by a separate GET', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const result = await client.updateTask({ taskId: TASK_UUID, status: 'in_progress', confirm: true });
  assert.equal(result.taskId, TASK_UUID);
  assert.equal(result.status, 'Em andamento');
  assert.deepEqual(result.updatedFields, ['status']);
  const patch = fixture.calls.find((call) => call.path === `/task/tasks/${TASK_UUID}/field` && call.method === 'PATCH');
  assert.ok(patch);
  assert.deepEqual(JSON.parse(patch.body ?? '{}'), { field: 'status', value: 'task-status-2' });
  assert.equal(fixture.calls.filter((call) => call.method === 'PATCH').length, 1);
});

test('V2 task update refuses multi-field changes and respects the effective edit permission', async () => {
  const fixture = fixtureFetch({ taskCanEdit: false });
  const client = new CongresV2Client(fixture.fetcher, env);
  await assert.rejects(client.updateTask({ taskId: TASK_UUID, description: 'x', deadline: '2026-12-08', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  await assert.rejects(client.updateTask({ taskId: TASK_UUID, description: 'no write', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(fixture.calls.some((call) => call.method === 'PATCH'), false);
});

test('V2 task auxiliary actions verify the exact task, upload one file, and fail closed for email', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const picked = await client.manageTaskAuxiliaryAction({ action: 'pick', taskId: TASK_UUID, taskName: 'Tarefa sintética', confirm: true });
  assert.deepEqual(picked, { action: 'pick', taskId: TASK_UUID, submitted: true, verified: false });
  assert.equal(fixture.calls.filter((call) => call.path === `/task/tasks/${TASK_UUID}/pick` && call.method === 'POST').length, 1);

  const uploaded = await client.manageTaskAuxiliaryAction({
    action: 'upload_attachment', taskId: TASK_UUID, taskName: 'Tarefa sintética',
    fileName: 'fixture.txt', contentBase64: Buffer.from('synthetic task file').toString('base64'), mimeType: 'text/plain', confirm: true,
  });
  assert.equal(uploaded.verified, true);
  assert.equal(uploaded.fileName, 'fixture.txt');
  assert.equal(fixture.calls.filter((call) => call.path === `/attachments/task/${TASK_UUID}` && call.method === 'POST').length, 1);

  const callsBeforeEmail = fixture.calls.length;
  await assert.rejects(
    client.manageTaskAuxiliaryAction({ action: 'send_email', taskId: TASK_UUID, taskName: 'Tarefa sintética', to: ['test@example.invalid'], subject: 'Teste', body: 'Teste', confirm: true }),
    (error: unknown) => error instanceof CongresError && error.code === 'unavailable',
  );
  assert.equal(fixture.calls.length, callsBeforeEmail, 'unsupported email semantics must fail before any upstream request');
});

test('V2 task creation resolves current scope/status/priority options and verifies the new task by UUID', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).createTask({
    taskName: 'Tarefa V2 sintética', sourceScope: 'GAB', destinationScope: 'Banco de Projetos',
    status: 'pending', priority: 'normal', description: 'Descrição sintética', confirm: true,
  });
  assert.equal(result.created, true);
  assert.equal(result.taskName, 'Tarefa V2 sintética');
  assert.deepEqual(result.verifiedFields, ['title', 'sourceScope', 'destinationScope', 'status', 'priority', 'description']);
  const post = fixture.calls.find((call) => call.path === '/task/tasks' && call.method === 'POST');
  assert.ok(post);
  const payload = JSON.parse(post.body ?? '{}') as Record<string, unknown>;
  assert.equal(payload.scope_from_uuid, 'scope-1');
  assert.equal(payload.scope_to_uuid, 'scope-2');
  assert.equal(payload.status, 'task-status-1');
  assert.equal(payload.priority, '2');
  assert.equal(payload.draftToken, 'must-not-escape');
  assert.equal(JSON.stringify(result).includes('must-not-escape'), false);
});

test('V2 user directory supports sector and first-access filters, and detail respects privacy permissions', async () => {
  const fixture = fixtureFetch({ canViewCpf: false, canViewLastAccess: false });
  const client = new CongresV2Client(fixture.fetcher, env);
  const results = await client.searchUsers({ query: 'Usuário sintético', sector: 'GAB', situation: 'active', page: 1, perPage: 20 });
  assert.equal(results.total, 1);
  assert.equal(results.items[0]?.neverLogged, null);
  assert.equal(results.items[0]?.lastActivityAt, null);
  assert.ok(fixture.calls.some((call) => call.search.includes('filter%5Bscope_uuid%5D=scope-1')));
  assert.ok(fixture.calls.some((call) => call.search.includes('filter%5Bsituation%5D=active')));
  assert.ok(fixture.calls.some((call) => call.path === '/login' && call.method === 'GET'));
  assert.ok(fixture.calls.some((call) => call.path === '/login' && call.method === 'POST'));
  assert.equal(fixture.calls.some((call) => call.path === '/auth/login'), false, 'V2 user lookup must never use the retired V1 login route');

  const detail = await client.getUserDetails({ userId: USER_UUID });
  assert.equal(detail.identifier, null);
  assert.equal(detail.lastActivityAt, null);
  assert.equal(detail.neverLogged, null);
  assert.equal(detail.email, 'synthetic@example.invalid');
  assert.equal(detail.permissions.canEdit, true);
  const userFields = await client.getUserCreateFields({ query: 'Cargo', limit: 10 });
  assert.deepEqual(userFields.roles, [{ id: 'role-1', label: 'Cargo sintético' }]);
});

test('V2 user history is paginated and excludes before/after values, notes and replies', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).getUserHistory({ userId: USER_UUID, page: 1 });
  assert.equal(result.total, 3);
  assert.equal(result.totalPages, 2);
  assert.equal(result.items.length, 2);
  assert.deepEqual(result.items[0]?.changedFields, [{ key: 'app.user.scope_id', field: 'scope_id', kind: 'field' }]);
  const serialized = JSON.stringify(result);
  for (const sensitive of ['sensitive-before-value', 'sensitive-after-value', 'sensitive-note', 'sensitive-reply']) assert.equal(serialized.includes(sensitive), false);
  assert.ok(fixture.calls.some((call) => call.path === `/history/user/${USER_UUID}` && call.search === '?page=1' && call.method === 'GET'));
  assert.equal(fixture.calls.some((call) => call.path.startsWith('/history/') && call.method !== 'GET'), false);
});

test('V2 user history count scans all pages and counts changes separately from events', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).countUserChanges({ userId: USER_UUID, maxPages: 10 });
  assert.deepEqual(result, {
    userId: USER_UUID, totalRecords: 3, changeCount: 2, eventCount: 1, otherCount: 0,
    scannedRecords: 3, scannedPages: 2, totalPages: 2, countComplete: true, recordsConsistent: true,
    targets: [{ target: 'project', count: 1 }, { target: 'user', count: 1 }, { target: 'user_permission', count: 1 }],
  });
  assert.ok(fixture.calls.some((call) => call.path === `/history/user/${USER_UUID}` && call.search === '?page=2' && call.method === 'GET'));
  assert.equal(fixture.calls.some((call) => call.path.startsWith('/history/') && call.method !== 'GET'), false);
});

test('V2 project history detects matching authors but states that identity is display-name based', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const page = await client.getProjectHistory({ projectId: PROJECT_UUID, page: 1 });
  assert.equal(page.items.length, 2);
  assert.deepEqual(page.items[0]?.changedFields, [{ key: 'app.project.body', field: 'body', kind: 'field' }]);
  const result = await client.checkUserChangedProject({ userId: USER_UUID, projectId: PROJECT_UUID, maxPages: 10 });
  assert.equal(result.changed, true);
  assert.equal(result.matchingChangeCount, 2);
  assert.equal(result.completeScan, true);
  assert.equal(result.identityVerified, false);
  assert.equal(result.matchedBy, 'exact_normalized_display_name');
  assert.deepEqual(result.matches.map((item) => item.changedFields[0]?.field), ['body', 'scope_id']);
  assert.equal(fixture.calls.some((call) => call.path === `/project/projects/${PROJECT_UUID}/history` && call.method !== 'GET'), false);
});

test('V2 user permissions expose editor IDs and choices while omitting audit fields', async () => {
  const result = await new CongresV2Client(fixtureFetch().fetcher, env).getUserPermissions({ userId: USER_UUID });
  assert.equal(result.currentModule, 'task');
  assert.equal(result.modules.length, 4);
  const taskModule = result.modules.find((module) => module.module === 'task');
  assert.ok(taskModule);
  assert.deepEqual(taskModule.roleOptions, [{ value: '3', label: 'Editor' }, { value: '4', label: 'Administrador' }]);
  assert.deepEqual(taskModule.extraOptions.task_routine, [{ value: 'read', label: 'Leitura' }, { value: 'write', label: 'Edição' }]);
  assert.deepEqual(taskModule.entries[0], {
    permissionId: PERMISSION_UUID, module: 'task', scope: 'GAB', parentScope: 'Prefeitura', role: 'Editor', roleValue: 3,
    canEdit: true, canDelete: false, extra: { task_routine: 'read' },
  });
  const hiddenProjectModule = result.modules.find((module) => module.module === 'project');
  assert.equal(hiddenProjectModule?.visible, false);
  assert.equal(hiddenProjectModule?.hiddenCount, 2);
  assert.equal(JSON.stringify(result).includes(PERMISSION_UUID), true);
  assert.equal(JSON.stringify(result).includes('person-private'), false);
  assert.equal(JSON.stringify(result).includes('private-date'), false);
});

test('V2 user permission update uses the observed inline PATCH option and confirms by read-back', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const result = await client.updateUserPermission({
    userId: USER_UUID, userName: 'Usuário sintético', permissionId: PERMISSION_UUID, module: 'task', field: 'role', value: 'Administrador', confirm: true,
  });
  assert.deepEqual(result, { userId: USER_UUID, permissionId: PERMISSION_UUID, module: 'task', field: 'role', value: 'Administrador', verified: true });
  const patch = fixture.calls.find((call) => call.path === `/admin/permissions/${PERMISSION_UUID}/inline-update` && call.method === 'PATCH');
  assert.ok(patch);
  assert.deepEqual(JSON.parse(patch.body ?? '{}'), { field: 'role', value: 4 });
  assert.equal(fixture.calls.filter((call) => call.method === 'PATCH' && call.path.startsWith('/admin/permissions/')).length, 1);
});

test('V2 user permission update maps extra-field labels and fails closed for an unoffered value', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const result = await client.updateUserPermission({
    userId: USER_UUID, userName: 'Usuário sintético', permissionId: PERMISSION_UUID, module: 'task', field: 'extra.task_routine', value: 'Edição', confirm: true,
  });
  assert.equal(result.verified, true);
  const patch = fixture.calls.find((call) => call.path === `/admin/permissions/${PERMISSION_UUID}/inline-update` && call.method === 'PATCH');
  assert.deepEqual(JSON.parse(patch?.body ?? '{}'), { field: 'extra.task_routine', value: 'write' });

  const denied = fixtureFetch();
  await assert.rejects(new CongresV2Client(denied.fetcher, env).updateUserPermission({
    userId: USER_UUID, userName: 'Usuário sintético', permissionId: PERMISSION_UUID, module: 'task', field: 'extra.task_routine', value: 'Owner', confirm: true,
  }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(denied.calls.some((call) => call.method === 'PATCH'), false);
});

test('V2 user permission update refuses rows without canEdit and refuses a name/UUID mismatch before PATCH', async () => {
  const noEdit = fixtureFetch({ permissionCanEdit: false });
  await assert.rejects(new CongresV2Client(noEdit.fetcher, env).updateUserPermission({
    userId: USER_UUID, userName: 'Usuário sintético', permissionId: PERMISSION_UUID, module: 'task', field: 'role', value: 'Administrador', confirm: true,
  }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(noEdit.calls.some((call) => call.method === 'PATCH' && call.path.startsWith('/admin/permissions/')), false);

  const wrongName = fixtureFetch();
  await assert.rejects(new CongresV2Client(wrongName.fetcher, env).updateUserPermission({
    userId: USER_UUID, userName: 'Outro usuário', permissionId: PERMISSION_UUID, module: 'task', field: 'role', value: 'Administrador', confirm: true,
  }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(wrongName.calls.some((call) => call.method === 'PATCH'), false);
});

test('V2 administrative user actions check permissions and read back status, MCP access, and permission deletion', async () => {
  const fixture = fixtureFetch({ permissionCanDelete: true });
  const client = new CongresV2Client(fixture.fetcher, env);
  const inactive = await client.manageUserAdminAction({ action: 'inactivate_user', userId: USER_UUID, userName: 'Usuário sintético', confirm: true });
  assert.equal(inactive.verified, true);
  assert.equal(inactive.verification, 'readback');
  assert.ok(fixture.calls.some((call) => call.path === `/admin/users/${USER_UUID}/inactivate` && call.method === 'POST'));
  const reactivated = await client.manageUserAdminAction({ action: 'reactivate_user', userId: USER_UUID, userName: 'Usuário sintético', confirm: true });
  assert.equal(reactivated.verified, true);

  const mcpGranted = await client.manageUserAdminAction({ action: 'grant_mcp_access', userId: USER_UUID, userName: 'Usuário sintético', confirm: true });
  assert.equal(mcpGranted.verified, true);
  const mcpRevoked = await client.manageUserAdminAction({ action: 'revoke_mcp_access', userId: USER_UUID, userName: 'Usuário sintético', confirm: true });
  assert.equal(mcpRevoked.verified, true);

  const deleted = await client.manageUserAdminAction({ action: 'delete_permission', userId: USER_UUID, userName: 'Usuário sintético', permissionId: PERMISSION_UUID, module: 'task', confirm: true });
  assert.equal(deleted.verified, true);
  assert.equal(deleted.verification, 'readback');
  assert.ok(fixture.calls.some((call) => call.path === `/admin/permissions/${PERMISSION_UUID}` && call.method === 'DELETE'));
});

test('V2 administrative user actions require effective permission and exact target identity before write', async () => {
  const noPermission = fixtureFetch({ canToggleStatus: false });
  await assert.rejects(new CongresV2Client(noPermission.fetcher, env).manageUserAdminAction({
    action: 'inactivate_user', userId: USER_UUID, userName: 'Usuário sintético', confirm: true,
  }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(noPermission.calls.some((call) => call.method === 'POST' && call.path.endsWith('/inactivate')), false);

  const wrongName = fixtureFetch();
  await assert.rejects(new CongresV2Client(wrongName.fetcher, env).manageUserAdminAction({
    action: 'send_credentials', userId: USER_UUID, userName: 'Outro usuário', confirm: true,
  }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(wrongName.calls.some((call) => call.method === 'POST' && call.path.endsWith('/send-credentials')), false);

  const self = fixtureFetch({ authUserId: USER_UUID });
  await assert.rejects(new CongresV2Client(self.fetcher, env).manageUserAdminAction({
    action: 'inactivate_user', userId: USER_UUID, userName: 'Usuário sintético', confirm: true,
  }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(self.calls.some((call) => call.method === 'POST' && call.path.endsWith('/inactivate')), false);
});

test('V2 client-admin and key-person actions require exact response state acknowledgements', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const admin = await client.manageUserAdminAction({ action: 'grant_client_admin', userId: USER_UUID, userName: 'Usuário sintético', confirm: true });
  assert.equal(admin.verified, true);
  assert.equal(admin.verification, 'upstream_response');
  const keyPerson = await client.manageUserAdminAction({ action: 'mark_key_person', userId: USER_UUID, userName: 'Usuário sintético', confirm: true });
  assert.equal(keyPerson.verified, true);
  assert.equal(keyPerson.verification, 'upstream_response');
  assert.ok(fixture.calls.some((call) => call.path === `/admin/users/${USER_UUID}/client-admin` && call.method === 'POST'));
  assert.ok(fixture.calls.some((call) => call.path === `/admin/users/${USER_UUID}/key-person` && call.method === 'POST'));
});

test('V2 credentials action reports upstream acknowledgement without claiming email delivery', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).manageUserAdminAction({
    action: 'send_credentials', userId: USER_UUID, userName: 'Usuário sintético', confirm: true,
  });
  assert.equal(result.submitted, true);
  assert.equal(result.verified, false);
  assert.equal(result.verification, 'upstream_response');
  assert.ok(fixture.calls.some((call) => call.path === `/admin/users/${USER_UUID}/send-credentials` && call.method === 'POST'));
});

test('V2 user first-access data is returned only when the current account can view it', async () => {
  const fixture = fixtureFetch({ canViewCpf: true, canViewLastAccess: true });
  const detail = await new CongresV2Client(fixture.fetcher, env).getUserDetails({ userId: USER_UUID });
  assert.equal(detail.identifier, '00000000000');
  assert.equal(detail.lastActivityAt, '2026-01-01T00:00:00Z');
  assert.equal(detail.neverLogged, true);
});

test('V2 user update sends one observed inline field and verifies by a separate profile read', async () => {
  const fixture = fixtureFetch({ canViewCpf: true });
  const client = new CongresV2Client(fixture.fetcher, env);
  const result = await client.updateUser({ userId: USER_UUID, field: 'scope', value: 'Banco de Projetos', confirm: true });
  assert.deepEqual(result, { userId: USER_UUID, name: 'Usuário sintético', updatedField: 'scope', verified: true });
  const patch = fixture.calls.find((call) => call.path === `/admin/users/${USER_UUID}/inline-update` && call.method === 'PATCH');
  assert.ok(patch);
  assert.deepEqual(JSON.parse(patch.body ?? '{}'), { field: 'scope_uuid', value: 'scope-2' });
  assert.equal(fixture.calls.filter((call) => call.method === 'PATCH').length, 1);
});

test('V2 user update respects field permissions and refuses writes without confirmation', async () => {
  const noScopePermission = fixtureFetch({ userCanEditScope: false });
  await assert.rejects(new CongresV2Client(noScopePermission.fetcher, env).updateUser({ userId: USER_UUID, field: 'scope', value: 'GAB', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(noScopePermission.calls.some((call) => call.method === 'PATCH'), false);
  const noEditPermission = fixtureFetch({ userCanEdit: false });
  await assert.rejects(new CongresV2Client(noEditPermission.fetcher, env).updateUser({ userId: USER_UUID, field: 'name', value: 'Novo nome', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(noEditPermission.calls.some((call) => call.method === 'PATCH'), false);
  const unconfirmed = fixtureFetch();
  await assert.rejects(new CongresV2Client(unconfirmed.fetcher, env).updateUser({ userId: USER_UUID, field: 'name', value: 'Novo nome', confirm: false } as never), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(unconfirmed.calls.some((call) => call.method === 'PATCH'), false);
});

test('V2 own-profile update sends one account inline field and verifies it independently', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).updateOwnProfile({ phone: '555-0100', confirm: true });
  assert.deepEqual(result, { updatedFields: ['phone'], verified: true });
  const patch = fixture.calls.find((call) => call.path === '/account/field' && call.method === 'PATCH');
  assert.ok(patch);
  assert.deepEqual(JSON.parse(patch.body ?? '{}'), { field: 'phone', value: '555-0100' });
});

test('V2 own-profile update rejects multiple fields before fetching profile or writing', async () => {
  const fixture = fixtureFetch();
  await assert.rejects(new CongresV2Client(fixture.fetcher, env).updateOwnProfile({ name: 'Nome novo', phone: '555-0100', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(fixture.calls.length, 0);
});

test('V2 user manager options read current module role and extra-field choices without returning user records', async () => {
  const fixture = userManagerOptionsFixture();
  const client = new CongresV2Client(fixture.fetcher, env);
  const all = await client.getUserManagerOptions();
  assert.deepEqual(all.modules.map(({ module }) => module), ['calendar', 'task', 'project', 'performance']);
  assert.deepEqual(all.modules.find(({ module }) => module === 'project')?.roleOptions, [
    { value: '1', label: 'Administrador' }, { value: '2', label: 'Gestor' },
    { value: '3', label: 'Editor' }, { value: '4', label: 'Visualizador' },
  ]);
  assert.deepEqual(all.modules.find(({ module }) => module === 'task')?.extraOptions.task_routine, [
    { value: '0', label: 'Sem acesso' }, { value: '1', label: 'Editor' },
  ]);
  assert.equal(JSON.stringify(all).includes('Usuário sigiloso'), false);
  assert.deepEqual(fixture.calls.filter(({ path, method }) => method === 'GET' && path.startsWith('/admin/users/module/')).map(({ path }) => path), [
    '/admin/users/module/calendar', '/admin/users/module/task', '/admin/users/module/project', '/admin/users/module/performance',
  ]);
  assert.equal(fixture.loginPosts, 1);

  const single = userManagerOptionsFixture();
  const selected = await new CongresV2Client(single.fetcher, env).getUserManagerOptions({ module: 'project' });
  assert.deepEqual(selected.modules.map(({ module }) => module), ['project']);
  assert.equal(single.calls.filter(({ path }) => path.startsWith('/admin/users/module/')).length, 1);
});

test('V2 user manager options fail closed when the observed module page contract changes', async () => {
  const fixture = userManagerOptionsFixture({ wrongComponent: true });
  await assert.rejects(new CongresV2Client(fixture.fetcher, env).getUserManagerOptions({ module: 'calendar' }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
});

test('V2 project dashboard scope preference is patched once and independently verified', async () => {
  const fixture = scopeFilterFixture();
  const result = await new CongresV2Client(fixture.fetcher, env).setScopeFilter({ page: 'project_dashboard', scope: 'Banco de Projetos', confirm: true });
  assert.deepEqual(result, { page: 'project_dashboard', scope: 'Banco de Projetos', changed: true, verified: true });
  const patch = fixture.calls.filter(({ path, method }) => path === '/account/field' && method === 'PATCH');
  assert.equal(patch.length, 1);
  assert.deepEqual(JSON.parse(patch[0]!.body ?? '{}'), { field: 'dashboard_project_scope_uuid', value: NEW_SCOPE_UUID });
  assert.equal(fixture.calls.filter(({ path, method }) => path === '/project/dashboard/scope' && method === 'GET').length, 2);
  assert.equal(fixture.selectedScope, NEW_SCOPE_UUID);
});

test('V2 project dashboard scope preference skips writes when already selected and rejects unknown scopes', async () => {
  const alreadySelected = scopeFilterFixture({ initialScope: NEW_SCOPE_UUID });
  const noChange = await new CongresV2Client(alreadySelected.fetcher, env).setScopeFilter({ page: 'project_dashboard', scope: NEW_SCOPE_UUID, confirm: true });
  assert.deepEqual(noChange, { page: 'project_dashboard', scope: 'Banco de Projetos', changed: false, verified: true });
  assert.equal(alreadySelected.calls.some(({ method }) => method === 'PATCH'), false);

  const unknown = scopeFilterFixture();
  await assert.rejects(new CongresV2Client(unknown.fetcher, env).setScopeFilter({ page: 'project_dashboard', scope: 'Setor inexistente', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(unknown.calls.some(({ method }) => method === 'PATCH'), false);
});

test('V2 project dashboard scope preference requires confirmation and fails when read-back differs', async () => {
  const unconfirmed = scopeFilterFixture();
  await assert.rejects(new CongresV2Client(unconfirmed.fetcher, env).setScopeFilter({ page: 'project_dashboard', scope: 'Banco de Projetos', confirm: false } as never), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(unconfirmed.calls.length, 0);

  const mismatchedReadback = scopeFilterFixture({ ignorePatch: true });
  await assert.rejects(new CongresV2Client(mismatchedReadback.fetcher, env).setScopeFilter({ page: 'project_dashboard', scope: 'Banco de Projetos', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(mismatchedReadback.calls.filter(({ path, method }) => path === '/account/field' && method === 'PATCH').length, 1);
});

test('V2 user creation resolves exact sector and role labels and verifies the created account', async () => {
  const fixture = fixtureFetch({ canViewCpf: true });
  const result = await new CongresV2Client(fixture.fetcher, env).createUser({
    name: 'Conta nova sintética', email: 'new-user@example.invalid', username: '11111111111',
    scope: 'Banco de Projetos', role: 'Cargo sintético', phone: '555-0100', confirm: true,
  });
  assert.equal(result.created, true);
  assert.equal(result.name, 'Conta nova sintética');
  assert.deepEqual(result.verifiedFields, ['name', 'email', 'username', 'scope', 'role', 'phone']);
  const post = fixture.calls.find((call) => call.path === '/admin/users' && call.method === 'POST');
  assert.ok(post);
  assert.deepEqual(JSON.parse(post.body ?? '{}'), {
    name: 'Conta nova sintética', username: '11111111111', email: 'new-user@example.invalid',
    scope_uuid: 'scope-2', role_uuid: 'role-1', phone: '555-0100',
  });
  assert.equal(JSON.stringify(result).includes('11111111111'), false);
});

test('V2 user creation refuses a duplicate email or missing administration permission before POST', async () => {
  const duplicate = fixtureFetch();
  await assert.rejects(new CongresV2Client(duplicate.fetcher, env).createUser({ name: 'Outro nome', email: 'synthetic@example.invalid', username: '11111111111', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(duplicate.calls.some((call) => call.path === '/admin/users' && call.method === 'POST'), false);
  const denied = fixtureFetch({ administersUsers: false });
  await assert.rejects(new CongresV2Client(denied.fetcher, env).createUser({ name: 'Conta nova', email: 'new@example.invalid', username: '22222222222', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(denied.calls.some((call) => call.path === '/admin/users' && call.method === 'POST'), false);
});

test('V2 scope and role directories preserve pagination and map only observed metadata', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const scopes = await client.listScopes({ page: 2, perPage: 5 });
  assert.equal(scopes.total, 25);
  assert.equal(scopes.page, 2);
  assert.deepEqual(scopes.items[0], {
    scopeId: SCOPE_UUID, name: 'GAB', parentName: 'Prefeitura', projectCount: 12,
    taskCount: 5, userCount: 3, canReceiveTasksFromAll: true,
  });
  const roles = await client.listPersonRoles({ page: 1, perPage: 10 });
  assert.equal(roles.total, 1);
  assert.deepEqual(roles.items[0], { roleId: ROLE_UUID, name: 'Gerente', active: true, userCount: 4 });
  const scopesCall = fixture.calls.find((call) => call.path === '/admin/scopes');
  assert.equal(new URLSearchParams(scopesCall?.search).get('per_page'), '5');
});

test('V2 reference catalogs and page structures use only accessible role, user, and calendar metadata', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  assert.deepEqual(await client.getReferenceCatalog({ catalog: 'person_roles' }), { catalog: 'person_roles', items: ['Gerente'] });
  const structure = await client.getPageStructure({ kind: 'user_directory' });
  assert.equal(structure.kind, 'user_directory');
  assert.equal(structure.tables[0]?.rowCount, 1);
  assert.equal(JSON.stringify(structure).includes('synthetic@example.invalid'), false);
  const calendars = await client.getPageStructure({ kind: 'calendars' });
  assert.equal(calendars.kind, 'calendars');
  assert.equal(calendars.tables[0]?.rowCount, 1);
  assert.deepEqual(calendars.tables[0]?.columns, ['uuid', 'name', 'parent_uuid', 'acting_as_uuid', 'can_receive_task_from_all']);
  const panels = await client.getPageStructure({ kind: 'panels' });
  assert.equal(panels.kind, 'panels');
  assert.equal(panels.tables[0]?.rowCount, 1);
  assert.deepEqual(panels.tables[0]?.columns, ['uuid', 'name', 'parent_uuid', 'acting_as_uuid', 'can_receive_task_from_all']);
  assert.equal(fixture.calls.some((call) => call.path === '/admin/panel-structure' && call.method === 'GET'), true);
  const noPanelPermission = fixtureFetch({ canViewPanelStructure: false });
  await assert.rejects(new CongresV2Client(noPanelPermission.fetcher, env).getPageStructure({ kind: 'panels' }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  await assert.rejects(client.getReferenceCatalog({ catalog: 'event_types' }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  for (const kind of ['user_calendar', 'user_performance', 'routine_view', 'model_performance']) {
    await assert.rejects(client.getPageStructure({ kind }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  }
});

test('V2 scope creation uses the observed payload and confirms the new sector through the directory', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  assert.deepEqual(await client.getScopeCreateFields(), { parentScopes: ['GAB'] });
  const result = await client.createScope({ scopeName: 'Setor sintético', parentScope: 'GAB', confirm: true });
  assert.deepEqual(result, { scopeName: 'Setor sintético', created: true, verified: true });
  const post = fixture.calls.find((call) => call.path === '/admin/scopes' && call.method === 'POST');
  assert.ok(post);
  assert.deepEqual(JSON.parse(post.body ?? '{}'), {
    name: 'Setor sintético', parent_uuid: SCOPE_UUID, acting_as_uuid: null, can_receive_task_from_all: false,
  });
});

test('V2 scope creation refuses an existing name and absent administration permission before POST', async () => {
  const duplicate = fixtureFetch();
  await assert.rejects(new CongresV2Client(duplicate.fetcher, env).createScope({ scopeName: 'GAB', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(duplicate.calls.some((call) => call.path === '/admin/scopes' && call.method === 'POST'), false);
  const denied = fixtureFetch({ administersUsers: false });
  await assert.rejects(new CongresV2Client(denied.fetcher, env).createScope({ scopeName: 'Setor novo', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(denied.calls.some((call) => call.path === '/admin/scopes' && call.method === 'POST'), false);
});

test('V2 scope update changes one permitted field and verifies it through the scope detail read-back', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const renamed = await client.updateScope({ scopeId: SCOPE_UUID, currentName: 'GAB', newName: 'GAB Atualizado', confirm: true });
  assert.deepEqual(renamed, { scopeId: SCOPE_UUID, scopeName: 'GAB Atualizado', updatedField: 'name', verified: true });
  const patch = fixture.calls.find((call) => call.path === `/admin/scopes/${SCOPE_UUID}/inline-update` && call.method === 'PATCH');
  assert.ok(patch);
  assert.deepEqual(JSON.parse(patch.body ?? '{}'), { name: 'GAB Atualizado' });
  assert.equal(fixture.calls.filter((call) => call.path === `/admin/scopes/${SCOPE_UUID}` && call.method === 'GET').length, 2);

  const flagFixture = fixtureFetch();
  const flagResult = await new CongresV2Client(flagFixture.fetcher, env).updateScope({
    scopeId: SCOPE_UUID, currentName: 'GAB', canReceiveTasksFromAll: false, confirm: true,
  });
  assert.deepEqual(flagResult, { scopeId: SCOPE_UUID, scopeName: 'GAB', updatedField: 'can_receive_task_from_all', verified: true });
  const flagPatch = flagFixture.calls.find((call) => call.path === `/admin/scopes/${SCOPE_UUID}/inline-update` && call.method === 'PATCH');
  assert.deepEqual(JSON.parse(flagPatch?.body ?? '{}'), { can_receive_task_from_all: false });
});

test('V2 scope update refuses missing permission, mismatched identity, multiple fields, or missing confirmation before PATCH', async () => {
  const denied = fixtureFetch({ scopeCanUpdate: false });
  await assert.rejects(new CongresV2Client(denied.fetcher, env).updateScope({ scopeId: SCOPE_UUID, currentName: 'GAB', newName: 'Novo nome', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(denied.calls.some((call) => call.method === 'PATCH'), false);

  const mismatch = fixtureFetch();
  await assert.rejects(new CongresV2Client(mismatch.fetcher, env).updateScope({ scopeId: SCOPE_UUID, currentName: 'Outro setor', newName: 'Novo nome', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(mismatch.calls.some((call) => call.method === 'PATCH'), false);

  const invalid = fixtureFetch();
  await assert.rejects(new CongresV2Client(invalid.fetcher, env).updateScope({
    scopeId: SCOPE_UUID, currentName: 'GAB', newName: 'Novo nome', canReceiveTasksFromAll: false, confirm: true,
  } as never), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(invalid.calls.length, 0);

  const unconfirmed = fixtureFetch();
  await assert.rejects(new CongresV2Client(unconfirmed.fetcher, env).updateScope({ scopeId: SCOPE_UUID, currentName: 'GAB', newName: 'Novo nome', confirm: false } as never), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(unconfirmed.calls.length, 0);
});

test('V2 calendar configuration fields use the agenda form and bounded city/owner lookups', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).getCalendarConfigurationFields({ cityQuery: 'Imb', personName: 'Titular sintético' });
  assert.deepEqual(result, {
    parentScopes: ['GAB'],
    levels: ['Nenhum', 'Nível 1', 'Nível 2', 'Nível 3', 'Nível 4'],
    cities: ['Imbituba'],
    personMatchCount: 1,
  });
  assert.deepEqual(fixture.calls.filter((call) => call.path.startsWith('/calendar/agendas') || call.path === '/cities/lookup').map(({ path, method }) => [path, method]), [
    ['/calendar/agendas/create', 'GET'],
    ['/cities/lookup', 'GET'],
    ['/calendar/agendas/owners', 'GET'],
  ]);
});

test('V2 calendar configuration uses the observed POST and confirms every saved field through agenda edit read-back', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const input = {
    scopeName: 'Agenda sintética', personName: 'Titular sintético', city: 'Imbituba', header: 'Cabeçalho',
    replyTo: 'agenda@example.invalid', level: 'Nível 1', seeInvites: false, showBlocks: false, seeSharedContacts: true, confirm: true as const,
  };
  const result = await client.createCalendarConfiguration(input);
  assert.deepEqual(result, {
    scopeName: 'Agenda sintética', created: true, verified: true,
    submittedFields: ['attachments_level', 'city_uuid', 'description_level', 'header', 'level', 'logo', 'name', 'parent_uuid', 'participants_level', 'person_uuid', 'reply_to', 'see_invites', 'see_shared_contacts', 'show_blocks', 'subject_level'],
  });
  const post = fixture.calls.find((call) => call.path === '/calendar/agendas' && call.method === 'POST');
  assert.ok(post);
  assert.deepEqual(JSON.parse(post.body ?? '{}'), {
    name: 'Agenda sintética', parent_uuid: SCOPE_UUID, person_uuid: CALENDAR_OWNER_UUID, logo: null,
    header: 'Cabeçalho', city_uuid: CALENDAR_CITY_UUID, reply_to: 'agenda@example.invalid',
    level: 1, subject_level: 0, participants_level: 0, description_level: 0, attachments_level: 0,
    see_invites: false, show_blocks: false, see_shared_contacts: true,
  });
  assert.equal(fixture.calls.some((call) => call.path === '/calendar/config/create-calendar'), false);
  assert.equal(fixture.calls.some((call) => call.path === `/calendar/agendas/${NEW_CALENDAR_UUID}/edit` && call.method === 'GET'), true);
});

test('V2 calendar owner is optional when the live creation rules do not require one', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).createCalendarConfiguration({
    scopeName: 'Agenda sem titular', city: 'Imbituba', confirm: true,
  });
  assert.equal(result.verified, true);
  assert.equal(fixture.calls.some((call) => call.path === '/calendar/agendas/owners'), false);
  const post = fixture.calls.find((call) => call.path === '/calendar/agendas' && call.method === 'POST');
  assert.equal(JSON.parse(post?.body ?? '{}').person_uuid, null);
});

test('V2 calendar configuration fails closed for missing permission, duplicate names, and unconfirmed calls', async () => {
  const denied = fixtureFetch({ canCreateCalendar: false });
  await assert.rejects(
    new CongresV2Client(denied.fetcher, env).createCalendarConfiguration({ scopeName: 'Agenda nova', personName: 'Titular sintético', city: 'Imbituba', confirm: true }),
    (error: unknown) => error instanceof CongresError && error.code === 'unavailable',
  );
  assert.equal(denied.calls.some((call) => call.path === '/calendar/agendas' && call.method === 'POST'), false);
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const input = { scopeName: 'Agenda sintética', personName: 'Titular sintético', city: 'Imbituba', confirm: true as const };
  await client.createCalendarConfiguration(input);
  await assert.rejects(client.createCalendarConfiguration(input), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(fixture.calls.filter((call) => call.path === '/calendar/agendas' && call.method === 'POST').length, 1);
  await assert.rejects(
    client.createCalendarConfiguration({ ...input, confirm: false } as never),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
});

test('V2 work queue returns counts and module flags without dashboard records or tokens', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).getWorkQueueSummary();
  assert.deepEqual(result, {
    recentProjects: 1, recentTasks: 2, favoriteTasks: 0, calendarEvents: 1,
    taskDeadlines: 2, hasMoreFavorites: false,
  });
  assert.equal(JSON.stringify(result).includes('Do not expose'), false);
  assert.equal(JSON.stringify(result).includes('must-not-escape'), false);
});

test('V2 work overview composes only confirmed project, task, and dashboard contracts', async () => {
  const fixture = fixtureFetch();
  const result = await new CongresV2Client(fixture.fetcher, env).getWorkOverview({
    sector: 'GAB', projectStatus: 'Não iniciado', taskStatus: 'Pendente', page: 2, perPage: 4,
  });

  assert.equal(result.projects.total, 17);
  assert.equal(result.projects.page, 2);
  assert.equal(result.projects.items[0]?.sector, 'GAB');
  assert.equal(result.tasks.total, 1);
  assert.equal(result.tasks.items[0]?.status, 'Pendente');
  assert.equal(result.queue.calendarEvents, 1);
  assert.equal(fixture.calls.some((call) => call.path !== '/login' && call.method !== 'GET'), false);

  const projectRequest = fixture.calls.find((call) => call.path === '/project/projects' && call.search.includes('filter%5Bscope_uuids%5D'));
  assert.ok(projectRequest);
  const projectUrl = new URL(`https://imbituba.congres.com.br${projectRequest.path}${projectRequest.search}`);
  assert.equal(projectUrl.searchParams.get('page'), '2');
  assert.equal(projectUrl.searchParams.get('per_page'), '4');
  assert.equal(projectUrl.searchParams.get('filter[scope_uuids][]'), 'scope-1');

  const taskRequest = fixture.calls.find((call) => call.path === '/task/tasks' && call.search.includes('filter%5Bstatus%5D'));
  assert.ok(taskRequest);
  const taskUrl = new URL(`https://imbituba.congres.com.br${taskRequest.path}${taskRequest.search}`);
  assert.equal(taskUrl.searchParams.get('page'), '2');
  assert.equal(taskUrl.searchParams.get('per_page'), '4');
  assert.equal(taskUrl.searchParams.get('filter[status][]'), 'task-status-1');
  assert.equal(fixture.calls.some((call) => call.path === '/dashboard' && call.method === 'GET'), true);
});

test('V2 client rejects detail data for a different UUID and returns sanitized 403 errors', async () => {
  const mismatch = fixtureFetch({ mismatchedProjectId: true });
  await assert.rejects(new CongresV2Client(mismatch.fetcher, env).getProjectDetails({ projectId: PROJECT_UUID }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  const denied = fixtureFetch({ denyPath: '/project/projects' });
  await assert.rejects(new CongresV2Client(denied.fetcher, env).searchProjects({ page: 1, perPage: 5 }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable' && !error.message.includes('denied'));
});

function projectMutationFixture(options: { canUpdate?: boolean; canDelete?: boolean } = {}) {
  const calls: Call[] = [];
  const project = {
    uuid: PROJECT_UUID, number: 148, name: 'Projeto sintético', body: '<p>Descrição inicial</p>',
    start: '2026-12-01', end_expected: null, end: null, progress: 0,
    indicator: null,
    scope: { uuid: 'scope-1', name: 'GAB' },
    manager: { uuid: 'manager-1', name: 'Hecson Rodovalho Faria' },
    status: 'draft-status', priority: 2, tags: [{ id: TAG_ONE_UUID, name: 'Pavimentação' }], is_favorite: false,
  };
  const projects = new Map<string, typeof project>([[PROJECT_UUID, project]]);
  const notes: Array<{ body: string }> = [];
  let shareLinks: Array<{ uuid: string }> = [];
  const tagGroups: Array<Record<string, unknown>> = [{ uuid: TAG_GROUP_UUID, name: 'Tipo', order: 1, required: false, min_role: 3, multiple: false, recursive: false,
    scope_name: 'GAB', active: true, untagged_count: 0,
    tags: [{ uuid: TAG_ONE_UUID, group_uuid: TAG_GROUP_UUID, name: 'Pavimentação', usage_count: 1 }, { uuid: TAG_TWO_UUID, group_uuid: TAG_GROUP_UUID, name: 'Edificação', usage_count: 0 }] }];
  const templates: Array<Record<string, unknown>> = [
    { uuid: TEMPLATE_ONE_UUID, name: 'Modelo sintético', scope_uuid: 'scope-1', fixed: true, can_clone: true },
    { uuid: TEMPLATE_TWO_UUID, name: 'Modelo alternativo', scope_uuid: 'scope-1', fixed: false, can_clone: true },
  ];
  const optionsData = {
    scopes: [{ id: 'scope-1', name: 'GAB' }, { id: 'scope-2', name: 'Banco de Projetos' }],
    managers: [{ id: 'manager-1', name: 'Hecson Rodovalho Faria' }],
    statuses: [{ id: 'draft-status', name: 'Em elaboração' }, { id: 'not-started', name: 'Não iniciado' }],
    priorities: [{ id: 2, name: 'Normal' }, { id: 3, name: 'Alta' }],
    tags: [{ id: TAG_ONE_UUID, name: 'Pavimentação' }], years: [], cities: [],
  };
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    const body = typeof init.body === 'string' ? init.body : undefined;
    calls.push({ path: url.pathname, method, search: url.search, headers, body });
    if (url.pathname === '/login' && method === 'GET') {
      const responseHeaders = new Headers({ 'content-type': 'text/html; charset=utf-8' });
      responseHeaders.append('set-cookie', 'XSRF-TOKEN=xsrf-fixture; Path=/; Secure');
      responseHeaders.append('set-cookie', 'congres-session=session-fixture; Path=/; Secure; HttpOnly');
      return new Response(`<meta name="csrf-token" content="csrf-fixture">${page('Auth/Login', {})}`, { status: 200, headers: responseHeaders });
    }
    if (url.pathname === '/login' && method === 'POST') return new Response('', { status: 302, headers: { location: '/dashboard', 'set-cookie': 'congres-session=authenticated-fixture; Path=/; Secure; HttpOnly' } });
    if (url.pathname === '/dashboard' && method === 'GET') return new Response(page('WorkQueue/Index', { queueSidebar: {} }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/project/projects/create' && method === 'GET') return json({
      adminScopeUuids: ['scope-1', 'scope-2'],
      managers: optionsData.managers,
      priorities: optionsData.priorities,
      indicators: [],
      validationRules: { name: [], body: [], start: [], manager_uuid: [], scope_uuid: [], priority: [], 'tag_uuids.*': [] },
    });
    if (url.pathname === '/project/projects' && method === 'GET') {
      const search = url.searchParams.get('search');
      const rows = [...projects.values()].filter((item) => !search || item.name.includes(search));
      return new Response(page('Project/Projects/Index', {
        can_create: true, options: optionsData,
        collection: { data: rows.map((item) => ({ ...item })), meta: { current_page: 1, last_page: 1, per_page: 100, total: rows.length } },
      }), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    const projectMatch = url.pathname.match(/^\/project\/projects\/([0-9a-f-]+)$/i);
    if (projectMatch && method === 'GET') {
      const target = projects.get(projectMatch[1]!);
      if (!target) return new Response('not found', { status: 404 });
      return new Response(page('Project/Projects/Show', { project: { uuid: target.uuid, name: target.name, is_favorite: target.is_favorite }, notes: notes.map((note) => ({ ...note })) }), { status: 200, headers: { 'content-type': 'text/html' } });
    }
    if (url.pathname === `/project/projects/${PROJECT_UUID}/clone-options` && method === 'GET') return json({
      defaults: { name: 'Projeto de teste', scope_uuid: 'scope-1', start: '2026-12-01', with_attachments: true, with_task_attachments: true, with_task_weight: true, with_task_destination: true },
      scopes: [{ uuid: 'scope-1', name: 'GAB' }, { uuid: 'scope-2', name: 'Banco de Projetos' }],
      validationRules: { name: [], scope_uuid: [], start: [] },
    });
    if (url.pathname === `/project/projects/${PROJECT_UUID}/clone` && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      const source = projects.get(PROJECT_UUID)!;
      const scope = optionsData.scopes.find((item) => item.id === payload.scope_uuid);
      projects.set(NEW_PROJECT_UUID, { ...source, uuid: NEW_PROJECT_UUID, number: 149, name: String(payload.name), start: String(payload.start), scope: { uuid: String(payload.scope_uuid), name: scope?.name ?? 'GAB' } });
      return json({ uuid: NEW_PROJECT_UUID }, 201);
    }
    if (url.pathname === `/project/projects/${PROJECT_UUID}/notes` && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      notes.push({ body: String(payload.body ?? '') });
      return json({ ok: true }, 201);
    }
    if (url.pathname === `/project/projects/${PROJECT_UUID}/share` && method === 'GET') return json({ links: shareLinks.map((link) => ({ ...link })), is_manager: true });
    if (url.pathname === `/project/projects/${PROJECT_UUID}/share` && method === 'POST') {
      shareLinks.push({ uuid: SHARE_LINK_UUID });
      return json({ ok: true }, 201);
    }
    if (url.pathname === `/project/projects/${PROJECT_UUID}/share/${SHARE_LINK_UUID}/revoke` && method === 'POST') {
      shareLinks = shareLinks.filter((link) => link.uuid !== SHARE_LINK_UUID);
      return json({ ok: true });
    }
    if (url.pathname === `/project/projects/${PROJECT_UUID}/materialize` && method === 'GET') return json({
      defaults: { start: '2026-12-01', end: '2027-01-01', with_logo: true, with_notes: true, with_manager: true, with_index: false, with_financial_info: false, with_attachments: false, with_task_attachments: false, task_attributes: ['name', 'status'] },
      validationRules: { start: [], end: [] },
    });
    if (url.pathname === `/project/projects/${PROJECT_UUID}/materialize` && method === 'POST') return json({ ok: true }, 201);
    if (url.pathname === `/favorites/project/${PROJECT_UUID}` && ['PUT', 'DELETE'].includes(method)) {
      project.is_favorite = method === 'PUT';
      return json({ ok: true });
    }
    if (url.pathname === '/admin/tags/project' && method === 'GET') return new Response(page('Admin/Tags/Index', {
      target: 'project', variant: 'project', scopeSelected: 'scope-1', canSelectGlobal: true, scopes: [{ uuid: 'scope-1', name: 'GAB' }],
      groups: tagGroups.map((group) => ({ ...group })),
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/admin/tags/project/groups' && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      tagGroups.push({ uuid: NEW_TAG_GROUP_UUID, name: String(payload.name), order: tagGroups.length + 1, required: false, min_role: 3, multiple: false, recursive: false, scope_name: 'GAB', active: true, untagged_count: 0, tags: [] });
      return json({ uuid: NEW_TAG_GROUP_UUID }, 201);
    }
    if (url.pathname === '/admin/tags/project/groups/reorder' && method === 'PATCH') {
      const ids = ((JSON.parse(body ?? '{}') as { order?: unknown[] }).order ?? []).map(String);
      tagGroups.sort((left, right) => ids.indexOf(String(left.uuid)) - ids.indexOf(String(right.uuid)));
      tagGroups.forEach((group, index) => { group.order = index + 1; });
      return json({ ok: true });
    }
    const tagGroupPath = url.pathname.match(/^\/admin\/tags\/groups\/([0-9a-f-]+)$/i);
    if (tagGroupPath && method === 'PUT') {
      const group = tagGroups.find((value) => value.uuid === tagGroupPath[1]);
      if (group) Object.assign(group, JSON.parse(body ?? '{}'));
      return json({ ok: true });
    }
    if (tagGroupPath && method === 'DELETE') {
      const index = tagGroups.findIndex((value) => value.uuid === tagGroupPath[1]);
      if (index >= 0) tagGroups.splice(index, 1);
      return json({ ok: true });
    }
    const groupTagPath = url.pathname.match(/^\/admin\/tags\/groups\/([0-9a-f-]+)\/tags$/i);
    if (groupTagPath && method === 'POST') {
      const group = tagGroups.find((value) => value.uuid === groupTagPath[1]);
      if (group) (group.tags as Record<string, unknown>[]).push({ uuid: NEW_TAG_UUID, group_uuid: groupTagPath[1], name: String((JSON.parse(body ?? '{}') as Record<string, unknown>).name), usage_count: 0 });
      return json({ uuid: NEW_TAG_UUID }, 201);
    }
    const tagPath = url.pathname.match(/^\/admin\/tags\/tags\/([0-9a-f-]+)$/i);
    if (tagPath && (method === 'PUT' || method === 'DELETE')) {
      for (const group of tagGroups) {
        const tags = group.tags as Record<string, unknown>[];
        const index = tags.findIndex((tag) => tag.uuid === tagPath[1]);
        if (index < 0) continue;
        if (method === 'PUT') Object.assign(tags[index]!, JSON.parse(body ?? '{}'));
        else tags.splice(index, 1);
      }
      return json({ ok: true });
    }
    if (url.pathname === '/admin/mail-templates/task' && method === 'GET') return new Response(page('Admin/MailTemplates/Index', {
      target: 'task', scopes: optionsData.scopes, types: { email: 'Email' }, clips: [{ uuid: 'clip-1', name: 'Identificação' }], canSelectGlobal: true,
      validationRules: { store: { body: [], name: [], recursive: [], reply_to: [], scope_uuid: [], subject: [], type: [] } },
      templates: { data: templates.map((template) => ({ ...template })), meta: { current_page: 1, last_page: 1, per_page: 100, total: templates.length } },
    }), { status: 200, headers: { 'content-type': 'text/html' } });
    const templateClonePath = url.pathname.match(/^\/admin\/mail-templates\/([0-9a-f-]+)\/clone$/i);
    if (templateClonePath && method === 'POST') {
      const source = templates.find((template) => template.uuid === templateClonePath[1]);
      if (source) templates.push({ ...source, uuid: NEW_TEMPLATE_UUID, name: `${String(source.name)} (cópia)`, fixed: false });
      return json({ uuid: NEW_TEMPLATE_UUID }, 201);
    }
    const templatePath = url.pathname.match(/^\/admin\/mail-templates\/([0-9a-f-]+)$/i);
    if (templatePath && method === 'GET') {
      const source = templates.find((template) => template.uuid === templatePath[1]);
      if (!source) return new Response('not found', { status: 404 });
      return json({
        template: {
          uuid: source.uuid, name: source.name, target: 'task', subject: 'Assunto sintético', body: '<p>Conteúdo sintético</p>',
          reply_to: null, type: 'email', recursive: false, scope_name: 'GAB', fixed: source.fixed,
        },
        abilities: { can_update: true, can_delete: !source.fixed, can_clone: true },
      });
    }
    if (templatePath && method === 'DELETE') {
      const index = templates.findIndex((template) => template.uuid === templatePath[1]);
      if (index >= 0) templates.splice(index, 1);
      return json({ ok: true });
    }
    const projectDataPath = url.pathname.match(/^\/project\/projects\/([0-9a-f-]+)\/data$/i);
    if (projectDataPath && method === 'GET') {
      const target = projects.get(projectDataPath[1]!);
      if (!target) return new Response('not found', { status: 404 });
      const targetOptions = { ...optionsData, statuses: optionsData.statuses };
      return json({
      project: { ...target },
      form: {
        project: {
          name: target.name, body: target.body, start: target.start, scope_uuid: target.scope.uuid,
          manager_uuid: target.manager.uuid, status: target.status, priority: target.priority,
        },
        options: targetOptions,
        validationRules: { name: [], body: [], start: [], manager_uuid: [], scope_uuid: [], priority: [], tag_uuids: [], 'tag_uuids.*': [] },
      },
      permissions: { update: options.canUpdate ?? true, delete: options.canDelete ?? false },
      });
    }
    if (url.pathname === `/project/projects/${PROJECT_UUID}` && method === 'PUT') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      if (typeof payload.name === 'string') project.name = payload.name;
      if (typeof payload.body === 'string') project.body = payload.body;
      if (payload.scope_uuid === 'scope-2') project.scope = { uuid: 'scope-2', name: 'Banco de Projetos' };
      if (payload.manager_uuid === 'manager-1') project.manager = { uuid: 'manager-1', name: 'Hecson Rodovalho Faria' };
      if (typeof payload.status === 'string') project.status = payload.status;
      if (Array.isArray(payload.tag_uuids)) project.tags = payload.tag_uuids.flatMap((id) => {
        const tag = [{ id: TAG_ONE_UUID, name: 'Pavimentação' }, { id: TAG_TWO_UUID, name: 'Edificação' }].find((entry) => entry.id === id);
        return tag ? [tag] : [];
      });
      return json({ ok: true });
    }
    if (url.pathname === '/project/projects' && method === 'POST') {
      const payload = JSON.parse(body ?? '{}') as Record<string, unknown>;
      project.name = String(payload.name);
      project.body = String(payload.body);
      project.start = String(payload.start);
      project.status = 'draft-status';
      project.priority = typeof payload.priority === 'number' ? payload.priority : 2;
      project.scope = { uuid: String(payload.scope_uuid), name: 'GAB' };
      project.manager = { uuid: String(payload.manager_uuid), name: 'Hecson Rodovalho Faria' };
      project.tags = Array.isArray(payload.tag_uuids) && payload.tag_uuids.includes(TAG_ONE_UUID) ? [{ id: TAG_ONE_UUID, name: 'Pavimentação' }] : [];
      return json({ uuid: PROJECT_UUID });
    }
    throw new Error(`Unexpected project mutation fixture request: ${method} ${url.pathname}`);
  };
  return { fetcher, calls, project };
}

test('V2 project creation uses validated options, sends UUID fields once, and verifies the created record', async () => {
  const fixture = projectMutationFixture();
  fixture.project.name = 'Projeto original';
  const result = await new CongresV2Client(fixture.fetcher, env).createProject({
    projectName: 'Projeto sintético', description: '<p>Descrição inicial</p>', startDate: '2026-12-01',
    manager: 'Hecson Rodovalho Faria', scope: 'GAB', status: 'draft', priority: 'normal',
    tags: ['Pavimentação'], confirm: true,
  });
  assert.equal(result.projectName, 'Projeto sintético');
  assert.equal(result.status, 'draft');
  assert.deepEqual(result.verifiedFields, ['title', 'description', 'startDate', 'manager', 'sector', 'status', 'priority', 'tags']);
  const post = fixture.calls.find((call) => call.path === '/project/projects' && call.method === 'POST');
  assert.ok(post);
  const payload = JSON.parse(post.body ?? '{}') as Record<string, unknown>;
  assert.deepEqual(payload.tag_uuids, [TAG_ONE_UUID]);
  assert.equal(payload.manager_uuid, 'manager-1');
  assert.equal(payload.scope_uuid, 'scope-1');
});

test('V2 project clone uses live options, disables file/task copying, and verifies both records', async () => {
  const fixture = projectMutationFixture();
  const result = await new CongresV2Client(fixture.fetcher, env).cloneProject({
    projectId: PROJECT_UUID, projectName: 'Projeto sintético', copyName: 'Projeto clonado',
    startDate: '2026-12-02', scope: 'Banco de Projetos', confirm: true,
  });
  assert.deepEqual(result, { sourceProjectName: 'Projeto sintético', projectName: 'Projeto clonado', status: 'draft', verified: true });
  const post = fixture.calls.find((call) => call.path === `/project/projects/${PROJECT_UUID}/clone` && call.method === 'POST');
  assert.ok(post);
  assert.deepEqual(JSON.parse(post.body ?? '{}'), {
    name: 'Projeto clonado', start: '2026-12-02', scope_uuid: 'scope-2',
    with_attachments: false, with_task_attachments: false, with_task_weight: false, with_task_destination: false,
  });
  assert.equal(fixture.project.name, 'Projeto sintético', 'the source remains unchanged');
});

test('V2 project occurrence writes a note once and confirms it by an independent detail read', async () => {
  const fixture = projectMutationFixture();
  const result = await new CongresV2Client(fixture.fetcher, env).addProjectOccurrence({ projectId: PROJECT_UUID, body: 'Registro sintético de validação', confirm: true });
  assert.deepEqual(result, { projectId: PROJECT_UUID, projectName: 'Projeto sintético', sent: true, verified: true });
  const post = fixture.calls.find((call) => call.path === `/project/projects/${PROJECT_UUID}/notes` && call.method === 'POST');
  assert.ok(post);
  assert.deepEqual(JSON.parse(post.body ?? '{}'), { body: 'Registro sintético de validação' });
  assert.equal(fixture.calls.filter((call) => call.path.endsWith('/notes') && call.method === 'POST').length, 1);
});

test('V2 project auxiliary actions support favorite, share, revoke and materialize contracts', async () => {
  const fixture = projectMutationFixture();
  const client = new CongresV2Client(fixture.fetcher, env);
  const favorite = await client.manageProjectAuxiliaryAction({ action: 'toggle_favorite', projectId: PROJECT_UUID, confirm: true });
  assert.equal(favorite.verified, true);
  assert.equal(fixture.calls.filter((call) => call.path === `/favorites/project/${PROJECT_UUID}` && call.method === 'PUT').length, 1);

  const share = await client.manageProjectAuxiliaryAction({ action: 'share', projectId: PROJECT_UUID, canSeeTaskInfo: true, canInteractTask: false, confirm: true });
  assert.equal(share.verified, true);
  assert.equal(share.shareLinkId, SHARE_LINK_UUID);
  const sharePost = fixture.calls.find((call) => call.path === `/project/projects/${PROJECT_UUID}/share` && call.method === 'POST');
  assert.ok(sharePost);
  assert.deepEqual(JSON.parse(sharePost.body ?? '{}'), {
    with_logo: true, with_notes: true, with_financial_info: false, with_manager: true,
    with_manager_contact: false, with_attachments: false, can_see_task_info: true, can_interact_task: false,
  });

  const revoked = await client.manageProjectAuxiliaryAction({ action: 'revoke_share', projectId: PROJECT_UUID, shareLinkId: SHARE_LINK_UUID, confirm: true });
  assert.equal(revoked.verified, true);
  assert.equal(fixture.calls.filter((call) => call.path.endsWith(`/share/${SHARE_LINK_UUID}/revoke`) && call.method === 'POST').length, 1);

  const materialized = await client.manageProjectAuxiliaryAction({ action: 'materialize', projectId: PROJECT_UUID, taskAttributes: ['name'], confirm: true });
  assert.equal(materialized.verified, false, 'task generation is submitted but has no independent read-back contract');
  const materializePost = fixture.calls.find((call) => call.path === `/project/projects/${PROJECT_UUID}/materialize` && call.method === 'POST');
  assert.ok(materializePost);
  assert.deepEqual(JSON.parse(materializePost.body ?? '{}').task_attributes, ['name']);
});

test('V2 project update preserves omitted fields and verifies requested fields by UUID read-back', async () => {
  const fixture = projectMutationFixture();
  const result = await new CongresV2Client(fixture.fetcher, env).updateProject({
    projectId: PROJECT_UUID, projectName: 'Projeto sintético', newName: 'Projeto V2 atualizado',
    descriptionHtml: '<p><strong>Descrição formatada</strong></p>', confirm: true,
  });
  assert.equal(result.projectName, 'Projeto V2 atualizado');
  assert.deepEqual(result.verifiedFields, ['newName', 'descriptionHtml']);
  assert.equal(fixture.project.start, '2026-12-01');
  assert.equal(fixture.project.manager.name, 'Hecson Rodovalho Faria');
  assert.ok(fixture.calls.some((call) => call.path === `/project/projects/${PROJECT_UUID}` && call.method === 'PUT'));
});

test('V2 refuses project update or deletion when the detail permissions deny the action', async () => {
  const fixture = projectMutationFixture({ canUpdate: false, canDelete: false });
  const client = new CongresV2Client(fixture.fetcher, env);
  await assert.rejects(client.updateProject({ projectId: PROJECT_UUID, newName: 'Should not write', confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  await assert.rejects(client.deleteProject({ projectId: PROJECT_UUID, confirm: true }), (error: unknown) => error instanceof CongresError && error.code === 'unavailable');
  assert.equal(fixture.calls.some((call) => ['PUT', 'DELETE'].includes(call.method)), false);
});

test('V2 project tag catalog writes exact groups and tags, then verifies all changes', async () => {
  const fixture = projectMutationFixture();
  const client = new CongresV2Client(fixture.fetcher, env);
  await assert.rejects(
    client.manageProjectTagCatalog({ action: 'delete_group', groupName: 'Tipo', confirm: true }),
    (error: unknown) => error instanceof CongresError && error.code === 'unavailable',
  );
  assert.equal(fixture.calls.some((call) => call.method === 'DELETE' && call.path.startsWith('/admin/tags/')), false, 'groups in use cannot be removed');

  const created = await client.manageProjectTagCatalog({ action: 'create_group', groupName: 'MCP Teste', required: true, multiple: false, minRole: 'manager', recursive: false, confirm: true });
  assert.equal(created.verified, true);
  const updatedGroup = await client.manageProjectTagCatalog({ action: 'update_group', groupName: 'MCP Teste', newName: 'MCP Teste Atualizado', required: true, minRole: 'manager', confirm: true });
  assert.equal(updatedGroup.groupName, 'MCP Teste Atualizado');
  await client.manageProjectTagCatalog({ action: 'create_tag', groupName: 'MCP Teste Atualizado', tagName: 'Novo rótulo', confirm: true });
  await client.manageProjectTagCatalog({ action: 'update_tag', groupName: 'MCP Teste Atualizado', tagName: 'Novo rótulo', newName: 'Rótulo revisado', confirm: true });
  await client.manageProjectTagCatalog({ action: 'delete_tag', groupName: 'MCP Teste Atualizado', tagName: 'Rótulo revisado', confirm: true });
  await client.manageProjectTagCatalog({ action: 'delete_group', groupName: 'MCP Teste Atualizado', confirm: true });
  await client.manageProjectTagCatalog({ action: 'reorder_group', groupName: 'Tipo', orderedGroupNames: ['Tipo'], confirm: true });

  assert.equal(fixture.calls.some((call) => call.path === '/admin/tags/project/groups' && call.method === 'POST'), true);
  assert.equal(fixture.calls.some((call) => call.path === '/admin/tags/project/groups/reorder' && call.method === 'PATCH'), true);
  assert.equal(fixture.calls.filter((call) => call.path.startsWith('/admin/tags/') && ['POST', 'PUT', 'DELETE'].includes(call.method)).length, 7);
});

test('V2 mail template clone and delete use exact UUIDs and independent list verification', async () => {
  const fixture = projectMutationFixture();
  const client = new CongresV2Client(fixture.fetcher, env);
  const cloned = await client.manageMailTemplates({ action: 'clone', templateName: 'Modelo sintético', confirm: true });
  assert.deepEqual(cloned, { action: 'clone', templateName: 'Modelo sintético (cópia)', verified: true });
  await assert.rejects(
    client.manageMailTemplates({ action: 'delete', templateName: 'Modelo sintético', confirm: true }),
    (error: unknown) => error instanceof CongresError && error.code === 'unavailable',
  );
  const deleted = await client.manageMailTemplates({ action: 'delete', templateName: 'Modelo alternativo', confirm: true });
  assert.deepEqual(deleted, { action: 'delete', templateName: 'Modelo alternativo', verified: true });
  assert.equal(fixture.calls.some((call) => call.path === `/admin/mail-templates/${TEMPLATE_ONE_UUID}` && call.method === 'DELETE'), false);
  assert.equal(fixture.calls.some((call) => call.path === `/admin/mail-templates/${TEMPLATE_TWO_UUID}` && call.method === 'DELETE'), true);
});

test('V2 reference catalog manages only confirmed person roles and checks use before deletion', async () => {
  const fixture = fixtureFetch();
  const client = new CongresV2Client(fixture.fetcher, env);
  const created = await client.manageReferenceCatalog({ action: 'create', catalog: 'person_roles', name: 'MCP Role Test', confirm: true });
  assert.deepEqual(created, { action: 'create', catalog: 'person_roles', name: 'MCP Role Test', verified: true });
  const renamed = await client.manageReferenceCatalog({ action: 'rename', catalog: 'person_roles', name: 'MCP Role Test', newName: 'MCP Role Renamed', confirm: true });
  assert.equal(renamed.name, 'MCP Role Renamed');
  const deleted = await client.manageReferenceCatalog({ action: 'delete', catalog: 'person_roles', name: 'MCP Role Renamed', confirm: true });
  assert.equal(deleted.verified, true);
  await assert.rejects(
    client.manageReferenceCatalog({ action: 'delete', catalog: 'person_roles', name: 'Gerente', confirm: true }),
    (error: unknown) => error instanceof CongresError && error.code === 'unavailable',
  );
  const mutations = fixture.calls.filter((call) => call.path.startsWith('/admin/person-roles') && call.method !== 'GET');
  assert.deepEqual(mutations.map((call) => call.method), ['POST', 'PUT', 'DELETE']);
});
