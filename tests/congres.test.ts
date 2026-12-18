import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import { CongresClient, CongresError, credentialsConfigured, getObservedOperations, getVisibleMenuRoutes, isPublicIpv4Address, OBSERVED_OPERATIONS, type ProjectTagCatalogMutationInput } from '../src/congres.ts';
import { getOperationToolAssociation } from '../src/operation-tools.ts';

const env = { USUARIO_CONGRES: '111.111.111-11', PASSWORD_CONGRES: 'dummy-password-for-tests' };
const loginPage = '<form><input name="_csrf" value="csrf-fixture"><input name="LoginForm[username]"><input name="LoginForm[password]"></form>';
const authenticatedPage = '<main><a href="/auth/logout">Sair</a></main>';
const tagRoleOptions = [
  'Módulo de Projetos - 3 - Editor',
  'Módulo de Projetos - 2 - Gestor',
  'Módulo de Projetos - 1 - Administrador',
];
function tagCatalogFixture(groups: Array<Record<string, unknown>>): string {
  const roleButtons = tagRoleOptions.map((role) => `<button data-title="Nível mínimo de preenchimento" @click="group.min_role = &quot;${role}&quot;"></button>`).join('');
  return `<meta name="csrf-token" content="csrf-fixture-123"><div x-data="tags"></div><template>${roleButtons}</template><script>Alpine.data("tags", () => ({ groups: ${JSON.stringify(groups)}, async createTag(){ await postData("/tag/create?group_id=", {}); } }));</script>`;
}
function tagGroupFixture(id: string, name: string, tags: Array<{ id: string; name: string; tag_group_id: number }> = [], order = 0) {
  return { id, module: 'project', scope_id: null, name, order, required: 0, min_role: tagRoleOptions[0], multiple: 0, recursive: 0, tags };
}
function tagCatalogFetch() {
  const groups: Array<Record<string, unknown>> = [tagGroupFixture('5', 'Área', [{ id: '41', name: 'Infraestrutura', tag_group_id: 5 }])];
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  let nextGroup = 16;
  let nextTag = 42;
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/tag/project-index' && (init.method ?? 'GET') === 'GET') return reply(tagCatalogFixture(groups));
    if (url.pathname === '/tag/project-task-index' && (init.method ?? 'GET') === 'GET') return reply(tagCatalogFixture([]));
    if ((init.method ?? 'GET') === 'POST') {
      const headers = new Headers(init.headers);
      assert.equal(headers.get('x-csrf-token'), 'csrf-fixture-123');
      assert.equal(headers.get('content-type'), 'application/json');
      const body = init.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      const id = url.searchParams.get('id');
      const groupId = url.searchParams.get('group_id');
      let data: Record<string, unknown> = { status: 200 };
      if (url.pathname === '/tag/create-group') {
        const group = tagGroupFixture(String(nextGroup++), '', [], groups.length);
        groups.push(group);
        data = { status: 200, group };
      } else if (url.pathname === '/tag/create') {
        const group = groups.find((entry) => String(entry.id) === groupId)!;
        const tags = group.tags as Array<Record<string, unknown>>;
        const tag = { id: String(nextTag++), name: body.name, tag_group_id: Number(groupId) };
        tags.push(tag);
        data = { status: 200, tag };
      } else if (url.pathname === '/tag/update') {
        for (const group of groups) for (const tag of group.tags as Array<Record<string, unknown>>) if (String(tag.id) === id) tag.name = body.name;
      } else if (url.pathname === '/tag/delete') {
        for (const group of groups) group.tags = (group.tags as Array<Record<string, unknown>>).filter((tag) => String(tag.id) !== id);
      } else if (url.pathname === '/tag/update-group') {
        const group = groups.find((entry) => String(entry.id) === id)!;
        group.name = body.name;
        group.multiple = body.multiple;
        group.required = body.required;
        group.min_role = body.min_role;
        group.recursive = body.recursive;
      } else if (url.pathname === '/tag/delete-group') {
        const index = groups.findIndex((entry) => String(entry.id) === id);
        groups.splice(index, 1);
      } else if (url.pathname === '/tag/re-order') {
        const order = body.order as string[];
        order.forEach((groupId, index) => { const group = groups.find((entry) => String(entry.id) === groupId); if (group) group.order = index; });
      } else throw new Error('Unexpected mock tag endpoint: ' + url.pathname);
      return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
    }
    throw new Error('Unexpected test URL: ' + url.pathname);
  };
  return { fetcher, calls, groups };
}
function referenceCatalogFetch(catalog: 'event_types' | 'person_roles') {
  const endpoint = catalog === 'event_types' ? 'event-type' : 'person-role';
  const path = catalog === 'event_types' ? '/client/list-event-types' : '/client/list-person-roles';
  const items: Array<{ id: number; name: string; count: number; tag?: null }> = [
    { id: 3, name: 'Reunião sintética', count: 0 },
    { id: 4, name: 'Evento em uso', count: 1 },
  ];
  const originalItems = structuredClone(items);
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  let nextId = 5;
  const home = '<meta name="csrf-token" content="csrf-fixture-123"><main><a href="/task/task/mine">Home</a></main>';
  const page = () => `<script>Alpine.data('list', () => ({ items: ${JSON.stringify(items)}, update(item) { postData("/client/update-${endpoint}?id=" + item.id, { name: item.name }); } }));</script>`;
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(home);
    if (url.pathname === path && (init.method ?? 'GET') === 'GET') return reply(page());
    if (url.pathname === `/client/create-${endpoint}` && init.method === 'POST') {
      assert.equal(new Headers(init.headers).get('x-csrf-token'), 'csrf-fixture-123');
      const body = JSON.parse(String(init.body)) as { name: string };
      const item = { id: nextId++, name: body.name, count: 0 };
      items.push(item);
      return new Response(JSON.stringify({ model: item }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.pathname === `/client/update-${endpoint}` && init.method === 'POST') {
      assert.equal(new Headers(init.headers).get('x-csrf-token'), 'csrf-fixture-123');
      const item = items.find((entry) => entry.id === Number(url.searchParams.get('id')))!;
      item.name = (JSON.parse(String(init.body)) as { name: string }).name;
      return new Response(JSON.stringify({ model: item }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.pathname === `/client/delete-${endpoint}` && init.method === 'POST') {
      assert.equal(new Headers(init.headers).get('x-csrf-token'), 'csrf-fixture-123');
      const index = items.findIndex((entry) => entry.id === Number(url.searchParams.get('id')));
      items.splice(index, 1);
      return new Response(JSON.stringify({ status: 'ok' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('Unexpected synthetic reference request: ' + url.pathname);
  };
  const restore = () => { items.splice(0, items.length, ...structuredClone(originalItems)); };
  return { fetcher, calls, items, restore };
}
const taskHtml = '<table><tr><td><a data-url="/task/task/view?id=42">Synthetic task</a></td><td>Project</td><td>Em andamento</td><td><a href="/project/project/view?id=7">Project</a></td></tr></table><a href="/task/task/index?page=2&amp;per-page=1">2</a>';
const taskDetailsListHtml = taskHtml.replace(/<a href="\/task\/task\/index\?page=2&amp;per-page=1">2<\/a>/, '');
const projectHtml = '<table><tr><td><a href="/project/project/view?id=7">Synthetic project | #7 | 01/01/2025 - 31/12/2025</a></td><td><a href="/project/project/index?ProjectSearch[scope_id]=132">GAB</a></td><td>2025</td><td>Em andamento</td><td>Alta</td></tr></table><a href="/project/project/index?page=2">2</a>';
const projectDetailHtml = '<div class="main-content"><ul class="breadcrumb"><li><a href="/project/project/index?ProjectSearch%5Bscope_id%5D=132">GAB</a></li><li><h2 class="mb-0 text-justify">Synthetic project (#7)</h2></li></ul><div class="card-body"><div class="col-12 mb-3 text-justify"><p>Safe synthetic description</p><ol><li>First step</li></ol></div></div><section><h2 class="mb-0">Gantt - Linha do tempo</h2></section></div>';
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

function authenticatedFetch(listHtml: string, listPath: string, options: { redirectList?: string; loginFailure?: boolean; homePage?: string; listContentType?: string; extraPages?: Record<string, string>; username?: string } = {}) {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') {
      const form = new URLSearchParams(String(init.body));
      assert.equal(form.get('_csrf'), 'csrf-fixture');
      assert.equal(form.get('LoginForm[username]'), options.username ?? '11111111111');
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
    if (options.extraPages?.[url.pathname]) return reply(options.extraPages[url.pathname]);
    throw new Error('Unexpected test URL: ' + url.pathname);
  };
  return { fetcher, calls };
}

function userCreateFetch() {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  let createdFields: Record<string, string> | undefined;
  const profileForm = (path: '/user/create' | '/user/update', fields: Record<string, string> = {}) => {
    const create = path === '/user/create';
    const select = (name: string, options: Array<[string, string]>, value: string) => `<select name="${name}">${options.map(([id, label]) => `<option value="${id}"${id === value ? ' selected' : ''}>${label}</option>`).join('')}</select>`;
    return `<form action="${path}${create ? '' : '?id=401'}" method="post" enctype="multipart/form-data">
      <input name="_csrf" value="csrf-fixture-user-create">
      <input name="User[name]" value="${fields['User[name]'] ?? ''}"><input name="User[email]" value="${fields['User[email]'] ?? ''}"><input name="User[username]" value="${fields['User[username]'] ?? ''}">
      ${select('User[scope_id]', create ? [['', 'Selecione'], ['8', 'Escopo Sintético']] : [['8', 'Escopo Sintético']], fields['User[scope_id]'] ?? '')}
      <input name="Person[phone]" value="${fields['Person[phone]'] ?? ''}"><input name="Person[cellphone]" value="${fields['Person[cellphone]'] ?? ''}">
      ${select('Person[role_id]', create ? [['', 'Selecione'], ['4', 'Cargo Sintético']] : [['4', 'Cargo Sintético']], fields['Person[role_id]'] ?? '')}
      <input name="Person[role_extra]" value="${fields['Person[role_extra]'] ?? ''}">
      ${select('Person[city_id]', create ? [['', 'Selecione']] : [['77', 'Cidade Sintética']], fields['Person[city_id]'] ?? '')}
      <input name="Person[birthday]" value="${fields['Person[birthday]'] ?? ''}"><input name="Person[advisor_name]" value="${fields['Person[advisor_name]'] ?? ''}">
      <input name="Person[advisor_email]" value="${fields['Person[advisor_email]'] ?? ''}"><input name="Person[advisor_cellphone]" value="${fields['Person[advisor_cellphone]'] ?? ''}">
      <textarea name="Person[obs]">${fields['Person[obs]'] ?? ''}</textarea>
    </form>`;
  };
  const directory = () => createdFields ? `<div class="row border-bottom">
    <div>masked</div><div>${createdFields['User[name]']}</div><div>${createdFields['User[email]']}</div><div>Escopo Sintético</div>
    <div>Ativo<br><small class="text-muted">Nunca acessou</small></div><div><a data-url="/user/view?id=401">Ver</a></div></div>` : '<table><tbody></tbody></table>';
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/user/index') return reply(directory());
    if (url.pathname === '/user/create' && (init.method ?? 'GET') === 'GET') return reply(profileForm('/user/create'));
    if (url.pathname === '/city/find' && (init.method ?? 'GET') === 'GET') {
      assert.equal(url.searchParams.get('q'), 'Cidade Sintética');
      return new Response(JSON.stringify({ results: [{ id: 77, text: 'Cidade Sintética' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.pathname === '/user/create' && init.method === 'POST') {
      assert.ok(init.body instanceof FormData);
      createdFields = {};
      init.body.forEach((value, key) => { if (typeof value === 'string') createdFields![key] = value; });
      assert.equal(createdFields['Person[city_id]'], '77');
      return reply('', 302, { location: '/user/index' });
    }
    if (url.pathname === '/user/update' && (init.method ?? 'GET') === 'GET' && url.searchParams.get('id') === '401') return reply(profileForm('/user/update', createdFields));
    if (url.pathname === '/user/view' && url.searchParams.get('id') === '401') return reply('<a data-url="/user/update?id=401">Editar</a>');
    throw new Error('Unexpected synthetic user creation request: ' + url.pathname);
  };
  return { fetcher, calls };
}

function projectSectorSearchFetch(scopePage = '<select name="ProjectSearch[scope_id][]"><option value="">All sectors</option><option value="132">GAB</option><option value="148">Banco de Projetos</option></select><select name="ProjectSearch[user_id][]"><option value="">All managers</option><option value="21">Hecson Rodovalho Faria</option><option value="22">Alberto da S. Mercado</option></select>', listing = projectHtml) {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') {
      const form = new URLSearchParams(String(init.body));
      assert.equal(form.get('_csrf'), 'csrf-fixture');
      return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    }
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/project/project/index') {
      return reply(url.searchParams.has('ProjectSearch[scope_id][]') || url.searchParams.has('ProjectSearch[user_id][]') ? listing : scopePage);
    }
    throw new Error('Unexpected synthetic project sector request: ' + url.pathname);
  };
  return { fetcher, calls };
}

function projectDetailsFetch(detailHtml = projectDetailHtml, managerId = '21', managerName = 'Hecson Rodovalho Faria') {
  const updateForm = `<form method="post" action="/project/project/update?id=7">
    <input name="_csrf" value="detail-csrf"><input name="Project[name]" value="Synthetic project"><textarea name="Project[body]">Safe synthetic description</textarea>
    <select name="Project[status]"><option value="0" selected>Em elaboração</option><option value="1">Não iniciado</option></select>
    <select name="Project[user_id]"><option value="${managerId}" selected>${managerName}</option></select>
    <select name="Project[scope_id]"><option value="132" selected>GAB</option></select>
  </form>`;
  return authenticatedFetch(detailHtml, '/project/project/view', { extraPages: { '/project/project/update': updateForm } });
}

function ownProfileFetch() {
  const original = {
    'User[name]': 'Synthetic profile user',
    'User[email]': 'synthetic@example.invalid',
    'User[username]': 'synthetic-user',
    'User[scope_id]': '8',
    'Person[phone]': '100-200',
    'Person[cellphone]': '300-400',
    'Person[role_id]': '3',
    'Person[role_extra]': '',
    'Person[city_id]': '2',
    'Person[birthday]': '2000-01-01',
    'Person[advisor_name]': 'Synthetic advisor',
    'Person[advisor_email]': 'advisor@example.invalid',
    'Person[advisor_cellphone]': '500-600',
    'Person[obs]': 'Original synthetic notes',
  };
  const state = structuredClone(original);
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const profilePage = () => `<form action="/user/me" method="post" enctype="application/x-www-form-urlencoded">
    <input type="hidden" name="_csrf" value="profile-csrf-fixture">
    <input name="User[name]" value="${state['User[name]']}"><input name="User[email]" value="${state['User[email]']}"><input name="User[username]" value="${state['User[username]']}">
    <select name="User[scope_id]"><option value="8" selected>Synthetic scope</option></select>
    <input name="Person[phone]" value="${state['Person[phone]']}"><input name="Person[cellphone]" value="${state['Person[cellphone]']}">
    <select name="Person[role_id]"><option value="3" selected>Synthetic role</option></select><input name="Person[role_extra]" value="${state['Person[role_extra]']}">
    <select name="Person[city_id]"><option value="2" selected>Synthetic city</option></select>
    <input name="Person[birthday]" value="${state['Person[birthday]']}"><input name="Person[advisor_name]" value="${state['Person[advisor_name]']}">
    <input name="Person[advisor_email]" value="${state['Person[advisor_email]']}"><input name="Person[advisor_cellphone]" value="${state['Person[advisor_cellphone]']}">
    <textarea name="Person[obs]">${state['Person[obs]']}</textarea>
    <input type="password" name="User[password_old]" value=""><input type="password" name="User[password_raw]" value=""><input type="password" name="User[password_confirm]" value="">
    <input type="file" name="Person[avatarUpload]"><button type="submit">Save</button>
  </form>`;
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/user/me' && (init.method ?? 'GET') === 'GET') return reply(profilePage());
    if (url.pathname === '/user/me' && init.method === 'POST') {
      const headers = new Headers(init.headers);
      assert.equal(headers.get('content-type'), 'application/x-www-form-urlencoded');
      assert.equal(headers.get('x-csrf-token'), null);
      const fields = new URLSearchParams(String(init.body));
      assert.equal(fields.get('_csrf'), 'profile-csrf-fixture');
      for (const passwordField of ['User[password_old]', 'User[password_raw]', 'User[password_confirm]']) assert.equal(fields.has(passwordField), false);
      for (const key of Object.keys(state) as Array<keyof typeof state>) if (fields.has(key)) state[key] = fields.get(key)!;
      return reply('', 302, { location: '/user/me' });
    }
    throw new Error('Unexpected synthetic own-profile request: ' + url.pathname);
  };
  const restore = () => Object.assign(state, structuredClone(original));
  return { fetcher, calls, state, original, restore };
}

function scopeFilterFetch(path: string) {
  const original = '0';
  let selectedScope = original;
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const page = () => `<form action="${path}" method="post" enctype="application/x-www-form-urlencoded">
    <input type="hidden" name="_csrf" value="scope-csrf-fixture">
    <select name="scopeSelected"><option value="0"${selectedScope === '0' ? ' selected' : ''}>Todos</option>
      <option value="17"${selectedScope === '17' ? ' selected' : ''}>Escopo sintético</option></select>
  </form>`;
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === path && (init.method ?? 'GET') === 'GET') return reply(page());
    if (url.pathname === path && init.method === 'POST') {
      assert.equal(new Headers(init.headers).get('content-type'), 'application/x-www-form-urlencoded');
      const fields = new URLSearchParams(String(init.body));
      assert.equal(fields.get('_csrf'), 'scope-csrf-fixture');
      assert.equal(fields.getAll('scopeSelected').length, 1);
      assert.deepEqual([...fields.keys()].sort(), ['_csrf', 'scopeSelected']);
      selectedScope = fields.get('scopeSelected')!;
      return reply('', 302, { location: path });
    }
    throw new Error('Unexpected synthetic scope filter request: ' + url.pathname);
  };
  const restore = () => { selectedScope = original; };
  return { fetcher, calls, get selectedScope() { return selectedScope; }, original, restore };
}

function routineFetch() {
  const original = [{ id: '71', name: 'Synthetic routine', active: 1, shared: 0, items: [], users: [] }];
  const routines = structuredClone(original);
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  let nextId = 72;
  const routinePage = () => `<meta name="csrf-token" content="routine-csrf-fixture"><script>Alpine.data("routines", () => ({ routines: ${JSON.stringify(routines)}, async createRoutine(){ await postData("/task/routine/create?scope_id=123"); } }));</script>`;
  const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/task/routine/index' && (init.method ?? 'GET') === 'GET') return reply(routinePage());
    if ((init.method ?? 'GET') === 'POST' && ['/task/routine/create', '/task/routine/update', '/task/routine/delete'].includes(url.pathname)) {
      assert.equal(new Headers(init.headers).get('x-csrf-token'), 'routine-csrf-fixture');
      assert.equal(new Headers(init.headers).get('content-type'), 'application/json');
      const body = init.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      const id = url.searchParams.get('id');
      if (url.pathname === '/task/routine/create') {
        const routine = { id: String(nextId++), name: '', active: 1, shared: 0, items: [], users: [] };
        routines.push(routine);
        return json({ status: 200, data: { routine } });
      }
      const target = routines.find((routine) => routine.id === id);
      if (url.pathname === '/task/routine/update' && target) Object.assign(target, body);
      if (url.pathname === '/task/routine/delete' && target) routines.splice(routines.indexOf(target), 1);
      return json({ status: 200 });
    }
    throw new Error('Unexpected synthetic routine request: ' + url.pathname);
  };
  const restore = () => routines.splice(0, routines.length, ...structuredClone(original));
  return { fetcher, calls, routines, original, restore };
}

function taskCreateFetch() {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  let created: { id: string; title: string; description: string; deadline: string; priority: string; status: string } | undefined;
  let postedFields: URLSearchParams | undefined;
  const taskForm = () => `<form method="post" action="/task/task/create" enctype="application/x-www-form-urlencoded">
    <input type="hidden" name="_csrf" value="task-csrf-fixture">
    <input name="Task[name]" aria-required="true"><textarea name="Task[description]"></textarea>
    <select name="Task[panel_id]" aria-required="true"><option value="">Select</option><option value="8">Panel A</option></select>
    <input type="hidden" name="Task[to_panel_id]" value="">
    <select multiple name="Task[to_panel_id][]" aria-required="true"><option value="9">Panel B</option><option value="9">Panel B</option><option value="10">Panel C</option></select>
    <input name="Task[deadline]"><select name="Task[recurrence]"><option value="0" selected>Sem recorrência</option><option value="2">Semanal</option></select>
    <input name="Task[recurrenceDate]"><select name="Task[priority]" aria-required="true"><option value="0">Baixa</option><option value="1">Normal</option><option value="2">Alta</option></select>
    <select name="Task[status]" aria-required="true"><option value="0">Não iniciada</option><option value="1">Em andamento</option><option value="2">Pendente</option><option value="3">Pronta para homologação</option></select>
    <input type="file" name="Attachment[files][]"><input type="hidden" name="tmpId" value="">
  </form>`;
  const personalTaskForm = () => `<form method="post" action="/task/task/create-personal-task">
    <input type="hidden" name="_csrf" value="personal-task-csrf"><label><input name="Task[name]" required></label>
  </form>`;
  const list = () => created
    ? `<table><tr><td><a data-url="/task/task/view?id=${created.id}">${created.title}</a></td><td>${created.status}</td></tr></table>`
    : '<table></table>';
  const edit = () => created && `<form method="post" action="/task/task/update?id=${created.id}">
    <input type="hidden" name="_csrf" value="task-update-csrf">
    <input name="Task[name]" value="${created.title}"><textarea name="Task[description]">${created.description}</textarea>
    <input name="Task[deadline]" value="${created.deadline}">
    <select name="Task[priority]"><option value="0">Baixa</option><option value="1">Normal</option><option value="2" selected>${created.priority}</option></select>
    <select name="Task[status]"><option value="0">Não iniciada</option><option value="1" selected>${created.status}</option><option value="2">Pendente</option></select>
  </form>`;
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/task/task/create' && (init.method ?? 'GET') === 'GET') return reply(taskForm());
    if (url.pathname === '/task/task/create-personal-task' && (init.method ?? 'GET') === 'GET') return reply(personalTaskForm());
    if (url.pathname === '/task/task/index') return reply(list());
    if (url.pathname === '/task/task/create-personal-task' && init.method === 'POST') {
      postedFields = new URLSearchParams(String(init.body));
      assert.equal(postedFields.get('_csrf'), 'personal-task-csrf');
      assert.deepEqual([...postedFields.keys()].sort(), ['_csrf', 'Task[name]'].sort());
      created = { id: '902', title: postedFields.get('Task[name]') ?? '', description: '', deadline: '', priority: 'Normal', status: 'Não iniciada' };
      return reply('', 302, { location: '/task/task/mine' });
    }
    if (url.pathname === '/task/task/create' && init.method === 'POST') {
      postedFields = new URLSearchParams(String(init.body));
      created = {
        id: '901',
        title: postedFields.get('Task[name]') ?? '',
        description: postedFields.get('Task[description]') ?? '',
        deadline: postedFields.get('Task[deadline]') ?? '',
        priority: postedFields.get('Task[priority]') === '2' ? 'Alta' : 'Normal',
        status: postedFields.get('Task[status]') === '1' ? 'Em andamento' : 'Não iniciada',
      };
      return reply('', 302, { location: '/task/task/view?id=901' });
    }
    if (url.pathname === '/task/task/view' && created) return reply('<div>synthetic task view</div>');
    if (url.pathname === '/task/task/update' && created) return reply(edit()!);
    throw new Error('Unexpected test URL: ' + url.pathname);
  };
  return {
    fetcher,
    calls,
    get postedFields() { return postedFields; },
    get createdTask() { return created; },
    clearCreated() { created = undefined; postedFields = undefined; },
  };
}

function taskUpdateFetch() {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const statuses: Array<[string, string]> = [
    ['not_started', 'Não iniciada'], ['in_progress', 'Em andamento'], ['pending', 'Pendente'],
    ['ready_for_acceptance', 'Pronta para homologação'], ['accepted', 'Homologada'], ['archived', 'Arquivada'], ['discontinued', 'Descontinuada'],
  ];
  const priorities: Array<[string, string]> = [['low', 'Baixa'], ['normal', 'Normal'], ['high', 'Alta']];
  const original = { id: '902', title: 'Synthetic editable task', description: 'Original description', deadline: '01/12/2026', status: 'not_started', priority: 'normal' };
  let current = { ...original };
  let postedFields: URLSearchParams | undefined;
  const list = () => `<table><tr><td><a data-url="/task/task/view?id=${current.id}">${current.title}</a></td><td>${statuses.find(([key]) => key === current.status)?.[1]}</td><td><a href="/project/project/view?id=7">Project</a></td></tr></table>`;
  const form = () => `<form method="post" action="/task/task/update?id=${current.id}">
    <input type="hidden" name="_csrf" value="task-update-csrf"><input name="Task[name]" value="${current.title}">
    <textarea name="Task[description]">${current.description}</textarea><input name="Task[deadline]" value="${current.deadline}">
    <select name="Task[priority]">${priorities.map(([key, label], index) => `<option value="${index}"${key === current.priority ? ' selected' : ''}>${label}</option>`).join('')}</select>
    <select name="Task[status]">${statuses.map(([key, label], index) => `<option value="${index}"${key === current.status ? ' selected' : ''}>${label}</option>`).join('')}</select>
  </form>`;
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/task/task/index') return reply(list());
    if (url.pathname === '/task/task/update' && (init.method ?? 'GET') === 'GET') return reply(form());
    if (url.pathname === '/task/task/update' && init.method === 'POST') {
      postedFields = new URLSearchParams(String(init.body));
      assert.equal(postedFields.get('_csrf'), 'task-update-csrf');
      const statusIndex = Number(postedFields.get('Task[status]'));
      const priorityIndex = Number(postedFields.get('Task[priority]'));
      current = {
        ...current,
        status: statuses[statusIndex]?.[0] ?? current.status,
        priority: priorities[priorityIndex]?.[0] ?? current.priority,
        description: postedFields.get('Task[description]') ?? current.description,
        deadline: postedFields.get('Task[deadline]') ?? current.deadline,
      };
      return reply('', 302, { location: `/task/task/view?id=${current.id}` });
    }
    throw new Error('Unexpected task update fixture URL: ' + url.pathname);
  };
  return {
    fetcher,
    calls,
    get postedFields() { return postedFields; },
    get task() { return { ...current }; },
    reset() { current = { ...original }; postedFields = undefined; },
    original,
  };
}

function projectUpdateFetch(options: {
  duplicate?: boolean;
  missingProject?: boolean;
  wrongFormTitle?: boolean;
  originalBody?: string;
  hideStatusFromList?: boolean;
  projectId?: string;
  displayedProjectId?: string;
  currentName?: string;
  currentManagerId?: string;
  currentScopeId?: string;
  otherProject?: { id: string; name: string };
  fileAttachments?: Array<{ id: string; name: string; bytes: Uint8Array }>;
} = {}) {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const projectId = options.projectId ?? '7';
  let currentName = options.currentName ?? updateProjectName;
  let currentBody = options.originalBody ?? originalProjectBody;
  let currentStatus = 'draft';
  let currentManagerId = options.currentManagerId ?? '19';
  let currentScopeId = options.currentScopeId ?? '2';
  const fileAttachments = (options.fileAttachments ?? []).map((file) => ({ ...file, bytes: new Uint8Array(file.bytes) }));
  const managers = [['19', 'Project manager'], ['21', 'Hecson Rodovalho Faria'], ['22', 'Alberto da S. Mercado']];
  const scopes = [['2', 'GAB'], ['3', 'Planejamento'], ['148', 'Banco de Projetos']];
  let postedFields: URLSearchParams | undefined;
  const currentTags = new Map<string, string[]>([['5', ['89']], ['4', ['291']], ['9', ['304']], ['7', ['91']]]);
  const listingRow = (id: string, name: string, status: string) => `<tr><td><a href="/project/project/view?id=${id}">${name} | #${id === projectId ? options.displayedProjectId ?? id : id} | 01/01/2025 - 31/12/2025</a></td><td>2025</td><td>${options.hideStatusFromList ? 'Sem status' : status}</td><td>Normal</td></tr>`;
  const listing = (status: string) => {
    const rows = [listingRow(projectId, currentName, status)];
    if (options.duplicate) rows.push(listingRow(projectId === '8' ? '7' : '8', currentName, status));
    if (options.otherProject) rows.push(listingRow(options.otherProject.id, options.otherProject.name, status));
    return `<table>${rows.join('')}</table>`;
  };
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
    const attachmentDisplayName = (name: string) => `${name.slice(0, name.lastIndexOf('.'))} ${name.slice(name.lastIndexOf('.') + 1).toUpperCase()}`;
    const fileWidget = {
      uploadUrl: '/attachment/upload',
      uploadAsync: false,
      allowedFileExtensions: ['txt', 'pdf', 'png'],
      maxFileSize: 102400,
      maxFileCount: 100,
      uploadExtraData: { 'Attachment[target_id]': Number(projectId), 'Attachment[module]': 'project', 'Attachment[tmp]': false },
      initialPreview: fileAttachments.map((file) => `/attachment/view?id=${file.id}&sh=fixture-${file.id}`),
      initialPreviewConfig: fileAttachments.map((file) => ({ caption: attachmentDisplayName(file.name), size: file.bytes.byteLength, type: 'text', downloadUrl: `/attachment/view?id=${file.id}&sh=fixture-${file.id}` })),
    };
    const fileInput = `<input type="file" name="Attachment[files][]" multiple data-krajee-fileinput="fileinput_fixture">`;
    return `<form method="post" action="/project/project/update?id=${projectId}">
      <meta name="csrf-token" content="csrf-fixture-123">
      <input type="hidden" name="_csrf" value="form-csrf">
      <input name="Project[name]" value="${options.wrongFormTitle ? 'Another project' : currentName}">
      <select name="Project[status]">${statusOptions.map(([key, value, label]) => `<option value="${value}"${key === currentStatus ? ' selected' : ''}>${label}</option>`).join('')}</select>
      <input name="Project[priority]" value="1"><input name="Project[start]" value="2025-01-01"><input name="Project[value]" value="100">
      <select name="Project[user_id]">${managers.map(([id, label]) => `<option value="${id}"${id === currentManagerId ? ' selected' : ''}>${label}</option>`).join('')}</select>
      <select name="Project[scope_id]">${scopes.map(([id, label]) => `<option value="${id}"${id === currentScopeId ? ' selected' : ''}>${label}</option>`).join('')}</select>
      <input name="Project[address]" value="Rua João Matta de Souza"><input name="Project[x]" value="0"><input name="Project[y]" value="0">
      <select name="Project[city_id]"><option value="1" selected>Imbituba</option></select>
      <select name="Project[indicator_id]"><option value="0" selected>Sem indicador</option></select>
      <textarea name="Project[interruptedReason]"></textarea><textarea name="Project[body]">${currentBody}</textarea>
      <div id="tagLoader_project-form" x-data="${tagLoaderData}"></div>
      ${fileInput}
    </form><script>var fileinput_fixture = ${JSON.stringify(fileWidget)};</script>`;
  };
  const detail = (id: string, name: string, body: string) => `<div class="main-content"><div class="card-header"><div class="row"><div class="col-12 col-md"><h2 class="mb-0 text-justify">${name} (#${id === projectId ? options.displayedProjectId ?? id : id})</h2></div></div></div><div class="card-body"><div class="col-12 mb-3 text-justify">${body}</div></div></div>`;
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/project/project/index') {
      if (options.missingProject) return reply('<table></table>');
      return reply(listing(currentStatus === 'draft' ? 'Em elaboração' : 'Não iniciado'));
    }
    if (url.pathname === '/project/project/get-project-scopes-from-user') {
      const managerId = url.searchParams.get('user_id');
      const choices = managerId === '21' || managerId === '22' ? { '148': 'Banco de Projetos' } : { '2': 'GAB', '3': 'Planejamento' };
      return reply(JSON.stringify(choices), 200, { 'content-type': 'application/json' });
    }
    if (url.pathname === '/project/project/update' && init.method !== 'POST') return reply(formPage());
    if (url.pathname === '/project/project/update' && init.method === 'POST') {
      if (url.searchParams.get('id') !== projectId) throw new Error('Unexpected project id in update request.');
      postedFields = new URLSearchParams(String(init.body));
      currentName = postedFields.get('Project[name]') ?? currentName;
      currentBody = postedFields.get('Project[body]') ?? currentBody;
      currentManagerId = postedFields.get('Project[user_id]') ?? currentManagerId;
      currentScopeId = postedFields.get('Project[scope_id]') ?? currentScopeId;
      currentStatus = postedFields.get('Project[status]') === '1' ? 'not_started' : currentStatus;
      for (const group of projectTagGroups) {
        const baseName = `TagGroup[${group.id}][inputTags]`;
        const selected = group.multiple ? postedFields.getAll(baseName + '[]').filter(Boolean) : postedFields.getAll(baseName).filter(Boolean);
        currentTags.set(group.id, selected);
      }
      return reply('', 302, { location: `/project/project/view?id=${projectId}` });
    }
    if (url.pathname === '/project/project/view') {
      const id = url.searchParams.get('id');
      if (id === projectId) return reply(detail(projectId, currentName, currentBody));
      if (id === options.otherProject?.id) return reply(detail(options.otherProject.id, options.otherProject.name, 'Other project description'));
    }
    if (url.pathname === '/attachment/upload' && init.method === 'POST') {
      assert.equal(new Headers(init.headers).get('x-csrf-token'), 'csrf-fixture-123');
      assert.equal(new Headers(init.headers).get('referer'), `https://imbituba.congres.com.br/project/project/update?id=${projectId}`);
      assert(init.body instanceof FormData);
      assert.equal(init.body.get('Attachment[target_id]'), projectId);
      assert.equal(init.body.get('Attachment[module]'), 'project');
      assert.equal(init.body.get('Attachment[tmp]'), 'false');
      const uploaded = init.body.get('Attachment[files][]');
      assert(uploaded && typeof uploaded !== 'string' && 'arrayBuffer' in uploaded);
      const id = String(100 + fileAttachments.length);
      fileAttachments.push({ id, name: uploaded.name, bytes: new Uint8Array(await uploaded.arrayBuffer()) });
      return new Response(JSON.stringify({ files: 1 }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
    }
    if (url.pathname === '/attachment/view' && (init.method ?? 'GET') === 'GET') {
      const file = fileAttachments.find((entry) => entry.id === url.searchParams.get('id'));
      assert(file && url.searchParams.get('sh') === `fixture-${file.id}`);
      const bytes = new Uint8Array(file.bytes).buffer;
      return new Response(bytes, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': `attachment; filename="${file.name}"` } });
    }
    throw new Error('Unexpected test URL: ' + url.pathname);
  };
  return {
    fetcher,
    calls,
    get postedFields() { return postedFields; },
    get currentName() { return currentName; },
    get currentBody() { return currentBody; },
    get currentManagerId() { return currentManagerId; },
    get currentScopeId() { return currentScopeId; },
    get otherProjectName() { return options.otherProject?.name; },
  };
}

function projectCrudFetch() {
  type FixtureProject = { id: string; name: string; body: string; status: string; priority: string; start: string; manager: string; scope: string; tags: Map<string, string[]> };
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const projects = new Map<string, FixtureProject>();
  let nextId = 701;
  let createPost: URLSearchParams | undefined;
  let clonePost: URLSearchParams | undefined;
  const jsonReply = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
  const statusOptions = [['draft', '0', 'Em elaboração'], ['not_started', '1', 'Não iniciado'], ['in_progress', '2', 'Em andamento'], ['interrupted', '3', 'Interrompido'], ['finished', '4', 'Finalizado'], ['archived', '5', 'Arquivado']];
  const priorityOptions = [['low', '0', 'Baixa'], ['normal', '1', 'Normal'], ['high', '2', 'Alta']];
  const tagsHtml = (tags: Map<string, string[]>, creation = false) => projectTagGroups.map((group) => {
    const selected = tags.get(group.id) ?? [];
    const baseName = `TagGroup[${group.id}][inputTags]`;
    const options = group.options.map(([id, label]) => `<option value="${id}"${selected.includes(id) ? ' selected' : ''}>${label}</option>`).join('');
    if (group.multiple) return `<div class="field-taggroup-${group.id}-inputtags"><label>${group.name}</label><input type="hidden" name="${baseName}" value=""><select multiple name="${baseName}[]">${options}</select></div>`;
    return `<div class="field-taggroup-${group.id}-inputtags"><label>${group.name}</label><select name="${baseName}">${creation || !selected.length ? '<option value="" selected>Selecione as tags</option>' : ''}${options}</select></div>`;
  }).join('');
  const tagLoader = (tags: Map<string, string[]>, creation = false) => {
    const content = `{ content: ${JSON.stringify(tagsHtml(tags, creation))} }`.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
    return `<div id="tagLoader_project-form" x-data="${content}"></div>`;
  };
  const scopesFor = (manager: string) => manager === '21' || manager === '22'
    ? { '148': 'Banco de Projetos' }
    : manager === '19' ? { '2': 'GAB', '3': 'Planejamento' } : { '4': 'Obras' };
  const managerOptions = [['19', 'Project manager'], ['20', 'Other manager'], ['21', 'Hecson Rodovalho Faria'], ['22', 'Alberto da S. Mercado']];
  const scopeLabels: Record<string, string> = { '2': 'GAB', '3': 'Planejamento', '4': 'Obras', '148': 'Banco de Projetos' };
  const createForm = () => `<form method="post" action="/project/project/create">
    <input type="hidden" name="_csrf" value="create-csrf"><input name="Project[name]" aria-required="true">
    <select name="Project[priority]">${priorityOptions.map(([key,id,label])=>`<option value="${id}"${key==='normal'?' selected':''}>${label}</option>`).join('')}</select>
    <input name="Project[start]" aria-required="true" data-plugin-inputmask="inputmask_date">
    <input name="Project[value]"><select name="Project[user_id]" aria-required="true"><option value="">Selecione</option>${managerOptions.map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select>
    <select name="Project[scope_id]" aria-required="true"><option value="">Selecione</option></select>
    <select name="Project[status]" aria-required="true">${statusOptions.map(([key,id,label])=>`<option value="${id}"${key==='draft'?' selected':''}>${label}</option>`).join('')}</select>
    <input name="Project[address]"><input type="hidden" name="Project[x]"><input type="hidden" name="Project[y]">
    <select name="Project[city_id]"><option value="1" selected>Imbituba</option></select><select name="Project[indicator_id]"><option value="0" selected>Sem indicador</option></select>
    <textarea name="Project[interruptedReason]"></textarea><textarea name="Project[body]"></textarea>${tagLoader(new Map(), true)}</form>`;
  const listPage = (query: string) => {
    const found = [...projects.values()].filter(project => !query || project.name.toLowerCase().includes(query.toLowerCase()));
    const rows = found.map(project => `<div class="row border-bottom"><td><a href="/project/project/view?id=${project.id}">${project.name} | #${project.id} | 27/11/2026 - 27/11/2026</a></td><td>2026</td><td>${statusOptions.find(([key])=>key===project.status)?.[2]}</td><td>${priorityOptions.find(([key])=>key===project.priority)?.[2]}</td><a data-action="delete" data-url="/project/project/delete?id=${project.id}"></a></div>`).join('');
    return `<html><head><meta name="csrf-param" content="_csrf"><meta name="csrf-token" content="delete-csrf"></head>${rows}</html>`;
  };
  const formPage = (project: FixtureProject) => `<form method="post" action="/project/project/update?id=${project.id}">
    <input name="_csrf" value="edit-csrf"><input name="Project[name]" value="${project.name}">
    <select name="Project[status]">${statusOptions.map(([key,id,label])=>`<option value="${id}"${key===project.status?' selected':''}>${label}</option>`).join('')}</select>
    <select name="Project[priority]">${priorityOptions.map(([key,id,label])=>`<option value="${id}"${key===project.priority?' selected':''}>${label}</option>`).join('')}</select>
    <input name="Project[start]" value="${project.start}"><input name="Project[value]" value="100"><select name="Project[user_id]">${managerOptions.map(([id, label]) => `<option value="${id}"${id === project.manager ? ' selected' : ''}>${label}</option>`).join('')}</select>
    <select name="Project[scope_id]">${Object.entries(scopeLabels).map(([id, label]) => `<option value="${id}"${id === project.scope ? ' selected' : ''}>${label}</option>`).join('')}</select><input name="Project[address]" value="Rua do Teste"><input name="Project[x]" value="0"><input name="Project[y]" value="0">
    <select name="Project[city_id]"><option value="1" selected>Imbituba</option></select><select name="Project[indicator_id]"><option value="0" selected>Sem indicador</option></select>
    <textarea name="Project[interruptedReason]"></textarea><textarea name="Project[body]">${project.body}</textarea>${tagLoader(project.tags)}
  </form>`;
  const cloneForm = (project: FixtureProject) => `<form method="post" action="/project/project/clone?id=${project.id}">
    <input name="_csrf" value="clone-csrf"><select name="CloneForm[scope_id]"><option value="${project.scope}" selected>GAB</option></select>
    <input name="CloneForm[name]" value="${project.name} (cópia)"><input name="CloneForm[start]" value="${project.start}">
    ${['withAttachments','withTaskAttachments','withTaskWeight','withTaskToPanel'].map(name=>`<input type="hidden" name="CloneForm[${name}]" value="0"><input type="checkbox" name="CloneForm[${name}]" value="1" checked>`).join('')}
  </form>`;
  const detail = (project: FixtureProject) => `<div class="main-content"><h2 class="mb-0 text-justify">${project.name} (#${project.id})</h2><div class="col-12 mb-3 text-justify">${project.body}</div></div>`;
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    calls.push({ url, init });
    if (url.pathname === '/auth/login' && init.method !== 'POST') return reply(loginPage, 200, { 'set-cookie': '_csrf=csrf-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/login' && init.method === 'POST') return reply('', 302, { location: '/auth/router', 'set-cookie': 'PHPSESSID=session-fixture; Path=/; Secure; HttpOnly' });
    if (url.pathname === '/auth/router') return reply('', 302, { location: '/task/task/mine' });
    if (url.pathname === '/task/task/mine') return reply(authenticatedPage);
    if (url.pathname === '/project/project/index' && (init.method ?? 'GET') === 'GET') return reply(listPage(url.searchParams.get('ProjectSearch[search]') ?? ''));
    if (url.pathname === '/project/project/create' && (init.method ?? 'GET') === 'GET') return reply(createForm());
    if (url.pathname === '/project/project/get-project-scopes-from-user' && (init.method ?? 'GET') === 'GET') {
      return jsonReply(scopesFor(url.searchParams.get('user_id') ?? ''));
    }
    if (url.pathname === '/project/project/create' && init.method === 'POST') {
      createPost = new URLSearchParams(String(init.body));
      const id = String(nextId++);
      const tags = new Map<string,string[]>();
      for (const group of projectTagGroups) {
        const field = `TagGroup[${group.id}][inputTags]`;
        tags.set(group.id, group.multiple ? createPost.getAll(field+'[]').filter(Boolean) : createPost.getAll(field).filter(Boolean));
      }
      const status = statusOptions.find(([,value])=>value===createPost!.get('Project[status]'))?.[0] ?? 'draft';
      const priority = priorityOptions.find(([,value])=>value===createPost!.get('Project[priority]'))?.[0] ?? 'normal';
      projects.set(id,{id,name:createPost.get('Project[name]')!,body:createPost.get('Project[body]')!,status,priority,start:createPost.get('Project[start]')!,manager:createPost.get('Project[user_id]')!,scope:createPost.get('Project[scope_id]')!,tags});
      return reply('',302,{location:'/project/project/index'});
    }
    if (url.pathname === '/project/project/update' && (init.method ?? 'GET') === 'GET') {
      const project=projects.get(url.searchParams.get('id')??'');return project?reply(formPage(project)):reply('<main>Not found</main>',404);
    }
    if (url.pathname === '/project/project/update' && init.method === 'POST') {
      const project=projects.get(url.searchParams.get('id')??'');if(!project) return reply('<main>Not found</main>',404);
      const fields=new URLSearchParams(String(init.body));project.body=fields.get('Project[body]')??project.body;project.manager=fields.get('Project[user_id]')??project.manager;project.scope=fields.get('Project[scope_id]')??project.scope;
      project.status=statusOptions.find(([,value])=>value===fields.get('Project[status]'))?.[0]??project.status;
      return reply('',302,{location:`/project/project/view?id=${project.id}`});
    }
    if (url.pathname === '/project/project/view') {
      const project=projects.get(url.searchParams.get('id')??'');return project?reply(detail(project)):reply('<main>Not found</main>',404);
    }
    if (url.pathname === '/project/project/clone' && (init.method ?? 'GET') === 'GET') {
      const project=projects.get(url.searchParams.get('id')??'');return project?reply(cloneForm(project)):reply('<main>Not found</main>',404);
    }
    if (url.pathname === '/project/project/clone' && init.method === 'POST') {
      clonePost=new URLSearchParams(String(init.body));const source=projects.get(url.searchParams.get('id')??'');if(!source)return reply('<main>Not found</main>',404);
      const id=String(nextId++);projects.set(id,{...source,id,name:clonePost.get('CloneForm[name]')!,start:clonePost.get('CloneForm[start]')!,scope:clonePost.get('CloneForm[scope_id]')!,tags:new Map([...source.tags].map(([key,values])=>[key,[...values]]))});
      return reply('',302,{location:'/project/project/index'});
    }
    if (url.pathname === '/project/project/delete' && init.method === 'POST') {
      assert.equal(new Headers(init.headers).get('X-CSRF-Token'),'delete-csrf');assert.equal(init.body,undefined);
      projects.delete(url.searchParams.get('id')??'');return jsonReply({success:true});
    }
    throw new Error('Unexpected test URL: '+url.pathname);
  };
  return {fetcher,calls,projects,get createPost(){return createPost},get clonePost(){return clonePost}};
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

test('separates user account status from first and last access metadata', async () => {
  const row = (id: number, name: string, status: string, access: string) => `<div class="row border-bottom">
    <div class="col-12 col-md-2 text-truncate">masked</div><div class="col-12 col-md-2 text-truncate">${name}</div>
    <div class="col-12 col-md-2">${name.toLowerCase().replaceAll(' ', '.')}@example.invalid</div><div class="col-12 col-md-2">Secretaria sintética</div>
    <div class="col-12 col-md-2 text-md-center text-truncate">${status}<br><small class="text-muted">${access}</small></div>
    <div class="col-12 col-md-2 text-right"><a data-url="/user/view?id=${id}">View</a></div>
  </div>`;
  const html = `${row(101, 'Usuária Sintética A', 'Ativo', 'Nunca acessou')}
    ${row(102, 'Usuário Sintético B', 'Ativo', '03/12/2026 09:08:07')}
    ${row(103, 'Usuário Sintético C', 'Removido', '31/02/2026 09:08:07')}
    <a href="/user/index?page=2&amp;per-page=10">2</a>`;
  const mock = authenticatedFetch(html, '/user/index');
  const result = await new CongresClient(mock.fetcher, env).searchUsers({ page: 1 });

  assert.deepEqual(result.items.map(({ id, status, hasLoggedIn, lastAccessAt }) => ({ id, status, hasLoggedIn, lastAccessAt })).sort((a, b) => a.id.localeCompare(b.id)), [
    { id: '101', status: 'active', hasLoggedIn: false, lastAccessAt: null },
    { id: '102', status: 'active', hasLoggedIn: true, lastAccessAt: '03/12/2026 09:08:07' },
    { id: '103', status: 'removed', hasLoggedIn: null, lastAccessAt: null },
  ]);
  assert.equal(result.hasMore, true);
});

test('loads remote city options and resolves the exact city before synthetic user creation', async () => {
  const mock = userCreateFetch();
  const client = new CongresClient(mock.fetcher, env);
  const baseOptions = await client.getUserCreateFields();
  assert.deepEqual(baseOptions, { scopes: ['Escopo Sintético'], roles: ['Cargo Sintético'], cities: [] });
  const cityOptions = await client.getUserCreateFields({ cityQuery: 'Cidade Sintética' });
  assert.deepEqual(cityOptions.cities, ['Cidade Sintética']);

  const result = await client.createUser({
    name: 'Usuário Sintético', email: 'synthetic-user@example.invalid', cpf: '111.222.333-44',
    scope: 'Escopo Sintético', role: 'Cargo Sintético', city: 'Cidade Sintética', confirm: true,
  });

  assert.deepEqual({ userId: result.userId, name: result.name, created: result.created, verified: result.verified }, {
    userId: '401', name: 'Usuário Sintético', created: true, verified: true,
  });
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/user/create' && init.method === 'POST').length, 1);
  assert.equal(mock.calls.filter(({ url }) => url.pathname === '/city/find').length, 2);
});

test('includes directory access metadata in a specifically requested user profile', async () => {
  const list = `<div class="row border-bottom"><div>masked</div><div>Usuário Sintético</div><div>synthetic@example.invalid</div><div>Secretaria sintética</div><div>Ativo<br><small class="text-muted">03/12/2026 09:08:07</small></div><div><a data-url="/user/view?id=101">View</a></div></div>`;
  const update = `<form action="/user/update?id=101" method="post" enctype="multipart/form-data">
    <input name="_csrf" value="csrf-fixture"><input name="User[name]" value="Usuário Sintético"><input name="User[email]" value="synthetic@example.invalid"><input name="User[username]" value="11111111111">
    <select name="User[scope_id]"><option value="1" selected>Secretaria sintética</option></select>
    <select name="Person[role_id]"><option value="2" selected>Cargo sintético</option></select><select name="Person[city_id]"><option value="3" selected>Cidade sintética</option></select>
  </form>`;
  const detail = '<div><a data-url="/user/update?id=101">Editar</a></div>';
  const mock = authenticatedFetch(list, '/user/index', { extraPages: { '/user/view': detail, '/user/update': update } });
  const profile = await new CongresClient(mock.fetcher, env).getUserDetails({ userId: '101' });

  assert.deepEqual({ status: profile.status, hasLoggedIn: profile.hasLoggedIn, lastAccessAt: profile.lastAccessAt }, {
    status: 'active', hasLoggedIn: true, lastAccessAt: '03/12/2026 09:08:07',
  });
});

test('strips the observed task detail id suffix so exact-title lookup uses the actual task name', async () => {
  const html = '<table><tr><td><a href="/task/task/view?id=42">Synthetic task (#42)</a></td><td>Project</td><td>Em andamento</td><td><a href="/project/project/view?id=7">Project</a></td></tr></table>';
  const mock = authenticatedFetch(html, '/task/task/index');
  const result = await new CongresClient(mock.fetcher, env).searchTasks({ query: 'Synthetic task', page: 1, limit: 10 });
  assert.deepEqual(result.items, [{ id: '42', title: 'Synthetic task', status: 'in_progress', projectId: '7' }]);
});

test('reads task detail fields by unique exact title and never posts the edit form', async () => {
  const updateForm = `<form method="post" action="/task/task/update?id=42">
    <input name="_csrf" value="synthetic-csrf"><input name="Task[name]" value="Synthetic task">
    <textarea name="Task[description]">Safe synthetic task description</textarea>
    <input name="Task[deadline]" value="2026-11-27">
    <select name="Task[priority]"><option>Baixa</option><option selected>Normal</option><option>Alta</option></select>
    <select name="Task[status]"><option>Não iniciada</option><option selected>Em andamento</option><option>Pendente</option><option>Pronta para homologação</option></select>
    <input name="Task[value]" value="100"><select name="Task[dependent_id]"><option value="0">None</option></select>
  </form>`;
  const mock = authenticatedFetch(taskDetailsListHtml, '/task/task/index', {
    extraPages: {
      '/task/task/view': '<h2 class="modal-title">Synthetic task</h2>',
      '/task/task/update': updateForm,
    },
  });
  const result = await new CongresClient(mock.fetcher, env).getTaskDetails({ taskName: 'Synthetic task' });
  assert.deepEqual(result, {
    id: '42', title: 'Synthetic task', description: 'Safe synthetic task description', deadline: '2026-11-27',
    priority: 'normal', status: 'in_progress', projectId: '7',
  });
  const upstreamCalls = mock.calls.filter(({ url }) => url.pathname !== '/auth/login' && url.pathname !== '/auth/router' && url.pathname !== '/task/task/mine');
  assert.deepEqual(upstreamCalls.map(({ url, init }) => [url.pathname, init.method ?? 'GET']), [
    ['/task/task/index', 'GET'], ['/task/task/view', 'GET'], ['/task/task/update', 'GET'],
  ]);
  assert.equal(upstreamCalls[0].url.searchParams.get('Task[name]'), 'Synthetic task');
  assert.equal(upstreamCalls[1].url.searchParams.get('id'), '42');
  assert.equal(upstreamCalls[2].url.searchParams.get('id'), '42');
});

test('updates only requested fields on one exact task and verifies them by GET read-back', async () => {
  const setup = taskUpdateFetch();
  const original = setup.task;
  try {
    const result = await new CongresClient(setup.fetcher, env).updateTask({
      taskName: 'Synthetic editable task',
      status: 'pending',
      priority: 'high',
      description: 'Updated synthetic description',
      deadline: '15/12/2026',
      confirm: true,
    });
    assert.deepEqual(result, {
      taskName: 'Synthetic editable task', status: 'pending', priority: 'high', verified: true,
      updatedFields: ['status', 'priority', 'description', 'deadline'],
    });
    assert.deepEqual(setup.task, {
      ...original, status: 'pending', priority: 'high', description: 'Updated synthetic description', deadline: '15/12/2026',
    });
    assert.equal(setup.postedFields?.get('_csrf'), 'task-update-csrf');
    assert.equal(setup.postedFields?.get('Task[name]'), original.title);
    assert.equal(setup.postedFields?.get('Task[status]'), '2');
    assert.equal(setup.postedFields?.get('Task[priority]'), '2');
    assert.equal(setup.calls.filter((call) => call.url.pathname === '/task/task/update' && call.init.method === 'POST').length, 1);
    assert.equal(setup.calls.filter((call) => call.url.pathname === '/task/task/update' && (call.init.method ?? 'GET') === 'GET').length, 2);
  } finally {
    setup.reset();
  }
  assert.deepEqual(setup.task, original, 'The synthetic task fixture was not restored after the update test');
});

test('requires explicit approval and at least one field before task update requests', async () => {
  const setup = taskUpdateFetch();
  const client = new CongresClient(setup.fetcher, env);
  await assert.rejects(client.updateTask({ taskName: 'Synthetic editable task', status: 'pending', confirm: false } as never), CongresError);
  await assert.rejects(client.updateTask({ taskName: 'Synthetic editable task', confirm: true } as never), /at least one task field/);
  assert.equal(setup.calls.length, 0);
  assert.deepEqual(setup.task, setup.original);
});

test('updates only descriptive own-profile fields, omits passwords and restores the synthetic fixture', async () => {
  const setup = ownProfileFetch();
  const original = structuredClone(setup.original);
  try {
    const result = await new CongresClient(setup.fetcher, env).updateOwnProfile({
      phone: '700-800',
      notes: 'Updated synthetic notes',
      confirm: true,
    });
    assert.deepEqual(result, { updatedFields: ['phone', 'notes'], verified: true });
    assert.equal(setup.state['Person[phone]'], '700-800');
    assert.equal(setup.state['Person[obs]'], 'Updated synthetic notes');
    assert.equal(setup.state['User[username]'], original['User[username]']);
    assert.equal(setup.state['User[scope_id]'], original['User[scope_id]']);
    const post = setup.calls.find((call) => call.url.pathname === '/user/me' && call.init.method === 'POST');
    assert(post);
    const fields = new URLSearchParams(String(post.init.body));
    assert.equal(fields.get('Person[phone]'), '700-800');
    assert.equal(fields.get('Person[obs]'), 'Updated synthetic notes');
    for (const passwordField of ['User[password_old]', 'User[password_raw]', 'User[password_confirm]']) assert.equal(fields.has(passwordField), false);
    assert.equal(fields.has('Person[avatarUpload]'), false);
    assert.equal(new Headers(post.init.headers).get('referer'), 'https://imbituba.congres.com.br/user/me');
    assert.equal(setup.calls.filter((call) => call.url.pathname === '/user/me' && call.init.method === 'POST').length, 1);
  } finally {
    setup.restore();
  }
  assert.deepEqual(setup.state, original, 'The synthetic profile fixture was not restored after the update test');
});

test('profile update requires confirmation, a supported field and plain text before authentication', async () => {
  const setup = ownProfileFetch();
  const client = new CongresClient(setup.fetcher, env);
  await assert.rejects(client.updateOwnProfile({ phone: '700-800', confirm: false } as never), CongresError);
  await assert.rejects(client.updateOwnProfile({ confirm: true } as never), /at least one supported own-profile field/);
  await assert.rejects(client.updateOwnProfile({ name: '<script>', confirm: true }), /valid bounded plain text/);
  assert.equal(setup.calls.length, 0);
  assert.deepEqual(setup.state, setup.original);
});

test('changes only a named scope filter, verifies it by GET, and restores the synthetic fixture', async () => {
  const path = '/project/project/dashboard';
  const setup = scopeFilterFetch(path);
  try {
    const result = await new CongresClient(setup.fetcher, env).setScopeFilter({
      page: 'project_dashboard', scope: 'Escopo sintético', confirm: true,
    });
    assert.deepEqual(result, { page: 'project_dashboard', scope: 'Escopo sintético', changed: true, verified: true });
    assert.equal(setup.selectedScope, '17');
    assert.equal(setup.calls.filter((call) => call.url.pathname === path && call.init.method === 'POST').length, 1);
    assert.equal(setup.calls.filter((call) => call.url.pathname === path && (call.init.method ?? 'GET') === 'GET').length, 3);
  } finally {
    setup.restore();
  }
  assert.equal(setup.selectedScope, setup.original, 'The synthetic scope filter fixture was not restored after the update test');
});

test('scope filter requires confirmation, a fixed page and a visible exact option before authentication', async () => {
  const setup = scopeFilterFetch('/project/project/dashboard');
  const client = new CongresClient(setup.fetcher, env);
  await assert.rejects(client.setScopeFilter({ page: 'project_dashboard', scope: 'Escopo sintético', confirm: false } as never), CongresError);
  await assert.rejects(client.setScopeFilter({ page: 'unknown', scope: 'Escopo sintético', confirm: true } as never), CongresError);
  await assert.rejects(client.setScopeFilter({ page: 'project_dashboard', scope: '<script>', confirm: true }), /bounded plain-text/);
  assert.equal(setup.calls.length, 0);
  assert.equal(setup.selectedScope, setup.original);
});

test('reads task creation choices without exposing option identifiers', async () => {
  const setup = taskCreateFetch();
  const fields = await new CongresClient(setup.fetcher, env).getTaskCreateFields();
  assert.deepEqual(fields.statuses, ['not_started', 'in_progress', 'pending', 'ready_for_acceptance']);
  assert.deepEqual(fields.priorities, ['low', 'normal', 'high']);
  assert.deepEqual(fields.panels, ['Panel A']);
  assert.deepEqual(fields.recipientPanels, ['Panel B', 'Panel C']);
  assert.deepEqual(fields.recurrenceOptions, ['Sem recorrência', 'Semanal']);
  assert.equal(setup.calls.some((call) => call.init.method === 'POST' && call.url.pathname === '/task/task/create'), false);
});

test('creates one synthetic task from current form choices and reports fields not verifiable by read-back', async () => {
  const setup = taskCreateFetch();
  try {
    const result = await new CongresClient(setup.fetcher, env).createTask({
      taskName: 'Synthetic task',
      description: 'Synthetic task description',
      panel: 'Panel A',
      recipientPanels: ['Panel C'],
      deadline: '30/11/2026',
      recurrence: 'Semanal',
      recurrenceDate: '07/12/2026',
      status: 'in_progress',
      priority: 'high',
      confirm: true,
    });
    assert.deepEqual(result, {
      taskName: 'Synthetic task',
      created: true,
      status: 'in_progress',
      priority: 'high',
      verifiedFields: ['title', 'status', 'priority', 'description', 'deadline'],
      unverifiedFields: ['panel', 'recipientPanels', 'recurrence', 'recurrenceDate'],
    });
    assert.equal(setup.postedFields?.get('Task[name]'), 'Synthetic task');
    assert.equal(setup.postedFields?.get('Task[panel_id]'), '8');
    assert.deepEqual(setup.postedFields?.getAll('Task[to_panel_id][]'), ['10']);
    assert.equal(setup.postedFields?.get('Task[recurrence]'), '2');
    assert.equal(setup.postedFields?.has('Attachment[files][]'), false);
    assert.equal(setup.calls.filter((call) => call.url.pathname === '/task/task/create' && call.init.method === 'POST').length, 1);
  } finally {
    setup.clearCreated();
  }
  assert.equal(setup.createdTask, undefined);
  assert.equal(setup.postedFields, undefined);
});

test('requires explicit approval before task creation and sends no request without it', async () => {
  const setup = taskCreateFetch();
  const client = new CongresClient(setup.fetcher, env);
  await assert.rejects(client.createTask({ taskName: 'Synthetic task', panel: 'Panel A', status: 'not_started', priority: 'normal', confirm: false } as never), CongresError);
  assert.equal(setup.calls.length, 0);
});

test('creates one synthetic personal task, verifies its unique title, and restores fixture state', async () => {
  const setup = taskCreateFetch();
  try {
    const result = await new CongresClient(setup.fetcher, env).createPersonalTask({ taskName: 'Synthetic personal task', confirm: true });
    assert.deepEqual(result, { taskName: 'Synthetic personal task', created: true, verified: true });
    assert.equal(setup.postedFields?.get('Task[name]'), 'Synthetic personal task');
    assert.equal(setup.calls.filter((call) => call.url.pathname === '/task/task/create-personal-task' && call.init.method === 'POST').length, 1);
  } finally {
    setup.clearCreated();
  }
  assert.equal(setup.createdTask, undefined);
  assert.equal(setup.postedFields, undefined);
});

test('requires explicit approval before creating a personal task', async () => {
  const setup = taskCreateFetch();
  await assert.rejects(new CongresClient(setup.fetcher, env).createPersonalTask({ taskName: 'Synthetic personal task', confirm: false } as never), CongresError);
  assert.equal(setup.calls.length, 0);
});

test('reads both dynamic tag catalogs with labels and permission choices but no internal IDs', async () => {
  const mock = tagCatalogFetch();
  const client = new CongresClient(mock.fetcher, env);
  const project = await client.getTagCatalog({ module: 'project' });
  assert.deepEqual(project.groups, [{
    name: 'Área', order: 0, required: false, minRole: tagRoleOptions[0], multiple: false, recursive: false,
    tags: [{ name: 'Infraestrutura', order: 0 }],
  }]);
  assert.deepEqual(project.minRoleOptions, tagRoleOptions);
  assert(!('id' in project.groups[0]));
  const tasks = await client.getTagCatalog({ module: 'project_task' });
  assert.deepEqual(tasks, { module: 'project_task', minRoleOptions: tagRoleOptions, groups: [] });
  const reads = mock.calls.filter(({ url }) => url.pathname.startsWith('/tag/'));
  assert.deepEqual(reads.map(({ url, init }) => [url.pathname, init.method ?? 'GET']), [
    ['/tag/project-index', 'GET'], ['/tag/project-task-index', 'GET'],
  ]);
});

test('reads and manages both reference catalogs through synthetic reversible mutations', async () => {
  for (const catalog of ['event_types', 'person_roles'] as const) {
    const setup = referenceCatalogFetch(catalog);
    const client = new CongresClient(setup.fetcher, env);
    try {
      const listed = await client.getReferenceCatalog({ catalog });
      assert.deepEqual(listed, { catalog, items: ['Reunião sintética', 'Evento em uso'] });

      const created = await client.manageReferenceCatalog({ action: 'create', catalog, name: 'Temporary reference', confirm: true });
      assert.deepEqual(created, { action: 'create', catalog, name: 'Temporary reference', verified: true });
      const renamed = await client.manageReferenceCatalog({ action: 'rename', catalog, name: 'Temporary reference', newName: 'Temporary renamed reference', confirm: true });
      assert.deepEqual(renamed, { action: 'rename', catalog, name: 'Temporary renamed reference', verified: true });
      await assert.rejects(() => client.manageReferenceCatalog({ action: 'delete', catalog, name: 'Evento em uso', confirm: true }), /currently in use/);
      const deleted = await client.manageReferenceCatalog({ action: 'delete', catalog, name: 'Temporary renamed reference', confirm: true });
      assert.deepEqual(deleted, { action: 'delete', catalog, name: 'Temporary renamed reference', verified: true });

      const renamedOriginal = await client.manageReferenceCatalog({ action: 'rename', catalog, name: 'Reunião sintética', newName: 'Temporary renamed original', confirm: true });
      assert.deepEqual(renamedOriginal, { action: 'rename', catalog, name: 'Temporary renamed original', verified: true });
      await client.manageReferenceCatalog({ action: 'rename', catalog, name: 'Temporary renamed original', newName: 'Reunião sintética', confirm: true });
    } finally {
      setup.restore();
    }
    assert.deepEqual(setup.items.map(({ id, name, count }) => ({ id, name, count })), [
      { id: 3, name: 'Reunião sintética', count: 0 },
      { id: 4, name: 'Evento em uso', count: 1 },
    ]);
  }
});

test('reference catalog changes require explicit confirmation before authentication or writes', async () => {
  const setup = referenceCatalogFetch('event_types');
  await assert.rejects(() => new CongresClient(setup.fetcher, env).manageReferenceCatalog({
    action: 'create', catalog: 'event_types', name: 'No approval', confirm: false,
  } as never), CongresError);
  assert.equal(setup.calls.length, 0);
});

test('reads a minimized routine catalog and applies reversible fixture-only routine mutations', async () => {
  const mock = routineFetch();
  const client = new CongresClient(mock.fetcher, env);
  try {
    assert.deepEqual(await client.getRoutines(), {
      routines: [{ name: 'Synthetic routine', active: true, shared: false, itemCount: 0, assigneeCount: 0 }],
    });
    const created = await client.manageRoutines({ action: 'create', routineName: 'Synthetic routine created', confirm: true });
    assert.deepEqual(created, { action: 'create', routineName: 'Synthetic routine created', verified: true, updatedFields: ['name'] });
    const renamed = await client.manageRoutines({ action: 'update', routineName: 'Synthetic routine', newName: 'Synthetic routine renamed', active: false, shared: true, confirm: true });
    assert.deepEqual(renamed, { action: 'update', routineName: 'Synthetic routine renamed', verified: true, updatedFields: ['name', 'active', 'shared'] });
    const deleted = await client.manageRoutines({ action: 'delete', routineName: 'Synthetic routine renamed', confirm: true });
    assert.deepEqual(deleted, { action: 'delete', routineName: 'Synthetic routine renamed', verified: true, updatedFields: [] });
    assert.deepEqual(mock.routines.map(({ name }) => name), ['Synthetic routine created']);
    const createdPost = mock.calls.find(({ url, init }) => url.pathname === '/task/routine/create' && init.method === 'POST');
    assert(createdPost);
    assert.equal(createdPost.url.searchParams.get('scope_id'), '123');
    assert.equal(createdPost.init.body, '{}');
  } finally {
    mock.restore();
  }
  assert.deepEqual(mock.routines, mock.original);
});

test('routine mutations require explicit confirmation before authentication or writes', async () => {
  const mock = routineFetch();
  await assert.rejects(() => new CongresClient(mock.fetcher, env).manageRoutines({
    action: 'delete', routineName: 'Synthetic routine', confirm: false as never,
  }));
  assert.equal(mock.calls.length, 0);
  assert.deepEqual(mock.routines, mock.original);
});

test('maps all seven observed global project tag actions with exact names and post-write read-back', async (t) => {
  const cases: Array<{ name: string; input: ProjectTagCatalogMutationInput; expected: string[] }> = [
    { name: 'create_group', input: { action: 'create_group', groupName: 'Novo Grupo', required: false, multiple: false, minRole: tagRoleOptions[0], recursive: false, confirm: true }, expected: ['/tag/create-group', '/tag/update-group'] },
    { name: 'update_group', input: { action: 'update_group', groupName: 'Área', required: true, multiple: true, minRole: tagRoleOptions[1], recursive: true, confirm: true }, expected: ['/tag/update-group'] },
    { name: 'delete_group', input: { action: 'delete_group', groupName: 'Área', confirm: true }, expected: ['/tag/delete-group'] },
    { name: 'reorder_group', input: { action: 'reorder_group', groupName: 'Área', orderedGroupNames: ['Área'], confirm: true }, expected: ['/tag/re-order'] },
    { name: 'create_tag', input: { action: 'create_tag', groupName: 'Área', tagName: 'Nova opção', confirm: true }, expected: ['/tag/create'] },
    { name: 'update_tag', input: { action: 'update_tag', groupName: 'Área', tagName: 'Infraestrutura', newName: 'Infraestrutura nova', confirm: true }, expected: ['/tag/update'] },
    { name: 'delete_tag', input: { action: 'delete_tag', groupName: 'Área', tagName: 'Infraestrutura', confirm: true }, expected: ['/tag/delete'] },
  ];
  for (const item of cases) await t.test(item.name, async () => {
    const mock = tagCatalogFetch();
    const result = await new CongresClient(mock.fetcher, env).manageProjectTagCatalog(item.input);
    assert.equal(result.action, item.input.action);
    assert.equal(result.verified, true);
    const writes = mock.calls.filter(({ url, init }) => url.pathname.startsWith('/tag/') && init.method === 'POST');
    assert.deepEqual(writes.map(({ url }) => url.pathname), item.expected);
    assert(writes.every(({ init }) => new Headers(init.headers).get('x-csrf-token') === 'csrf-fixture-123'));
  });
});

test('requires explicit confirmation before any tag catalog mutation request', async () => {
  const mock = tagCatalogFetch();
  await assert.rejects(() => new CongresClient(mock.fetcher, env).manageProjectTagCatalog({
    action: 'delete_tag', groupName: 'Área', tagName: 'Infraestrutura', confirm: false as never,
  }));
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname.startsWith('/tag/') && init.method === 'POST').length, 0);
});

