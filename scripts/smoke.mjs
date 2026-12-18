import assert from 'node:assert/strict';

const url = process.argv[2] ?? 'http://localhost:3000/api/mcp';
const token = process.env.MCP_OAUTH_TEST_TOKEN;
assert(token, 'Configure um access token OAuth do Auth0 em MCP_OAUTH_TEST_TOKEN fora do código');
assert(process.env.CONGRES_MCP_CRUD_TEST !== '1' || (process.env.CONGRES_MCP_LIVE === '1' && process.env.CONGRES_MCP_LIVE_WRITE_APPROVED === '1'), 'O CRUD autenticado escreve dados. Use somente após aprovação explícita atual e plano de reversão, com CONGRES_MCP_LIVE_WRITE_APPROVED=1.');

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
assert.match(missing.headers.get('www-authenticate') ?? '', /resource_metadata=/);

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
  body: JSON.stringify({ padding: 'x'.repeat(4_000_000) }),
  redirect: 'error',
  signal: timeout(),
});
assert.equal(tooLarge.status, 413);
assert.equal(tooLarge.headers.get('cache-control'), 'no-store');

let sequence = 0;
async function rpc(method, params, notification = false) {
  const id = ++sequence;
  if (process.env.CONGRES_MCP_TRACE === '1' && method === 'tools/call') console.log(`smoke tool ${params.name}: started`);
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
  if (process.env.CONGRES_MCP_TRACE === '1' && method === 'tools/call') console.log(`smoke tool ${params.name}: passed`);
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
assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), ['congres_accessible_capabilities', 'congres_add_project_occurrence', 'congres_check_user_changed_project', 'congres_clone_project', 'congres_count_user_changes', 'congres_create_calendar_configuration', 'congres_create_personal_task', 'congres_create_project', 'congres_create_scope', 'congres_create_task', 'congres_create_user', 'congres_delete_project', 'congres_delete_project_file', 'congres_download_project_file', 'congres_get_calendar_configuration_fields', 'congres_get_mail_template_details', 'congres_get_mail_template_form_fields', 'congres_get_mail_templates', 'congres_get_page_structure', 'congres_get_performance_dashboard', 'congres_get_project_clone_options', 'congres_get_project_create_fields', 'congres_get_project_details', 'congres_get_project_files', 'congres_get_project_history', 'congres_get_project_tag_fields', 'congres_get_reference_catalog', 'congres_get_routines', 'congres_get_scope_create_fields', 'congres_get_tag_catalog', 'congres_get_task_create_fields', 'congres_get_task_details', 'congres_get_user_create_fields', 'congres_get_user_details', 'congres_get_user_history', 'congres_get_user_manager_options', 'congres_get_user_permissions', 'congres_get_work_view', 'congres_manage_mail_templates', 'congres_manage_project_auxiliary_action', 'congres_manage_project_tag_catalog', 'congres_manage_reference_catalog', 'congres_manage_routines', 'congres_manage_task_auxiliary_action', 'congres_manage_user_admin_action', 'congres_search_global', 'congres_search_projects', 'congres_search_tasks', 'congres_search_users', 'congres_set_scope_filter', 'congres_update_own_profile', 'congres_update_project', 'congres_update_project_tags', 'congres_update_task', 'congres_update_user', 'congres_update_user_permission', 'congres_upload_project_file', 'congres_v2_get_project_create_fields', 'congres_v2_get_project_details', 'congres_v2_get_project_steps', 'congres_v2_get_task_create_fields', 'congres_v2_get_task_details', 'congres_v2_get_task_email_options', 'congres_v2_get_user_create_fields', 'congres_v2_get_user_details', 'congres_v2_get_work_queue_summary', 'congres_v2_list_person_roles', 'congres_v2_list_scopes', 'congres_v2_manage_project_steps', 'congres_v2_search_projects', 'congres_v2_search_tasks', 'congres_v2_search_users', 'congres_v2_update_scope', 'integration_status']);
assert(listed.tools.every((tool) => tool.title && tool.description && tool.inputSchema && tool.outputSchema && tool.annotations));
const writeTools = listed.tools.filter((tool) => tool.annotations.readOnlyHint === false);
assert.equal(writeTools.length, 27, 'Expected all 27 write Tools to advertise their behavior');
assert.equal(listed.tools.filter((tool) => tool.annotations.readOnlyHint === true).length, 43);
function confirmIsRequired(schema) {
  const branches = [...(schema.oneOf ?? []), ...(schema.anyOf ?? [])];
  if (branches.length) return branches.every(confirmIsRequired);
  const confirm = schema.properties?.confirm;
  return schema.required?.includes('confirm') === true
    && (confirm?.const === true || confirm?.enum?.includes(true) === true);
}
for (const tool of writeTools) {
  assert(confirmIsRequired(tool.inputSchema), `${tool.name} must require confirm=true in every input variant`);
}
const v2Tools = listed.tools.filter((tool) => tool.name.startsWith('congres_v2_'));
assert.equal(listed.tools.length, 74, 'Expected 72 business Tools and two utilities');
assert.equal(v2Tools.length, 16, 'Expected sixteen Congres V2 Tools');
assert.equal(v2Tools.filter((tool) => tool.annotations?.readOnlyHint === true).length, 14);
assert.equal(v2Tools.filter((tool) => tool.annotations?.readOnlyHint === false).length, 2);
const projectStepsRead = listed.tools.find((tool) => tool.name === 'congres_v2_get_project_steps');
assert(projectStepsRead?.inputSchema.properties.projectId && projectStepsRead.outputSchema.properties.steps && projectStepsRead.outputSchema.properties.canUpdate);
const projectStepsWrite = listed.tools.find((tool) => tool.name === 'congres_v2_manage_project_steps');
assert(projectStepsWrite?.inputSchema.oneOf?.length === 3 && projectStepsWrite.inputSchema.oneOf.every((action) => action.properties?.confirm?.const === true));
const scopeUpdate = listed.tools.find((tool) => tool.name === 'congres_v2_update_scope');
assert(scopeUpdate?.inputSchema.properties.scopeId && scopeUpdate.inputSchema.properties.currentName && scopeUpdate.inputSchema.properties.confirm?.const === true);
const taskEmailOptions = listed.tools.find((tool) => tool.name === 'congres_v2_get_task_email_options');
assert(taskEmailOptions?.inputSchema.properties.taskId && taskEmailOptions.outputSchema.properties.templates && taskEmailOptions.annotations.readOnlyHint === true);
const v2ProjectSearch = listed.tools.find((tool) => tool.name === 'congres_v2_search_projects');
assert(v2ProjectSearch?.outputSchema.properties.total && v2ProjectSearch.outputSchema.properties.totalPages);
assert(v2ProjectSearch.outputSchema.properties.items.items.properties.strategicIndicator, 'V2 project search must expose the linked indicator name or null');
assert(v2ProjectSearch.outputSchema.properties.items.items.required.includes('strategicIndicator'), 'V2 project search must always return the indicator field');
const v2UserDetails = listed.tools.find((tool) => tool.name === 'congres_v2_get_user_details');
assert(v2UserDetails?.inputSchema.properties.userId && v2UserDetails.outputSchema.properties.canViewLastAccess);
const v2ScopeList = listed.tools.find((tool) => tool.name === 'congres_v2_list_scopes');
assert(v2ScopeList?.inputSchema.properties.page && v2ScopeList.outputSchema.properties.items.items.properties.projectCount);
const v2Queue = listed.tools.find((tool) => tool.name === 'congres_v2_get_work_queue_summary');
assert(v2Queue?.outputSchema.properties.recentTasks && v2Queue.outputSchema.properties.hasMoreFavorites);
const userSearchTool = listed.tools.find((tool) => tool.name === 'congres_search_users');
assert(userSearchTool?.outputSchema.properties.items.items.properties.hasLoggedIn && userSearchTool.outputSchema.properties.items.items.properties.lastAccessAt);
const userDetailsTool = listed.tools.find((tool) => tool.name === 'congres_get_user_details');
assert(userDetailsTool?.outputSchema.properties.hasLoggedIn && userDetailsTool.outputSchema.properties.lastAccessAt);
const userCreateFieldsTool = listed.tools.find((tool) => tool.name === 'congres_get_user_create_fields');
assert(userCreateFieldsTool?.inputSchema.properties.cityQuery && userCreateFieldsTool.outputSchema.properties.cities);
const updateTool = listed.tools.find((tool) => tool.name === 'congres_update_project');
assert(updateTool && updateTool.inputSchema.properties.projectId && updateTool.inputSchema.properties.projectName && updateTool.inputSchema.properties.newName && updateTool.inputSchema.properties.manager && updateTool.inputSchema.properties.scope && updateTool.inputSchema.properties.descriptionHtml && updateTool.inputSchema.properties.status && updateTool.inputSchema.properties.confirm);
assert(updateTool.outputSchema.properties.projectId && updateTool.outputSchema.properties.projectName);
const userPermissionTool = listed.tools.find((tool) => tool.name === 'congres_update_user_permission');
assert(userPermissionTool?.inputSchema.properties.permissionId && userPermissionTool.inputSchema.properties.module && userPermissionTool.inputSchema.properties.field && userPermissionTool.inputSchema.properties.value && userPermissionTool.inputSchema.properties.confirm);
assert(userPermissionTool?.outputSchema.properties.verified);
const userAdminTool = listed.tools.find((tool) => tool.name === 'congres_manage_user_admin_action');
assert(userAdminTool?.outputSchema.properties.verification && userAdminTool.outputSchema.properties.verified);
const auditHistory = listed.tools.find((tool) => tool.name === 'congres_get_user_history');
assert(auditHistory?.inputSchema.properties.userId && auditHistory.outputSchema.properties.items);
const auditCount = listed.tools.find((tool) => tool.name === 'congres_count_user_changes');
assert(auditCount?.inputSchema.properties.maxPages && auditCount.outputSchema.properties.changeCount);
const projectHistory = listed.tools.find((tool) => tool.name === 'congres_get_project_history');
assert(projectHistory?.inputSchema.properties.projectId && projectHistory.outputSchema.properties.items);
const auditCheck = listed.tools.find((tool) => tool.name === 'congres_check_user_changed_project');
assert(auditCheck?.outputSchema.properties.identityVerified && auditCheck.outputSchema.properties.completeScan);
const userAdminVariants = userAdminTool?.inputSchema.oneOf ?? userAdminTool?.inputSchema.anyOf ?? [];
const userAdminActions = userAdminVariants.flatMap((variant) => {
  const action = variant.properties?.action;
  return action?.const ? [action.const] : action?.enum ?? [];
});
assert(userAdminActions.includes('delete_permission') && userAdminActions.includes('send_credentials') && userAdminActions.includes('grant_mcp_access'), 'The V2 user administration Tool must expose its verified actions');
const projectTagReadTool = listed.tools.find((tool) => tool.name === 'congres_get_project_tag_fields');
assert(projectTagReadTool && projectTagReadTool.inputSchema.properties.projectName);
const projectTagWriteTool = listed.tools.find((tool) => tool.name === 'congres_update_project_tags');
assert(projectTagWriteTool && projectTagWriteTool.inputSchema.properties.groups && projectTagWriteTool.inputSchema.properties.confirm);
const tagCatalogReadTool = listed.tools.find((tool) => tool.name === 'congres_get_tag_catalog');
assert(tagCatalogReadTool && tagCatalogReadTool.inputSchema.properties.module);
const tagCatalogWriteTool = listed.tools.find((tool) => tool.name === 'congres_manage_project_tag_catalog');
const tagCatalogActions = tagCatalogWriteTool?.inputSchema.oneOf ?? tagCatalogWriteTool?.inputSchema.anyOf ?? [];
assert.equal(tagCatalogActions.length, 7, 'The project tag management Tool must expose seven typed actions');
assert(tagCatalogActions.every((action) => action.properties?.confirm));
const referenceCatalogReadTool = listed.tools.find((tool) => tool.name === 'congres_get_reference_catalog');
assert(referenceCatalogReadTool && referenceCatalogReadTool.inputSchema.properties.catalog);
const referenceCatalogWriteTool = listed.tools.find((tool) => tool.name === 'congres_manage_reference_catalog');
const referenceCatalogActions = referenceCatalogWriteTool?.inputSchema.oneOf ?? referenceCatalogWriteTool?.inputSchema.anyOf ?? [];
assert.equal(referenceCatalogActions.length, 3, 'The reference catalog Tool must expose create, rename and delete');
assert(referenceCatalogActions.every((action) => action.properties?.confirm));
const routineReadTool = listed.tools.find((tool) => tool.name === 'congres_get_routines');
assert(routineReadTool && routineReadTool.inputSchema.properties.page && routineReadTool.outputSchema.properties.items);
const routineWriteTool = listed.tools.find((tool) => tool.name === 'congres_manage_routines');
const routineActions = routineWriteTool?.inputSchema.oneOf ?? routineWriteTool?.inputSchema.anyOf ?? [];
assert.equal(routineActions.length, 4, 'Routine management must expose create, update, clone and delete');
assert(routineActions.every((action) => action.properties?.confirm));
const workViewTool = listed.tools.find((tool) => tool.name === 'congres_get_work_view');
assert(workViewTool && workViewTool.inputSchema.properties.page && workViewTool.inputSchema.properties.perPage);
assert(workViewTool.outputSchema.properties.projects && workViewTool.outputSchema.properties.tasks && workViewTool.outputSchema.properties.queue);
const calendarConfigurationReadTool = listed.tools.find((tool) => tool.name === 'congres_get_calendar_configuration_fields');
assert(calendarConfigurationReadTool && calendarConfigurationReadTool.outputSchema.properties.tables && calendarConfigurationReadTool.outputSchema.properties.kind);
const projectSearchTool = listed.tools.find((tool) => tool.name === 'congres_search_projects');
assert(projectSearchTool && projectSearchTool.inputSchema.properties.sector && projectSearchTool.inputSchema.properties.manager);
assert(projectSearchTool.outputSchema.properties.items.items.properties.sector);
assert(projectSearchTool.outputSchema.properties.items.items.properties.strategicIndicator, 'Compatibility project search must expose the linked indicator name or null');
assert(projectSearchTool.outputSchema.properties.items.items.required.includes('strategicIndicator'), 'Compatibility project search must always return the indicator field');
const projectDetailsTool = listed.tools.find((tool) => tool.name === 'congres_get_project_details');
assert(projectDetailsTool && projectDetailsTool.outputSchema.properties.sector && projectDetailsTool.outputSchema.properties.managerName && projectDetailsTool.outputSchema.properties.descriptionHtml);
const projectFilesTool = listed.tools.find((tool) => tool.name === 'congres_get_project_files');
assert(projectFilesTool && projectFilesTool.inputSchema.properties.projectId && projectFilesTool.outputSchema.properties.acceptedExtensions);
const projectDownloadTool = listed.tools.find((tool) => tool.name === 'congres_download_project_file');
assert(projectDownloadTool && projectDownloadTool.inputSchema.properties.projectId && projectDownloadTool.inputSchema.properties.fileId);
const projectUploadTool = listed.tools.find((tool) => tool.name === 'congres_upload_project_file');
assert(projectUploadTool && projectUploadTool.inputSchema.properties.contentBase64 && projectUploadTool.inputSchema.properties.fileName && projectUploadTool.inputSchema.properties.confirm);
const pageStructureTool = listed.tools.find((tool) => tool.name === 'congres_get_page_structure');
assert(pageStructureTool && pageStructureTool.inputSchema.properties.kind);
assert(pageStructureTool.inputSchema.properties.kind.enum.includes('panels'));
const cloneOptionsTool = listed.tools.find((tool) => tool.name === 'congres_get_project_clone_options');
assert(cloneOptionsTool && cloneOptionsTool.inputSchema.properties.projectId && cloneOptionsTool.outputSchema.properties.targetScopes);
const performanceDashboardTool = listed.tools.find((tool) => tool.name === 'congres_get_performance_dashboard');
assert(performanceDashboardTool && performanceDashboardTool.inputSchema.properties.indicatorOffset && performanceDashboardTool.outputSchema.properties.indicators);
const mailTemplateFormTool = listed.tools.find((tool) => tool.name === 'congres_get_mail_template_form_fields');
assert(mailTemplateFormTool && mailTemplateFormTool.outputSchema.properties.fields && mailTemplateFormTool.outputSchema.properties.canSelectGlobal);
const mailTemplateDetailsTool = listed.tools.find((tool) => tool.name === 'congres_get_mail_template_details');
assert(mailTemplateDetailsTool && mailTemplateDetailsTool.inputSchema.properties.templateName && mailTemplateDetailsTool.outputSchema.properties.bodyHtml);
const mailTemplatesTool = listed.tools.find((tool) => tool.name === 'congres_get_mail_templates');
assert(mailTemplatesTool && mailTemplatesTool.outputSchema.properties.templates);
const projectCreateTool = listed.tools.find((tool) => tool.name === 'congres_create_project');
assert(projectCreateTool && projectCreateTool.inputSchema.properties.projectName && projectCreateTool.inputSchema.properties.descriptionHtml && projectCreateTool.inputSchema.properties.confirm);
const projectCloneTool = listed.tools.find((tool) => tool.name === 'congres_clone_project');
assert(projectCloneTool && projectCloneTool.inputSchema.properties.copyName && projectCloneTool.inputSchema.properties.confirm);
const projectDeleteTool = listed.tools.find((tool) => tool.name === 'congres_delete_project');
assert(projectDeleteTool && projectDeleteTool.inputSchema.properties.projectName && projectDeleteTool.inputSchema.properties.confirm);
const taskDetailsTool = listed.tools.find((tool) => tool.name === 'congres_get_task_details');
assert(taskDetailsTool && taskDetailsTool.inputSchema.properties.taskName && taskDetailsTool.outputSchema.properties.description);
const taskCreateFieldsTool = listed.tools.find((tool) => tool.name === 'congres_get_task_create_fields');
assert(taskCreateFieldsTool && taskCreateFieldsTool.outputSchema.properties.panels && taskCreateFieldsTool.outputSchema.properties.recurrenceOptions);
const taskCreateTool = listed.tools.find((tool) => tool.name === 'congres_create_task');
assert(taskCreateTool && taskCreateTool.inputSchema.properties.taskName && taskCreateTool.inputSchema.properties.confirm && taskCreateTool.outputSchema.properties.unverifiedFields);
const taskUpdateTool = listed.tools.find((tool) => tool.name === 'congres_update_task');
assert(taskUpdateTool && taskUpdateTool.inputSchema.properties.taskName && taskUpdateTool.inputSchema.properties.confirm && taskUpdateTool.outputSchema.properties.updatedFields);
const personalTaskTool = listed.tools.find((tool) => tool.name === 'congres_create_personal_task');
assert(personalTaskTool && personalTaskTool.inputSchema.properties.taskName && personalTaskTool.inputSchema.properties.confirm);
const profileUpdateTool = listed.tools.find((tool) => tool.name === 'congres_update_own_profile');
assert(profileUpdateTool && profileUpdateTool.inputSchema.properties.confirm && profileUpdateTool.outputSchema.properties.updatedFields);
const managerOptionsTool = listed.tools.find((tool) => tool.name === 'congres_get_user_manager_options');
assert(managerOptionsTool && managerOptionsTool.inputSchema.properties.module && managerOptionsTool.outputSchema.properties.modules);
assert.deepEqual(managerOptionsTool.inputSchema.properties.module.enum, ['calendar', 'task', 'project', 'performance']);
assert(managerOptionsTool.outputSchema.properties.modules.items.properties.roleOptions && managerOptionsTool.outputSchema.properties.modules.items.properties.extraOptions);
const scopeFilterTool = listed.tools.find((tool) => tool.name === 'congres_set_scope_filter');
assert(scopeFilterTool && scopeFilterTool.inputSchema.properties.page && scopeFilterTool.inputSchema.properties.scope && scopeFilterTool.inputSchema.properties.confirm);
assert.equal(scopeFilterTool.inputSchema.properties.page.const, 'project_dashboard');
assert.match(scopeFilterTool.description, /dashboard_project_scope_uuid/);

