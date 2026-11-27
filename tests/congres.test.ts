import test from 'node:test';
import assert from 'node:assert/strict';
import { CongresClient, CongresError, getObservedOperations, getVisibleMenuRoutes, OBSERVED_OPERATIONS } from '../src/congres.ts';

const env = { USUARIO_CONGRES: '111.111.111-11', PASSWORD_CONGRES: 'dummy-password-for-tests' };
const loginPage = '<form><input name="_csrf" value="csrf-fixture"><input name="LoginForm[username]"><input name="LoginForm[password]"></form>';
const authenticatedPage = '<main><a href="/auth/logout">Sair</a></main>';
const taskHtml = '<table><tr><td><a data-url="/task/task/view?id=42">Synthetic task</a></td><td>Project</td><td>Em andamento</td><td><a href="/project/project/view?id=7">Project</a></td></tr></table><a href="/task/task/index?page=2&amp;per-page=1">2</a>';
const projectHtml = '<table><tr><td><a href="/project/project/view?id=7">Synthetic project | #7 | 01/01/2025 - 31/12/2025</a></td><td>2025</td><td>Em andamento</td><td>Alta</td></tr></table><a href="/project/project/index?page=2">2</a>';
const projectDetailHtml = '<div class="main-content"><div class="card-header"><div class="row"><div class="col-12 col-md"><h2 class="mb-0 text-justify">Synthetic project (#7)</h2></div></div></div><div class="card-body"><div class="col-12 mb-3 text-justify"><p>Safe synthetic description</p><ol><li>First step</li></ol></div></div><section><h2 class="mb-0">Gantt - Linha do tempo</h2></section></div>';

function reply(body = '', status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { ...(status === 200 ? { 'content-type': 'text/html; charset=utf-8' } : {}), ...headers } });
}

function authenticatedFetch(listHtml: string, listPath: string, options: { redirectList?: string; loginFailure?: boolean; homePage?: string; listContentType?: string } = {}) {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') {
      const form = new URLSearchParams(String(init.body));
      assert.equal(form.get('_csrf'), 'csrf-fixture');
      assert.equal(form.get('LoginForm[username]'), '11111111111');
      assert.equal(form.get('LoginForm[password]'), env.PASSWORD_CONGRES);
      assert.equal(form.get('LoginForm[rememberMe]'), '0');
      assert.match(new Headers(init.headers).get('cookie') ?? '', /_csrf=csrf-fixture/);
      return options.loginFailure ? reply(loginPage) : reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    }
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(options.homePage ?? authenticatedPage);
    if (url.pathname === listPath) {
      if (options.redirectList) return reply('', 302, { location: options.redirectList });
      return reply(listHtml, 200, options.listContentType ? { 'content-type': options.listContentType } : {});
    }
    throw new Error('Unexpected test URL: ' + url.pathname);
  };
  return { fetcher, calls };
}

test('searches observed task list with CSRF login, status filter and bounded output', async () => {
  const mock = authenticatedFetch(taskHtml, '/task/task/index');
  const result = await new CongresClient(mock.fetcher, env).searchTasks({ status: 'in_progress', page: 1, limit: 1 });
  assert.deepEqual(result, {
    page: 1,
    count: 1,
    hasMore: true,
    items: [{ id: '42', title: 'Synthetic task', status: 'in_progress', projectId: '7' }],
  });
  const url = mock.calls.at(-1)!.url;
  assert.equal(url.origin, 'https://imbituba.congres.com.br');
  assert.equal(url.searchParams.get('Task[status][]'), '1');
  assert.equal(url.searchParams.get('per-page'), '1');
  assert.equal(mock.calls.length, 5);
});

test('searches observed project list and maps verified status and priority labels', async () => {
  const mock = authenticatedFetch(projectHtml, '/project/project/index');
  const result = await new CongresClient(mock.fetcher, env).searchProjects({ query: 'Synthetic', status: 'in_progress', tagId: '123', page: 1 });
  assert.deepEqual(result, {
    page: 1,
    count: 1,
    hasMore: true,
    items: [{ id: '7', name: 'Synthetic project', year: 2025, status: 'in_progress', priority: 'high' }],
  });
  const url = mock.calls.at(-1)!.url;
  assert.equal(url.searchParams.get('ProjectSearch[search]'), 'Synthetic');
  assert.equal(url.searchParams.get('ProjectSearch[status][]'), '2');
  assert.equal(url.searchParams.get('ProjectSearch[searchTags][]'), '123');
  assert.equal(url.searchParams.get('per-page'), '10');
});