test('rejects ambiguous, missing or mismatched task titles before exposing details', async () => {
  const duplicate = '<table><tr><td><a href="/task/task/view?id=42">Synthetic task</a></td><td>Project</td><td>Em andamento</td></tr><tr><td><a href="/task/task/view?id=43">Synthetic task</a></td><td>Project</td><td>Em andamento</td></tr></table>';
  const duplicateMock = authenticatedFetch(duplicate, '/task/task/index');
  await assert.rejects(new CongresClient(duplicateMock.fetcher, env).getTaskDetails({ taskName: 'Synthetic task' }), /More than one task/);
  assert.equal(duplicateMock.calls.some(({ url }) => url.pathname === '/task/task/view'), false);

  const missingMock = authenticatedFetch('<table></table>', '/task/task/index');
  await assert.rejects(new CongresClient(missingMock.fetcher, env).getTaskDetails({ taskName: 'Synthetic task' }), /No visible task/);

  const mismatchedMock = authenticatedFetch(taskDetailsListHtml, '/task/task/index', {
    extraPages: {
      '/task/task/view': '<h2 class="modal-title">Synthetic task</h2>',
      '/task/task/update': '<form method="post" action="/task/task/update?id=42"><input name="Task[name]" value="Another task"></form>',
    },
  });
  await assert.rejects(new CongresClient(mismatchedMock.fetcher, env).getTaskDetails({ taskName: 'Synthetic task' }), /missing a required field or belongs to another title/);
});

