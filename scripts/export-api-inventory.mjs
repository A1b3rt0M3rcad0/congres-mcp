import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getObservedOperations } from '../src/congres.ts';

const operations = getObservedOperations();
const routeSource = await readFile(fileURLToPath(new URL('../app/api/mcp/route.ts', import.meta.url)), 'utf8');
const registeredTools = new Set([...routeSource.matchAll(/server\.registerTool\(\s*'([^']+)'/g)].map((match) => match[1]));
const unknownTools = [...new Set(operations.flatMap((operation) => operation.toolAssociations.map((association) => association.name)))]
  .filter((name) => !registeredTools.has(name));
if (unknownTools.length) throw new Error(`Operation catalog references unregistered MCP tools: ${unknownTools.join(', ')}`);
if (operations.some((operation) => operation.toolAssociations.length === 0)) {
  throw new Error('Every observed operation must have an MCP tool association.');
}
for (const operation of operations) {
  const coverage = operation.toolAssociations.map((association) => association.coverage);
  const valid = operation.mcpEnabled
    ? coverage.every((kind) => kind === 'direct' || kind === 'equivalent')
    : coverage.every((kind) => kind === 'limited_alternative' || kind === 'catalog_only');
  if (!valid) throw new Error(`Operation ${operation.module}.${operation.operation} has inconsistent executability and association coverage.`);
  if (coverage.includes('catalog_only') && operation.toolAssociations.some((association) => association.name !== 'congres_accessible_capabilities')) {
    throw new Error(`Catalog-only operation ${operation.module}.${operation.operation} must point to congres_accessible_capabilities.`);
  }
}
const enabledTools = new Set(operations.filter((operation) => operation.mcpEnabled)
  .flatMap((operation) => operation.toolAssociations.flatMap((association) => association.name)));
const cell = (value) => String(value ?? '—').replaceAll('|', '\\|').replaceAll('\n', ' ');
const codes = (values) => values?.length ? values.map((value) => `\`${cell(value)}\``).join(', ') : '—';
const lines = [
  '# Inventário autenticado do frontend',
  '',
  'Atualizado em ' + new Date().toISOString().slice(0, 10) + ' a partir de `getObservedOperations()`. O arquivo registra nomes de rotas/campos, nunca valores de registros, IDs, cookies ou credenciais.',
  '',
  `**Cobertura:** ${operations.length} entradas, ${new Set(operations.map((operation) => operation.path)).size} caminhos distintos, ${operations.filter((operation) => operation.mcpEnabled).length} operações executáveis associadas a ${enabledTools.size} Tools de negócio; todas as operações têm uma associação no MCP.`,
  '',
  '`accessEvidence` descreve o que foi visto: `read_http_200` confirma apenas a leitura observada; `route_http_200` confirma carregamento de página; `form_visible`/`control_visible` confirmam controles visíveis; `script_reference` confirma referência estática; `write_http_200` registra apenas que um POST real recebeu HTTP 200, sem confirmar o efeito; `write_readback_verified` registra mutações limitadas confirmadas por leitura independente e não comprova permissão para outros registros ou operações.',
'`capabilityGroup` agrupa todas as operações em seis domínios funcionais. `mcpEnabled` indica que o runtime tem despacho MCP para a operação. Método, caminho e campos podem preservar a referência histórica V1; `supportReason` esclarece quando uma Tool cobre o caso por um contrato V2 equivalente. `toolAssociations` registra cobertura `direct`, `equivalent`, `limited_alternative` ou `catalog_only`; uma associação catalog-only aponta para `congres_accessible_capabilities` e não executa a rota.',
  '`responseEvidence` classifica a evidência registrada: `mcp_output_contract_validated` para buscas, formulários GET, detalhe de projeto, busca global e catálogos GET de tags e referências; `http_200_schema_unknown` para leituras/páginas cujo schema não foi aprovado; `not_observed` para operações sem resposta observada. A criação de tarefa usa o formulário observado, mas o POST não foi chamado ao vivo; o read-back confirma título, situação, prioridade e os campos de descrição/prazo enviados, enquanto painel e recorrência permanecem marcados como não verificados. A criação de tarefa pessoal lê o formulário autenticado, envia apenas CSRF/título e confirma a presença do título por busca; seu POST também não foi chamado ao vivo e não há exclusão de tarefa mapeada. A edição de tarefa limita os campos a situação, prioridade, descrição e prazo, preserva os demais valores do formulário e confere cada campo solicitado por GET independente; seu POST também não foi chamado ao vivo. As sete ações POST da taxonomia de tags, seis operações POST dos catálogos de referência e três operações de mutação de rotinas têm contratos de requisição extraídos do frontend, mas respostas e permissões não foram validadas em chamada real. A leitura da lista de rotinas retornou um array vazio nesta conta; o schema dos registros continua desconhecido. A busca global expõe somente projetos/tarefas e contagens de eventos/atas, pois os schemas dessas duas categorias não foram observados com resultados. O inventário reflete referências preservadas, não promete capturar todo tráfego dinâmico do frontend.',
  '',
  'Os campos `TagGroup[<groupId>][inputTags]` representam os grupos numéricos dinâmicos observados no formulário; os IDs reais são resolvidos pelo MCP a cada leitura e não ficam fixos no contrato. A rota `/tag/project-index` administra a taxonomia; atribuir tags a um projeto usa o POST observado `/project/project/update`.',
  '',
  '| Grupo | Módulo | Operação | Método | Caminho | Origem | Evidência de acesso | Evidência de resposta | Parâmetros query | Campos body | Tool MCP associada | Estado | Motivo/limite |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
];

for (const operation of operations) {
  const associations = operation.toolAssociations.map((association) => `${association.name} (${association.coverage})`).join(', ');
  lines.push(`| ${cell(operation.capabilityGroup)} | ${cell(operation.module)} | ${cell(operation.operation)} | ${cell(operation.method)} | \`${cell(operation.path)}\` | ${cell(operation.evidence)} | ${cell(operation.accessEvidence)} | ${cell(operation.responseEvidence)} | ${codes(operation.queryParameters)} | ${codes(operation.bodyFields)} | ${associations} | ${operation.mcpEnabled ? 'Executável' : 'Não executável'} | ${cell(operation.supportReason)} |`);
}

lines.push('', '|---|---|---|', '| Disponibilidade | Operações | Tratamento |', '| Executável | ' + operations.filter((operation) => operation.mcpEnabled).length + ' | Associada a Tool direta/equivalente. |', '| Alternativa limitada | ' + operations.filter((operation) => operation.toolAssociations.some((association) => association.coverage === 'limited_alternative')).length + ' | Substituto útil, mas sem equivalência funcional completa; os limites ficam descritos por operação. |', '| Catálogo apenas | ' + operations.filter((operation) => operation.toolAssociations.every((association) => association.coverage === 'catalog_only')).length + ' | Registrada no catálogo de capacidades com motivo; a ação upstream não é executável até validação do contrato/acesso. |', '', 'O catálogo não implementa proxy HTTP. As Tools de escrita exigem autorização explícita, confirmação e valores exatos. As Tools de projeto, tarefa, usuário, referência, rotina, tag, anexo e demais ações tipadas usam o cliente V2; escritas não são consideradas funcionalmente validadas apenas por fixtures. Exportação em massa, estruturas V2 indisponíveis e operações sem contrato seguem limitadas ou catalog-only. Nenhum POST novo foi enviado ao Congres. Operações catalog-only não foram convertidas em chamadas genéricas por falta de contrato HTTP, contexto/leitura de retorno, acesso ou porque dependem de uma interação browser-side.', '');
await writeFile(fileURLToPath(new URL('../docs/api-inventory.md', import.meta.url)), lines.join('\n'));
