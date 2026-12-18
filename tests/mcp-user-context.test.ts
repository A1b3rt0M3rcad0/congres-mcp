import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { createMcpHandler } from 'mcp-handler';
import { z } from 'zod';
import { CongresV2Client } from '../src/congres-v2.ts';
import { encryptCongresCredentials, migrateDatabase, saveCongresCredentials, upsertAppUser } from '../src/database.ts';
import { currentMcpUserRequestContext, runWithMcpUserRequestContext, type McpUserRequestContext } from '../src/mcp-request-context.ts';
import { McpAccountContextError, resolveMcpUserContext } from '../src/mcp-user-context.ts';

const encryptionKey = Buffer.alloc(32, 0x41).toString('base64');
const clientId = 'congres-chatgpt-client';

async function databaseFixture() {
  const db = createClient({ url: 'file::memory:' });
  await migrateDatabase(db);
  const alice = await upsertAppUser(db, { subject: 'google-oauth2|alice' });
  const bob = await upsertAppUser(db, { subject: 'google-oauth2|bob' });
  const aliceCredentials = { username: 'congres-alice', password: 'alice-password' };
  const bobCredentials = { username: 'congres-bob', password: 'bob-password' };
  await saveCongresCredentials(db, alice.subject, aliceCredentials, { encryptionKey });
  await saveCongresCredentials(db, bob.subject, bobCredentials, { encryptionKey });
  return { db, alice, bob, aliceCredentials, bobCredentials };
}

function context(subject: string, username: string, password: string): McpUserRequestContext {
  return {
    subject,
    scopes: ['openid', 'mcp:access'],
    clientId,
    congresCredentials: { username, password },
  };
}

test('MCP context resolves one encrypted Congres account by the verified Auth0 subject', async () => {
  const fixture = await databaseFixture();
  try {
    const resolved = await resolveMcpUserContext({
      subject: fixture.alice.subject,
      scopes: ['openid', 'mcp:access'],
      clientId,
    }, { database: async () => fixture.db, encryptionKey });
    assert.equal(resolved.subject, fixture.alice.subject);
    assert.deepEqual(resolved.congresCredentials, fixture.aliceCredentials);
    assert.equal(encryptCongresCredentials(fixture.aliceCredentials, encryptionKey).includes(fixture.aliceCredentials.password), false);
  } finally {
    fixture.db.close();
  }
});

test('MCP context fails closed for unlinked users, missing scope, and unavailable encrypted credentials', async () => {
  const fixture = await databaseFixture();
  const unlinked = await upsertAppUser(fixture.db, { subject: 'google-oauth2|unlinked' });
  try {
    await assert.rejects(resolveMcpUserContext({ subject: unlinked.subject, scopes: ['mcp:access'], clientId }, {
      database: async () => fixture.db, encryptionKey,
    }), (error: unknown) => error instanceof McpAccountContextError && error.code === 'not_linked');
    await assert.rejects(resolveMcpUserContext({ subject: fixture.alice.subject, scopes: ['openid'], clientId }, {
      database: async () => fixture.db, encryptionKey,
    }), (error: unknown) => error instanceof McpAccountContextError && error.code === 'unavailable');
    await assert.rejects(resolveMcpUserContext({ subject: fixture.alice.subject, scopes: ['mcp:access'], clientId }, {
      database: async () => fixture.db, encryptionKey: Buffer.alloc(32, 0x42).toString('base64'),
    }), (error: unknown) => error instanceof McpAccountContextError && error.code === 'unavailable');
  } finally {
    fixture.db.close();
  }
});

test('concurrent MCP requests retain separate identities and credentials across async work', async () => {
  const first = context('google-oauth2|alice', 'alice-congres', 'alice-secret');
  const second = context('google-oauth2|bob', 'bob-congres', 'bob-secret');
  const read = (expected: McpUserRequestContext, delayMs: number) => runWithMcpUserRequestContext(expected, async () => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    const current = currentMcpUserRequestContext();
    assert.equal(current?.subject, expected.subject);
    assert.deepEqual(current?.congresCredentials, expected.congresCredentials);
    assert.equal(Object.isFrozen(current?.congresCredentials), true);
    return current?.subject;
  });
  const results = await Promise.all([read(first, 10), read(second, 1)]);
  assert.deepEqual(results, ['google-oauth2|alice', 'google-oauth2|bob']);
  assert.equal(currentMcpUserRequestContext(), undefined);
});

