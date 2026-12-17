# 1.11: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Verificação: Sonnet em contexto novo, ao final (fase única, D1).

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só
dos arquivos das áreas mexidas (`.claude/rules/testing.md`), com o `workers: 1` do `playwright.config.ts`. Nunca `git checkout`
sobre trabalho não commitado; antes de mutar, commit ou cópia do arquivo. Teste que precisa de espera extra para passar é
defeito: reproduza e relate. Limite aceito entra em "Limites aceitos" da spec no mesmo commit do teste que o documenta.
**Sem `style` inline** em nenhum JSX (`.claude/rules/frontend.md`; `pnpm lint` reprova): largura de barra pelo `<progress>`
(`ProgressBar`), tamanhos e cores por classe e tokens do tema, nada de variável CSS escrita no JSX.

Situação: spec e protótipo aprovados em 17/12/2026. T00 aguarda a revisão do orquestrador; as decisões 1 a 3 do design
(seção 7) vão ao dono antes da T01 (a 1 muda a T01 e a T02; a 2 muda a T04).

- [x] **T00** Design técnico: ler o código das áreas tocadas e escrever `design.md`, sem código.
  · feito quando: o orquestrador revisou; decisão de arquitetura levada ao dono · prova: `design.md`
- [x] **T01** Regra pura: `src/domain/today.ts` (`dayWindow`, `minutesFromSeconds`, `goalProgress`, `formatTodayHeading`,
  `pickToday`, `REVIEW_CRITERION`, `reviewOrigin`, `modeOf`); `planPlaylist` em `domain/playlist.ts` e `usePlaylistQueue.play`
  passando a usá-la; `sortTexts` lendo `lastStudiedAt` (e o campo no tipo `TextSummary`), conforme a decisão 1.
  · feito quando: C-01 (parte pura), C-02, C-04 (escolha e limite de 4), C-05 (plano da fila) e C-08 provados em unidade; os
  testes de Ouvir e da lista de Textos seguem verdes · prova: `domain/today.test.ts`, `domain/playlist.test.ts`,
  `domain/text-list.test.ts`, Stryker nos três arquivos de `domain` tocados · design 3.1, 3.2, 3.3, 3.4
- [x] **T02** Servidor: `lastStudiedAt` em `listTexts`; `server/today/today.ts` (`readToday`) com a soma do dia por
  `started_at` na janela do fuso; `features/today/today.server.ts` e `schemas.ts` (`authed`, `z.strictObject({})`).
  · feito quando: o banco devolve minutos do dia (todos os modos, ontem fora, virada pelo `started_at`), meta e fuso de Ajustes,
  destaque, outros, itens da revisão; só dados do dono; `pnpm lint` (`check-server-fns`) aceita a função · prova: `server/today/today.db.test.ts`,
  `features/today/today.server.db.test.ts`, `server/texts/texts.db.test.ts` (C-01, C-02, C-04, C-05 dados) · design 2.1, 2.2, 3.2
- [x] **T03** Extrações compartilhadas, sem mudar comportamento: `shared/lib/labels.ts` (`numberLabel`, `textsLabel`, `totalLabel`,
  `listensLabel`, `sentencesLabel`), `shared/components/mode-link.tsx`, `shared/components/progress-bar.tsx` (as duas cópias passam
  a usá-lo), `MODE_LABEL` em `shared/lib/phases.ts`, `useOnStudySessionDelivered` em `shared/listen/use-listen-queue.ts`.
  · feito quando: nenhum teste existente muda além de caminho de import; o hook novo e o `ProgressBar` têm teste próprio; o
  `no-inline-style` cobre o `ProgressBar` · prova: `text-list.dom.test.tsx`, `ouvir-page.dom.test.tsx`, `audio-upload.dom.test.tsx`,
  `translation-step.dom.test.tsx`, `no-inline-style.dom.test.tsx`, teste do hook; e2e `lista`, `ouvir-fila`, `detalhe-caminhos`,
  `audio-upload`, `traducoes` · design 3.7
- [x] **T04** Tela: rota `index.tsx` com loader (`fetchQuery`, `staleTime: 0`, `gcTime: 0`), `queries.ts`, `today-page`,
  `goal-card`, `focus-card`, `others-list`, `today-states` (esqueleto e falha com o `LoadFailure`), `stale-notice`; sem o botão de
  tocar da revisão (cartão só com o link). Consulte `design/telas/hoje-praticar.html` (Hoje e "Entrega 1.11") em 1280 e 390 px.
  · feito quando: os estados do protótipo (normal, vazio, sem estudo, meta batida, sem concluídos, carregando, falha e falha ao
  atualizar com o conteúdo mantido) aparecem certos; axe sem violação; a resposta velha não sobrescreve a nova · prova:
  `today-page.dom.test.tsx` (C-01, C-02, C-03, C-04, C-07, C-08 na tela), `pages.dom.test.tsx` ajustado · design 3.6, 3.8, 3.9, 4
