import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getObservedOperations } from '../src/congres.ts';

const operations = getObservedOperations();
const toolsByOperation = new Map([
  ['tasks.search', 'congres_search_tasks'],
  ['tasks.create', 'congres_get_task_create_fields, congres_create_task'],
  ['tasks.create_personal', 'congres_create_personal_task'],
  ['tasks.update', 'congres_update_task'],
  ['profile.update_profile_or_password', 'congres_update_own_profile'],
  ['users.search', 'congres_search_users'],
  ['users.open_index', 'congres_get_page_structure, congres_search_users'],
  ['users.open_create_form', 'congres_get_user_create_fields'],
  ['users.create', 'congres_get_user_create_fields, congres_create_user'],
  ['users.update', 'congres_update_user'],
  ['users.open_detail', 'congres_get_user_details'],
  ['users.open_update_form', 'congres_get_user_details, congres_update_user'],
  ['users.list_permissions', 'congres_get_user_permissions'],
  ['users.preflight_add_permission', 'congres_get_user_permissions'],
  ['users.add_permission', 'congres_update_user_permission'],
  ['users.select_managers', 'congres_get_user_manager_options'],
  ['session.select_scope_filter', 'congres_set_scope_filter'],
  ['tasks.open_detail', 'congres_get_task_details'],
  ['tasks.open_update_form', 'congres_get_task_details'],
  ['tasks.open_boards', 'congres_get_work_view'],
  ['tasks.open_calendar', 'congres_get_work_view'],
  ['tasks.open_dashboard', 'congres_get_work_view'],
  ['tasks.open_user_tasks', 'congres_get_work_view'],
  ['session.open_home', 'congres_get_work_view'],
  ['projects.search', 'congres_search_projects'],
  ['projects.open_boards', 'congres_get_work_view'],
  ['projects.open_dashboard', 'congres_get_work_view'],
  ['projects.open_user_projects', 'congres_get_work_view'],
  ['projects.update', 'congres_update_project, congres_update_project_tags'],
  ['projects.open_create_form', 'congres_get_project_create_fields'],
  ['projects.get_scopes_for_user', 'congres_get_project_create_fields, congres_update_project'],
  ['projects.create', 'congres_create_project'],
  ['projects.delete', 'congres_delete_project'],
  ['projects.open_clone_form', 'congres_clone_project'],
  ['projects.clone', 'congres_clone_project'],
  ['projects.open_detail', 'congres_get_project_details'],
  ['projects.open_update_form', 'congres_get_project_details, congres_get_project_tag_fields, congres_update_project, congres_update_project_tags'],
  ['projects.list_attachments', 'congres_get_project_files'],
  ['projects.download_attachment', 'congres_download_project_file'],
  ['projects.upload_attachment', 'congres_upload_project_file'],
  ['search.site_search', 'congres_search_global'],
  ['tags.open_project_tags', 'congres_get_tag_catalog'],
  ['tags.open_project_task_tags', 'congres_get_tag_catalog'],
  ['tags.create', 'congres_manage_project_tag_catalog'],
  ['tags.create_group', 'congres_manage_project_tag_catalog'],
  ['tags.update', 'congres_manage_project_tag_catalog'],
  ['tags.update_group', 'congres_manage_project_tag_catalog'],
  ['tags.delete', 'congres_manage_project_tag_catalog'],
  ['tags.delete_group', 'congres_manage_project_tag_catalog'],
  ['tags.reorder', 'congres_manage_project_tag_catalog'],
  ['references.list_event_types', 'congres_get_reference_catalog'],
  ['references.list_person_roles', 'congres_get_reference_catalog'],
  ['references.view_calendar_structure', 'congres_get_page_structure'],
  ['references.view_panel_structure', 'congres_get_page_structure'],
  ['calendar.open_user_calendar', 'congres_get_page_structure'],
  ['performance.open_user_performance', 'congres_get_page_structure'],
  ['performance.open_model_dashboard', 'congres_get_page_structure'],
  ['routines.open_view', 'congres_get_page_structure'],
  ['references.create_event_type', 'congres_manage_reference_catalog'],
  ['references.update_event_type', 'congres_manage_reference_catalog'],
  ['references.delete_event_type', 'congres_manage_reference_catalog'],
  ['references.create_person_role', 'congres_manage_reference_catalog'],
  ['references.update_person_role', 'congres_manage_reference_catalog'],
  ['references.delete_person_role', 'congres_manage_reference_catalog'],
  ['mail_templates.open_task_templates', 'congres_get_mail_templates'],
  ['routines.open_index', 'congres_get_routines'],
  ['routines.create', 'congres_manage_routines'],
  ['routines.update', 'congres_manage_routines'],
  ['routines.delete', 'congres_manage_routines'],
]);
const enabledTools = new Set([...toolsByOperation.values()].flatMap((names) => names.split(', ')));
const cell = (value) => String(value ?? '—').replaceAll('|', '\\|').replaceAll('\n', ' ');
const codes = (values) => values?.length ? values.map((value) => `\`${cell(value)}\``).join(', ') : '—';
const lines = [
  '# Inventário autenticado do frontend',
  '',
  'Atualizado em ' + new Date().toISOString().slice(0, 10) + ' a partir de `getObservedOperations()`. O arquivo registra nomes de rotas/campos, nunca valores de registros, IDs, cookies ou credenciais.',
  '',
  `**Cobertura:** ${operations.length} entradas, ${new Set(operations.map((operation) => operation.path)).size} caminhos distintos, ${operations.filter((operation) => operation.mcpEnabled).length} operações habilitadas, mapeadas para ${enabledTools.size} Tools de negócio.`,
  '',
  '`accessEvidence` descreve o que foi visto: `read_http_200` confirma apenas a leitura observada; `route_http_200` confirma carregamento de página; `form_visible`/`control_visible` confirmam controles visíveis; `script_reference` confirma referência estática; `write_http_200` registra apenas que um POST real recebeu HTTP 200, sem confirmar o efeito; `write_readback_verified` registra mutações limitadas confirmadas por leitura independente e não comprova permissão para outros registros ou operações.',
  '`capabilityGroup` agrupa todas as operações em seis domínios funcionais. O grupo organiza o catálogo; apenas os registros com Tool MCP têm execução disponível.',
  '`responseEvidence` classifica a evidência registrada: `mcp_output_contract_validated` para buscas, formulários GET, detalhe de projeto, busca global e catálogos GET de tags e referências; `http_200_schema_unknown` para leituras/páginas cujo schema não foi aprovado; `not_observed` para operações sem resposta observada. A criação de tarefa usa o formulário observado, mas o POST não foi chamado ao vivo; o read-back confirma título, situação, prioridade e os campos de descrição/prazo enviados, enquanto painel e recorrência permanecem marcados como não verificados. A criação de tarefa pessoal lê o formulário autenticado, envia apenas CSRF/título e confirma a presença do título por busca; seu POST também não foi chamado ao vivo e não há exclusão de tarefa mapeada. A edição de tarefa limita os campos a situação, prioridade, descrição e prazo, preserva os demais valores do formulário e confere cada campo solicitado por GET independente; seu POST também não foi chamado ao vivo. As sete ações POST da taxonomia de tags, seis operações POST dos catálogos de referência e três operações de mutação de rotinas têm contratos de requisição extraídos do frontend, mas respostas e permissões não foram validadas em chamada real. A leitura da lista de rotinas retornou um array vazio nesta conta; o schema dos registros continua desconhecido. A busca global expõe somente projetos/tarefas e contagens de eventos/atas, pois os schemas dessas duas categorias não foram observados com resultados. O inventário reflete referências preservadas, não promete capturar todo tráfego dinâmico do frontend.',
  '',
  'Os campos `TagGroup[<groupId>][inputTags]` representam os grupos numéricos dinâmicos observados no formulário; os IDs reais são resolvidos pelo MCP a cada leitura e não ficam fixos no contrato. A rota `/tag/project-index` administra a taxonomia; atribuir tags a um projeto usa o POST observado `/project/project/update`.',
  '',
  '| Grupo | Módulo | Operação | Método | Caminho | Origem | Evidência de acesso | Evidência de resposta | Parâmetros query | Campos body | Tool MCP |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
];

