import test from 'node:test';
import assert from 'node:assert/strict';
import { CongresClient, CongresError, getObservedOperations, getVisibleMenuRoutes, OBSERVED_OPERATIONS } from '../src/congres.ts';

const env = { USUARIO_CONGRES: '111.111.111-11', PASSWORD_CONGRES: 'dummy-password-for-tests' };
const loginPage = '<form><input name="_csrf" value="csrf-fixture"><input name="LoginForm[username]"><input name="LoginForm[password]"></form>';
const authenticatedPage = '<main><a href="/auth/logout">Sair</a></main>';
const taskHtml = '<table><tr><td><a data-url="/task/task/view?id=42">Synthetic task</a></td><td>Project</td><td>Em andamento</td><td><a href="/project/project/view?id=7">Project</a></td></tr></table><a href="/task/task/index?page=2&amp;per-page=1">2</a>';
const projectHtml = '<table><tr><td><a href="/project/project/view?id=7">Synthetic project | #7 | 01/01/2025 - 31/12/2025</a></td><td>2025</td><td>Em andamento</td><td>Alta</td></tr></table><a href="/project/project/index?page=2">2</a>';
const projectDetailHtml = '<div class="main-content"><div class="card-header"><div class="row"><div class="col-12 col-md"><h2 class="mb-0 text-justify">Synthetic project (#7)</h2></div></div></div><div class="card-body"><div class="col-12 mb-3 text-justify"><p>Safe synthetic description</p><ol><li>First step</li></ol></div></div><section><h2 class="mb-0">Gantt - Linha do tempo</h2></section></div>';
const updateProjectName = 'Synthetic project - TESTE';
const originalProjectBody = '<p><strong>RUA JOÃO MATTA DE SOUZA, Paes Leme, Imbituba/SC</strong></p><ol><li>Extensão: 180m</li><li>Pista:</li><li>Calçada:</li></ol><p>Status: EM ELABORAÇÃO - Prazo de entrega: Aguardando</p>';
const projectTagGroups = [
  { id: '5', name: 'Área', multiple: false, options: [['104', 'Educação'], ['89', 'Infraestrutura'], ['95', 'Saúde']] },
  { id: '4', name: 'Tipo', multiple: false, options: [['290', 'Edificação'], ['291', 'Pavimentação']] },
  { id: '16', name: 'Bairro', multiple: true, options: [['312', 'Centro'], ['313', 'Paes Leme'], ['339', 'Village']] },
  { id: '9', name: 'Vereador', multiple: false, options: [['304', 'Teko (MDB)'], ['320', 'Não Adotado']] },
  { id: '7', name: 'Programa', multiple: true, options: [['91', 'Plano 100 km']] },
  { id: '14', name: 'Projetista', multiple: false, options: [['305', 'Amurel'], ['306', 'Ferrari'], ['284', 'Geomapa']] },
] as const;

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

