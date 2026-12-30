# 4.3: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Verificação: completa (tempos do usuário, corrida e texto digitado).

- [x] **T00** `design.md`: estado da sugestão e das marcas de conferência, obtenção do áudio, corrida, peças, testes. Feito quando: revisado pelo orquestrador.
- [x] **T01** Regra em `src/domain` e medição com fala real. Prova: C-01, C-02, C-03. O dono aceitou o "Conferir" abaixo da meta no curto e longo (C-02).
- [x] **T02** Baixar, decodificar e calcular; sugerir, descartar, cancelar e falhar no passo 3. Prova: C-05, C-06 e C-07 no DOM.
- [x] **T03** Conferir: aviso, marcas, próxima, desfazer. Prova: C-05 e C-08 no DOM.
- [x] **T04** E2E, axe, capturas, tabela de e2e da regra de testes. Prova: C-04, C-07, C-08, C-09.

## Despachos

| Hora | Quem | O quê | Resultado |
|---|---|---|---|
| 16:15 | Sonnet (protótipo) · implementer A (T01) · implementer B (T00) | em paralelo | |
| 30/12 05:40 | Orquestrador (Opus) | T00: `main` juntada, design revisto e aprovado | [x] |
| 30/12 05:40 | implementer A (T01) · implementer B (T02 e T03, em cópia separada) · Sonnet (áudios e gabarito do C-02) | em paralelo | |
| 06:52 | implementer A: medição e calibração (`c209529`) · implementer B: T04 e ajustes (`0ea05f4` a `6d2827b`) | em paralelo | metas do capítulo lido atingidas; diálogo caiu para 16% |
| 07:01 | Sonnet: 19 áudios novos | diálogo, frases curtas, ruído e música para ajuste | 49 itens |
| 07:16 | verifier (completa: tempos do usuário, corrida, texto digitado) · conformance | `6d2827b`, CI verde | 1 bloqueia, 2 a corrigir; conforme |
| 07:29 | implementer B: correções (`6caa016`, `4e4740f`) · implementer A: recalibração (`779f87d`) | em paralelo | diálogo inédito 99%, longo 99% |
| 07:36 | verifier: reverificação · medição refeita | correções e regra | 1 bloqueia (corrida com áudio trocado); números confirmados; meta do "Conferir" a decidir |
| 07:44 | implementer B: segunda leva (`23c2f62`) | | 3 mutações novas ou mais por item |
| 07:48 | verifier: segunda reverificação · orquestrador: percurso com Playwright e fala real | `23c2f62` | aprovado; sem defeito |

## Tempo

| Etapa (30/12) | Início | Fim | Minutos |
|---|---|---|---|
| Revisão do design e preparo | 05:32 | 05:40 | 8 |
| T01, T02 e T03 em paralelo | 05:40 | 05:51 | 11 |
| Áudios e gabarito (caminho mais longo) | 05:40 | 06:52 | 72 |
| Calibração e T04 em paralelo | 06:52 | 07:12 | 20 |
| Verificação, correções, áudios novos e recalibração | 07:12 | 07:47 | 35 |

Referência do porte grande: 2 h por fase. O que mais custou foi montar o gabarito de fala real.