test('searches observed project list and maps verified status and priority labels', async () => {
  const mock = authenticatedFetch(projectHtml, '/project/project/index');
  const result = await new CongresClient(mock.fetcher, env).searchProjects({ query: 'Synthetic', status: 'in_progress', tagId: '123', page: 1 });
  assert.deepEqual(result, {
    page: 1,
    count: 1,
    hasMore: true,
    totalCount: null,
    items: [{ id: '7', name: 'Synthetic project', year: 2025, status: 'in_progress', priority: 'high', sector: 'GAB' }],
  });
  const url = mock.calls.at(-1)!.url;
  assert.equal(url.searchParams.get('ProjectSearch[search]'), 'Synthetic');
  assert.equal(url.searchParams.get('ProjectSearch[status][]'), '2');
  assert.equal(url.searchParams.get('ProjectSearch[searchTags][]'), '123');
  assert.equal(url.searchParams.get('per-page'), '10');
  assert.equal(result.items[0].sector, 'GAB');
  assert.equal(JSON.stringify(result).includes('132'), false);
});

test('resolves a sector label from the live filter and combines it with project search filters', async () => {
  const fixture = projectSectorSearchFetch();
  const result = await new CongresClient(fixture.fetcher, env).searchProjects({
    query: 'Synthetic', status: 'in_progress', tagId: '123', sector: ' gAb ', page: 2,
  });
  const [filterRead, search] = fixture.calls.filter((call) => call.url.pathname === '/project/project/index');
  assert.equal(filterRead.url.search, '');
  assert.equal(filterRead.init.method ?? 'GET', 'GET');
  assert.equal(search.url.searchParams.get('ProjectSearch[scope_id][]'), '132');
  assert.equal(search.url.searchParams.get('ProjectSearch[search]'), 'Synthetic');
  assert.equal(search.url.searchParams.get('ProjectSearch[status][]'), '2');
  assert.equal(search.url.searchParams.get('ProjectSearch[searchTags][]'), '123');
  assert.equal(search.url.searchParams.get('page'), '2');
  assert.equal(result.items[0].sector, 'GAB');
  assert(fixture.calls.filter((call) => call.url.pathname === '/project/project/index').every((call) => (call.init.method ?? 'GET') === 'GET'));
});