test('strips the observed project id and date suffix from the displayed title', async () => {
  const html = '<table><tr><td><a href="/project/project/view?id=53">Synthetic Project - TESTE | #53 | 01/01/2025 - 31/12/2025</a></td><td>2025</td><td>Em andamento</td><td>Alta</td></tr></table>';
  const mock = authenticatedFetch(html, '/project/project/index');
  const result = await new CongresClient(mock.fetcher, env).searchProjects({ query: 'Synthetic Project - TESTE', page: 1 });
  assert.equal(result.items[0].id, '53');
  assert.equal(result.items[0].name, 'Synthetic Project - TESTE');
});

test('reads only the title and description from an observed project detail GET', async () => {
  const mock = authenticatedFetch(projectDetailHtml, '/project/project/view');
  const result = await new CongresClient(mock.fetcher, env).getProjectDetails({ id: '7' });
  assert.deepEqual(result, { id: '7', name: 'Synthetic project', description: 'Safe synthetic description First step' });
  const request = mock.calls.at(-1)!;
  assert.equal(request.url.pathname, '/project/project/view');
  assert.equal(request.url.searchParams.get('id'), '7');
  assert.equal(request.init.method ?? 'GET', 'GET');
  assert.equal(request.init.body, undefined);
});

test('rejects project IDs that could become a route or enumeration payload', async () => {
  let calls = 0;
  const client = new CongresClient(async () => { calls++; return reply(); }, env);
  await assert.rejects(client.getProjectDetails({ id: '../7' }), (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(calls, 0);
});

test('maps global search project and task links to minimized results', async () => {
  const json = JSON.stringify({
    events: [],
    projects: [{ label: '<a href="/project/project/view?id=7">Synthetic project - (0%)</a>' }],
    tasks: [{ label: '<a data-url="/task/task/view?id=42">Synthetic task</a>' }],
    minutes: [],
  });
  const mock = authenticatedFetch(json, '/site/search', { listContentType: 'application/json' });
  const result = await new CongresClient(mock.fetcher, env).searchGlobal('Synthetic');
  assert.deepEqual(result, {
    query: 'Synthetic',
    projects: [{ id: '7', name: 'Synthetic project' }],
    tasks: [{ id: '42', title: 'Synthetic task' }],
    truncated: { projects: false, tasks: false },
    otherResultCounts: { events: 0, minutes: 0 },
  });
  const request = mock.calls.at(-1)!;
  assert.equal(request.url.pathname, '/site/search');
  assert.equal(request.url.searchParams.get('search'), 'Synthetic');
  assert.equal(new Headers(request.init.headers).get('accept'), 'application/json');
  assert.equal(request.init.method ?? 'GET', 'GET');
  assert.equal(request.init.body, undefined);
});

test('does not issue upstream requests when credentials are absent', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return reply(); };
  await assert.rejects(
    new CongresClient(fetcher, {}).searchTasks({ query: 'synthetic', page: 1, limit: 10 }),
    (error: unknown) => error instanceof CongresError && error.code === 'configuration',
  );
  assert.equal(calls, 0);
});

test('rejects a username that does not match the observed CPF login form', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return reply(); };
  await assert.rejects(
    new CongresClient(fetcher, { USUARIO_CONGRES: 'wrong-shape', PASSWORD_CONGRES: env.PASSWORD_CONGRES }).searchTasks({ query: 'synthetic', page: 1, limit: 10 }),
    (error: unknown) => error instanceof CongresError && error.code === 'configuration',
  );
  assert.equal(calls, 0);
});

test('classifies a rejected login without exposing upstream page content', async () => {
  const mock = authenticatedFetch(taskHtml, '/task/task/index', { loginFailure: true });
  await assert.rejects(
    new CongresClient(mock.fetcher, env).searchTasks({ query: 'synthetic', page: 1, limit: 10 }),
    (error: unknown) => error instanceof CongresError && error.code === 'authentication' && !error.message.includes('csrf-fixture'),
  );
});