function projectUpdateFetch(options: { duplicate?: boolean; missingProject?: boolean; wrongFormTitle?: boolean; originalBody?: string; hideStatusFromList?: boolean } = {}) {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  let currentBody = options.originalBody ?? originalProjectBody;
  let currentStatus = 'draft';
  let postedFields: URLSearchParams | undefined;
  const currentTags = new Map<string, string[]>([['5', ['89']], ['4', ['291']], ['9', ['304']], ['7', ['91']]]);
  const listing = (status: string) => `<table><tr><td><a href="/project/project/view?id=7">${updateProjectName} | #7 | 01/01/2025 - 31/12/2025</a></td><td>2025</td><td>${options.hideStatusFromList ? 'Sem status' : status}</td><td>Normal</td></tr></table>`;
  const formPage = () => {
    const statusOptions = [
      ['draft', '0', 'Em elaboração'], ['not_started', '1', 'Não iniciado'], ['in_progress', '2', 'Em andamento'],
      ['interrupted', '3', 'Interrompido'], ['finished', '4', 'Finalizado'], ['archived', '5', 'Arquivado'],
    ];
    const tags = projectTagGroups.map((group) => {
      const selected = currentTags.get(group.id) ?? [];
      const baseName = `TagGroup[${group.id}][inputTags]`;
      const options = group.options.map(([id, label]) => `<option value="${id}"${selected.includes(id) ? ' selected' : ''}>${label}</option>`).join('');
      if (group.multiple) {
        return `<div class="field-taggroup-${group.id}-inputtags"><label>${group.name}</label><input type="hidden" name="${baseName}" value=""><select multiple name="${baseName}[]">${options}</select></div>`;
      }
      const placeholder = selected.length ? '' : '<option value="" selected>Selecione as tags</option>';
      return `<div class="field-taggroup-${group.id}-inputtags"><label>${group.name}</label><select name="${baseName}">${placeholder}${options}</select></div>`;
    }).join('');
    const tagLoaderData = `{ content: ${JSON.stringify(tags)} }`
      .replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
    return `<form method="post" action="/project/project/update?id=7">
      <input type="hidden" name="_csrf" value="form-csrf">
      <input name="Project[name]" value="${options.wrongFormTitle ? 'Another project' : updateProjectName}">
      <select name="Project[status]">${statusOptions.map(([key, value, label]) => `<option value="${value}"${key === currentStatus ? ' selected' : ''}>${label}</option>`).join('')}</select>
      <input name="Project[priority]" value="1"><input name="Project[start]" value="2025-01-01"><input name="Project[value]" value="100">
      <select name="Project[user_id]"><option value="19" selected>Project manager</option></select>
      <select name="Project[scope_id]"><option value="2" selected>GAB</option></select>
      <input name="Project[address]" value="Rua João Matta de Souza"><input name="Project[x]" value="0"><input name="Project[y]" value="0">
      <select name="Project[city_id]"><option value="1" selected>Imbituba</option></select>
      <select name="Project[indicator_id]"><option value="0" selected>Sem indicador</option></select>
      <textarea name="Project[interruptedReason]"></textarea><textarea name="Project[body]">${currentBody}</textarea>
      <div id="tagLoader_project-form" x-data="${tagLoaderData}"></div>
      <input type="file" name="Attachment[files][]">
    </form>`;
  };
  const detail = () => `<div class="main-content"><div class="card-header"><div class="row"><div class="col-12 col-md"><h2 class="mb-0 text-justify">${updateProjectName} (#7)</h2></div></div></div><div class="card-body"><div class="col-12 mb-3 text-justify">${currentBody}</div></div></div>`;
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/project/project/index') {
      if (options.missingProject) return reply('<table></table>');
      const title = options.duplicate
        ? `<table>${listing('Em elaboração').replace('<table>', '').replace('</table>', '')}${listing('Em elaboração').replace('<table>', '').replace('</table>', '').replaceAll('id=7', 'id=8').replaceAll('#7', '#8')}</table>`
        : listing(currentStatus === 'draft' ? 'Em elaboração' : 'Não iniciado');
      return reply(title);
    }
    if (url.pathname === '/project/project/update' && init.method !== 'POST') return reply(formPage());
    if (url.pathname === '/project/project/update' && init.method === 'POST') {
      postedFields = new URLSearchParams(String(init.body));
      currentBody = postedFields.get('Project[body]') ?? currentBody;
      currentStatus = postedFields.get('Project[status]') === '1' ? 'not_started' : currentStatus;
      for (const group of projectTagGroups) {
        const baseName = `TagGroup[${group.id}][inputTags]`;
        const selected = group.multiple ? postedFields.getAll(baseName + '[]').filter(Boolean) : postedFields.getAll(baseName).filter(Boolean);
        currentTags.set(group.id, selected);
      }
      return reply('', 302, { location: '/project/project/view?id=7' });
    }
    if (url.pathname === '/project/project/view') return reply(detail());
    throw new Error('Unexpected test URL: ' + url.pathname);
  };
  return { fetcher, calls, get postedFields() { return postedFields; } };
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