test('allows sector-only project search and resolves the current label instead of exposing its id', async () => {
  const bancoHtml = projectHtml.replace('ProjectSearch[scope_id]=132', 'ProjectSearch[scope_id]=148').replace('>GAB</a>', '>Banco de Projetos</a>');
  const fixture = projectSectorSearchFetch(undefined, bancoHtml);
  const result = await new CongresClient(fixture.fetcher, env).searchProjects({ sector: 'Banco de Projetos', page: 1 });
  const search = fixture.calls.find((call) => call.url.pathname === '/project/project/index' && call.url.searchParams.has('ProjectSearch[scope_id][]'))!;
  assert.equal(search.url.searchParams.get('ProjectSearch[scope_id][]'), '148');
  assert.equal(search.url.searchParams.has('ProjectSearch[search]'), false);
  assert.equal(result.items[0].sector, 'Banco de Projetos');
  assert.equal(JSON.stringify(result).includes('148'), false);
});

test('resolves a manager label from the live project filter and sends its current id', async () => {
  const fixture = projectSectorSearchFetch();
  const result = await new CongresClient(fixture.fetcher, env).searchProjects({
    query: 'Synthetic', status: 'in_progress', manager: ' Hecson Rodovalho Faria ', page: 1,
  });
  const search = fixture.calls.find((call) => call.url.searchParams.has('ProjectSearch[user_id][]'))!;
  assert.equal(search.url.searchParams.get('ProjectSearch[user_id][]'), '21');
  assert.equal(search.url.searchParams.get('ProjectSearch[search]'), 'Synthetic');
  assert.equal(search.url.searchParams.get('ProjectSearch[status][]'), '2');
  assert.equal(result.items[0].sector, 'GAB');
  assert.equal(JSON.stringify(result).includes('21'), false);
});

