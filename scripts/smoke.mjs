import assert from 'node:assert/strict';

const url = process.argv[2] ?? 'http://localhost:3000/api/mcp';
const token = process.env.MCP_ACCESS_TOKEN;
assert(token && token.length >= 32, 'Configure MCP_ACCESS_TOKEN fora do código');

const headers = {
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
};
const timeout = () => AbortSignal.timeout(15_000);

const health = await fetch(new URL('/api/health', url), { signal: timeout(), redirect: 'error' });
assert.equal(health.status, 200);
assert.equal(health.headers.get('cache-control'), 'no-store');
assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
await health.body?.cancel();

const missing = await fetch(url, {
  method: 'POST',
  redirect: 'error',
  signal: timeout(),
});
assert.equal(missing.status, 401);
assert.equal(missing.headers.get('www-authenticate'), 'Bearer');

const invalid = await fetch(url, {
  method: 'POST',
  headers: { authorization: 'Bearer invalid', 'content-type': 'application/json' },
  body: '{}',
  redirect: 'error',
  signal: timeout(),
});
assert.equal(invalid.status, 401);

const rejectedOrigin = await fetch(url, {
  method: 'POST',
  headers: { ...headers, origin: 'https://untrusted.example' },
  body: '{}',
  redirect: 'error',
  signal: timeout(),
});
assert.equal(rejectedOrigin.status, 403);

const tooLarge = await fetch(url, {
  method: 'POST',
  headers,
  body: JSON.stringify({ padding: 'x'.repeat(65_536) }),
  redirect: 'error',
  signal: timeout(),
});
assert.equal(tooLarge.status, 413);
assert.equal(tooLarge.headers.get('cache-control'), 'no-store');

let sequence = 0;
async function rpc(method, params, notification = false) {
  const id = ++sequence;
  const body = {
    jsonrpc: '2.0',
    method,
    params,
    ...(notification ? {} : { id }),
  };
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    redirect: 'error',
    signal: timeout(),
  });
  assert(response.ok, `${method}: HTTP ${response.status}`);

  if (notification) {
    await response.body?.cancel();
    return;
  }

  const contentType = response.headers.get('content-type') ?? '';
  let message;
  if (contentType.includes('text/event-stream')) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (!message) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary;
        while ((boundary = buffer.search(/\r?\n\r?\n/)) >= 0) {
          const event = buffer.slice(0, boundary);
          const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];
          buffer = buffer.slice(boundary + separator.length);
          const data = event
            .split(/\r?\n/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trimStart())
            .join('\n');

          if (data) {
            const parsed = JSON.parse(data);
            if (parsed.id === id) {
              message = parsed;
              break;
            }
          }
        }
      }
    } finally {
      await reader.cancel();
    }
  } else {
    message = await response.json();
  }

  assert(message && message.id === id && !message.error, `Falha RPC: ${method}`);
  return message.result;
}

const initialized = await rpc('initialize', {
  protocolVersion: '2025-11-25',
  capabilities: {},
  clientInfo: { name: 'congres-smoke', version: '0.1.0' },
});
headers['mcp-protocol-version'] = initialized.protocolVersion;
await rpc('notifications/initialized', {}, true);

const listed = await rpc('tools/list', {});
assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), ['congres_accessible_capabilities', 'congres_search_projects', 'congres_search_tasks', 'integration_status']);

const called = await rpc('tools/call', {
  name: 'integration_status',
  arguments: {},
});
assert(!called.isError && called.content.length > 0);
assert.deepEqual(called.structuredContent, {
  server: 'ready',
  upstreamCredentialsConfigured: Boolean(process.env.USUARIO_CONGRES && process.env.PASSWORD_CONGRES),
  businessTools: 2,
  writesEnabled: false,
});

const invalidArguments = await rpc('tools/call', {
  name: 'integration_status',
  arguments: { unexpected: true },
});
assert.equal(invalidArguments.isError, true);

const unboundedSearch = await rpc('tools/call', {
  name: 'congres_search_tasks',
  arguments: {},
});
assert.equal(unboundedSearch.isError, true);

