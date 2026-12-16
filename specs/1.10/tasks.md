# 1.10: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Verificação: Sonnet em contexto novo, ao fim (fase única, D1).

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só
dos arquivos das áreas mexidas (`.claude/rules/testing.md`), com o `workers: 1` do `playwright.config.ts`. Nunca `git checkout`
sobre trabalho não commitado; antes de mutar, commit ou cópia do arquivo. Teste que precisa de espera extra para passar é
defeito: reproduza e relate. Limite aceito entra em "Limites aceitos" da spec no mesmo commit do teste que o documenta.

Situação: protótipo e D1 a D14 aprovados em 16/12/2026. T00 feita e revisada; decisões 1 a 7 do design aprovadas pelo dono no
mesmo dia, todas na recomendação (revisão do orquestrador no `design.md`). Plano aprovado pelo dono em 16/12/2026. Verificação (T10) sem achado que bloqueie; correções em `9b94ffb`.

- [x] **T00** Design técnico: ler o código das áreas tocadas e escrever `design.md`, sem código.
  · feito quando: o orquestrador revisou; decisão de arquitetura levada ao dono · prova: `design.md`

- [x] **T01** Servidor: migração `0013` (`mode` aceita `playlist`), `source` na escuta (Zod, `recordListen`, `ListenQueue.enqueue`,
  item antigo vale `study`), `mode: 'playlist'` no Zod, no tipo e na fila de sessões, piso por modo (decisão 1: 5 s no `playlist`); corrigir o comentário de `schemas.ts` sobre `source` (decisão 4).
  · feito quando: banco grava escuta `playlist` com a fase do texto e sessão `playlist`; Praticar e Dominar seguem gravando `study`
  · prova: `study.server.db.test.ts`, `listen-queue.test.ts`, `study-clock.test.ts` · design 2.1, 2.2, 2.3
- [x] **T02** Regra pura `src/domain/playlist.ts` (seleção, contagens, rápidas, semente, `buildQueue`, `reorderRest`, `moveItem`,
  `removeAt`, `criterionKey`, `canGoNext`) e `parseOuvirSearch`/`ouvirSearchParams`; exportar de `domain/text-list` o que a URL reaproveita.
  · feito quando: C-01 e C-02 (parte pura) e C-04 (URL) provados em unidade · prova: `domain/playlist.test.ts`, Stryker no arquivo · design 3.1
- [x] **T03** `getPlayableTexts`: `readPlayableTexts` (primeira variante com áudio pronto, não arquivado, tags, escutas, velocidade),
  server function, `queries.ts` da feature `playlist`.
  · feito quando: só textos do dono, não arquivados, um áudio por texto · prova: `playable.db.test.ts`, `playlist.server.db.test.ts`
  (C-01) · design 2.2
- [x] **T04** Motor: `PlaylistMode`, `play(..., { playlist })`, `setRepeat`, `setQueue`, repetir no fim e no `next`, `skipped`,
  `subscribeTrackEnded`, `textId` no `PlayedEvent`, velocidade da playlist, `PriorAudio`, `tea.player.v1` com `playlist`.
  · feito quando: fila de playlist toca, repete, reordena sem recarregar, restaura do aparelho; suítes do motor existentes sem alteração
  · prova: `player-playlist.test.ts`, `player-persistence.test.ts`, `player-missing.test.ts`, `media-session.test.ts` (C-02, C-05, C-08 parte) · design 3.3
- [x] **T05** Extrair o relógio do tempo de estudo para `shared/study-time/study-time-tracker.ts`; `use-study-time.ts` vira o fino.
  · feito quando: comportamento idêntico · prova: `use-study-time.dom.test.tsx` sem alteração e verde, mais teste do rastreador · design 3.5
- [x] **T06** `PlaylistTracking` no `_authed.tsx`: escuta (`source: 'playlist'`), rastreador por faixa, aviso de faixa pulada, contador da sessão.
  · feito quando: a playlist grava escuta e sessão em qualquer tela; pular antes dos 80% não grava; Praticar e Dominar não contam em dobro
  · prova: `playlist-tracking.dom.test.tsx`, `study-time-tracker.dom.test.tsx` (C-06, C-07, C-08) · design 3.4, 3.5
- [x] **T07** Tela Ouvir, montagem e lista da fila: rota com `validateSearch` e loader, rápidas, seletor, escolher textos, `queue-list`
  (×, arrastar, Alt+↑/↓, modo editar), `use-playlist-queue`, vazio. Consulte o protótipo `design/telas/ouvir.html` em 1280 e 390 px.
  · feito quando: critério na URL refaz a montagem; editar e tocar a fila funcionam; axe sem violação
  · prova: `ouvir-page.dom.test.tsx`, `queue-list.dom.test.tsx` (C-01, C-02, C-03, C-04) · design 3.2