test('combines manager and sector project filters in one read-only search', async () => {
  const fixture = projectSectorSearchFetch();
  await new CongresClient(fixture.fetcher, env).searchProjects({
    sector: 'Banco de Projetos', manager: 'Alberto da S. Mercado', page: 1,
  });
  const search = fixture.calls.find((call) => call.url.searchParams.has('ProjectSearch[user_id][]'))!;
  assert.equal(search.url.searchParams.get('ProjectSearch[scope_id][]'), '148');
  assert.equal(search.url.searchParams.get('ProjectSearch[user_id][]'), '22');
});

test('rejects unavailable or ambiguous project managers before issuing a filtered search', async () => {
  const cases = [
    { options: '<select name="ProjectSearch[user_id][]"><option value="21">Hecson Rodovalho Faria</option><option value="22">Hecson Rodovalho Faria</option></select>', manager: 'Hecson Rodovalho Faria', expected: /ambiguous/ },
    { options: '<select name="ProjectSearch[user_id][]"><option value="21">Hecson Rodovalho Faria</option></select>', manager: 'Unknown manager', expected: /not available/ },
  ] as const;
  for (const item of cases) {
    const fixture = projectSectorSearchFetch(item.options);
    await assert.rejects(
      new CongresClient(fixture.fetcher, env).searchProjects({ manager: item.manager, page: 1 }),
      item.expected,
    );
    assert.equal(fixture.calls.some((call) => call.url.searchParams.has('ProjectSearch[user_id][]')), false);
  }
});