for (const operation of operations) {
  const key = `${operation.module}.${operation.operation}`;
  lines.push(`| ${cell(operation.capabilityGroup)} | ${cell(operation.module)} | ${cell(operation.operation)} | ${cell(operation.method)} | \`${cell(operation.path)}\` | ${cell(operation.evidence)} | ${cell(operation.accessEvidence)} | ${cell(operation.responseEvidence)} | ${codes(operation.queryParameters)} | ${codes(operation.bodyFields)} | ${toolsByOperation.get(key) ?? '—'} |`);
}

lines.push('', 'O catálogo não implementa proxy HTTP. As Tools de escrita exigem autorização explícita, confirmação e título/nome exatos. Criação, edição, cópia e exclusão de projeto são confirmadas por leituras independentes; a edição de tarefa verifica os campos fornecidos por leitura independente. `congres_create_task` exige confirmação e não envia anexos; seu POST ainda não foi testado no Congres e não há exclusão de tarefa mapeada para garantir reversão. `congres_create_personal_task` envia somente título/CSRF e confirma o título por busca, mas não há exclusão de tarefa mapeada e seu POST não foi testado no Congres. `congres_update_task` preserva campos omitidos e não altera título, anexos, valor ou atribuições; seu POST ainda não foi testado no Congres. `congres_manage_project_tag_catalog` oferece ações específicas com confirmação para a taxonomia global de tags; `congres_manage_reference_catalog` cria, renomeia ou exclui tipos de eventos/cargos, bloqueia exclusão de item em uso e não teve POST testado ao vivo. `congres_get_routines` lê somente nomes, estados e contagens sem IDs/nomes de usuários; `congres_manage_routines` cria, atualiza ou exclui pela rotina de nome único e exige confirmação, mas os POSTs e permissões não foram validados ao vivo. Nenhuma Tool de escrita é chamada automaticamente durante os testes; testes reais de escrita exigem aprovação prévia do alvo/ação e plano de reversão confirmado por leitura.', '');
await writeFile(fileURLToPath(new URL('../docs/api-inventory.md', import.meta.url)), lines.join('\n'));
