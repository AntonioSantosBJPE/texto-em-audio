# 1.8: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Verificação: Sonnet em contexto novo, ao fim de cada fase.

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só
dos arquivos das áreas mexidas (`.claude/rules/testing.md`), com o `workers: 1` do `playwright.config.ts`. Nunca `git checkout`
sobre trabalho não commitado; antes de mutar, commit ou cópia do arquivo. Teste que precisa de espera extra para passar é
defeito: reproduza e relate. Limite aceito entra em "Limites aceitos" da spec no mesmo commit do teste que o documenta.

Situação: protótipos e D1 a D19 aprovados em 15/12/2026. T00 feita e revisada. Plano e itens (2), (4), (5) e o texto do (9) aprovados pelo dono em 15/12/2026.

- [x] **T00** Design técnico: ler o código das áreas tocadas e escrever o design (hoje em `design.md`), sem código.
  · feito quando: o orquestrador revisou; decisão de arquitetura levada ao dono · prova: `design.md`

### Fase 1: mudança de fase e Detalhe

- [x] **T01** `src/domain/phase.ts` (design 3.1): transições (de `new` só `unraveling`), avaliação, pergunta, modo e ação por
  fase, `historyEntries`. `shared/lib/phases.ts` ganha `activity` e `listenSplit` (saem de `detail-parts.tsx`).
  · feito quando: unitários verdes e mutação de `phase.ts` sem sobrevivente relevante · prova: C-01
- [x] **T02** Dados e servidor (design 2.1–2.5): tabela `phase_change` com CHECKs e migração; `changePhase` com
  `recorded|conflict|not-found|rejected` e `lockUser`; `deleteText` → `has_history` (escuta ou mudança, mesma transação);
  `TextSummary.hasHistory`; `readStudyText` com histórico e `createdAt`; seed e apoio de e2e (`addPhaseChange`, `resetTexts`).
  · feito quando: testes de banco verdes, inclusive duas conexões e mutação do filtro de dono · prova: C-02, C-03 (banco), C-08 (banco)
- [x] **T03** Detalhe (design 3.6, protótipo "Entrega 1.8 · Detalhe"): `phase-card`, "Começar a desvendar" como botão que
  grava e navega (falha e conflito no `NoticeRegion`), `phase-dialog` (painel no celular, diálogo no computador; de Concluído
  nada marcado), `use-phase-change` (mesmo ID no reenvio, clique duplo, resposta velha ignorada), `phase-history`, contador
  dividido, motivo novo do menu e do diálogo de apagar. E2E existentes afetados atualizados (lista no design 5).
  · feito quando: DOM e e2e da lista verdes, celular e computador · prova: C-03 (DOM/e2e), C-04 a C-08
- [x] **T04** Verificação da fase 1 (verifier) e conformance; percurso no navegador sobre o build.
  · resultado: C-01 a C-08 verdes; achados corrigidos em `4b15ce7` (CHECKs isolados, consulta de reenvio por conta, 44 px);
  selo do protótipo alinhado ao app (`12b8c44`). Percurso no navegador do T3 Code sobre o build: 1280 e 390, claro e escuro,
  teclado no diálogo (Tab, setas, Enter, Esc com foco de volta), rede fora com "Tentar de novo", menu "Apagar" travado; console sem erros.

### Fase 2: Dominar

- [x] **T05** `src/domain/repeat.ts` (design 3.1): limites, busca ↔ modo, passo, `PlayClock`, `afterPass`, textos de estado.
  · feito quando: unitários verdes e mutação de `repeat.ts` sem sobrevivente relevante · prova: C-09
- [x] **T06** Extração sem mudar o Praticar (design 3.2): `useListenSession`, `listen-parts.tsx` (`ListenCounter`, `SpeedMenu`,
  `QueueNotice`, `NoAudio` com `message`, `ListenTopBar`), `ModeSwitch` com `StudyMode` e o link Dominar. Commit próprio.
  · feito quando: nenhum teste do Praticar muda de asserção; DOM e e2e `praticar*`, `ajustes-velocidade`, `player-practice`
  verdes · prova: rede do Praticar (C-14 da 1.7 em diante continuam)
- [x] **T07** Dominar (design 3.3–3.6): rota `textos.$textId.dominar` com `repetir`/`minutos`, `dominate-page`,
  `dominate-parts`, `use-repeat-run`, sessão com as opções do Praticar, teclado, fim por N e por X, estados do protótipo.
  · feito quando: DOM e e2e novos verdes (`dominar*`) · prova: C-10 a C-16
- [x] **T08** Fechamento: foco e anúncios, axe claro e escuro, 44 px, 390 px, capturas do build contra os protótipos.
  · feito quando: e2e de fechamento verdes e capturas anexadas · prova: C-17, C-18
- [x] **T09** Verificação da fase 2 (verifier) e conformance; percurso no navegador; `gate:all`.
  · prova: C-19 · resultado: C-09 a C-19 verdes, sem bloqueio; conformance corrigida em `61e8bd1` e `83a7097` (sem áudio
  com ponto e sem contador, anel 4/3, axe no DOM, relógio falso no lugar de 380 ms, capturas que provam sem áudio, falha e
  carregando). `gate:all` verde e e2e `dominar*` + `praticar` (30) verdes depois das correções. Percurso no navegador do
  T3 Code sobre o build: Detalhe → Dominar, teclado (espaço, `+`, →), fim por N com escuta contada, X minutos contando só o
  tempo tocando, pular sem escuta, 390 claro e escuro, console sem erros.

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `phase.test.ts` + mutação | feito |
| C-02, C-03 | `phase-change.db.test.ts`, `texts*.db.test.ts`, `apagar-escuta.e2e.ts` | feito (banco e e2e) |
| C-04 a C-08 | DOM do Detalhe e do painel; `fase-mudar`, `fase-comecar`, `fase-falha` e2e | feito na T03 |
| C-09 | `repeat.test.ts` + mutação | feito |
| C-10 a C-16 | `dominar*.e2e.ts`, `textos.$textId.dominar.dom.test.tsx` | feito na T07 |
| C-17, C-18 | `dominar-fechamento.e2e.ts`, `pnpm captures` (captures/2026-12-15/*dominar*) | feito na T08 |
| C-19 | `pnpm gate`, `gate:all`, CI | verde |

## Despachos

- 15/12/2026 · T00 · implementer (Sonnet) · `f913571`
- 15/12/2026 · T01–T03 · implementer (Sonnet) · `f9613d1`, `bd628fa`, `b05ba36`
- 15/12/2026 · T04 · verifier (Sonnet) + conformance (Haiku); correções: implementer (Sonnet) · `4b15ce7`
- 15/12/2026 · T05–T08 · implementer (Sonnet) · `4338f23`, `d79faf8`, `2995f48`, `945fdb5`
- 15/12/2026 · T09 · verifier (Sonnet) + conformance (Haiku); correções: implementer (Sonnet) · `61e8bd1`, `83a7097`