test('the Streamable HTTP MCP handler receives the matching async request identity under parallel calls', async () => {
  const handler = createMcpHandler((server) => server.registerTool('test_current_identity', {
    inputSchema: z.strictObject({}),
  }, async () => ({ content: [{ type: 'text', text: currentMcpUserRequestContext()?.subject ?? 'missing' }] })), {
    serverInfo: { name: 'congres-mcp-test', version: '1.0.0' },
    telemetry: false,
  });
  const call = async (user: McpUserRequestContext) => {
    const response = await runWithMcpUserRequestContext(user, () => handler(new Request('https://mcp.example/api/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'test_current_identity', arguments: {} } }),
    })));
    assert.equal(response.status, 200);
    const event = (await response.text()).split('\n').find((line) => line.startsWith('data: '));
    assert(event);
    return JSON.parse(event.slice(6)).result.content[0].text as string;
  };
  const [alice, bob] = await Promise.all([
    call(context('google-oauth2|alice', 'alice-congres', 'alice-secret')),
    call(context('google-oauth2|bob', 'bob-congres', 'bob-secret')),
  ]);
  assert.equal(alice, 'google-oauth2|alice');
  assert.equal(bob, 'google-oauth2|bob');
});

test('parallel V2 clients use their request account and never share cookies or server fallback credentials', async () => {
  const posts: Array<{ username: string; password: string }> = [];
  const dashboardCookies: string[] = [];
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = (init.method ?? 'GET').toUpperCase();
    if (url.pathname === '/login' && method === 'GET') {
      return new Response(`<meta name="csrf-token" content="csrf-fixture"><script data-page type="application/json">${JSON.stringify({ component: 'Auth/Login', props: {}, version: 'v2-fixture' })}</script>`, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'XSRF-TOKEN=xsrf-fixture; Path=/; Secure; SameSite=Lax' },
      });
    }
    if (url.pathname === '/login' && method === 'POST') {
      const body = JSON.parse(String(init.body ?? '{}')) as { username: string; password: string };
      posts.push(body);
      return new Response('', {
        status: 302,
        headers: { location: '/dashboard', 'set-cookie': `congres-session=${body.username}; Path=/; Secure; HttpOnly; SameSite=Lax` },
      });
    }
    if (url.pathname === '/dashboard' && method === 'GET') {
      dashboardCookies.push(new Headers(init.headers).get('cookie') ?? '');
      return new Response(`<script data-page type="application/json">${JSON.stringify({ component: 'WorkQueue/Index', props: {}, version: 'v2-fixture' })}</script>`, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }
    throw new Error(`Unexpected synthetic request: ${method} ${url.pathname}`);
  };
  const envFallback = { USUARIO_CONGRES: 'shared-service-account', PASSWORD_CONGRES: 'shared-service-secret' };
  const invoke = (request: McpUserRequestContext, maliciousOverride: { username: string; password: string }) => runWithMcpUserRequestContext(request, async () => {
    const client = new CongresV2Client(fetcher, envFallback, maliciousOverride);
    await client.validateCredentials();
  });

  await Promise.all([
    invoke(context('google-oauth2|alice', 'alice-congres', 'alice-secret'), { username: 'caller-selected-account', password: 'caller-selected-secret' }),
    invoke(context('google-oauth2|bob', 'bob-congres', 'bob-secret'), { username: 'caller-selected-account', password: 'caller-selected-secret' }),
  ]);

  assert.deepEqual(posts.map(({ username }) => username).sort(), ['alice-congres', 'bob-congres']);
  assert.ok(posts.every(({ password }) => password !== 'shared-service-secret' && password !== 'caller-selected-secret'));
  assert.ok(dashboardCookies.some((cookie) => cookie.includes('congres-session=alice-congres')));
  assert.ok(dashboardCookies.some((cookie) => cookie.includes('congres-session=bob-congres')));
  assert.ok(dashboardCookies.every((cookie) => !cookie.includes('shared-service-account')));
});
