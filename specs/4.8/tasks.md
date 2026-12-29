# 4.8: tarefas

Spec: [spec.md](spec.md) (o desenho está nela; sem `design.md`). Verificação: completa, porque há leitura nova no servidor.

- [x] **T01** Regra, leitura no servidor, server function e consulta do Query. Prova: C-01, C-02 (unitário) e C-06.
  - C-06: 500 textos, 5.000 palavras (um quinto agrupado) e 196.000 ocorrências em banco descartável no Postgres de teste:
    7 leituras entre 297 e 324 ms (`EXPLAIN ANALYZE` 378 ms). Sem índice novo.
- [x] **T02** Cartão, ordem, aviso, espera e falha na lista. Prova: C-02, C-03 e C-04 no DOM.
- [x] **T03** E2E, axe, capturas, tetos e tabela de e2e da regra de testes. Prova: C-04, C-05, C-07.

## Despachos

| Hora | Quem | O quê | Resultado |
|---|---|---|---|
| 16:32 | Sonnet (protótipo) · implementer (T01) | em paralelo | `080ce97`, aprovado pelo orquestrador com ajustes, por delegação do dono; `5f80967` |
| 16:41 | implementer: T02 e T03 | mesmo agente da T01 | `a37cb5a`, `26a9ba9` |
| 16:58 | verifier (completa: leitura nova no servidor) · conformance | em paralelo | |

Sem T00: há um contrato novo de servidor (só leitura), e o desenho ficou na seção "Desenho" da spec. O dono aceitou seguir sem
`design.md` em 29/12/2026.
