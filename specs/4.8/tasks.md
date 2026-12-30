# 4.8: tarefas

Spec: [spec.md](spec.md) (o desenho está nela; sem `design.md`). Verificação: completa, porque há leitura nova no servidor.

- [x] **T01** Regra, leitura no servidor, server function e consulta do Query. Prova: C-01, C-02 (unitário) e C-06.
  - C-06: 500 textos, 5.000 palavras (um quinto agrupado) e 196.000 ocorrências em banco descartável no Postgres de teste:
    7 leituras entre 297 e 324 ms (`EXPLAIN ANALYZE` 378 ms). Sem índice novo.
- [x] **T02** Cartão, ordem, aviso, espera e falha na lista. Prova: C-02, C-03 e C-04 no DOM.
- [x] **T03** E2E, axe, capturas, tetos e tabela de e2e da regra de testes. Prova: C-04, C-05, C-07.

## Provas

| Critério | Prova |
|---|---|
| C-01 | `src/server/words/vocabulary.db.test.ts`, `src/domain/words/count.test.ts` |
| C-02 | `src/domain/text-list.test.ts`, `src/routes/_authed/textos.faceis.dom.test.tsx` |
| C-03 | `textos.faceis.dom.test.tsx` (leitura pendente), `e2e/lista.e2e.ts` |
| C-04 | `textos.faceis.dom.test.tsx`, `e2e/lista-faceis-falha.e2e.ts` (`setOffline`) |
| C-05 | `e2e/lista-faceis.e2e.ts` |
| C-06 | Medida descartável: 500 textos, 196.000 ocorrências; 7 leituras de 153 a 171 ms com o filtro por conta |
| C-07 | `e2e/lista-faceis.e2e.ts` (axe, 390 px, capturas com `CAPTURAS=<pasta>`), `scripts/check-bundle-size.ts`; `gate:all` e CI no PR |

## Despachos

| Hora | Quem | O quê | Resultado |
|---|---|---|---|
| 16:32 | Sonnet (protótipo) · implementer (T01) | em paralelo | `080ce97`, aprovado pelo orquestrador com ajustes, por delegação do dono; `5f80967` |
| 16:41 | implementer: T02 e T03 | mesmo agente da T01 | `a37cb5a`, `26a9ba9` |
| 16:58 | verifier (completa: leitura nova no servidor) · conformance | em paralelo | nada bloqueia; seis correções |
| 17:05 | implementer: correções | com mutação em cada uma | `b6e3aa0` |
| 17:21 | verifier: reverificação do diff | cópia | dois defeitos raros (espera sem fim; leitura envelhecida) |
| 17:23 | implementer: correções | com mutação em cada uma | `eb13d17` |
| 17:28 | verifier: reverificação do `eb13d17` | cópia, com o CI do PR | resolvidos, sem regressão; uma observação virou limite aceito |

Sem T00: há um contrato novo de servidor (só leitura), e o desenho ficou na seção "Desenho" da spec. O dono aceitou seguir sem
`design.md` em 29/12/2026.

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
| Mapa, spec e protótipo (junto com a T01) | 16:28 | 16:40 | 12 |
| T01 | 16:32 | 16:38 | 6 |
| T02 e T03 | 16:41 | 16:55 | 14 |
| Verificação e conformance | 16:56 | 17:05 | 9 |
| Correções | 17:05 | 17:20 | 15 |
| Reverificação e fechamento | 17:21 | 17:30 | 9 |
| CI | 17:30 | | |

Horários aproximados de 29/12. Referência do porte médio: 75 min.

CI: na execução 52607650689, todas as etapas dos seis grupos de e2e terminaram com sucesso, mas o GitHub não encerrou os grupos 5 e 6,
nem com o cancelamento. Um commit novo disparou outra execução.
