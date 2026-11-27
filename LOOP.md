# Loop de execução

Estado persistente em state/progress.md. Atualize a cada iteração: fase, hipótese, ação, evidência sanitizada, resultado, arquivos, próximo passo, bloqueios. Nunca grave secrets ou dados brutos.

```
carregar regras, estado e critérios de aceitação
inventariar contexto e dependências
while houver trabalho viável e autorizado:
    escolher próximo critério não satisfeito por dependência e impacto
    explorar somente o necessário (Graphify quando útil)
    executar alteração ou investigação mínima
    validar com teste/evidência apropriados
    se falhar: classificar, corrigir e repetir com hipótese nova
    se bloqueio externo: registrar e seguir para outra atividade independente
    atualizar estado e matriz de cobertura
    reavaliar critérios, dependências e regressões
executar bateria final e verificar endpoint remoto se autorizado
emitir relatório de conclusão ou conclusão parcial, com evidências
```

Ordem: 01 Harness → 02 Discovery → 03 Contratos → 04 Implementação → 05 Testes → 06 Deploy. Faça ciclos internos por capacidade, não um lote gigante. Descoberta pode voltar à especificação; testes podem voltar à implementação. Ao falhar, faça até três tentativas fundamentadas por bloqueio técnico antes de mudar estratégia; não repita login inválido, não faça brute force, respeite limites e Retry-After. Pare se novas tentativas implicarem controles, custos ou ações não autorizadas. Trabalhe nas demais atividades. Sem perguntas de aprovação de engenharia; intervenção humana obrigatória externa é bloqueio legítimo, não algo a contornar. Não falsifique conclusão.

## Gate por capacidade
Descoberta confirmada → contrato documentado → permissão verificada → Tool implementada → testes negativos/positivos → teste real autorizado → registrada no catálogo → validação pós-deploy quando disponível. Cada capacidade mantém uma linha na matriz docs/coverage.md.