test('rejects missing or ambiguous project sectors before issuing a filtered search', async () => {
  const cases = [
    { options: '<select name="ProjectSearch[scope_id][]"><option value="132">GAB</option><option value="133">GAB</option></select>', sector: 'GAB', expected: /ambiguous/ },
    { options: '<select name="ProjectSearch[scope_id][]"><option value="132">GAB</option></select>', sector: 'Unknown sector', expected: /not available/ },
  ] as const;
  for (const item of cases) {
    const fixture = projectSectorSearchFetch(item.options);
    await assert.rejects(
      new CongresClient(fixture.fetcher, env).searchProjects({ sector: item.sector, page: 1 }),
      item.expected,
    );
    assert.equal(fixture.calls.some((call) => call.url.searchParams.has('ProjectSearch[scope_id][]')), false);
  }
});

test('reads bounded work views through fixed GET routes and omits internal record IDs', async () => {
  const views = [
    { view: 'my_tasks', path: '/task/task/mine', html: taskHtml, kind: 'tasks', title: 'Synthetic task' },
    { view: 'user_tasks', path: '/user/task', html: taskHtml, kind: 'tasks', title: 'Synthetic task' },
    { view: 'user_projects', path: '/user/project', html: projectHtml, kind: 'projects', title: 'Synthetic project' },
    { view: 'project_boards', path: '/project/project/boards', html: projectHtml, kind: 'projects', title: 'Synthetic project' },
    { view: 'project_dashboard', path: '/project/project/dashboard', html: projectHtml, kind: 'projects', title: 'Synthetic project' },
    { view: 'task_boards', path: '/task/task/boards', html: taskHtml, kind: 'tasks', title: 'Synthetic task' },
    { view: 'task_calendar', path: '/task/task/calendar', html: taskHtml, kind: 'tasks', title: 'Synthetic task' },
    { view: 'task_dashboard', path: '/task/task/dashboard', html: taskHtml, kind: 'tasks', title: 'Synthetic task' },
  ] as const;
  for (const item of views) {
    const fixture = authenticatedFetch(item.html, item.path, { homePage: item.path === '/task/task/mine' ? item.html : authenticatedPage });
    const result = await new CongresClient(fixture.fetcher, env).getWorkView({ view: item.view, limit: 1 });
    assert.equal(result.view, item.view);
    assert.equal(result.kind, item.kind);
    assert.equal(result.count, 1);
    assert.equal(result.items[0].title, item.title);
    if (item.kind === 'projects') assert.equal(result.items[0].sector, 'GAB');
    assert.equal('id' in result.items[0], false);
    assert(fixture.calls.filter((call) => call.url.pathname === item.path).every((call) => (call.init.method ?? 'GET') === 'GET'));
  }
});

test('reads seven fixed page structures without returning table row values or CSRF', async () => {
  const html = '<title>Reference Structure</title><h1>Calendar access levels</h1><form><input name="_csrf" value="secret-token"><select name="CalendarConfig[level]"><option value="42">Private</option></select></form><table><thead><tr><th>Level</th><th>Description</th></tr></thead><tbody><tr><td>Private</td><td>Private row content</td></tr></tbody></table>';
  const pages = [
    ['calendars', '/client/view-calendars-structure'], ['panels', '/client/view-panel-structure'],
    ['user_calendar', '/user/calendar'], ['user_directory', '/user/index'],
    ['user_performance', '/user/performance'], ['routine_view', '/task/routine/view'],
    ['model_performance', '/performance/model/dashboard'],
  ] as const;
  for (const [kind, path] of pages) {
    const fixture = authenticatedFetch(html, path);
    const result = await new CongresClient(fixture.fetcher, env).getPageStructure({ kind });
    assert.deepEqual(result, {
      kind,
      title: 'Reference Structure',
      headings: kind === 'calendars' || kind === 'panels' ? ['Calendar access levels'] : [],
      tables: [{ columns: ['Level', 'Description'], rowCount: 1 }],
      formFields: ['CalendarConfig[level]'],
    });
    assert.equal(JSON.stringify(result).includes('Private row content'), false);
    assert.equal(JSON.stringify(result).includes('secret-token'), false);
    assert(fixture.calls.filter((call) => call.url.pathname === path).every((call) => (call.init.method ?? 'GET') === 'GET'));
  }
});

test('allows a bounded large performance page and still returns structure only', async () => {
  const html = `<title>Model performance</title><table><tr><th>Metric</th></tr><tr><td>Private model value</td></tr></table><script>${'x'.repeat(1_500_001)}</script>`;
  const fixture = authenticatedFetch(html, '/performance/model/dashboard');
  const result = await new CongresClient(fixture.fetcher, env).getPageStructure({ kind: 'model_performance' });
  assert.deepEqual(result, {
    kind: 'model_performance',
    title: 'Model performance',
    headings: [],
    tables: [{ columns: ['Metric'], rowCount: 1 }],
    formFields: [],
  });
  assert.equal(JSON.stringify(result).includes('Private model value'), false);
  assert(fixture.calls.filter((call) => call.url.pathname === '/performance/model/dashboard').every((call) => (call.init.method ?? 'GET') === 'GET'));
});

test('reads only distinct template names from the authenticated email template list', async () => {
  const html = '<table><tr><td><a href="/mail-template/view?id=17">Task response (#17)</a></td></tr><tr><td><a data-url="/mail-template/view?id=19">Task response (#19)</a></td></tr><tr><td><a href="/mail-template/view?id=20">Closure notice</a></td></tr></table>';
  const fixture = authenticatedFetch(html, '/mail-template/task');
  const result = await new CongresClient(fixture.fetcher, env).getMailTemplates();
  assert.deepEqual(result, { templates: ['Task response', 'Closure notice'] });
  assert.equal(JSON.stringify(result).includes('id'), false);
  assert(fixture.calls.filter((call) => call.url.pathname === '/mail-template/task').every((call) => (call.init.method ?? 'GET') === 'GET'));
});

test('strips the observed project id and date suffix from the displayed title', async () => {
  const html = '<table><tr><td><a href="/project/project/view?id=53">Synthetic Project - TESTE | #53 | 01/01/2025 - 31/12/2025</a></td><td>2025</td><td>Em andamento</td><td>Alta</td></tr></table>';
  const mock = authenticatedFetch(html, '/project/project/index');
  const result = await new CongresClient(mock.fetcher, env).searchProjects({ query: 'Synthetic Project - TESTE', page: 1 });
  assert.equal(result.items[0].id, '53');
  assert.equal(result.items[0].name, 'Synthetic Project - TESTE');
});

test('accepts zero-padded project IDs in list and detail, then resolves the exact title by search', async () => {
  const title = 'Pavimentação da Rua Synthetic — Trecho 1';
  const mock = projectUpdateFetch({ projectId: '85', displayedProjectId: '085', currentName: title });
  const client = new CongresClient(mock.fetcher, env);

  const search = await client.searchProjects({ query: title, page: 1 });
  assert.equal(search.count, 1);
  assert.equal(search.items[0].id, '85');
  assert.equal(search.items[0].name, title);

  const details = await client.getProjectDetails({ id: '85' });
  assert.equal(details.id, '85');
  assert.equal(details.name, title);

  const fields = await client.getProjectTagFields({ projectName: title });
  assert.equal(fields.projectName, title);
  assert.equal(fields.groups.length, 6);
  assert.equal(mock.calls.some(({ url, init }) => url.pathname.startsWith('/project/project/') && init.method === 'POST'), false);
});

test('reads the title, description and selected manager from project detail and edit GETs', async () => {
  const mock = projectDetailsFetch();
  const result = await new CongresClient(mock.fetcher, env).getProjectDetails({ id: '7' });
  assert.deepEqual(result, {
    id: '7', name: 'Synthetic project', description: 'Safe synthetic description First step',
    descriptionHtml: '<p>Safe synthetic description</p><ol><li>First step</li></ol>', sector: 'GAB', managerName: 'Hecson Rodovalho Faria',
  });
  const requests = mock.calls.filter(({ url }) => ['/project/project/view', '/project/project/update'].includes(url.pathname));
  assert.deepEqual(requests.map(({ url }) => url.pathname), ['/project/project/view', '/project/project/update']);
  assert(requests.every(({ init }) => (init.method ?? 'GET') === 'GET' && init.body === undefined));
});

test('lists project attachment metadata and widget limits without following file links', async () => {
  const mock = projectUpdateFetch({ fileAttachments: [{ id: '59', name: 'fixture.txt', bytes: new TextEncoder().encode('synthetic') }] });
  const result = await new CongresClient(mock.fetcher, env).getProjectFiles({ projectId: '7' });
  assert.deepEqual(result.files, [{ id: '59', displayName: 'fixture TXT', sizeBytes: 9, previewType: 'text' }]);
  assert.deepEqual(result.acceptedExtensions, ['txt', 'pdf', 'png']);
  assert.equal(result.maxFileSizeKB, 102400);
  assert.equal(result.maxFileCount, 100);
  assert.equal(result.mcpTransferLimitBytes, 2_500_000);
  assert.equal(mock.calls.some(({ url }) => url.pathname === '/attachment/view'), false);
  assert(mock.calls.filter(({ url }) => ['/project/project/view', '/project/project/update'].includes(url.pathname))
    .every(({ init }) => (init.method ?? 'GET') === 'GET'));
});