const invalidSearch = await rpc('tools/call', {
  name: 'congres_search_tasks',
  arguments: { query: 'x' },
});
assert.equal(invalidSearch.isError, true);

if (process.env.CONGRES_MCP_LIVE === '1') {
  assert(process.env.USUARIO_CONGRES && process.env.PASSWORD_CONGRES, 'Credenciais Congres não configuradas no ambiente seguro');
  const taskSearch = await rpc('tools/call', {
    name: 'congres_search_tasks',
    arguments: { status: 'pending', page: 1, limit: 1 },
  });
  assert.equal(taskSearch.isError, undefined, taskSearch.content?.map((item) => item.text).join(' ') ?? 'Task search failed without a sanitized message');
  assert.equal(taskSearch.structuredContent.count, 1);
  assert.equal(taskSearch.structuredContent.items.length, 1);
  assert.equal(taskSearch.structuredContent.items[0].status, 'pending');

  const projectSearch = await rpc('tools/call', {
    name: 'congres_search_projects',
    arguments: { status: 'in_progress', page: 1 },
  });
  assert.equal(projectSearch.isError, undefined, projectSearch.content?.map((item) => item.text).join(' ') ?? 'Project search failed without a sanitized message');
  assert(projectSearch.structuredContent.count > 0 && projectSearch.structuredContent.count <= 10);
  assert(projectSearch.structuredContent.items.every((item) => item.status === 'in_progress'));

  const capabilities = await rpc('tools/call', {
    name: 'congres_accessible_capabilities',
    arguments: {},
  });
  assert.equal(capabilities.isError, undefined, capabilities.content?.map((item) => item.text).join(' ') ?? 'Capabilities lookup failed without a sanitized message');
  assert.equal(capabilities.structuredContent.writesEnabled, false);
  assert(capabilities.structuredContent.visibleRoutes.includes('/task/task/index'));
  const operations = capabilities.structuredContent.observedOperations;
  assert.equal(operations.length, 98);
  assert.equal(new Set(operations.map((operation) => operation.path)).size, 87);
  assert.equal(operations.filter((operation) => operation.mcpEnabled).length, 2);
  assert(operations.filter((operation) => operation.mcpEnabled).every((operation) => operation.method === 'GET'));
  const detailReads = operations.filter((operation) => operation.accessEvidence === 'read_http_200' && !operation.mcpEnabled);
  assert.deepEqual(detailReads.map((operation) => operation.path).sort(), ['/project/project/view', '/task/task/view']);
  const globalSearch = operations.find((operation) => operation.path === '/site/search');
  assert.deepEqual(globalSearch?.queryParameters, ['search']);
  const performance = operations.find((operation) => operation.path === '/performance/model/dashboard');
  assert.equal(performance?.accessEvidence, 'route_visible_uninspected');
  const deleteAction = capabilities.structuredContent.observedOperations.find((operation) => operation.operation === 'delete' && operation.module === 'projects');
  assert(deleteAction && deleteAction.mcpEnabled === false && deleteAction.method === 'unknown');
  const tagDelete = capabilities.structuredContent.observedOperations.find((operation) => operation.path === '/tag/delete');
  assert(tagDelete && tagDelete.evidence === 'script' && tagDelete.method === 'POST' && tagDelete.mcpEnabled === false);
  const routineClone = capabilities.structuredContent.observedOperations.find((operation) => operation.path === '/task/routine/clone');
  assert(routineClone && routineClone.method === 'GET' && routineClone.mcpEnabled === false);
}

console.log(process.env.CONGRES_MCP_LIVE === '1'
  ? 'MCP smoke: endpoint privado, handshake, tools, filtros de tarefas e projetos e leitura autenticada limitada passaram; dados de registros não foram exibidos.'
  : 'MCP smoke: auth negativa/positiva, Origin, limite de corpo, handshake, tools/list, chamada estruturada e validação de argumentos passaram. Use CONGRES_MCP_LIVE=1 para leitura autenticada limitada.');
