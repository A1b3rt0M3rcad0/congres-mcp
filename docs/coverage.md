# Matriz de cobertura

| Capacidade | Contrato/evidência | Estado | Tool MCP | Escrita |
|---|---|---|---|---|
| `integration_status` | Estado local e presença booleana das credenciais; não chama upstream | Implementada | Sim | Não |
| `congres_accessible_capabilities` | Login normal, GET `/task/task/mine`, rotas visíveis e `capabilityGroups` com resumo das 98 entradas/87 caminhos; aceita filtro opcional por grupo | Implementada; informativa | Sim | Não |
| Organização do inventário | `capabilityGroup` classifica todas as 98 entradas em seis domínios: 36 work management, 1 search, 22 identity/access, 30 planning/reference, 7 communications e 2 analytics | Implementada como metadado; só operações com contrato validado executam | Sim, via catálogo | Não |
| Evidência de respostas | 4 contratos MCP validados, 23 operações HTTP 200 sem schema aprovado e 71 sem resposta observada | Classificação estática das evidências registradas; não enumera todos os status/respostas possíveis | Sim, como metadado | Não |
| Busca de tarefas | GET `/task/task/index`; filtros observados; saída minimizada para ID, título, status e projectId | Implementada e validada | Sim | Não |
| Busca de projetos | GET `/project/project/index`; texto, status e ID de tag observada; saída minimizada para ID, nome, ano, status e prioridade | Implementada e validada | Sim | Não |
| Busca global | GET `/site/search?search=…`; itens de projetos/tarefas reduzidos a ID e título; eventos/atas retornam somente contagens | Implementada e validada com resultados em projetos/tarefas | Sim | Não |
| Detalhe de projeto | GET `/project/project/view?id=…`; schema minimizado para ID, nome e descrição em texto simples | Implementada e validada com projeto já visível | Sim | Não |
| Detalhe de tarefa | GET `/task/task/view?id=…` retornou HTTP 200; página contém formulário de comentário/atribuição e schema de leitura ainda não aprovado | Inventariada; fora da superfície executável | Não | Não |
| Formulários de atualização | GET das páginas de edição retornou HTTP 200 e revelou nomes de campos; nenhum POST de negócio foi enviado | Inventariados; POST de projeto permanece sem Tool | Não | Desabilitada |
| Referências e estruturas | 4 rotas de evento, papel de pessoa, calendário e painel retornaram HTTP 200; conteúdo não apresentou contrato de lista estável no HTML recebido | Verificadas; sem Tool | Não | Não |
| Quadros e painéis | 9 rotas de projeto, tags, rotinas, tarefas, calendário e dashboard retornaram HTTP 200; respostas são páginas agregadas sem schema MCP aprovado | Verificadas; sem Tool | Não | Não |
| Busca por eventos/atas | As duas categorias apareceram vazias nas consultas com resultado; schema de itens não observado | Parcial; só contagens expostas pela busca global | Parcial | Não |
| Rotas pessoais e de usuários | Calendários, desempenho, usuários, permissões e tarefas pessoais podem expor dados pessoais ou de terceiros; GET `/user/list-permission` não confirmou resposta autenticada 200 | Mantidas no inventário; sem leitura de detalhes de terceiros nem Tool | Não | Não |
| Rotina `/task/routine/clone` | GET catalogado, porém com semântica de ação e risco de efeito colateral | Não chamado nem habilitado | Não | Desabilitada |
| CRUD, anexos, permissões, rotinas, tags, escopos, calendários e demais ações | Métodos/campos vistos em formulários ou scripts; nenhuma operação de negócio foi enviada | Inventariados; sem permissão de backend comprovada | Não | Desabilitada |
| Deployment Vercel | Nenhum deployment feito neste ciclo | Preparação documentada; não publicado | — | — |

Quatorze páginas GET de navegação, referência, modelos de email, quadros e rotinas foram testadas autenticadas neste ciclo e retornaram HTTP 200. A tentativa de ler `/user/list-permission` não confirmou HTTP 200 na rota pedida; não foi repetida nem contornada. Páginas agregadas ou controles sem schema de resposta não foram convertidos em Tools genéricas. A matriz de acesso real por usuário, papel, registro e ação permanece desconhecida: `route_http_200`, `form_visible`, `control_visible` e `script_reference` não provam autorização efetiva.

Validação direcionada de projeto em 2026-11-27: a busca exata encontrou o registro pelo título sem exigir ID. O parser remove metadados observados de lista (`| #ID | datas`), detalhe (`(#ID)`) e busca global (`- (percentual)`) para manter o título consistente. Detalhe GET e busca global retornaram o mesmo título; busca de tarefas pelo nome do projeto não encontrou itens na primeira página. Nenhuma escrita foi enviada.