test('downloads one validated project attachment and rejects an ID from another project', async () => {
  const bytes = new TextEncoder().encode('synthetic project attachment');
  const mock = projectUpdateFetch({ fileAttachments: [{ id: '59', name: 'fixture.txt', bytes }] });
  const client = new CongresClient(mock.fetcher, env);
  const result = await client.downloadProjectFile({ projectId: '7', fileId: '59' });
  assert.deepEqual(Buffer.from(result.bytes), Buffer.from(bytes));
  assert.equal(result.fileName, 'fixture.txt');
  assert.equal(result.mimeType, 'text/plain');
  const download = mock.calls.find(({ url }) => url.pathname === '/attachment/view');
  assert.equal(download?.url.searchParams.get('id'), '59');
  assert.equal(download?.url.searchParams.get('sh'), 'fixture-59');
  const callsBeforeForeignId = mock.calls.length;
  await assert.rejects(client.downloadProjectFile({ projectId: '7', fileId: '60' }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(mock.calls.slice(callsBeforeForeignId).some(({ url }) => url.pathname === '/attachment/view'), false);
});

test('uploads one allowed project file as multipart and confirms its bytes by read-back', async () => {
  const bytes = new TextEncoder().encode('MCP file transfer test');
  const mock = projectUpdateFetch();
  const result = await new CongresClient(mock.fetcher, env).uploadProjectFile({
    projectId: '7', fileName: 'mcp-file-probe.txt', contentBase64: Buffer.from(bytes).toString('base64'), mimeType: 'text/plain', confirm: true,
  });
  assert.deepEqual(result, { projectId: '7', projectName: updateProjectName, fileId: '100', fileName: 'mcp-file-probe.txt', displayName: 'mcp-file-probe TXT', sizeBytes: bytes.byteLength, uploaded: true, verified: true });
  const uploadCalls = mock.calls.filter(({ url, init }) => url.pathname === '/attachment/upload' && init.method === 'POST');
  assert.equal(uploadCalls.length, 1);
  assert.equal(uploadCalls[0].url.origin, 'https://imbituba.congres.com.br');
  const uploadHeaders = new Headers(uploadCalls[0].init.headers);
  assert.equal(uploadHeaders.get('accept'), 'application/json, text/javascript, */*; q=0.01');
  assert.equal(uploadHeaders.get('x-requested-with'), 'XMLHttpRequest');
  const fileRead = mock.calls.find(({ url }) => url.pathname === '/attachment/view');
  assert.equal(fileRead?.url.searchParams.get('id'), result.fileId);
  assert.equal(mock.calls.some(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST'), false);
});

test('uploads from a temporary public HTTPS source with no host environment variable', async () => {
  const bytes = Buffer.from('temporary public source bytes');
  const mock = projectUpdateFetch();
  let requestedAddress = '';
  const transport = {
    resolveIpv4: async (hostname: string) => {
      assert.equal(hostname, 'files.example.com');
      return ['93.184.216.34'];
    },
    request: async (url: URL, address: string) => {
      assert.equal(url.href, 'https://files.example.com/mcp-file-probe.txt?sig=temporary');
      requestedAddress = address;
      const response = Readable.from([bytes]) as IncomingMessage;
      Object.assign(response, {
        statusCode: 200,
        headers: { 'content-type': 'text/plain', 'content-length': String(bytes.byteLength) },
      });
      return response;
    },
  };
  const client = new CongresClient(mock.fetcher, env, transport);
  const result = await client.uploadProjectFile({
    projectId: '7', fileName: 'mcp-file-probe.txt', sourceUrl: 'https://files.example.com/mcp-file-probe.txt?sig=temporary', confirm: true,
  });
  assert.equal(requestedAddress, '93.184.216.34');
  assert.equal(result.sizeBytes, bytes.byteLength);
  assert.equal(result.verified, true);
  const readBack = await client.downloadProjectFile({ projectId: '7', fileId: result.fileId });
  assert.deepEqual(Buffer.from(readBack.bytes), bytes);
});

test('rejects private IPv4 address classes and URL literals before opening a session', async () => {
  for (const address of ['0.1.2.3', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.1.1', '172.16.0.1', '192.168.1.1', '198.18.0.1', '224.0.0.1', '255.255.255.255']) {
    assert.equal(isPublicIpv4Address(address), false, address);
  }
  assert.equal(isPublicIpv4Address('93.184.216.34'), true);
  let calls = 0;
  const client = new CongresClient(async () => { calls++; return reply(); }, env);
  await assert.rejects(client.uploadProjectFile({ projectId: '7', fileName: 'file.txt', sourceUrl: 'https://127.0.0.1/file.txt', confirm: true }), CongresError);
  assert.equal(calls, 0);
});

test('rejects a private DNS answer before requesting file bytes or posting an upload', async () => {
  const mock = projectUpdateFetch();
  let sourceRequests = 0;
  const transport = {
    resolveIpv4: async () => ['93.184.216.34', '192.168.1.1'],
    request: async () => { sourceRequests++; throw new Error('A blocked source must never be requested.'); },
  };
  await assert.rejects(
    new CongresClient(mock.fetcher, env, transport).uploadProjectFile({
      projectId: '7', fileName: 'file.txt', sourceUrl: 'https://files.example.com/file.txt', confirm: true,
    }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
  assert.equal(sourceRequests, 0);
  assert.equal(mock.calls.some(({ url, init }) => url.pathname === '/attachment/upload' && init.method === 'POST'), false);
});

test('rejects duplicate attachment names and unsupported file types before upload', async () => {
  const mock = projectUpdateFetch({ fileAttachments: [{ id: '59', name: 'existing.txt', bytes: new TextEncoder().encode('existing') }] });
  const client = new CongresClient(mock.fetcher, env);
  const contentBase64 = Buffer.from('synthetic').toString('base64');
  await assert.rejects(client.uploadProjectFile({ projectId: '7', fileName: 'existing.txt', contentBase64, confirm: true }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract');
  await assert.rejects(client.uploadProjectFile({ projectId: '7', fileName: 'unsupported.exe', contentBase64, confirm: true }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract');
  assert.equal(mock.calls.some(({ url, init }) => url.pathname === '/attachment/upload' && init.method === 'POST'), false);
});

test('returns safe rich project HTML and strips executable elements and attributes', async () => {
  const detailHtml = projectDetailHtml.replace(
    '<p>Safe synthetic description</p>',
    '<p style="color: #c00; position: fixed" onclick="run()">Red text</p><script>steal()</script>',
  );
  const mock = projectDetailsFetch(detailHtml);
  const result = await new CongresClient(mock.fetcher, env).getProjectDetails({ id: '7' });
  assert.equal(result.description, 'Red text First step');
  assert.equal(result.descriptionHtml, '<p style="color: #c00">Red text</p><ol><li>First step</li></ol>');
  assert.equal(result.managerName, 'Hecson Rodovalho Faria');
});

test('rejects a project detail page whose displayed id differs from the requested id', async () => {
  const mock = authenticatedFetch(projectDetailHtml.replace('(#7)', '(#125)'), '/project/project/view');
  await assert.rejects(
    new CongresClient(mock.fetcher, env).getProjectDetails({ id: '7' }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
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
    projectId: '7',
    projectName: updateProjectName,
    status: 'not_started',
    verified: true,
    updatedFields: ['status', 'description.extension', 'description.pista', 'description.sidewalk', 'description.pavingType', 'description.neighborhood', 'description.designer'],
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
  assert.match(fields.get('Project[body]')!, /Status: EM ELABORAÇÃO - Prazo de entrega: Aguardando/);
  assert.doesNotMatch(fields.get('Project[body]')!, /180m|Paes Leme/);
  assert(mock.calls.some(({ url, init }) => url.pathname === '/project/project/view' && (init.method ?? 'GET') === 'GET'));
  assert(mock.calls.some(({ url }) => url.pathname === '/project/project/index'));
});

test('changes a Banco de Projetos manager by ID and verifies the assignment and unchanged scope', async () => {
  const mock = projectUpdateFetch({ projectId: '148', currentName: 'Banco de Projetos - Synthetic', currentManagerId: '22', currentScopeId: '148' });
  const result = await new CongresClient(mock.fetcher, env).updateProject({ projectId: '148', manager: 'Hecson Rodovalho Faria' });
  assert.equal(result.verified, true);
  assert.deepEqual(result.updatedFields, ['manager']);
  assert.equal(mock.postedFields?.get('Project[user_id]'), '21');
  assert.equal(mock.postedFields?.get('Project[scope_id]'), '148');
  assert.equal(mock.currentManagerId, '21');
  assert.equal(mock.currentScopeId, '148');
  const details = await new CongresClient(mock.fetcher, env).getProjectDetails({ id: '148' });
  assert.equal(details.managerName, 'Hecson Rodovalho Faria');
});

test('transfers a project to Banco de Projetos with Hecson by ID and preserves the submitted form data', async () => {
  const mock = projectUpdateFetch({ projectId: '85', currentName: 'Rua Marcelino - Synthetic' });
  const result = await new CongresClient(mock.fetcher, env).updateProject({
    projectId: '85', manager: 'Hecson Rodovalho Faria', scope: 'Banco de Projetos',
  });
  assert.deepEqual(result, {
    projectId: '85', projectName: 'Rua Marcelino - Synthetic', status: 'draft', verified: true,
    updatedFields: ['manager', 'scope'],
  });
  assert.equal(mock.currentManagerId, '21');
  assert.equal(mock.currentScopeId, '148');
  assert.equal(mock.postedFields?.get('Project[user_id]'), '21');
  assert.equal(mock.postedFields?.get('Project[scope_id]'), '148');
  assert.equal(mock.postedFields?.get('Project[body]'), originalProjectBody);
  assert.equal(mock.postedFields?.get('Project[priority]'), '1');
  assert.equal(mock.postedFields?.get('Project[address]'), 'Rua João Matta de Souza');
  assert.equal(mock.postedFields?.has('Attachment[files][]'), false);
  assert.equal(mock.postedFields?.get('TagGroup[5][inputTags]'), '89');
  assert.equal(mock.postedFields?.get('TagGroup[4][inputTags]'), '291');
  assert.deepEqual(mock.postedFields?.getAll('TagGroup[7][inputTags][]'), ['91']);
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST').length, 1);
  assert.equal(mock.calls.some(({ url }) => /document|attachment|task\/task\/(?:update|delete)/.test(url.pathname)), false);
});

test('changes only the project scope when the current manager is permitted and verifies both assignment fields', async () => {
  const mock = projectUpdateFetch({ currentManagerId: '19', currentScopeId: '2' });
  const result = await new CongresClient(mock.fetcher, env).updateProject({ projectId: '7', scope: 'Planejamento' });
  assert.deepEqual(result.updatedFields, ['scope']);
  assert.equal(result.verified, true);
  assert.equal(mock.currentManagerId, '19');
  assert.equal(mock.currentScopeId, '3');
  assert.equal(mock.postedFields?.get('Project[user_id]'), '19');
  assert.equal(mock.postedFields?.get('Project[scope_id]'), '3');
});

test('rejects unavailable scopes and enforces Hecson for the Banco destination before POST', async () => {
  const unavailable = projectUpdateFetch({ currentManagerId: '19', currentScopeId: '2' });
  await assert.rejects(
    new CongresClient(unavailable.fetcher, env).updateProject({ projectId: '7', scope: 'Banco de Projetos' }),
    /requested scope is not one unique option/,
  );
  assert.equal(unavailable.calls.some(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST'), false);

  const wrongBankManager = projectUpdateFetch({ currentManagerId: '22', currentScopeId: '148' });
  await assert.rejects(
    new CongresClient(wrongBankManager.fetcher, env).updateProject({ projectId: '7', scope: 'Banco de Projetos' }),
    /must use Hecson Rodovalho Faria/,
  );
  assert.equal(wrongBankManager.calls.some(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST'), false);
});

test('enforces Hecson and the current scope when changing Banco de Projetos managers', async () => {
  const albertoFixture = projectUpdateFetch({ currentManagerId: '21', currentScopeId: '148' });
  await assert.rejects(
    new CongresClient(albertoFixture.fetcher, env).updateProject({ projectId: '7', manager: 'Alberto da S. Mercado' }),
    /must use Hecson Rodovalho Faria/,
  );
  assert.equal(albertoFixture.calls.some(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST'), false);

  const scopeFixture = projectUpdateFetch({ currentManagerId: '19', currentScopeId: '2' });
  await assert.rejects(
    new CongresClient(scopeFixture.fetcher, env).updateProject({ projectId: '7', manager: 'Hecson Rodovalho Faria' }),
    /requested scope|not one unique option/,
  );
  assert.equal(scopeFixture.calls.some(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST'), false);
});

test('renames a project by id and verifies it when the new title already belongs to another project', async () => {
  const mock = projectUpdateFetch({
    projectId: '148',
    currentName: 'Banco de Projetos - Rua São Sebastião',
    otherProject: { id: '125', name: 'Rua São Sebastião' },
  });
  const client = new CongresClient(mock.fetcher, env);
  const change = { projectId: '148', newName: 'Rua São Sebastião' };
  const result = await client.updateProject(change);
  const repeated = await client.updateProject(change);

  assert.deepEqual(result, {
    projectId: '148',
    projectName: 'Rua São Sebastião',
    status: 'draft',
    verified: true,
    updatedFields: ['name'],
  });
  assert.deepEqual(repeated, result);
  assert.equal(mock.currentName, 'Rua São Sebastião');
  assert.equal(mock.otherProjectName, 'Rua São Sebastião');
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST').length, 1);
  const post = mock.calls.find(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST')!;
  assert.equal(post.url.searchParams.get('id'), '148');
  assert.equal(mock.postedFields?.get('Project[name]'), 'Rua São Sebastião');
  assert.equal(mock.calls.filter(({ url }) => url.pathname === '/project/project/index').length, 0);
  assert(mock.calls.filter(({ url }) => url.pathname === '/project/project/view' && url.searchParams.get('id') === '148').length >= 4);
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

test('creates, edits, clones, and deletes one exact synthetic project through observed forms', async () => {
  const mock = projectCrudFetch();
  const client = new CongresClient(mock.fetcher, env);
  const title = 'Synthetic CRUD project';
  const copyTitle = 'Synthetic CRUD project copy';

  await assert.rejects(
    client.createProject({
      projectName: title, description: 'Status: Em elaboração', startDate: '2026-11-27',
      manager: 'Project manager', scope: 'GAB', status: 'draft', priority: 'normal', confirm: false,
    } as never),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/create' && init.method === 'POST').length, 0);
  const options = await client.getProjectCreateFields({ manager: 'Project manager' });
  assert(options.managers.includes('Project manager'));
  assert(options.scopes?.includes('GAB'));
  assert.deepEqual(options.groups.map(({ name }) => name), ['Área', 'Tipo', 'Bairro', 'Vereador', 'Programa', 'Projetista']);

  const created = await client.createProject({
    projectName: title,
    description: 'Rua de teste.',
    startDate: '2026-11-27',
    manager: 'Project manager',
    scope: 'GAB',
    status: 'draft',
    priority: 'normal',
    groups: [
      { group: 'Tipo', tags: ['Edificação'] },
      { group: 'Bairro', tags: ['Village'] },
      { group: 'Projetista', tags: ['Amurel'] },
    ],
    confirm: true,
  });
  assert.deepEqual(created, { projectName: title, status: 'draft', priority: 'normal', verified: true });
  assert.equal(mock.createPost?.get('Project[body]'), 'Rua de teste.\nStatus: Em elaboração');
  assert.equal(mock.createPost?.get('Project[start]'), '27/11/2026');
  assert.equal(mock.createPost?.get('TagGroup[4][inputTags]'), '290');
  assert.deepEqual(mock.createPost?.getAll('TagGroup[16][inputTags][]'), ['339']);
  assert.equal(mock.createPost?.get('TagGroup[14][inputTags]'), '305');

  const updated = await client.updateProject({ projectName: title, status: 'not_started' });
  assert.equal(updated.verified, true);
  assert.equal(updated.status, 'not_started');

  const copied = await client.cloneProject({ projectName: title, copyName: copyTitle, confirm: true });
  assert.deepEqual(copied, { sourceProjectName: title, projectName: copyTitle, status: 'not_started', verified: true });
  for (const flag of ['withAttachments', 'withTaskAttachments', 'withTaskWeight', 'withTaskToPanel']) {
    assert.deepEqual(mock.clonePost?.getAll(`CloneForm[${flag}]`), ['0']);
  }
  assert.equal(mock.projects.get('701')?.name, title);
  assert.equal(mock.projects.get('701')?.status, 'not_started');
  assert.equal(mock.projects.get('702')?.name, copyTitle);
  assert.equal(mock.projects.get('702')?.status, 'not_started');

  assert.deepEqual(await client.deleteProject({ projectName: copyTitle, confirm: true }), {
    projectName: copyTitle, deleted: true, verified: true,
  });
  assert.deepEqual(await client.deleteProject({ projectName: title, confirm: true }), {
    projectName: title, deleted: true, verified: true,
  });
  assert.equal(mock.projects.size, 0);
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/delete' && init.method === 'POST').length, 2);
});

test('requires Hecson as the manager for every new Banco de Projetos type', async () => {
  const rejected = projectCrudFetch();
  await assert.rejects(
    new CongresClient(rejected.fetcher, env).createProject({
      projectName: 'Synthetic Banco project - rejected', description: 'Description', startDate: '2026-11-27',
      manager: 'Alberto da S. Mercado', scope: 'Banco de Projetos', status: 'draft', priority: 'normal',
      groups: [{ group: 'Tipo', tags: ['Pavimentação'] }], confirm: true,
    }),
    /must use Hecson Rodovalho Faria/,
  );
  assert.equal(rejected.calls.some(({ url, init }) => url.pathname === '/project/project/create' && init.method === 'POST'), false);

  const accepted = projectCrudFetch();
  const result = await new CongresClient(accepted.fetcher, env).createProject({
    projectName: 'Synthetic Banco project - accepted', description: 'Description', startDate: '2026-11-27',
    manager: 'Hecson Rodovalho Faria', scope: 'Banco de Projetos', status: 'draft', priority: 'normal',
    groups: [{ group: 'Tipo', tags: ['Edificação'] }], confirm: true,
  });
  assert.equal(result.verified, true);
  assert.equal(accepted.createPost?.get('Project[user_id]'), '21');
  assert.equal(accepted.createPost?.get('Project[scope_id]'), '148');
  assert.deepEqual(accepted.createPost?.getAll('TagGroup[4][inputTags]'), ['290']);
});

test('creates a project with formatted HTML while retaining safe colors, spacing and list structure', async () => {
  const mock = projectCrudFetch();
  const rich = '<h3 style="color: #123456; margin-bottom: 8px">Escopo do projeto</h3><p><strong>Rua Exemplo</strong> <span style="background-color: #ffe066; color: #c00; position: fixed" onclick="run()">destacada</span></p><ol><li>Extensão: 100m</li></ol><hr><script>steal()</script>';
  const result = await new CongresClient(mock.fetcher, env).createProject({
    projectName: 'Rich HTML project',
    descriptionHtml: rich,
    startDate: '2026-11-27',
    manager: 'Project manager',
    scope: 'GAB',
    status: 'draft',
    priority: 'normal',
    confirm: true,
  });
  const saved = mock.createPost?.get('Project[body]') ?? '';
  assert.equal(result.verified, true);
  assert.match(saved, /<h3 style="color: #123456; margin-bottom: 8px">Escopo do projeto<\/h3>/);
  assert.match(saved, /<span style="background-color: #ffe066; color: #c00">destacada<\/span>/);
  assert.match(saved, /<ol><li>Extensão: 100m<\/li><\/ol><hr>/);
  assert.match(saved, /<p>Status: Em elaboração<\/p>$/);
  assert.doesNotMatch(saved, /<script|onclick|position:|steal\(\)/);
  assert.equal(mock.projects.get('701')?.body, saved);
});

test('replaces and verifies formatted project HTML even when only its styles change', async () => {
  const mock = projectUpdateFetch({ originalBody: '<p style="color: #000">Same text</p>' });
  const result = await new CongresClient(mock.fetcher, env).updateProject({
    projectId: '7',
    descriptionHtml: '<p style="color: rgb(255, 0, 0); margin-top: 12px">Same text</p>',
  });
  assert.deepEqual(result.updatedFields, ['description']);
  assert.equal(result.verified, true);
  assert.equal(mock.postedFields?.get('Project[body]'), '<p style="color: rgb(255, 0, 0); margin-top: 12px">Same text</p><p>Status: Em elaboração</p>');
  assert.equal(mock.currentBody, mock.postedFields?.get('Project[body]'));
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST').length, 1);
  assert(mock.calls.some(({ url, init }) => url.pathname === '/project/project/update' && (init.method ?? 'GET') === 'GET' && url.searchParams.get('id') === '7'));
});

test('preserves existing rich description markup when updating only the project title', async () => {
  const body = '<p style="color: #c00; margin-bottom: 8px"><strong>Existing</strong> body</p>';
  const mock = projectUpdateFetch({ originalBody: body });
  const result = await new CongresClient(mock.fetcher, env).updateProject({ projectId: '7', newName: 'Renamed rich project' });
  assert.deepEqual(result.updatedFields, ['name']);
  assert.equal(mock.postedFields?.get('Project[name]'), 'Renamed rich project');
  assert.equal(mock.postedFields?.get('Project[body]'), body);
  assert.equal(mock.currentBody, body);
});

test('uses the requested overall status as the default delivery status when formatted HTML omits Status', async () => {
  const mock = projectUpdateFetch();
  const result = await new CongresClient(mock.fetcher, env).updateProject({
    projectId: '7', status: 'not_started', descriptionHtml: '<p><strong>Nova descrição</strong></p>',
  });
  assert.equal(result.status, 'not_started');
  assert.match(mock.postedFields?.get('Project[body]') ?? '', /<p>Status: Não iniciado<\/p>$/);
  assert.equal(mock.postedFields?.get('Project[status]'), '1');
});

test('keeps the current status line when replacing the formatted description without a status change', async () => {
  const mock = projectUpdateFetch();
  const result = await new CongresClient(mock.fetcher, env).updateProject({ projectId: '7', descriptionHtml: '<p>Nova descrição</p>' });
  assert.equal(result.status, 'draft');
  assert.match(mock.currentBody, /<p>Status: Em elaboração<\/p>$/);
});

test('verifies formatted descriptions longer than the plain-text details limit', async () => {
  const description = `<p>${'Descrição rica extensa '.repeat(650)}</p>`;
  const createMock = projectCrudFetch();
  const created = await new CongresClient(createMock.fetcher, env).createProject({
    projectName: 'Long rich HTML project', descriptionHtml: description,
    startDate: '2026-11-27', manager: 'Project manager', scope: 'GAB',
    status: 'draft', priority: 'normal', confirm: true,
  });
  assert.equal(created.verified, true);

  const updateMock = projectUpdateFetch({ originalBody: '<p>Existing</p>' });
  const updated = await new CongresClient(updateMock.fetcher, env).updateProject({ projectId: '7', descriptionHtml: description });
  assert.equal(updated.verified, true);
  assert.equal(updateMock.currentBody, `${description}<p>Status: Em elaboração</p>`);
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

test('rejects an unsafe project id or an id/title mismatch before posting', async () => {
  let calls = 0;
  const uncalled = new CongresClient(async () => { calls++; return reply(); }, env);
  await assert.rejects(
    uncalled.updateProject({ projectId: '../148', newName: 'Rua São Sebastião' }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
  assert.equal(calls, 0);

  const mock = projectUpdateFetch({ projectId: '148', currentName: 'Banco de Projetos - Rua São Sebastião' });
  await assert.rejects(
    new CongresClient(mock.fetcher, env).updateProject({
      projectId: '148', projectName: 'Rua São Sebastião', newName: 'Título novo',
    }),
    (error: unknown) => error instanceof CongresError && error.code === 'contract',
  );
  assert.equal(mock.calls.filter(({ url, init }) => url.pathname === '/project/project/update' && init.method === 'POST').length, 0);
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

test('uses secure environment aliases and accepts the observed username format', async () => {
  const expectedUsername = 'congres-integration-account';
  const mock = authenticatedFetch(taskHtml, '/task/task/index', { username: expectedUsername });
  const result = await new CongresClient(mock.fetcher, {
    CONGRES_USERNAME: expectedUsername,
    CONGRES_PASSWORD: env.PASSWORD_CONGRES,
  }).searchTasks({ query: 'synthetic', page: 1, limit: 10 });
  assert.equal(result.items[0].title, 'Synthetic task');
  assert.equal(credentialsConfigured({ CONGRES_USERNAME: expectedUsername, CONGRES_PASSWORD: env.PASSWORD_CONGRES }), true);
  assert.equal(credentialsConfigured({ CONGRES_USERNAME: expectedUsername }), false);
});

test('rejects unsafe or unbounded username values before making upstream requests', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return reply(); };
  await assert.rejects(
    new CongresClient(fetcher, { USUARIO_CONGRES: 'bad\nusername', PASSWORD_CONGRES: env.PASSWORD_CONGRES }).searchTasks({ query: 'synthetic', page: 1, limit: 10 }),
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
    { group: 'analytics', modules: ['performance'], operationCount: 2, executableOperations: 1 },
    { group: 'communications', modules: ['mail_templates', 'notifications'], operationCount: 7, executableOperations: 6 },
    { group: 'identity_access', modules: ['profile', 'scopes', 'session', 'users'], operationCount: 30, executableOperations: 11 },
    { group: 'planning_reference', modules: ['calendar', 'references', 'routines', 'tags'], operationCount: 30, executableOperations: 21 },
    { group: 'search', modules: ['search'], operationCount: 1, executableOperations: 1 },
    { group: 'work_management', modules: ['projects', 'tasks'], operationCount: 42, executableOperations: 30 },
  ]);
  assert.deepEqual(mock.calls.map(({ url, init }) => [url.pathname, init.method ?? 'GET']), [
    ['/auth/login', 'GET'], ['/auth/login', 'POST'], ['/auth/router', 'GET'], ['/task/task/mine', 'GET'], ['/task/task/mine', 'GET'],
  ]);
  assert.equal(OBSERVED_OPERATIONS.filter((operation) => operation.mcpEnabled).length, 59);
  const enabledPostPaths = OBSERVED_OPERATIONS.filter((operation) => operation.method === 'POST' && operation.mcpEnabled).map((operation) => operation.path).sort();
  assert.deepEqual(enabledPostPaths, [
    '/attachment/delete', '/attachment/upload',
    '/client/create-person-role', '/client/create-scope', '/client/delete-person-role', '/client/update-person-role',
    '/favorite/alternate', '/mail-template/clone', '/mail-template/delete', '/note/add',
    '/project/project/clone', '/project/project/create', '/project/project/delete', '/project/project/materialize', '/project/project/share', '/project/project/update',
    '/tag/create', '/tag/create-group', '/tag/delete', '/tag/delete-group', '/tag/re-order', '/tag/update', '/tag/update-group',
    '/task/routine/create', '/task/routine/delete', '/task/routine/update', '/task/task/create', '/task/task/create-personal-task',
    '/task/task/update', '/task/task/view', '/user/create', '/user/del-permission', '/user/update',
  ]);
  assert(OBSERVED_OPERATIONS.some((operation) => operation.path === '/tag/delete' && operation.method === 'POST' && operation.evidence === 'script' && operation.mcpEnabled && operation.responseEvidence === 'not_observed'));
  assert(OBSERVED_OPERATIONS.some((operation) => operation.path === '/task/routine/clone' && operation.method === 'GET' && operation.mcpEnabled));
  const operations = getObservedOperations();
  assert.equal(operations.length, 112);
  assert.equal(new Set(operations.map((operation) => `${operation.module}.${operation.operation}|${operation.method}|${operation.path}`)).size, operations.length);
  const groupCounts = operations.reduce<Record<string, number>>((counts, operation) => {
    counts[operation.capabilityGroup] = (counts[operation.capabilityGroup] ?? 0) + 1;
    return counts;
  }, {});
  assert.deepEqual(Object.fromEntries(Object.entries(groupCounts).sort()), {
    analytics: 2,
    communications: 7,
    identity_access: 30,
    planning_reference: 30,
    search: 1,
    work_management: 42,
  });
  assert.equal(operations.filter((operation) => operation.mcpEnabled).length, 70);
  assert(operations.every((operation) => ['mcp_output_contract_validated', 'http_200_schema_unknown', 'json_empty_shape_only', 'not_observed'].includes(operation.responseEvidence)));
  assert.equal(operations.filter((operation) => operation.responseEvidence === 'mcp_output_contract_validated').length, 26);
  assert.equal(operations.filter((operation) => operation.responseEvidence === 'http_200_schema_unknown').length, 21);
  assert.equal(operations.filter((operation) => operation.responseEvidence === 'not_observed').length, 65);
  const scopeFilters = operations.filter((operation) => operation.module === 'session' && operation.operation === 'select_scope_filter');
  assert.equal(scopeFilters.length, 7);
  assert(scopeFilters.every((operation) => !operation.mcpEnabled && operation.method === 'POST' && operation.responseEvidence === 'not_observed'));
  assert.equal(operations.find((operation) => operation.path === '/project/project/view')?.responseEvidence, 'mcp_output_contract_validated');
  assert.equal(operations.find((operation) => operation.path === '/site/search')?.responseEvidence, 'mcp_output_contract_validated');
  assert.equal(operations.find((operation) => operation.module === 'projects' && operation.operation === 'update')?.accessEvidence, 'write_readback_verified');
  assert.deepEqual(operations.find((operation) => operation.module === 'projects' && operation.operation === 'delete_attachment'), {
    capabilityGroup: 'work_management', module: 'projects', operation: 'delete_attachment', method: 'POST', path: '/attachment/delete',
    evidence: 'form', accessEvidence: 'write_http_200', responseEvidence: 'http_200_schema_unknown', mcpEnabled: true,
    queryParameters: ['id'], bodyFields: ['key'], toolAssociations: [{ name: 'congres_delete_project_file', coverage: 'direct' }],
  });
  assert.equal(operations.find((operation) => operation.path === '/project/project/create')?.responseEvidence, 'mcp_output_contract_validated');
  const planning = await new CongresClient(mock.fetcher, env).accessibleCapabilities(undefined, 'planning_reference');
  assert.equal(planning.observedOperations.length, 30);
  assert(planning.observedOperations.every((operation) => operation.capabilityGroup === 'planning_reference'));
  assert.equal(planning.capabilityGroups.length, 6);
  const observedButNotExecutable = operations.filter((operation) => !operation.mcpEnabled && operation.accessEvidence === 'read_http_200');
  assert.deepEqual(observedButNotExecutable.map((operation) => operation.path).sort(), [
    '/city/find', '/client/list-event-types', '/user/add-permission-preflight',
    '/user/managers', '/project/project/get-project-scopes-from-user',
  ].sort());
  assert(observedButNotExecutable.every((operation) => operation.toolAssociations[0]?.coverage === 'catalog_only' || operation.toolAssociations[0]?.coverage === 'limited_alternative'));
  assert(operations.find((operation) => operation.module === 'routines' && operation.operation === 'open_index')?.mcpEnabled);
  assert(operations.find((operation) => operation.module === 'routines' && operation.operation === 'delete')?.responseEvidence === 'not_observed');
  assert.deepEqual(operations.find((operation) => operation.path === '/site/search')?.queryParameters, ['search']);
  assert.deepEqual(operations.find((operation) => operation.module === 'tags' && operation.operation === 'update_group')?.bodyFields, ['name', 'multiple', 'required', 'min_role', 'recursive']);
  assert.deepEqual(operations.find((operation) => operation.module === 'tasks' && operation.operation === 'update')?.bodyFields, ['_csrf', 'Task[name]', 'Task[description]', 'Task[deadline]', 'Task[priority]', 'Task[status]', 'Task[value]', 'Task[dependent_id]', 'Attachment[files][]', 'tmpId']);
  assert.deepEqual(operations.find((operation) => operation.module === 'projects' && operation.operation === 'update')?.queryParameters, ['id']);
  assert.equal(operations.find((operation) => operation.module === 'projects' && operation.operation === 'open_detail')?.accessEvidence, 'read_http_200');
  assert.equal(operations.find((operation) => operation.module === 'tasks' && operation.operation === 'open_detail')?.accessEvidence, 'read_http_200');
  assert.equal(operations.find((operation) => operation.module === 'tasks' && operation.operation === 'pick')?.method, 'GET');
  assert.equal(operations.find((operation) => operation.path === '/performance/model/dashboard')?.accessEvidence, 'route_http_200');
  assert.equal(operations.filter((operation) => operation.module === 'session' && operation.operation === 'select_scope_filter').length, 7);
  assert.equal(getOperationToolAssociation('tasks', 'open_boards', true).toolAssociations[0]?.coverage, 'limited_alternative');
  assert.match(getOperationToolAssociation('tasks', 'open_calendar', true).supportReason ?? '', /contagem de eventos/);
  assert.equal(getOperationToolAssociation('session', 'select_scope_filter', true).toolAssociations[0]?.name, 'congres_set_scope_filter');
  assert.equal(getOperationToolAssociation('users', 'select_managers', true).toolAssociations[0]?.coverage, 'limited_alternative');
  assert.deepEqual(getOperationToolAssociation('projects', 'open_clone_form', false).toolAssociations, [
    { name: 'congres_get_project_clone_options', coverage: 'direct' },
  ]);
  assert.deepEqual(getOperationToolAssociation('references', 'view_panel_structure', false).toolAssociations, [
    { name: 'congres_get_page_structure', coverage: 'direct' },
  ]);
  assert.deepEqual(getOperationToolAssociation('performance', 'open_model_dashboard', false).toolAssociations, [
    { name: 'congres_get_performance_dashboard', coverage: 'direct' },
  ]);
  assert.deepEqual(getOperationToolAssociation('mail_templates', 'open_create_form', false).toolAssociations, [
    { name: 'congres_get_mail_template_form_fields', coverage: 'direct' },
  ]);
  assert.deepEqual(getOperationToolAssociation('mail_templates', 'open_update_form', false).toolAssociations, [
    { name: 'congres_get_mail_template_form_fields', coverage: 'equivalent' },
    { name: 'congres_get_mail_template_details', coverage: 'equivalent' },
  ]);
  assert.deepEqual(getOperationToolAssociation('mail_templates', 'open_detail', false).toolAssociations, [
    { name: 'congres_get_mail_template_details', coverage: 'direct' },
  ]);
  assert.deepEqual(getOperationToolAssociation('calendar', 'create_calendar_configuration', true).toolAssociations, [
    { name: 'congres_get_calendar_configuration_fields', coverage: 'equivalent' },
    { name: 'congres_create_calendar_configuration', coverage: 'equivalent' },
  ]);
  for (const operation of ['create_step', 'update_step', 'reorder_steps']) {
    assert.deepEqual(getOperationToolAssociation('projects', operation, false).toolAssociations, [
      { name: 'congres_v2_manage_project_steps', coverage: 'direct' },
    ]);
  }
  assert.deepEqual(getOperationToolAssociation('scopes', 'update', false).toolAssociations, [
    { name: 'congres_v2_update_scope', coverage: 'direct' },
  ]);
  assert.equal(getOperationToolAssociation('tasks', 'email_action', false).toolAssociations[0]?.coverage, 'catalog_only', 'email options are a separate read tool; message sending remains unimplemented');
  assert.equal(operations.filter((operation) => operation.toolAssociations.every((association) => association.coverage === 'catalog_only')).length, 20);
});