test('updates one exact project title, preserves the form, and verifies its details and status', async () => {
  const mock = projectUpdateFetch();
  const client = new CongresClient(mock.fetcher, env);
  const changes = {
    projectName: updateProjectName,
    status: 'not_started',
    extensionMeters: 280,
    pistaMeters: 5,
    sidewalkMeters: 5,
    pavingType: 'Edificação',
    neighborhood: 'Village',
    designer: 'amurel',
  } as const;
  const result = await client.updateProject(changes);
  const repeated = await client.updateProject(changes);

  assert.deepEqual(result, {
    projectName: updateProjectName,
    status: 'not_started',
    verified: true,
    updatedFields: ['status', 'description.status', 'description.extension', 'description.pista', 'description.sidewalk', 'description.pavingType', 'description.neighborhood', 'description.designer'],
  });
  assert.deepEqual(repeated, result);
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST').length, 1);
  const post = mock.calls.find(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST')!;
  const postHeaders = new Headers(post.init.headers);
  assert.equal(post.url.origin, 'https://imbituba.congres.com.br');
  assert.equal(post.url.searchParams.get('id'), '7');
  assert.equal(postHeaders.get('origin'), 'https://imbituba.congres.com.br');
  assert.equal(postHeaders.get('referer'), 'https://imbituba.congres.com.br/project/project/update?id=7');
  assert.equal(postHeaders.get('content-type'), 'application/x-www-form-urlencoded');
  const fields = mock.postedFields!;
  assert.equal(fields.get('_csrf'), 'form-csrf');
  assert.equal(fields.get('Project[status]'), '1');
  assert.equal(fields.get('Project[user_id]'), '19');
  assert.equal(fields.get('Project[scope_id]'), '2');
  assert.equal(fields.get('Project[city_id]'), '1');
  assert.equal(fields.get('Project[value]'), '100');
  assert.equal(fields.has('Attachment[files][]'), false);
  assert.match(fields.get('Project[body]')!, /Extensão: 280 Metros/);
  assert.match(fields.get('Project[body]')!, /Pista: 5m/);
  assert.match(fields.get('Project[body]')!, /Calçada: 5m/);
  assert.match(fields.get('Project[body]')!, /Tipo de pavimentação: Edificação/);
  assert.match(fields.get('Project[body]')!, /Village, Imbituba\/SC/);
  assert.match(fields.get('Project[body]')!, /Projetista: amurel/);
  assert.match(fields.get('Project[body]')!, /Status: NÃO INICIADO/);
  assert.doesNotMatch(fields.get('Project[body]')!, /180m|Paes Leme|EM ELABORAÇÃO/);
  assert(mock.calls.some(({ url, init }) => url.pathname === '/project/project/view' && (init.method ?? 'GET') === 'GET'));
  assert(mock.calls.some(({ url }) => url.pathname === '/project/project/index'));
});

test('updates the neighborhood in the observed edit-form address order with city first', async () => {
  const formBody = '<p><strong><strong>Imbituba/SC</strong>, </strong><strong>RUA JOÃO MATTA DE SOUZA , Paes Leme</strong></p><ol><li>Extensão: 180m</li><li>Pista:</li><li>Calçada:</li></ol><p>Status: EM ELABORAÇÃO - Prazo de entrega: Aguardando</p>';
  const mock = projectUpdateFetch({ originalBody: formBody });
  const result = await new CongresClient(mock.fetcher, env).updateProject({
    projectName: updateProjectName,
    neighborhood: 'Village',
  });
  assert.equal(result.verified, true);
  assert.match(mock.postedFields!.get('Project[body]')!, /Imbituba\/SC, RUA JOÃO MATTA DE SOUZA, Village/);
  assert.doesNotMatch(mock.postedFields!.get('Project[body]')!, /Paes Leme/);
});

test('reads dynamic tag group options and current selections from the exact project form', async () => {
  const mock = projectUpdateFetch();
  const result = await new CongresClient(mock.fetcher, env).getProjectTagFields({ projectName: updateProjectName });
  assert.deepEqual(result.groups.map(({ name, multiple, selected }) => ({ name, multiple, selected })), [
    { name: 'Área', multiple: false, selected: ['Infraestrutura'] },
    { name: 'Tipo', multiple: false, selected: ['Pavimentação'] },
    { name: 'Bairro', multiple: true, selected: [] },
    { name: 'Vereador', multiple: false, selected: ['Teko (MDB)'] },
    { name: 'Programa', multiple: true, selected: ['Plano 100 km'] },
    { name: 'Projetista', multiple: false, selected: [] },
  ]);
  assert.deepEqual(result.groups.find(({ name }) => name === 'Bairro')?.options, ['Centro', 'Paes Leme', 'Village']);
  assert.equal(mock.calls.filter(({ url }) => url.pathname === '/project/project/update').length, 1);
  const request = mock.calls.at(-1)!;
  assert.equal(request.init.method ?? 'GET', 'GET');
  assert.equal(request.init.body, undefined);
});

test('updates only requested dynamic tags and verifies the project form read-back', async () => {
  const mock = projectUpdateFetch();
  const client = new CongresClient(mock.fetcher, env);
  const result = await client.updateProjectTags({
    projectName: updateProjectName,
    groups: [
      { group: 'Tipo', tags: ['Edificação'] },
      { group: 'Bairro', tags: ['Village'] },
      { group: 'Projetista', tags: ['Amurel'] },
    ],
  });

  assert.deepEqual(result, {
    projectName: updateProjectName,
    verified: true,
    updatedGroups: [
      { group: 'Tipo', tags: ['Edificação'] },
      { group: 'Bairro', tags: ['Village'] },
      { group: 'Projetista', tags: ['Amurel'] },
    ],
  });
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST').length, 1);
  const fields = mock.postedFields!;
  assert.deepEqual(fields.getAll('TagGroup[4][inputTags]'), ['290']);
  assert.deepEqual(fields.getAll('TagGroup[16][inputTags]'), ['']);
  assert.deepEqual(fields.getAll('TagGroup[16][inputTags][]'), ['339']);
  assert.deepEqual(fields.getAll('TagGroup[14][inputTags]'), ['305']);
  assert.deepEqual(fields.getAll('TagGroup[5][inputTags]'), ['89']);
  assert.deepEqual(fields.getAll('TagGroup[9][inputTags]'), ['304']);
  assert.deepEqual(fields.getAll('TagGroup[7][inputTags]'), ['']);
  assert.deepEqual(fields.getAll('TagGroup[7][inputTags][]'), ['91']);
  assert.equal(fields.get('Project[name]'), updateProjectName);
  assert.equal(fields.has('Attachment[files][]'), false);
  assert(mock.calls.some(({ url, init }) => url.pathname === '/project/project/update' && (init.method ?? 'GET') === 'GET'));
  assert(mock.calls.some(({ url }) => url.pathname === '/project/project/index'));
});

test('rejects unavailable or invalid dynamic tags before sending the project update POST', async () => {
  for (const groups of [
    [{ group: 'Unknown', tags: ['Missing'] }],
    [{ group: 'Tipo', tags: ['Missing'] }],
    [{ group: 'Tipo', tags: ['Edificação', 'Pavimentação'] }],
  ]) {
    const mock = projectUpdateFetch();
    await assert.rejects(
      new CongresClient(mock.fetcher, env).updateProjectTags({ projectName: updateProjectName, groups }),
      (error: unknown) => error instanceof CongresError && error.code === 'contract',
    );
    assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST').length, 0);
  }
});

test('verifies the project status from a fresh edit form when the list has no status badge', async () => {
  const mock = projectUpdateFetch({ hideStatusFromList: true });
  const result = await new CongresClient(mock.fetcher, env).updateProject({
    projectName: updateProjectName,
    status: 'not_started',
  });
  assert.equal(result.status, 'not_started');
  assert.equal(result.verified, true);
  assert(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/update' && (init.method ?? 'GET') === 'GET').length >= 2);
});

test('refuses missing, duplicate, or mismatched project titles before submitting', async () => {
  for (const options of [{ missingProject: true }, { duplicate: true }, { wrongFormTitle: true }]) {
    const mock = projectUpdateFetch(options);
    await assert.rejects(
      new CongresClient(mock.fetcher, env).updateProject({ projectName: updateProjectName, status: 'not_started' }),
      (error: unknown) => error instanceof CongresError && error.code === 'contract',
    );
    assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST').length, 0);
  }
});

test('rejects markup in project description values before authenticating', async () => {
  let calls = 0;
  await assert.rejects(
    new CongresClient(async () => { calls++; return reply(); }, env).updateProject({ projectName: updateProjectName, designer: '<script>unsafe</script>' }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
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
    { group: 'work_management', modules: ['projects', 'tasks'], operationCount: 36, executableOperations: 5 },
  ]);
  assert.deepEqual(mock.calls.map(({ url, init }) => [url.pathname, init.method ?? 'GET']), [
    ['/auth/login', 'GET'], ['/auth/login', 'POST'], ['/auth/router', 'GET'], ['/task/task/mine', 'GET'], ['/task/task/mine', 'GET'],
  ]);
  assert.equal(OBSERVED_OPERATIONS.filter((operation) => operation.mcpEnabled).length, 6);
  assert(OBSERVED_OPERATIONS.filter((operation) => (operation.method === 'POST' || operation.method === 'unknown') && operation.path !== '/project/project/update').every((operation) => !operation.mcpEnabled));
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
  assert.equal(operations.filter((operation) => operation.mcpEnabled).length, 6);
  assert(operations.every((operation) => ['mcp_output_contract_validated', 'http_200_schema_unknown', 'json_empty_shape_only', 'not_observed'].includes(operation.responseEvidence)));
  assert.equal(operations.filter((operation) => operation.responseEvidence === 'mcp_output_contract_validated').length, 6);
  assert.equal(operations.filter((operation) => operation.responseEvidence === 'http_200_schema_unknown').length, 22);
  assert.equal(operations.filter((operation) => operation.responseEvidence === 'not_observed').length, 70);
  assert.equal(operations.find((operation) => operation.path === '/project/project/view')?.responseEvidence, 'mcp_output_contract_validated');
  assert.equal(operations.find((operation) => operation.path === '/site/search')?.responseEvidence, 'mcp_output_contract_validated');
  assert.equal(operations.find((operation) => operation.module === 'projects' && operation.operation === 'update')?.accessEvidence, 'write_readback_verified');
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
