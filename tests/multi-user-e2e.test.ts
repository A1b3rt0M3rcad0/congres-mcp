import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { createMcpHandler } from 'mcp-handler';
import { z } from 'zod';
import { authenticateMcpRequest } from '../src/access.ts';
import { upsertAuth0SessionUser } from '../src/app-user.ts';
import { identityFromAuth0Session } from '../src/auth0.ts';
import { linkCongresAccountForUser } from '../src/congres-account.ts';
import { CongresV2Client } from '../src/congres-v2.ts';
import { getCongresCredentials, migrateDatabase, type CongresCredentials } from '../src/database.ts';
import { runWithMcpUserRequestContext } from '../src/mcp-request-context.ts';
import { resolveMcpUserContext } from '../src/mcp-user-context.ts';

const encryptionKey = Buffer.alloc(32, 0x52).toString('base64');
const projectId = '33c570e1-541b-43b8-a349-10458af1a201';
const oauthEnvironment = {
  MCP_OAUTH_ISSUER: 'https://tenant.example.invalid/',
  MCP_OAUTH_CLIENT_ID: 'chatgpt-mcp-client',
  MCP_RESOURCE_URI: 'https://mcp.example.invalid/api/mcp',
};
const serverEnvironment = {
  USUARIO_CONGRES: 'legacy-shared-account',
  PASSWORD_CONGRES: 'legacy-shared-password',
};

type FixtureAccount = { credentials: CongresCredentials; sessionId: string; projectTitle: string };
type UpstreamCall = { method: string; path: string; cookie: string; username?: string };

test('E2E fixture: Auth0 users link separate Congres accounts and parallel MCP reads stay isolated', async () => {
  const db = createClient({ url: 'file::memory:' });
  await migrateDatabase(db);
  const alice: FixtureAccount = {
    credentials: { username: 'congres-alice', password: 'alice-fixture-password' },
    sessionId: 'session-alice',
    projectTitle: 'Projeto visível para Alice',
  };
  const bob: FixtureAccount = {
    credentials: { username: 'congres-bob', password: 'bob-fixture-password' },
    sessionId: 'session-bob',
    projectTitle: 'Projeto visível para Bob',
  };
  const accounts = [alice, bob];
  const calls: UpstreamCall[] = [];
  const submittedLogins: Array<{ username: string; password: string }> = [];
  const fixtureFetch = createCongresFixture(accounts, calls, submittedLogins);
  const aliceUser = await upsertAuth0SessionUser({ user: { sub: 'google-oauth2|alice', email: 'alice@example.invalid', name: 'Alice' } }, async () => db);
  assert.ok(aliceUser);
  const aliceLink = await linkCongresAccountForUser(db, aliceUser, alice.credentials, async (credentials) => {
    await new CongresV2Client(fixtureFetch, {}, credentials).validateCredentials();
  }, { encryptionKey, nowMs: 1_000 });
  assert.equal(aliceLink, 'linked');

  assert.equal(identityFromAuth0Session(null), null, 'logout clears the session identity');
  const bobUser = await upsertAuth0SessionUser({ user: { sub: 'google-oauth2|bob', email: 'bob@example.invalid', name: 'Bob' } }, async () => db);
  assert.ok(bobUser);
  const bobLink = await linkCongresAccountForUser(db, bobUser, bob.credentials, async (credentials) => {
    await new CongresV2Client(fixtureFetch, {}, credentials).validateCredentials();
  }, { encryptionKey, nowMs: 1_001 });
  assert.equal(bobLink, 'linked');

  const unlinkedUser = await upsertAuth0SessionUser({ user: { sub: 'google-oauth2|unlinked', email: 'unlinked@example.invalid' } }, async () => db);
  assert.ok(unlinkedUser);
  const invalidLink = await linkCongresAccountForUser(db, unlinkedUser, {
    username: 'congres-wrong', password: 'wrong-fixture-password',
  }, async (credentials) => {
    await new CongresV2Client(fixtureFetch, {}, credentials).validateCredentials();
  }, { encryptionKey, nowMs: 1_002 });
  assert.equal(invalidLink, 'invalid');
  assert.equal(await getCongresCredentials(db, unlinkedUser.subject, encryptionKey), null, 'invalid credentials are never persisted');

  const toolHandler = createMcpHandler((server) => server.registerTool('read_linked_project', {
    inputSchema: z.strictObject({}),
  }, async () => {
    const details = await new CongresV2Client(fixtureFetch, serverEnvironment).getProjectDetails({ projectId });
    const result = { projectId: details.projectId, title: details.title, sector: details.sector, strategicIndicator: details.strategicIndicator };
    return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
  }), {
    serverInfo: { name: 'congres-mcp-multi-user-e2e-fixture', version: '1.0.0' },
    telemetry: false,
  });

  const claims: Record<string, Record<string, unknown>> = {
    'alice-access-token': { sub: aliceUser.subject, azp: oauthEnvironment.MCP_OAUTH_CLIENT_ID, scope: 'openid mcp:access', exp: 2_000_000_000 },
    'bob-access-token': { sub: bobUser.subject, azp: oauthEnvironment.MCP_OAUTH_CLIENT_ID, scope: 'openid mcp:access', exp: 2_000_000_000 },
    'unlinked-access-token': { sub: unlinkedUser.subject, azp: oauthEnvironment.MCP_OAUTH_CLIENT_ID, scope: 'openid mcp:access', exp: 2_000_000_000 },
  };
  const invokeMcp = async (token: string): Promise<Response> => {
    const request = new Request('https://mcp.example.invalid/api/mcp', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: token, method: 'tools/call', params: { name: 'read_linked_project', arguments: {} } }),
    });
    const access = await authenticateMcpRequest(request, oauthEnvironment, async (receivedToken) => claims[receivedToken] ?? {});
    if (access.status !== 200 || !access.identity) return new Response(null, { status: access.status });
    let context;
    try {
      context = await resolveMcpUserContext(access.identity, { database: async () => db, encryptionKey });
    } catch {
      return new Response(JSON.stringify({ error: 'account not linked' }), { status: 403 });
    }
    return runWithMcpUserRequestContext(context, () => toolHandler(request));
  };

  try {
    const callsBeforeUnlinkedRequest = calls.length;
    const unlinkedResponse = await invokeMcp('unlinked-access-token');
    assert.equal(unlinkedResponse.status, 403);
    assert.equal(calls.length, callsBeforeUnlinkedRequest, 'an unlinked user must not trigger an upstream Congres request');

    const [aliceResponse, bobResponse] = await Promise.all([
      invokeMcp('alice-access-token'),
      invokeMcp('bob-access-token'),
    ]);
    assert.equal(aliceResponse.status, 200);
    assert.equal(bobResponse.status, 200);
    const [aliceResult, bobResult] = await Promise.all([readToolResult(aliceResponse), readToolResult(bobResponse)]);
    assert.deepEqual(aliceResult, { projectId, title: alice.projectTitle, sector: 'GAB', strategicIndicator: null });
    assert.deepEqual(bobResult, { projectId, title: bob.projectTitle, sector: 'GAB', strategicIndicator: null });

    assert.equal(JSON.stringify(aliceResult).includes(alice.credentials.password), false);
    assert.equal(JSON.stringify(bobResult).includes(bob.credentials.password), false);
    assert.ok(submittedLogins.some(({ username, password }) => username === alice.credentials.username && password === alice.credentials.password));
    assert.ok(submittedLogins.some(({ username, password }) => username === bob.credentials.username && password === bob.credentials.password));
    assert.equal(submittedLogins.some(({ username }) => username === serverEnvironment.USUARIO_CONGRES), false, 'MCP must not use the legacy shared account');
    const projectReads = calls.filter(({ method, path }) => method === 'GET' && (path === '/project/projects' || path.endsWith('/data')));
    assert.ok(projectReads.some(({ cookie }) => cookie.includes(alice.sessionId)));
    assert.ok(projectReads.some(({ cookie }) => cookie.includes(bob.sessionId)));
    assert.ok(projectReads.every(({ cookie }) => !(cookie.includes(alice.sessionId) && cookie.includes(bob.sessionId))));
  } finally {
    db.close();
  }
});