- [x] **T08** "Tocando": `now-playing` no computador, `playing-view` no celular (D14), embaralhar e repetir ao vivo, escutas e "sessão n",
  `NextButton` com `canGoNext`, cartão registrado para o mini-player sumir.
  · feito quando: tocar, próxima, anterior, repetir e embaralhar pela tela, pelo mini-player e pela Media Session
  · prova: `ouvir-page.dom.test.tsx`, `mini-player.dom.test.tsx` (C-02, C-05) · design 3.2, 3.6
- [x] **T09** E2E e capturas: `ouvir-fila`, `ouvir-url`, `ouvir-tocar`, `ouvir-escuta`, `ouvir-falha`, `ouvir-axe`, `ouvir-celular`,
  `ouvir-captura` (1280 e 390 px, claro e escuro), apoio em `e2e/support/db.ts` (textos com áudio, `readListens` por `source`), e linhas
  de tabela de e2e em `.claude/rules/testing.md`.
  · feito quando: C-03 a C-09 provados no navegador e capturas comparadas com o protótipo · prova: os e2e acima e as capturas · design 5
- [x] **T10** Verificação: `verifier` (Sonnet, contexto novo) e `conformance` (Haiku); percurso do orquestrador no navegador sobre o build.
  · feito quando: sem achado "bloqueia" aberto; limites registrados na spec · prova: relatórios

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `domain/playlist.test.ts`, `playable.db.test.ts`, `playlist.server.db.test.ts` (T02, T03) | provado |
| C-02 | `playlist.test.ts`, `player-playlist.test.ts`, `ouvir-page.dom.test.tsx` (T02, T04, T08); ao vivo no `ouvir-tocar` | provado |
| C-03 | `queue-list.dom.test.tsx`; `ouvir-fila` (×, Alt+↑/↓, arrastar, fila tocando, alça desligada) e `ouvir-celular` (editar) | provado |
| C-04 | `playlist.test.ts`; `ouvir-url` (`fases=` vazio no roteador e ao recarregar, link refaz, valor inválido, fila volta da mesma faixa e posição) | provado |
| C-05 | `mini-player.dom.test.tsx`; `ouvir-tocar` (tela, mini-player ao navegar, Media Session, repetir) | provado |
| C-06 | `playlist-tracking.dom.test.tsx`, banco; `ouvir-escuta` (origem e fase, pular não conta, rede fora chega uma vez) | provado |
| C-07 | `study-time-tracker.dom.test.tsx`, `study.server.db.test.ts` (T05, T06); sem e2e próprio (faixas de 3 s ficam abaixo do piso de 5 s) | provado em unidade, DOM e banco |
| C-08 | `player-missing.test.ts`, `playlist-tracking.dom.test.tsx`; `ouvir-falha` (sumido pula com aviso, fila guardada sumida, rede fora com "Tentar de novo" do mesmo ponto) | provado |
| C-09 | `ouvir-axe`, `ouvir-celular`; capturas em `captures/2026-12-16/ouvir-*` (1280 e 390 px, claro e escuro) comparadas com o protótipo (relatório) | provado; percurso do orquestrador no build (1280 escuro, 390 claro e escuro) |

## Despachos

- 16/12/2026 · T00 · implementer (Sonnet) · `35a1e33`
- 16/12/2026 · T01–T03 · implementer (Sonnet) · T01 `1fc9780`, T02 `7306cfb`, T03 neste commit
- 16/12/2026 · T04–T06 · implementer (Sonnet) · T04 `617a11c`, T05 `ca40fa8`, T06 neste commit
- 16/12/2026 · T07–T08 · implementer (Sonnet) · T07 `aedf941`, T08 neste commit
- 16/12/2026 · ajuste e T09 · implementer (Sonnet) · ajuste `49f1c03`, T09 neste commit
- 16/12/2026 · T10 · verifier (Sonnet) + conformance (Haiku), sem achado que bloqueie; percurso do orquestrador no navegador do T3 Code sobre o build; correções: implementer (Sonnet) · `9b94ffb`; percurso: fila de 3 textos tocou em sequência e seguiu na tela Textos, 3 escutas e 3 sessões `playlist` no banco, vista Tocando no celular, claro e escuro, console sem erro