const called = await rpc('tools/call', {
  name: 'integration_status',
  arguments: {},
});
assert(!called.isError && called.content.length > 0);
assert.deepEqual(called.structuredContent, {
  server: 'ready',
  upstreamCredentialsConfigured: true,
  businessTools: 72,
  v2ImplementedBusinessTools: 72,
  unavailableBusinessTools: 0,
  congresV3ContractConfirmed: false,
  writesEnabled: true,
});

const invalidArguments = await rpc('tools/call', {
  name: 'integration_status',
  arguments: { unexpected: true },
});
assert.equal(invalidArguments.isError, true);

const unconfirmedWrites = [
  ['congres_v2_manage_project_steps', { action: 'create', projectId: '123e4567-e89b-12d3-a456-426614174000', projectName: 'Synthetic project', stepName: 'Synthetic step' }],
  ['congres_v2_update_scope', { scopeId: '123e4567-e89b-12d3-a456-426614174000', currentName: 'Synthetic scope', newName: 'Renamed scope' }],
  ['congres_create_project', { projectName: 'Unauthorized write check', description: 'Safe synthetic description', startDate: '2026-11-27', manager: 'manager', scope: 'scope', status: 'draft', priority: 'normal' }],
  ['congres_clone_project', { projectName: 'Source project', copyName: 'Copy project' }],
  ['congres_delete_project', { projectName: 'Project to delete' }],
  ['congres_delete_project_file', { projectId: '1', fileId: '1' }],
  ['congres_add_project_occurrence', { projectId: '1', body: 'Unauthorized occurrence check' }],
  ['congres_update_project', { projectName: 'Project to update', status: 'not_started' }],
  ['congres_update_project_tags', { projectName: 'Project to update', groups: [{ group: 'Tipo', tags: ['Edificação'] }] }],
  ['congres_manage_project_tag_catalog', { action: 'delete_tag', groupName: 'Área', tagName: 'Infraestrutura' }],
  ['congres_manage_reference_catalog', { action: 'delete', catalog: 'event_types', name: 'Synthetic reference' }],
  ['congres_manage_routines', { action: 'delete', routineName: 'Synthetic routine' }],
  ['congres_create_task', { taskName: 'Unauthorized task check', panel: 'panel', status: 'not_started', priority: 'normal' }],
  ['congres_create_personal_task', { taskName: 'Unauthorized personal task check' }],
  ['congres_update_task', { taskName: 'Unauthorized task check', status: 'pending' }],
  ['congres_update_own_profile', { phone: '999-999' }],
  ['congres_set_scope_filter', { page: 'project_dashboard', scope: 'Synthetic scope' }],
];
for (const [name, args] of unconfirmedWrites) {
  const rejected = await rpc('tools/call', { name, arguments: args });
  assert.equal(rejected.isError, true, `${name} accepted a write without confirm=true`);
}
const explicitlyCheckedWrites = new Set(unconfirmedWrites.map(([name]) => name));
for (const tool of writeTools) {
  if (explicitlyCheckedWrites.has(tool.name)) continue;
  const rejected = await rpc('tools/call', { name: tool.name, arguments: {} });
  assert.equal(rejected.isError, true, `${tool.name} accepted an incomplete write request`);
}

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
  assert((process.env.USUARIO_CONGRES || process.env.CONGRES_USERNAME) && (process.env.PASSWORD_CONGRES || process.env.CONGRES_PASSWORD), 'Credenciais Congres não configuradas no ambiente seguro');
  if (process.env.CONGRES_MCP_CRUD_TEST !== '1') {
  const taskSearch = await rpc('tools/call', {
    name: 'congres_search_tasks',
    arguments: { status: 'pending', page: 1, limit: 1 },
  });
  assert.equal(taskSearch.isError, undefined, taskSearch.content?.map((item) => item.text).join(' ') ?? 'Task search failed without a sanitized message');
  assert.equal(taskSearch.structuredContent.count, 1);
  assert.equal(taskSearch.structuredContent.items.length, 1);
  assert.equal(taskSearch.structuredContent.items[0].status, 'pending');

  const taskCreateFields = await rpc('tools/call', { name: 'congres_get_task_create_fields', arguments: {} });
  assert.equal(taskCreateFields.isError, undefined, taskCreateFields.content?.map((item) => item.text).join(' ') ?? 'Task create fields read failed');
  assert(taskCreateFields.structuredContent.statuses.length > 0);
  assert(taskCreateFields.structuredContent.priorities.length > 0);
  assert(taskCreateFields.structuredContent.panels.length > 0);

  for (const catalog of ['event_types', 'person_roles']) {
    const references = await rpc('tools/call', { name: 'congres_get_reference_catalog', arguments: { catalog } });
    if (catalog === 'event_types') {
      assert.equal(references.isError, true, 'Event type catalog remains unavailable until a V2 contract is confirmed');
      continue;
    }
    assert.equal(references.isError, undefined, references.content?.map((item) => item.text).join(' ') ?? 'Reference catalog GET failed');
    assert.equal(references.structuredContent.catalog, catalog);
    assert(references.structuredContent.items.length > 0);
    assert(references.structuredContent.items.every((item) => typeof item === 'string' && item.length > 0));
  }

  for (const kind of ['calendars', 'user_directory']) {
    const structure = await rpc('tools/call', { name: 'congres_get_page_structure', arguments: { kind } });
    assert.equal(structure.isError, undefined, structure.content?.map((item) => item.text).join(' ') ?? `Page structure GET failed: ${kind}`);
    assert.equal(structure.structuredContent.kind, kind);
    assert(structure.structuredContent.title === null || typeof structure.structuredContent.title === 'string');
    assert(Array.isArray(structure.structuredContent.headings) && Array.isArray(structure.structuredContent.tables));
    assert(Array.isArray(structure.structuredContent.formFields));
    assert(structure.structuredContent.tables.every((table) => Number.isInteger(table.rowCount) && table.rowCount >= 0));
  }

  const calendarCompatibility = await rpc('tools/call', { name: 'congres_get_calendar_configuration_fields', arguments: {} });
  assert.equal(calendarCompatibility.isError, undefined, calendarCompatibility.content?.map((item) => item.text).join(' ') ?? 'Calendar structure GET failed');
  assert.equal(calendarCompatibility.structuredContent.kind, 'calendars');
  assert(Array.isArray(calendarCompatibility.structuredContent.tables));

  const mailTemplates = await rpc('tools/call', { name: 'congres_get_mail_templates', arguments: {} });
  assert.equal(mailTemplates.isError, undefined, mailTemplates.content?.map((item) => item.text).join(' ') ?? 'Email template list GET failed');
  assert(Array.isArray(mailTemplates.structuredContent.templates));
  assert(mailTemplates.structuredContent.templates.length <= 50);
  assert(mailTemplates.structuredContent.templates.every((name) => typeof name === 'string' && name.length > 0));

  const routines = await rpc('tools/call', { name: 'congres_get_routines', arguments: {} });
  assert.equal(routines.isError, undefined, routines.content?.map((item) => item.text).join(' ') ?? 'Routine list GET failed');
  assert(Array.isArray(routines.structuredContent.items));
  assert(routines.structuredContent.items.every((routine) => typeof routine.routineId === 'string'
    && typeof routine.name === 'string' && typeof routine.active === 'boolean'
    && typeof routine.shared === 'boolean'));

  const workView = await rpc('tools/call', { name: 'congres_get_work_view', arguments: { page: 1, perPage: 3 } });
  assert.equal(workView.isError, undefined, workView.content?.map((item) => item.text).join(' ') ?? 'V2 work overview failed');
  assert(Array.isArray(workView.structuredContent.projects.items));
  assert(Array.isArray(workView.structuredContent.tasks.items));
  assert.equal(typeof workView.structuredContent.queue.calendarEvents, 'number');

  const projectSearch = await rpc('tools/call', {
    name: 'congres_search_projects',
    arguments: { status: 'in_progress', page: 1 },
  });
  assert.equal(projectSearch.isError, undefined, projectSearch.content?.map((item) => item.text).join(' ') ?? 'Project search failed without a sanitized message');
  assert(projectSearch.structuredContent.count > 0 && projectSearch.structuredContent.count <= 10);
  assert(projectSearch.structuredContent.items.every((item) => item.status === 'in_progress'
    && (item.sector === null || typeof item.sector === 'string')));

  const projectDetail = await rpc('tools/call', {
    name: 'congres_get_project_details',
    arguments: { id: projectSearch.structuredContent.items[0].id },
  });
  assert.equal(projectDetail.isError, undefined, projectDetail.content?.map((item) => item.text).join(' ') ?? 'Project details failed without a sanitized message');
  assert.equal(projectDetail.structuredContent.id, projectSearch.structuredContent.items[0].id);
  assert.equal(typeof projectDetail.structuredContent.name, 'string');
  assert(projectDetail.structuredContent.description === null || typeof projectDetail.structuredContent.description === 'string');
  assert(projectDetail.structuredContent.sector === null || typeof projectDetail.structuredContent.sector === 'string');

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
  assert.equal(operations.length, 112);
  assert.equal(new Set(operations.map((operation) => operation.path)).size, 93);
  assert.equal(capabilities.structuredContent.capabilityGroups.length, 6);
  assert.equal(capabilities.structuredContent.capabilityGroups.reduce((count, group) => count + group.operationCount, 0), 112);
  assert.equal(capabilities.structuredContent.capabilityGroups.reduce((count, group) => count + group.executableOperations, 0), 95);
  const groupCounts = operations.reduce((counts, operation) => {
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
  const planningCatalog = await rpc('tools/call', {
    name: 'congres_accessible_capabilities',
    arguments: { capabilityGroup: 'planning_reference' },
  });
  assert.equal(planningCatalog.isError, undefined, planningCatalog.content?.map((item) => item.text).join(' ') ?? 'Filtered capability lookup failed without a sanitized message');
  assert.equal(planningCatalog.structuredContent.observedOperations.length, 30);
  assert(planningCatalog.structuredContent.observedOperations.every((operation) => operation.capabilityGroup === 'planning_reference'));
  assert.equal(operations.filter((operation) => operation.mcpEnabled).length, 95);
  assert.equal(operations.filter((operation) => operation.mcpEnabled && operation.method === 'POST').length, 49);
  assert(operations.every((operation) => operation.toolAssociations.length > 0));
  assert(operations.filter((operation) => operation.mcpEnabled && operation.method !== 'POST').every((operation) => ['GET', 'unknown'].includes(operation.method)));
  const projectUpdate = operations.find((operation) => operation.module === 'projects' && operation.operation === 'update');
  assert(projectUpdate && projectUpdate.mcpEnabled && projectUpdate.accessEvidence === 'write_readback_verified');
  const detailReads = operations.filter((operation) => operation.accessEvidence === 'read_http_200' && !operation.mcpEnabled);
  assert.deepEqual(detailReads, []);
  const globalSearch = operations.find((operation) => operation.path === '/site/search');
  assert.deepEqual(globalSearch?.queryParameters, ['search']);
  const performance = operations.find((operation) => operation.path === '/performance/model/dashboard');
  assert(performance?.mcpEnabled);
  assert.equal(performance?.accessEvidence, 'route_http_200');
  const deleteAction = capabilities.structuredContent.observedOperations.find((operation) => operation.operation === 'delete' && operation.module === 'projects');
  assert(deleteAction && deleteAction.mcpEnabled === true && deleteAction.method === 'POST');
  const tagDelete = capabilities.structuredContent.observedOperations.find((operation) => operation.path === '/tag/delete');
  assert(tagDelete && tagDelete.evidence === 'script' && tagDelete.method === 'POST' && tagDelete.mcpEnabled === true && tagDelete.responseEvidence === 'not_observed');
  const routineClone = capabilities.structuredContent.observedOperations.find((operation) => operation.path === '/task/routine/clone');
  assert(routineClone && routineClone.method === 'GET' && routineClone.mcpEnabled === true);
  }

  if (process.env.CONGRES_MCP_CRUD_TEST === '1') {
    const callTool = async (name, args) => {
      const result = await rpc('tools/call', { name, arguments: args });
      assert.equal(result.isError, undefined, result.content?.map((item) => item.text).join(' ') ?? `${name} failed`);
      assert(result.structuredContent, `${name} did not return structuredContent`);
      return result.structuredContent;
    };
    const exactProjects = async (name) => {
      const result = await callTool('congres_search_projects', { query: name, page: 1 });
      return result.items.filter((item) => item.name === name);
    };
    const cleanup = async (name) => {
      if (!name) return;
      const matches = await exactProjects(name);
      if (matches.length === 1) await callTool('congres_delete_project', { projectName: name, confirm: true });
      assert.equal((await exactProjects(name)).length, 0, 'Temporary project cleanup did not complete');
    };
    const originalName = 'Rua João da Matta Souza - TESTE';
    const originalMatches = await exactProjects(originalName);
    assert.equal(originalMatches.length, 1, 'The authorized original TESTE project is not unique; no CRUD test was started');
    const originalBefore = await callTool('congres_get_project_details', { id: originalMatches[0].id });
    const runId = globalThis.crypto.randomUUID().slice(0, 8);
    const projectName = `MCP CRUD validation ${Date.now()} ${runId}`;
    const copyName = `${projectName} copy`;
    let createdName = projectName;
    let copiedName = copyName;
    try {
      assert.equal((await exactProjects(projectName)).length, 0, 'Generated project title already exists; no creation was attempted');
      const baseOptions = await callTool('congres_get_project_create_fields', {});
      let manager;
      let scope;
      for (const candidate of baseOptions.managers.slice(0, 20)) {
        const options = await callTool('congres_get_project_create_fields', { manager: candidate });
        if (options.scopes?.length) {
          manager = candidate;
          scope = options.scopes[0];
          break;
        }
      }
      assert(manager && scope, 'No visible manager has a visible project scope; no project was created');
      const groups = [];
      for (const [groupName, tagName] of [['Tipo', 'Edificação'], ['Bairro', 'Village'], ['Projetista', 'Amurel']]) {
        const group = baseOptions.groups.find((candidate) => candidate.name === groupName);
        if (group?.options.includes(tagName)) groups.push({ group: groupName, tags: [tagName] });
      }
      const status = baseOptions.statuses.includes('draft') ? 'draft' : baseOptions.statuses[0];
      const priority = baseOptions.priorities.includes('normal') ? 'normal' : baseOptions.priorities[0];
      const created = await callTool('congres_create_project', {
        projectName,
        description: 'Projeto temporário criado para validar as operações CRUD do MCP.',
        startDate: new Date().toISOString().slice(0, 10),
        manager,
        scope,
        status,
        priority,
        groups,
        confirm: true,
      });
      assert.equal(created.projectName, projectName);
      assert.equal(created.verified, true);

      const updated = await callTool('congres_update_project', { projectName, status: 'not_started', confirm: true });
      assert.equal(updated.verified, true);
      assert.equal(updated.status, 'not_started');

      const cloned = await callTool('congres_clone_project', { projectName, copyName, confirm: true });
      assert.equal(cloned.projectName, copyName);
      assert(['draft', 'not_started', 'in_progress', 'interrupted', 'finished', 'archived'].includes(cloned.status));
      assert.equal(cloned.verified, true);

      const deletedCopy = await callTool('congres_delete_project', { projectName: copyName, confirm: true });
      assert.equal(deletedCopy.deleted, true);
      copiedName = undefined;
      const deletedOriginal = await callTool('congres_delete_project', { projectName, confirm: true });
      assert.equal(deletedOriginal.deleted, true);
      createdName = undefined;
    } finally {
      await cleanup(copiedName);
      await cleanup(createdName);
    }
    const originalAfterMatches = await exactProjects(originalName);
    assert.equal(originalAfterMatches.length, 1, 'The original TESTE project changed or disappeared during CRUD validation');
    const originalAfter = await callTool('congres_get_project_details', { id: originalAfterMatches[0].id });
    assert.deepEqual(originalAfter, originalBefore, 'The original TESTE project details changed during CRUD validation');
    console.log('MCP CRUD validation: temporary project created, edited, copied, and both temporary records deleted; original TESTE detail unchanged.');
  }
}

console.log(process.env.CONGRES_MCP_LIVE === '1'
  ? 'MCP smoke: endpoint privado, handshake e leituras autenticadas limitadas passaram; nenhuma escrita de negócio foi executada.'
  : 'MCP smoke: auth, Origin, limite de corpo, tools/list (70), contratos (25 escritas com confirmação) e validação de chamadas passaram. Use CONGRES_MCP_LIVE=1 para leituras autenticadas limitadas.');