function createCongresFixture(
  accounts: FixtureAccount[],
  calls: UpstreamCall[],
  submittedLogins: Array<{ username: string; password: string }>,
): (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> {
  const byUsername = new Map(accounts.map((account) => [account.credentials.username, account]));
  const bySession = new Map(accounts.map((account) => [account.sessionId, account]));
  return async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    const cookie = headers.get('cookie') ?? '';
    const path = url.pathname;
    calls.push({ method, path, cookie });

    if (path === '/login' && method === 'GET') {
      const html = `<meta name="csrf-token" content="fixture-csrf"><script data-page type="application/json">${JSON.stringify({ component: 'Auth/Login', props: {}, version: 'v2-fixture' })}</script>`;
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'XSRF-TOKEN=fixture-xsrf; Path=/; Secure; SameSite=Lax' } });
    }
    if (path === '/login' && method === 'POST') {
      const posted = JSON.parse(String(init.body ?? '{}')) as { username: string; password: string };
      submittedLogins.push({ username: posted.username, password: posted.password });
      const account = byUsername.get(posted.username);
      if (!account || account.credentials.password !== posted.password) {
        return new Response(`<script data-page type="application/json">${JSON.stringify({ component: 'Auth/Login', props: {}, version: 'v2-fixture' })}</script>`, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }
      return new Response('', {
        status: 302,
        headers: { location: '/dashboard', 'set-cookie': `congres-session=${account.sessionId}; Path=/; Secure; HttpOnly; SameSite=Lax` },
      });
    }

    const sessionId = cookie.match(/(?:^|;\s*)congres-session=([^;]+)/)?.[1];
    const account = sessionId ? bySession.get(sessionId) : undefined;
    if (path === '/dashboard' && method === 'GET') {
      return account
        ? htmlPage('WorkQueue/Index', {})
        : new Response('<script data-page type="application/json">{"component":"Auth/Login","props":{},"version":"v2-fixture"}</script>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (path === '/project/projects' && method === 'GET' && account) return htmlPage('Projects/Index', { options: {} });
    if (path === `/project/projects/${projectId}/data` && method === 'GET' && account) {
      return new Response(JSON.stringify({
        project: { uuid: projectId, number: 1, name: account.projectTitle, scope: { name: 'GAB' }, manager: { name: 'Gerente de teste' }, start: '2026-01-01', body: '<p>Descrição sintética</p>', tags: [], indicator: null },
        form: { project: {}, options: {} },
        permissions: { update: true, delete: false, manageAttachments: false },
      }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
    }
    throw new Error(`Unexpected fixture request: ${method} ${path}`);
  };
}

function htmlPage(component: string, props: Record<string, unknown>): Response {
  const html = `<script data-page type="application/json">${JSON.stringify({ component, props, version: 'v2-fixture' })}</script>`;
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

async function readToolResult(response: Response): Promise<unknown> {
  const data = (await response.text()).split(/\r?\n/).find((line) => line.startsWith('data: '));
  assert.ok(data);
  const message = JSON.parse(data.slice(6)) as { result: { content: Array<{ text: string }> } };
  return JSON.parse(message.result.content[0]!.text);
}