- [x] **T05** Revisar ouvindo: `use-review-playback.ts` e `review-card.tsx`: tocar a fila embaralhada pela `planPlaylist`, pausar
  e retomar, "ligada" pelo `origin`, `prepare` da primeira faixa, link para Ouvir pelo `ouvirSearchParams`.
  · feito quando: tocar não sai da Hoje, o botão vira Pausar, o mini-player aparece, o cartão abre Ouvir com `?fases=concluido`, sem
  concluídos tocáveis o cartão some · prova: `use-review-playback.dom.test.tsx`, `today-page.dom.test.tsx` (C-05) · design 3.4
- [x] **T06** Atualizar os minutos: `use-refresh-today.ts` (entrega de sessão e de escuta invalidam `todayKeys.all`) e
  `refetchOnWindowFocus: 'always'` na consulta.
  · feito quando: abrir, voltar o foco e a batida de 30 s releem; sem entrega não relê; nada soma no aparelho · prova:
  `use-refresh-today.dom.test.tsx` (C-06) · design 3.5
- [x] **T07** E2E e apoio: `e2e/hoje-continuar`, `hoje-revisar`, `hoje-falha`, `hoje-axe`, `hoje-celular` (`.e2e.ts`); apoio em
  `e2e/support/db.ts` (sessão com início no dia do fuso, meta, texto concluído com áudio); linha da Hoje na tabela de
  `.claude/rules/testing.md`, mais `hoje-*` nas linhas de player, Ouvir, tempo de estudo e casca que a Hoje toca.
  · feito quando: C-01 a C-07 e a parte de teclado e axe do C-09 provados no navegador, sem espera fixa de animação; a sessão
  semeada não depende da hora do dia · prova: os cinco e2e, mais os arquivos da tabela das áreas tocadas na T03 · design 5
- [x] **T08** Capturas e comparação: passos novos em `scripts/captures.ts` para os estados (sem textos, sem estudo, meta batida,
  sem concluídos, revisão tocando, carregando, falha e falha ao atualizar); capturas do build em 1280 e 390 px, claro e escuro,
  comparadas com o protótipo. Quem gera abre cada imagem e diz o que ela mostra (lição da 1.8).
  · feito quando: cada captura mostra o estado que o nome diz e bate com o protótipo; sem erro de console · prova: `pnpm captures`
  e o relatório, C-09 · design 5
- [x] **T09** Verificação: `verifier` (Sonnet, contexto novo) e `conformance` (Haiku); percurso do orquestrador no navegador sobre o build.
  · feito quando: sem achado "bloqueia" aberto; limites registrados na spec · prova: relatórios

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `domain/today.test.ts`, `today.db.test.ts`, `today.server.db.test.ts`, `today-page.dom.test.tsx`; `hoje-continuar` (T01, T02, T04, T07) | pendente |
| C-02 | `domain/today.test.ts`, `domain/text-list.test.ts`, `texts.db.test.ts`, `today.db.test.ts`, `today-page.dom.test.tsx`; `hoje-continuar` | pendente |
| C-03 | `today-page.dom.test.tsx`; `hoje-continuar` | pendente |
| C-04 | `domain/today.test.ts`, `today-page.dom.test.tsx`; `hoje-continuar` | pendente |
| C-05 | `domain/playlist.test.ts`, `use-review-playback.dom.test.tsx`, `today-page.dom.test.tsx`; `hoje-revisar`, `hoje-celular` | pendente |
| C-06 | `use-refresh-today.dom.test.tsx`; `hoje-revisar` | pendente |
| C-07 | `today-page.dom.test.tsx`; `hoje-falha` | pendente |
| C-08 | `domain/today.test.ts` | pendente |
| C-09 | capturas 1280 e 390 (claro e escuro) comparadas com o protótipo; `hoje-axe`, `hoje-celular`; percurso do orquestrador | pendente |

## Despachos

- T00 · implementer (Sonnet) · 8d9d555
- Lote 1: T01–T03 · implementer (Sonnet) · 4ac3d5c, fd6eec7, 5409881
- Lote 2: T04–T06 · implementer (Sonnet) · 1607f90, c6754e2, ab97fd2
- Lote 3: T07–T08 · implementer (Sonnet) · 8f6d1fe, da871ed, 8e9cb3d, 6ca343d, b252c23
- Verificação: verifier (Sonnet) e conformance (Haiku); percurso do orquestrador no navegador do T3 sobre o build
- Correções: implementer (Sonnet) · 72e6804, e1081d0, e3271e9, 1a3c737
