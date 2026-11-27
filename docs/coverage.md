# Matriz de cobertura

| Capacidade | Contrato/evidência | Estado | Tool MCP | Escrita |
|---|---|---|---|---|
| `integration_status` | Estado local e presença booleana das credenciais; não chama upstream | Implementada | Sim | Não |
| `congres_accessible_capabilities` | Login normal, GET `/task/task/mine`, rotas visíveis da sessão e inventário estático de 98 entradas/87 caminhos com origem, parâmetros, campos e `accessEvidence` | Implementada; informativa | Sim | Não |
| Busca de tarefas | GET `/task/task/index`; filtros observados; saída minimizada para ID, título, status e projectId | Implementada e validada | Sim | Não |
| Busca de projetos | GET `/project/project/index`; filtros observados; saída minimizada para ID, nome, ano, status e prioridade | Implementada e validada | Sim | Não |
| Detalhe de tarefa | GET `/task/task/view?id=…` retornou HTTP 200 para item já visível; schema de resposta não aprovado | Inventariada; fora da superfície executável | Não | Não |
| Detalhe de projeto | GET `/project/project/view?id=…` retornou HTTP 200 para item já visível; schema de resposta não aprovado | Inventariada; fora da superfície executável | Não | Não |
| Formulários de atualização | GET das páginas de edição retornou HTTP 200 e revelou nomes de campos; POST não enviado | Inventariados; escrita não validada | Não | Desabilitada |
| Busca global | GET `/site/search?search=…` devolveu quatro coleções vazias em consulta sintética; item schema não observado | Parcial; insuficiente para Tool | Não | Não |
| Rotas de menu, formulários, links e scripts | 29 de 30 páginas HTTP 200; 46 scripts; detalhes no catálogo completo e `docs/api-inventory.md` | Ampla, mas parcial | Apenas catálogo | Não |
| CRUD, anexos, permissões, rotinas, tags, referências, escopos, calendários, modelos e ações de projeto | Métodos/campos vistos em formulários ou scripts; sem chamada nem teste de sandbox | Inventariados, sem permissão de backend comprovada | Não | Desabilitada |
| Deployment Vercel | Nenhum projeto remoto configurado ou deployment pedido nesta etapa | Preparação documentada; não publicado | — | — |

A matriz de acesso real por usuário, papel, registro e ação permanece desconhecida. `route_http_200`, `form_visible`, `control_visible` e `script_reference` são evidências frontend, não autorização efetiva. As duas buscas de lista são as únicas Tools de negócio habilitadas.
