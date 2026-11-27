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
assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), ['congres_accessible_capabilities', 'congres_get_project_details', 'congres_get_project_tag_fields', 'congres_search_global', 'congres_search_projects', 'congres_search_tasks', 'congres_update_project', 'congres_update_project_tags', 'integration_status']);
const updateTool = listed.tools.find((tool) => tool.name === 'congres_update_project');
assert(updateTool && updateTool.inputSchema.properties.projectName && updateTool.inputSchema.properties.status && updateTool.inputSchema.properties.confirm);
const projectTagReadTool = listed.tools.find((tool) => tool.name === 'congres_get_project_tag_fields');
assert(projectTagReadTool && projectTagReadTool.inputSchema.properties.projectName);
const projectTagWriteTool = listed.tools.find((tool) => tool.name === 'congres_update_project_tags');
assert(projectTagWriteTool && projectTagWriteTool.inputSchema.properties.groups && projectTagWriteTool.inputSchema.properties.confirm);

const called = await rpc('tools/call', {
  name: 'integration_status',
  arguments: {},
});
assert(!called.isError && called.content.length > 0);
assert.deepEqual(called.structuredContent, {
  server: 'ready',
  upstreamCredentialsConfigured: Boolean(process.env.USUARIO_CONGRES && process.env.PASSWORD_CONGRES),
  businessTools: 7,
  writesEnabled: true,
});

const invalidArguments = await rpc('tools/call', {
  name: 'integration_status',
  arguments: { unexpected: true },
});
assert.equal(invalidArguments.isError, true);

const invalidCapabilityGroup = await rpc('tools/call', {
  name: 'congres_accessible_capabilities',
  arguments: { capabilityGroup: 'unmapped' },
});
assert.equal(invalidCapabilityGroup.isError, true);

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

  const projectDetail = await rpc('tools/call', {
    name: 'congres_get_project_details',
    arguments: { id: projectSearch.structuredContent.items[0].id },
  });
  assert.equal(projectDetail.isError, undefined, projectDetail.content?.map((item) => item.text).join(' ') ?? 'Project details failed without a sanitized message');
  assert.equal(projectDetail.structuredContent.id, projectSearch.structuredContent.items[0].id);
  assert.equal(typeof projectDetail.structuredContent.name, 'string');
  assert(projectDetail.structuredContent.description === null || typeof projectDetail.structuredContent.description === 'string');

  const projectTagFields = await rpc('tools/call', {
    name: 'congres_get_project_tag_fields',
    arguments: { projectName: projectSearch.structuredContent.items[0].name },
  });
  assert.equal(projectTagFields.isError, undefined, projectTagFields.content?.map((item) => item.text).join(' ') ?? 'Project tag fields failed without a sanitized message');
  assert(Array.isArray(projectTagFields.structuredContent.groups));
  assert(projectTagFields.structuredContent.groups.every((group) => typeof group.name === 'string' && Array.isArray(group.options) && Array.isArray(group.selected)));

  const globalSearchResult = await rpc('tools/call', {
    name: 'congres_search_global',
    arguments: { query: 'Imbituba' },
  });
  assert.equal(globalSearchResult.isError, undefined, globalSearchResult.content?.map((item) => item.text).join(' ') ?? 'Global search failed without a sanitized message');
  assert(globalSearchResult.structuredContent.projects.length + globalSearchResult.structuredContent.tasks.length > 0);
  assert(globalSearchResult.structuredContent.projects.every((item) => typeof item.id === 'string' && typeof item.name === 'string'));
  assert(globalSearchResult.structuredContent.tasks.every((item) => typeof item.id === 'string' && typeof item.title === 'string'));
  assert.equal(typeof globalSearchResult.structuredContent.truncated.projects, 'boolean');
  assert.equal(typeof globalSearchResult.structuredContent.truncated.tasks, 'boolean');
  assert(globalSearchResult.structuredContent.otherResultCounts.events >= 0 && globalSearchResult.structuredContent.otherResultCounts.minutes >= 0);

  const capabilities = await rpc('tools/call', {
    name: 'congres_accessible_capabilities',
    arguments: {},
  });
  assert.equal(capabilities.isError, undefined, capabilities.content?.map((item) => item.text).join(' ') ?? 'Capabilities lookup failed without a sanitized message');
  assert.equal(capabilities.structuredContent.writesEnabled, true);
  assert(capabilities.structuredContent.visibleRoutes.includes('/task/task/index'));
  const operations = capabilities.structuredContent.observedOperations;
  assert.equal(operations.length, 98);
  assert.equal(new Set(operations.map((operation) => operation.path)).size, 87);
  assert.equal(capabilities.structuredContent.capabilityGroups.length, 6);
  assert.equal(capabilities.structuredContent.capabilityGroups.reduce((count, group) => count + group.operationCount, 0), 98);
  assert.equal(capabilities.structuredContent.capabilityGroups.reduce((count, group) => count + group.executableOperations, 0), 6);
  const groupCounts = operations.reduce((counts, operation) => {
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
  const planningCatalog = await rpc('tools/call', {
    name: 'congres_accessible_capabilities',
    arguments: { capabilityGroup: 'planning_reference' },
  });
  assert.equal(planningCatalog.isError, undefined, planningCatalog.content?.map((item) => item.text).join(' ') ?? 'Filtered capability lookup failed without a sanitized message');
  assert.equal(planningCatalog.structuredContent.observedOperations.length, 30);
  assert(planningCatalog.structuredContent.observedOperations.every((operation) => operation.capabilityGroup === 'planning_reference'));
  assert.equal(operations.filter((operation) => operation.mcpEnabled).length, 6);
  assert.equal(operations.filter((operation) => operation.mcpEnabled && operation.method === 'POST').length, 1);
  assert(operations.filter((operation) => operation.mcpEnabled && operation.method !== 'POST').every((operation) => operation.method === 'GET'));
  const projectUpdate = operations.find((operation) => operation.module === 'projects' && operation.operation === 'update');
  assert(projectUpdate && projectUpdate.mcpEnabled && projectUpdate.accessEvidence === 'write_readback_verified');
  const detailReads = operations.filter((operation) => operation.accessEvidence === 'read_http_200' && !operation.mcpEnabled);
  assert.deepEqual(detailReads.map((operation) => operation.path).sort(), ['/task/task/view']);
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
  ? 'MCP smoke: endpoint privado, handshake, sete Tools de negócio, buscas autenticadas, detalhe/campos dinâmicos do projeto e busca global passaram; Tools de escrita não foram executadas neste smoke.'
  : 'MCP smoke: auth negativa/positiva, Origin, limite de corpo, handshake, tools/list, chamada estruturada e validação de argumentos passaram. Use CONGRES_MCP_LIVE=1 para leitura autenticada limitada.');
