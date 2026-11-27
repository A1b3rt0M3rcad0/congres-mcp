import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getObservedOperations } from '../src/congres.ts';

const operations = getObservedOperations();
const toolsByOperation = new Map([
  ['tasks.search', 'congres_search_tasks'],
  ['projects.search', 'congres_search_projects'],
  ['projects.open_detail', 'congres_get_project_details'],
  ['search.site_search', 'congres_search_global'],
]);
const cell = (value) => String(value ?? '—').replaceAll('|', '\\|').replaceAll('\n', ' ');
const codes = (values) => values?.length ? values.map((value) => `\`${cell(value)}\``).join(', ') : '—';
const lines = [
  '# Inventário autenticado do frontend',
  '',
  'Atualizado em ' + new Date().toISOString().slice(0, 10) + ' a partir de `getObservedOperations()`. O arquivo registra nomes de rotas/campos, nunca valores de registros, IDs, cookies ou credenciais.',
  '',
  `**Cobertura:** ${operations.length} entradas, ${new Set(operations.map((operation) => operation.path)).size} caminhos distintos, ${operations.filter((operation) => operation.mcpEnabled).length} operações de negócio expostas como Tools.`,
  '',
  '`accessEvidence` descreve o que foi visto: `read_http_200` confirma apenas a leitura observada; `route_http_200` confirma carregamento de página; `form_visible`/`control_visible` confirmam controles visíveis; `script_reference` confirma referência estática. Nenhum desses últimos estados prova autorização do backend por ação ou registro.',
  '`capabilityGroup` agrupa todas as operações em seis domínios funcionais. O grupo organiza o catálogo; apenas os registros com Tool MCP têm execução disponível.',
  '`responseEvidence` classifica a evidência registrada: `mcp_output_contract_validated` para buscas de tarefas/projetos, detalhe de projeto e busca global; `http_200_schema_unknown` para leituras/páginas cujo schema não foi aprovado; `not_observed` para operações sem resposta observada. A busca global expõe somente projetos/tarefas e contagens de eventos/atas, pois os schemas dessas duas categorias não foram observados com resultados. O inventário reflete referências preservadas, não promete capturar todo tráfego dinâmico do frontend.',
  '',
  'Os campos com `index` ou `*` representam nomes repetidos em controles dinâmicos; os valores numéricos observados foram substituídos por marcadores.',
  '',
  '| Grupo | Módulo | Operação | Método | Caminho | Origem | Evidência de acesso | Evidência de resposta | Parâmetros query | Campos body | Tool MCP |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
];

for (const operation of operations) {
  const key = `${operation.module}.${operation.operation}`;
  lines.push(`| ${cell(operation.capabilityGroup)} | ${cell(operation.module)} | ${cell(operation.operation)} | ${cell(operation.method)} | \`${cell(operation.path)}\` | ${cell(operation.evidence)} | ${cell(operation.accessEvidence)} | ${cell(operation.responseEvidence)} | ${codes(operation.queryParameters)} | ${codes(operation.bodyFields)} | ${toolsByOperation.get(key) ?? '—'} |`);
}

lines.push('', 'O catálogo não implementa proxy HTTP. Escritas e ações de efeito colateral continuam desabilitadas no MCP.', '');
await writeFile(fileURLToPath(new URL('../docs/api-inventory.md', import.meta.url)), lines.join('\n'));