test('uses a verified task status filter when the page shows only a status badge', async () => {
  const badgeOnly = '<div class="row border-bottom"><h4><a href="#" data-url="/task/task/view?id=42">Synthetic task</a></h4><span class="badge badge-danger"></span></div>';
  const mock = authenticatedFetch(badgeOnly, '/task/task/index');
  const result = await new CongresClient(mock.fetcher, env).searchTasks({ status: 'pending', page: 1, limit: 1 });
  assert.equal(result.items[0].status, 'pending');
});

test('classifies a redirected list request as an expired authenticated session', async () => {
  const mock = authenticatedFetch(taskHtml, '/task/task/index', { redirectList: '/auth/login' });
  await assert.rejects(
    new CongresClient(mock.fetcher, env).searchTasks({ query: 'synthetic', page: 1, limit: 10 }),
    (error: unknown) => error instanceof CongresError && error.code === 'authentication' && !error.message.includes('LoginForm'),
  );
});

test('rejects redirects outside the fixed upstream origin', async () => {
  const mock = authenticatedFetch(taskHtml, '/task/task/index', { redirectList: 'https://example.invalid/' });
  await assert.rejects(
    new CongresClient(mock.fetcher, env).searchTasks({ query: 'synthetic', page: 1, limit: 10 }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
});

test('rejects an upstream HTML response larger than the safety limit', async () => {
  const mock = authenticatedFetch('x'.repeat(1_500_001), '/task/task/index');
  await assert.rejects(
    new CongresClient(mock.fetcher, env).searchTasks({ query: 'synthetic', page: 1, limit: 10 }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
});

test('lists only same-origin visible menu paths and redacts path IDs', () => {
  const html = '<nav><a href="/task/task/index?scope_id=99">Tasks</a><a href="/project/project/view/123">Project</a><a href="/">Home</a><a href="/auth/logout">Logout</a><a href="/site/manual">Manual</a><a href="https://example.invalid/private">External</a></nav><div class="sidebar"><a data-url="/user/me?token=secret">Profile</a></div><main><a href="/not-in-menu">Not a menu item</a></main>';
  assert.deepEqual(getVisibleMenuRoutes(html), [
    '/project/project/view/:id',
    '/task/task/index',
    '/user/me',
  ]);
});

test('discovers the authenticated visible menu without calling any observed action', async () => {
  const home = '<nav><a href="/task/task/index?scope_id=99">Tasks</a><a href="/project/project/index">Projects</a></nav>';
  const mock = authenticatedFetch(home, '/task/task/mine', { homePage: home });
  const result = await new CongresClient(mock.fetcher, env).accessibleCapabilities();
  assert.deepEqual(result.visibleRoutes, ['/project/project/index', '/task/task/index']);
  assert.deepEqual(result.capabilityGroups, [
    { group: 'analytics', modules: ['performance'], operationCount: 2, executableOperations: 0 },
    { group: 'communications', modules: ['mail_templates', 'notifications'], operationCount: 7, executableOperations: 0 },
    { group: 'identity_access', modules: ['profile', 'scopes', 'session', 'users'], operationCount: 22, executableOperations: 0 },
    { group: 'planning_reference', modules: ['calendar', 'references', 'routines', 'tags'], operationCount: 30, executableOperations: 0 },
    { group: 'search', modules: ['search'], operationCount: 1, executableOperations: 1 },
    { group: 'work_management', modules: ['projects', 'tasks'], operationCount: 36, executableOperations: 3 },
  ]);
  assert.deepEqual(mock.calls.map(({ url, init }) => [url.pathname, init.method ?? 'GET']), [
    ['/auth/login', 'GET'], ['/auth/login', 'POST'], ['/auth/router', 'GET'], ['/task/task/mine', 'GET'], ['/task/task/mine', 'GET'],
  ]);
  assert.equal(OBSERVED_OPERATIONS.filter((operation) => operation.mcpEnabled).length, 4);
  assert(OBSERVED_OPERATIONS.filter((operation) => operation.method === 'POST' || operation.method === 'unknown').every((operation) => !operation.mcpEnabled));
  assert(OBSERVED_OPERATIONS.some((operation) => operation.path === '/tag/delete' && operation.method === 'POST' && operation.evidence === 'script' && !operation.mcpEnabled));
  assert(OBSERVED_OPERATIONS.some((operation) => operation.path === '/task/routine/clone' && operation.method === 'GET' && !operation.mcpEnabled));
  const operations = getObservedOperations();
  assert.equal(operations.length, 98);
  assert.equal(new Set(operations.map((operation) => `${operation.module}.${operation.operation}|${operation.method}|${operation.path}`)).size, operations.length);
  const groupCounts = operations.reduce<Record<string, number>>((counts, operation) => {
    counts[operation.capabilityGroup] = (counts[operation.capabilityGroup] ?? 0) + 1;
    return counts;
  }, {});
  assert.deepEqual(Object.fromEntries(Object.entries(groupCounts).sort()), {
    analytics: 2,
    communications: 7,
    identity_access: 22,
    planning_reference: 30,
    search: 1,
    work_management: 36,
  });
  assert.equal(operations.filter((operation) => operation.mcpEnabled).length, 4);
  assert(operations.every((operation) => ['mcp_output_contract_validated', 'http_200_schema_unknown', 'json_empty_shape_only', 'not_observed'].includes(operation.responseEvidence)));
  assert.equal(operations.filter((operation) => operation.responseEvidence === 'mcp_output_contract_validated').length, 4);
  assert.equal(operations.filter((operation) => operation.responseEvidence === 'http_200_schema_unknown').length, 23);
  assert.equal(operations.filter((operation) => operation.responseEvidence === 'not_observed').length, 71);
  assert.equal(operations.find((operation) => operation.path === '/project/project/view')?.responseEvidence, 'mcp_output_contract_validated');
  assert.equal(operations.find((operation) => operation.path === '/site/search')?.responseEvidence, 'mcp_output_contract_validated');
  assert.equal(operations.find((operation) => operation.path === '/project/project/create')?.responseEvidence, 'not_observed');
  const planning = await new CongresClient(mock.fetcher, env).accessibleCapabilities(undefined, 'planning_reference');
  assert.equal(planning.observedOperations.length, 30);
  assert(planning.observedOperations.every((operation) => operation.capabilityGroup === 'planning_reference'));
  assert.equal(planning.capabilityGroups.length, 6);
  assert(operations.every((operation) => operation.mcpEnabled || operation.accessEvidence !== 'read_http_200' || ['/task/task/view', '/project/project/view'].includes(operation.path)));
  assert.deepEqual(operations.find((operation) => operation.path === '/site/search')?.queryParameters, ['search']);
  assert.deepEqual(operations.find((operation) => operation.module === 'tags' && operation.operation === 'update_group')?.bodyFields, ['name', 'multiple', 'required', 'min_role', 'recursive']);
  assert.deepEqual(operations.find((operation) => operation.module === 'tasks' && operation.operation === 'update')?.bodyFields, ['_csrf', 'Task[name]', 'Task[description]', 'Task[deadline]', 'Task[priority]', 'Task[status]', 'Task[value]', 'Task[dependent_id]', 'Attachment[files][]', 'tmpId']);
  assert.deepEqual(operations.find((operation) => operation.module === 'projects' && operation.operation === 'update')?.queryParameters, ['id']);
  assert.equal(operations.find((operation) => operation.module === 'projects' && operation.operation === 'open_detail')?.accessEvidence, 'read_http_200');
  assert.equal(operations.find((operation) => operation.module === 'tasks' && operation.operation === 'open_detail')?.accessEvidence, 'read_http_200');
  assert.equal(operations.find((operation) => operation.module === 'tasks' && operation.operation === 'pick')?.method, 'unknown');
  assert.equal(operations.find((operation) => operation.path === '/performance/model/dashboard')?.accessEvidence, 'route_visible_uninspected');
  assert.equal(operations.filter((operation) => operation.module === 'session' && operation.operation === 'select_scope_filter').length, 7);
});
