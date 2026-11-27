# Checkpoint — campos dinâmicos de projeto

Data: 2026-11-27. Escopo: expor leitura e edição de tags dinâmicas do formulário de projeto no MCP e validar a alteração autorizada no projeto de teste. Sem publicação ou deployment.

## Estado atual

- **Tools MCP:** nove Tools no total: status local, catálogo de capacidades e sete Tools de negócio (buscas de tarefas/projetos, detalhe de projeto, busca global, leitura de campos dinâmicos, atualização de descrição/situação e atualização de atribuições dinâmicas).
- **Campos dinâmicos:** `congres_get_project_tag_fields` lê GET `/project/project/update?id=…` e retorna grupos, opções, cardinalidade e seleções atuais. Os seis grupos observados são Área, Tipo, Bairro, Vereador, Programa e Projetista. O conteúdo é embutido no atributo `x-data` do HTML; o parser o extrai sem executar JavaScript.
- **Atualização de tags:** `congres_update_project_tags` envia um POST limitado ao formulário observado, resolve IDs internos pelo rótulo do grupo/opção vigente, preserva grupos omitidos e os demais campos, exige `confirm: true` e verifica por novo GET do formulário e da lista. A configuração global da taxonomia em `/tag/project-index` permanece desabilitada.
- **Execução autorizada:** pelo MCP, no projeto de teste, foram atribuídos Tipo `Edificação`, Bairro `Village` e Projetista `Amurel`. O GET de leitura independente confirmou os três valores; grupos não informados foram preservados pelo próprio read-back da Tool.
- **Atualização anterior:** `congres_update_project` continua habilitando somente situação e linhas descritivas solicitadas, por título único, com CSRF observado e sem anexos ou retry.
- **Catálogo:** 98 operações em 87 caminhos; seis entradas do inventário habilitadas para sete Tools de negócio, seis contratos de resposta MCP validados, 22 respostas HTTP 200 sem schema aprovado e 70 sem resposta observada. O catálogo não representa uma matriz geral de permissões.
- **Validação local:** 32 testes unitários, typecheck, build Next.js e MCP smoke passaram. A leitura e a atualização de tags foram executadas via Streamable HTTP local com bearer efêmero e credenciais existentes do ambiente; chamadas autenticadas usaram proxy e CA configurados, sem desativar TLS.
- **Documentação:** inventário, cobertura, mapa, validação, OpenAPI, README, regras do agente e este checkpoint foram atualizados. Nenhum token, cookie, CSRF, ID ou HTML bruto foi salvo no projeto.

## Limites ativos

- As duas Tools de escrita de projeto só podem ser usadas com título exato, `confirm: true` e autorização explícita para os campos concretos. A evidência deste ciclo se limita ao projeto de teste.
- Gestão global de tags, criação, exclusão, tarefas, usuários, permissões, escopos, calendários e demais escritas continuam fora do MCP.
- Opções e grupos são dinâmicos. Sempre consulte `congres_get_project_tag_fields` antes de enviar rótulos; entradas não disponíveis são rejeitadas antes do POST.
- O pacote declara Node.js 22.x; esta máquina oferece Node.js 24.22.3. Validações passaram em Node 24 com `NODE_OPTIONS=--use-env-proxy` nas chamadas upstream.
- O bearer MCP estático atende um operador; não compartilhar sem OAuth e isolamento por identidade.
- O merge foi feito somente no checkout local. Não houve publicação no GitHub nem deployment na Vercel.
