# 1.10: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00 pelo implementador, sem código; revisado pelo
orquestrador antes da T01. É o guia das tarefas: cada uma cita a seção que segue ("design 3.2" = seção 3.2 daqui). Desvio
depois da aprovação se relata antes de fazer e volta para cá no mesmo commit.

Inventário feito lendo o código em 16/12/2026 (branch `feat/1.10-ouvir`). O que o desenho não resolve sozinho está na seção 7.

## 1. Estado: onde mora cada coisa nova

| Estado | Lugar | Dono (quem escreve) | Observação |
|---|---|---|---|
| Critério da montagem (modo, fases, tags, textos escolhidos), embaralhar, repetir | URL de `/ouvir` (search params com Zod, 3.2) | a tela, por `navigate({ search, replace: true })` | D6, arquitetura §4. Padrões fora da URL: modo `fase` com Dominando e Concluídos marcados (como o protótipo; `fases=` vazio é "nenhuma fase"), embaralhar ligado, repetir desligado. Valor inválido é ignorado (molde de `domain/text-list`) |
| Textos tocáveis (D2, D3) e velocidade padrão | Query `playlistKeys.texts()`, loader com `fetchQuery` e `staleTime: 0` | `getPlayableTexts` (2.2) | Uma consulta só: a tela deriva fases, tags, contagens e rápidas dela com a regra pura (3.1). Não há consulta de tags |
| Fila em reprodução (ordem das variantes, posição, faixa atual) | motor (`PlayerEngine.queue/index`) e `tea.player.v1` | o motor | Já existe. A fila só tem IDs de variante; o `textId` de cada faixa vem do que o motor já sabe do que carrega (`NowPlaying.textId`) |
| Ser "playlist", repetir, "foi embaralhada", ordem-base, velocidade, origem | motor: `PlaylistMode` novo (3.3), exposto em `PlayerState.playlist` e guardado em `tea.player.v1` (campo opcional `playlist`) | o motor, por `play(..., { playlist })`, `setRepeat`, `setQueue` | D6: "a fila em reprodução (ordem, posição, repetir) fica no aparelho". `origin` é a chave canônica do critério que a montou (`criterionKey`), para a tela saber se a lista que mostra é esta fila |
| Áudios pulados porque sumiram | contador `skipped` em `PlayerState` | o motor (em `loadAt` e na renovação que acha o áudio apagado) | Só sobe; zera em `play`. O aviso (D13) sai da diferença entre dois valores |
| Edição da prévia (tirados, ordem manual) | `useState` na tela, dono `OuvirPage`, com a chave do critério junto: trocar o critério zera | a tela | D7: "mudar o critério refaz a fila". É passageiro: recarregar refaz a prévia limpa (a fila que toca, essa sobrevive) |
| Semente da prévia embaralhada | `useState` na tela (número) | a tela; sorteia nova a cada "Tocar fila" | `crypto.getRandomValues` só na tela; a regra recebe a semente (testável) |
| Passada de cada faixa (trechos que tocaram) | `ref` no `PlaylistTracking` (3.4), zera ao trocar de faixa e ao fim dela | o rastreio | Mesma regra de `useListenSession` (`addPlayedSpan`, `passCounts`); o motor só entrega os trechos |
| Relógio do tempo de estudo da faixa | `ref` com `ClockState` dentro do rastreador (3.5) | o rastreador, um por faixa | Igual ao do `useStudyTime` (1.9): nada renderiza o tempo |
| Escutas da sessão de reprodução ("sessão n" do protótipo) | contador em memória do `PlaylistTracking`, lido pela tela com `useSyncExternalStore` | o rastreio; zera em `play` | Só decorativo (protótipo). Perdeu ao recarregar: aceito |
| Aba "Tocando" aberta no celular (D14) | `useState` em `OuvirPage` | a tela | Passageiro. A fila toca com a vista fechada; "voltar" mostra a montagem. Nasce aberta se, ao entrar em Ouvir, a fila do motor tem `playlist` (ajuste de 16/12/2026). Não vai à URL |
| Modo "editar" da lista no celular | `useState` na lista | a lista | Liga os controles (×, subir, descer) |
| Escutas na fila de reenvio | `tea.listen-queue.v1.<userId>` (existe), item ganha `source` | `ListenQueue.enqueue` | `source` ausente em item antigo vale `study` (default no esquema do item) |
| Sessões na fila de reenvio | `tea.study-queue.v1.<userId>` (existe), `mode` aceita `playlist` | o rastreador | |

Nada de novo em cookie. Nada do que toca é duplicado no Query: o motor é a fonte da fila e a tela só lê dele.

## 2. Servidor e dados

### 2.1 Migração `0013_*.sql` (modo `playlist`)

`study_session_mode_check` passa a `mode in ('unravel','practice','master','playlist')`, em `server/db/schema/study-session.ts`
(o design da 1.9 já previa a troca). Gerada por `pnpm db:generate`: `DROP CONSTRAINT` e `ADD CONSTRAINT` na mesma migração;
nenhum dado muda, linhas antigas passam. `listen.source` já aceita `playlist` (`schema/listen.ts`, CHECK `listen_source_check`): sem migração.

### 2.2 Server functions

Em `features/playlist/playlist.server.ts` (feature nova `playlist`; nenhuma importa `features/study` nem `features/texts`).
Todas com `createServerFn`, `authed` e Zod (o `scripts/check-server-fns.ts` cobre sem exceção).

**`getPlayableTexts`** (GET, sem entrada: `z.strictObject({})`), em `server/playlist/playable.ts` `readPlayableTexts(db, userId)`:

| Campo da saída | Origem |
|---|---|
| `texts[]`: `textId`, `number`, `title`, `phase`, `tags: string[]` (por `text_tag.position`), `variantId`, `durationMs`, `listens` | uma consulta principal mais duas auxiliares agrupadas (tags e contagem de `listen`), sem N+1 |
| `playbackRate` | `user_settings.default_playback_rate`, lido no mesmo passo (D12) |

Regra do áudio de cada texto (D2): entre as variantes do texto com `audio_file.status = 'ready'` e `user_id` do dono, a de menor
`position` (`distinct on (text.id) ... order by text.id, text_variant.position`). D3: `text.archived_at is null`. `durationMs`
não nulo (como `readPlayableAudios`). Ordem de saída: `number` ascendente. Sem `limit`: a regra (3.1) limita a **fila** em
`PLAYABLE_MAX_VARIANTS` (500), não a lista. A consulta nunca devolve URL assinada: quem toca pede por `getPlayableAudios`, que o
motor já usa. Resultado `{ status: 'ok', ... }`; consulta com falha é erro de rede normal do loader (tela de erro com "Tentar
de novo", como a lista de textos).

**`recordStudyListen`** (existe): `recordListenInput` ganha `source: z.enum(['study','playlist']).default('study')`;
`recordListen` grava `${input.source}` no lugar do `'study'` fixo (`server/study/listen.ts:30`). A fase continua vindo do texto.
Contradição achada: o comentário de `schemas.ts` diz que `source` nunca vem do cliente (decisão 4 da seção 7).

**`recordStudySessionBeat`** (existe): `mode` aceita `playlist` no Zod e em `RecordStudySessionInput`. O piso de 30 s da
`isRecordableSession` fica por modo (decisão 1 da seção 7).

`deleteText` e a lista de textos já tratam toda sessão e escuta como histórico (1.9): nada muda.

### 2.3 Eventos gravados

- Escuta: item `{ id, textId, variantId, listenedAt, source: 'playlist' }` na `ListenQueue`; `ListenQueue.enqueue(input)` ganha
  `source` opcional (padrão `study`: Praticar e Dominar não mudam). O reenvio não duplica (ID do aparelho, `ON CONFLICT DO NOTHING`).
- Sessão: item na `StudySessionQueue` com `mode: 'playlist'`; uma sessão por faixa, com ID novo a cada faixa (3.5).

## 3. Peças

### 3.1 Regra pura (`src/domain/playlist.ts`, sem React, sem relógio, sem `Math.random`)

| Assinatura | O que faz |
|---|---|
| `type PlayableText` | o item de 2.2 |
| `type Criterion = { mode: 'phase' \| 'tags' \| 'texts'; phases: Phase[]; tags: string[]; numbers: number[] }` | D5: um critério por vez; dentro dele, qualquer um dos escolhidos entra (união) |
| `selectTexts(texts, criterion)` | os textos do critério, por número ascendente, sem repetir |
| `phaseCounts(texts)`, `tagCounts(texts)` | contagens da montagem (chips do protótipo). Fase e tag sem texto tocável: 0 e não aparece (D3). Tags por contagem descendente e nome |
| `quickLists(texts)` | D4: `Concluídos` (fase `done`), `Dominando` (fase `mastering`) e as duas tags com mais textos (empate: nome). Cada uma `{ key, label, criterion, count, durationMs }`; a de `count === 0` não sai |
| `shuffleWithSeed(items, seed)` | Fisher-Yates com PRNG de semente (mulberry32); mesma semente, mesma ordem; não muda a entrada |
| `buildQueue(selected, edit, { shuffle, seed })` | embaralhado, sorteia tudo e só depois tira os `removed` (ignora a ordem manual; tirar um texto da prévia não reembaralha os outros); senão tira os `removed` e usa `edit.order` quando há, e o número ascendente quando não. Corta em `PLAYABLE_MAX_VARIANTS` e diz se cortou |
| `summarize(items)` | `{ count, durationMs }` (o "8 min · 12 textos" do protótipo) |
| `moveItem(list, from, to)`, `removeAt(list, at)` | edição pura; índice fora da lista não muda nada |
| `reorderRest(queue, index, baseOrder, { shuffle, seed })` | D8: mantém `queue[0..index]` como está e reordena só as seguintes: sorteadas com a semente (ligado) ou na ordem de `baseOrder` (desligado) |
| `criterionKey(criterion)` | texto canônico (fases e tags ordenadas, números ordenados): o `origin` da fila e a chave do `useState` de edição |
| `canGoNext({ index, queue, playlist })` | há próxima faixa? (`index + 1 < length`, ou `repeat` com mais de uma): o mini-player e o motor leem a mesma regra |

O `PlayableText.phase` usa o tipo `Phase` de `domain/texts`. Os valores da URL em português (`novo, desvendando, praticando,
dominando, concluido`) e a leitura de lista separada por vírgula hoje são privados em `domain/text-list.ts`: ficam exportados
de lá (a segunda cópia seria a regra a evitar) e `domain/playlist.ts` os usa em `parseOuvirSearch`.

`parseOuvirSearch(raw)` e `ouvirSearchParams(...)`, no mesmo arquivo, no molde de `parseListSearch`/`listSearchParams`:
`?modo=fase|tags|textos` · `fases=praticando,dominando` · `tags=a,b` · `textos=1,9,14` (números dos textos, estáveis por conta e
curtos) · `embaralhar=nao` · `repetir=sim`. Valor inválido, repetido ou fora de limite (50 tags, 500 textos) é ignorado; os
padrões saem da URL.

### 3.2 Rota e tela (`src/routes/_authed/ouvir.tsx`, feature nova `src/features/playlist`)

A rota só monta: `validateSearch` com `ouvirSearchParams`, `loader` com `fetchQuery({ ...playableTextsQueryOptions(), staleTime: 0 })`,
`shouldReload: false`, `gcTime: 0`, `pendingComponent` (esqueleto) e `errorComponent` com "Tentar de novo" (molde da lista de
textos: `textos.index.tsx`). Componentes novos, todos em `features/playlist` (cada um com um papel só):

| Arquivo | Papel |
|---|---|
| `queries.ts` | `playlistKeys` e `playableTextsQueryOptions()` |
| `ouvir-page.tsx` | lê a URL e a consulta, mantém o estado passageiro (1), liga as peças. Duas colunas no computador (montagem à esquerda, "Tocando" à direita); no celular a montagem e a vista "Tocando" (D14) |
| `quick-lists.tsx` | os atalhos: clicar muda o critério na URL (não toca), como no protótipo |
| `criterion-picker.tsx` | o seletor Por fase / Por tags / Escolher textos e os chips; usa `ToggleGroup` e as classes de chip do protótipo |
| `text-chooser.tsx` | a lista com caixas de "Escolher textos" (`<input type="checkbox">` nativo: o `Checkbox` do Base UI põe `style` inline e a CSP o bloqueia) |
| `queue-list.tsx` | a lista da fila: faixa atual destacada, ×, arrastar, Alt+↑/↓ e, no modo editar do celular, subir/descer |
| `now-playing.tsx` | o cartão "Tocando": posição "n de total", fase, título, barra, tempo, anterior, tocar/pausar, próximo, embaralhar, repetir, escutas do texto, "sessão n", "a seguir" (até 4) |
| `playing-view.tsx` | a vista cheia do celular que abre o `now-playing` (D14) |
| `playlist-tracking.tsx` | o rastreio global (3.4) |
| `use-playlist-queue.ts` | a ponte entre a lista e o motor (abaixo) |

O que cada peça lê: tudo da fila vem de `usePlayerState()` (nenhuma cópia). A **lista** mostra a fila do motor quando
`state.playlist?.origin === criterionKey(critério da URL)`; senão mostra a prévia (`selectTexts` com a edição aplicada). Assim
voltar a Ouvir depois de navegar, ou recarregar, reencontra a fila que toca sem estado novo; mudar o critério mostra a prévia
nova enquanto a fila antiga segue tocando, até o próximo "Tocar fila".

`use-playlist-queue.ts` expõe `play()`, `remove(item)`, `move(from, to)`, `toggleShuffle()`, `toggleRepeat()`:
- `play()`: sorteia semente, `buildQueue`, `player.play(variantIds, 0, { playlist: { origin, repeat, shuffled, baseOrder, rate } })`.
  Duplo clique só refaz a fila (idempotente, sem evento gravado: eventos nascem do fim de faixa).
- `remove` e `move`: vinculada (a lista é a fila do motor) → `removeAt`/`moveItem` sobre `state.queue` e `player.setQueue(next)`; o
  item que toca não tem × e não vai para fora da fila; não vinculada → edita a prévia (`useState`). Nos dois casos o tirado entra
  em `removed` e a ordem nova em `order`, para um novo "Tocar fila" respeitar a edição (embaralhar desligado).
- `toggleShuffle`: atualiza a URL; com fila vinculada tocando, `reorderRest` e `player.setQueue(next, { shuffled })` (D8: a faixa
  atual não muda, o áudio não recarrega). `toggleRepeat`: URL e `player.setRepeat(on)` quando há fila tocando.

Alternativa pelo teclado (D7): cada linha é `listitem` com o botão de arrastar focável (`aria-roledescription="item reordenável"`);
Alt+↑/Alt+↓ move uma posição e devolve o foco ao mesmo item; o resultado é anunciado ("Texto 014 na posição 2 de 12") numa
região `aria-live` da lista. Arrastar com o mouse: arrastar-e-soltar nativo do HTML (`draggable`, `dragover`, `drop`) com a
linha-alvo marcada; sem dependência nova (seção 7, decisão 6). No celular não há arraste: o modo "editar" mostra ×, subir e
descer, com alvo de toque de 44 px.

Estados vazios: critério sem texto → "Nenhum texto nessa seleção. Escolha uma fase, tag ou textos acima." (protótipo) e "Tocar
fila" desabilitado; conta sem nenhum texto tocável → o mesmo vazio com atalho "Ir para Textos".

### 3.3 Motor (`src/shared/audio`): fila de playlist, mudança mínima

O motor já tem fila, `next`, `previous`, persistência e Media Session. O que entra, em arquivo novo `player-playlist.ts` (classe
`PlaylistMode`, no molde de `PlaybackMode`, para não inchar `player-engine.ts`, hoje com 1137 linhas):

| Peça | Mudança |
|---|---|
| `play(variantIds, startIndex = 0, options?: { playlist?: PlaylistInit })` | com `playlist`, liga o modo (`origin`, `repeat`, `shuffled`, `baseOrder`, `rate`) e zera `skipped`; sem ele, desliga: tocar de qualquer outro lugar (Detalhe, Desvendar) substitui a playlist, como já substitui qualquer fila |
| `setRepeat(on)` | muda `repeat`, `commit`, `persist`. Nada recarrega |
| `setQueue(next, { shuffled? })` | troca a fila **sem tocar de novo**: `next` precisa conter a variante atual (senão é ignorado), o `index` acompanha a atual, `commit`, `persist`, e a URL da próxima é preparada (`prepare`). É a operação de D7 e D8 |
| `onEnded` / `next()` | com `repeat` e fila com mais de uma faixa, depois da última volta à primeira (`loadAt(0, ...)`); sem `repeat`, para no fim como hoje (`ended`, "Fim da fila" na tela). Fila de uma faixa com `repeat` toca a mesma de novo |
| `loadAt` e a renovação em `handleFailure` | cada variante tirada da fila porque não existe mais soma 1 a `skipped`; o resto do comportamento (consulta o resto numa vez só, tira as que sumiram, segue) já cobre D13 "sumido pula" |
| `subscribeTrackEnded(listener)` | avisa `{ variantId, textId, durationMs }` quando o áudio **termina por si** (`onEnded`), antes de a fila andar, só com `playlist` ligada e fora de sessão de marcação/Praticar. Pular, trocar e fechar não disparam: é o "chegou ao fim" da regra dos 80% |
| `PlayedEvent` | ganha `textId` (o motor sabe: `item.textId` em `recordPlayed`), para o rastreio não precisar de mapa |
| velocidade (D12) | `PlaybackMode.rate()` devolve `session.rate`, senão `playlist.rate`, senão 1; `applyRate` o aplica ao carregar cada faixa. Abrir sessão (Praticar) e fechar já reaplicam |
| `openSession` e `restorePrior` | `PriorAudio` guarda também o modo de playlist, para o Praticar que entra e sai sem tocar devolver a playlist ao mini-player (hoje devolve só fila e posição); a sessão em si desliga a playlist enquanto dura (fila de uma variante) |
| `PlayerState` | + `playlist: { origin; repeat; shuffled } \| null` e `skipped: number` (comparados em `commit` como os outros campos) |
| `player-store.ts` | `SavedPlayer.playlist` opcional `{ origin, repeat, shuffled, baseOrder, rate }`, validado pelo Zod com os mesmos limites (`baseOrder` até 500 UUIDs). Chave segue `tea.player.v1`: o campo é opcional, o dado antigo continua válido |
| Media Session | sem mudança estrutural: próxima e anterior já ficam ligadas com `queue.length > 1`. `next()` com repeat volta à primeira, então a tela bloqueada nunca fica sem "próxima" na repetição |

`restore(userId)` (recarregar) devolve a playlist junto da fila, pausada no ponto: a lista da tela volta a reconhecer a
fila pelo `origin`.

### 3.4 Rastreio global da playlist (`features/playlist/playlist-tracking.tsx`, montado em `routes/_authed.tsx`)

Componente sem interface própria, montado uma vez no layout autenticado (a rota importa a feature, como já faz com
`getPlayableAudios`). Por isso conta em qualquer tela (D11) e não depende de a tela Ouvir existir. Faz três coisas, só com
`state.playlist !== null`:

1. **Escuta (D10, C-06).** Assina `subscribePlayed` e acumula `addPlayedSpan` por variante (zera ao mudar `variantId` e ao fim).
   Em `subscribeTrackEnded`, se `passCounts(pass, durationMs)` conta: `getListenQueue()?.enqueue({ textId, variantId, source:
   'playlist' })`, o contador da sessão sobe e a passada zera. Pular antes ou ouvir menos de 80% não grava (a regra é a mesma
   do Praticar e Dominar). Sem rede, a escuta fica na fila do aparelho e chega uma vez só quando a rede volta (o mecanismo
   da 1.7).
2. **Tempo de estudo (D11, C-07).** Um rastreador por faixa (3.5): ao mudar `variantId` entre faixas da playlist, entrega e
   descarta o anterior e abre outro com a faixa nova; ao sair da playlist (`playlist` vira `null`), entrega e solta.
3. **Aviso (D13).** Quando `skipped` sobe, mostra "N áudio(s) não existe(m) mais e foi(ram) pulado(s)" numa `NoticeRegion` do
   layout, com a opção `layout` (`aria-live` sem `role="status"`, para não haver dois `status` na página). Falha de rede não usa aviso: o estado
   `failed` do motor já mostra "Tentar de novo" no mini-player e na tela "Tocando" (D13, 1.4).

Não duplica Praticar e Dominar: na sessão deles o motor desliga a playlist (3.3), o rastreio solta tudo, e o hook de cada tela
volta a ser o único dono do relógio e da escuta. Os dois nunca contam ao mesmo tempo.

### 3.5 Relógio do tempo de estudo compartilhado (extrair, sem copiar o hook)

Hoje o relógio mora dentro de `features/study/use-study-time.ts`, preso a uma variante e aos ouvintes de `document`. Para a
playlist (outro dono, mesma regra) a lógica vira peça compartilhada, sem mudar o comportamento da 1.9:

- `src/shared/study-time/study-time-tracker.ts`: `createStudyTimeTracker({ textId, variantId, mode, isPlaying, now, sendTo })`
  devolvendo `{ interact(), setInteractive(on), deliver(), dispose() }`. Contém o que o hook tem hoje: `ClockState`, ID da
  sessão, `put` na `StudySessionQueue`, batida de 30 s, `visibilitychange`/`pagehide`, assinatura de `subscribe` (para o
  `playing`) e de `subscribePlayed` (o pulso). `isPlaying(state)` é parâmetro: hoje `status === 'playing' && variantId ===
  variantId`; na playlist acrescenta `state.playlist !== null`. `setInteractive(on)` liga ou desliga os ouvintes de
  interação (`pointerdown`, `keydown`, `wheel`, `scroll`).
- `features/study/use-study-time.ts` vira o fino: cria o rastreador no `useEffect`, `setInteractive(true)`, devolve `dispose`
  na limpeza. Os testes da 1.9 (`use-study-time.dom.test.tsx`) continuam passando sem alteração; é a prova da extração.
- `features/playlist/use-playlist-study-time.ts` (usado por `PlaylistTracking`): segue `usePlayerState` e mantém **um
  rastreador por faixa** (`textId` e `variantId` de `state.current`), com `mode: 'playlist'`, `isPlaying` acima e
  `setInteractive(pathname === '/ouvir')`. Pausado, a conta vai até 3 min depois da última interação, só com a tela Ouvir
  aberta (D11): nas outras telas nenhum ouvinte de interação existe, então só o áudio tocando conta, inclusive com a tela
  apagada (o relógio já conta áudio com a aba escondida, `advanceClock` não exige `visible` para o áudio).
- `domain/study-clock.ts`: `StudySessionMode` ganha `'playlist'`; `studySessionMode(mode: StudyMode)` não muda (a playlist não
  é um `StudyMode` de tela). `QueuedStudySession.mode` e o esquema da fila aceitam `'playlist'`.

### 3.6 Mini-player e celular

- `mini-player.tsx`: o rótulo "Fila · n/total" já existe e vale para a playlist; `NextButton` troca `index + 1 >= queue.length`
  por `!canGoNext(state)` (com repetir, "Próximo" nunca fica desabilitado numa fila de mais de uma faixa). O mini-player continua
  abrindo o Detalhe do texto que toca (D14). Sem botão novo (decisão 3 da seção 7).
- O painel do computador registra o cartão com `panelKey(variantId)` (`CardPresence panel` em `now-playing.tsx`) enquanto mostra a
  faixa que toca: só o mini-player do menu lateral lê essa chave e some; Detalhe e Praticar não mexem nele. Com a tela "Tocando" do celular aberta, o cartão da faixa já controla: o mini-player some por `useCardShown`, registrando o
  `variantId` da faixa atual com `useRegisterCard` (peça existente, `shared/audio/card-presence.ts`), trocando a cada faixa.
- Componentes do shadcn: `ToggleGroup` (modo do critério), checkbox nativo (escolher textos), `Button`, `Badge`, `Tooltip`,
  `Separator`, `Kbd` (dica Alt+↑/↓), todos já em `shared/ui`. Não há `Sheet`, `Tabs`, `Slider` nem biblioteca de arraste e
  nenhum é necessário: a vista "Tocando" é uma `div` de tela cheia dentro da página (o `focus-mode` do app-shell esconde a
  navegação como o Desvendar), a barra de progresso é a do mini-player/Detalhe (somente leitura, o protótipo não tem arrastar
  o tempo). Dependência nova: nenhuma.
- Entrada: no celular, abrir Ouvir com `state.playlist !== null` já mostra a vista "Tocando" (o estado inicial do `useState` lê o motor); "Minimizar" mostra a montagem. No computador nada muda.
- Foco e leitor de tela: abrir "Tocando" leva o foco ao título da faixa; "voltar" devolve ao botão "Tocar" da montagem; o
  aviso de faixa pulada é `role="status"`.

## 4. Concorrência

| Situação | O que o desenho garante |
|---|---|
| Duas abas | Cada aba tem seu motor e seu `ClockState`. Duas abas tocando contam em dobro o tempo (mesma regra do Desvendar da 1.9, limite já aceito). Escuta e sessão têm ID do aparelho: reenviar não duplica. `tea.player.v1` é do último que gravou (existente); a aba que abre depois restaura pausada, o rastreio só conta com áudio tocando |
| Clique duplo em "Tocar fila" | `play()` substitui a fila; nada é gravado no ato. A passada anterior zera ao mudar de faixa; a escuta só nasce no `onEnded` natural |
| Voltar rápido (sair de Ouvir e entrar) | A fila e a posição são do motor; a tela só relê. A prévia editada some (passageira); a fila tocando não. O rastreio é do layout: sobrevive a trocar de tela |
| Sair no meio | Fechar a aba: o último `deliver` (`pagehide`) põe o total na fila de sessões, e o motor `flush` guarda ponto e fila. A faixa interrompida não conta escuta (sem `onEnded`) |
| Rede fora no meio da faixa | O motor para em `failed` com "Tentar de novo" e volta do mesmo ponto (1.4). Sem som, não há pulso: o relógio para; a faixa que falha não grava escuta. A escuta e a sessão que já nasceram ficam na fila e saem quando a rede volta |
| Áudio apagado ou sumido (D13) | Pula para a próxima e `skipped` sobe, a tela e o aviso global avisam. Fila inteira sumida → `missing` do motor ("Este áudio não existe mais") |
| Resposta atrasada da lista | O loader refaz com `staleTime: 0`; a fila do motor não depende dela. Editar a prévia usa só o que a tela já tem |
| Troca de conta | `signIn`/`signOut` do motor já apagam o guardado; as duas filas de reenvio já são por conta (1.7, 1.9). O rastreio solta tudo quando `state.playlist` vira `null` |
| Texto apagado ou arquivado com a fila montada | Arquivado ainda toca (`readPlayableAudios`). Apagado: a faixa vira "sumida" e é pulada. `deleteText` recusa texto com escuta ou sessão (1.9), então o caso real é texto sem histórico apagado em outra aba |
| Mudar fase durante a fila | A escuta grava a fase do servidor no instante em que chega (existente); a fila não muda |
| Praticar/Dominar com a playlist tocando | `openSession` assume o motor e desliga a playlist (3.3); sem tocar nada, a playlist volta no mini-player (`restorePrior`) |

## 5. Testes por critério

Nenhuma prova cria carga fora do `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez.

| Critério | Arquivo (novo salvo indicação) | O que prova (falharia se o comportamento estivesse errado) |
|---|---|---|
| C-01 | `domain/playlist.test.ts` | `selectTexts` por fase, tags e números; união dentro do critério; sem repetir; contagens e rápidas (3.1); rápida vazia some; corte em 500 |
| C-01 | `server/playlist/playable.db.test.ts` | Postgres real: arquivado fora; sem áudio e áudio pendente fora; a variante é a primeira com áudio `ready` (a 1ª sem áudio é pulada); tags na ordem; `listens` contados; texto de outra conta nunca aparece |
| C-01 | `features/playlist/playlist.server.db.test.ts` | a server function exige sessão e devolve só o do dono |
| C-02 | `domain/playlist.test.ts` | semente igual → ordem igual, sementes diferentes → ordens diferentes; `reorderRest` não mexe até o `index`; desligar devolve a ordem-base das seguintes; `buildQueue` embaralhado ignora a ordem manual |
| C-02 | `shared/audio/player-playlist.test.ts` | motor com elemento falso: fim da fila com repetir volta à primeira e continua; sem repetir para com `ended`; `setQueue` mantém a faixa atual tocando sem recarregar; `setQueue` sem a atual é ignorado; fila de uma faixa com repetir |
| C-02 | `features/playlist/ouvir-page.dom.test.tsx` | embaralhar liga/desliga durante a reprodução: a faixa atual e a posição ficam, as seguintes reordenam; nova semente a cada "Tocar fila" |
| C-03 | `features/playlist/queue-list.dom.test.tsx` | × tira; Alt+↓/Alt+↑ move e o foco fica no item; arrastar e soltar reordena; o item que toca não tem × nem sai; modo editar do celular mostra os botões |
| C-03 | `e2e/ouvir-fila.e2e.ts` | tirar e reordenar com mouse e com teclado, e a fila que toca segue a ordem editada |
| C-04 | `domain/playlist.test.ts` | `parseOuvirSearch`/`ouvirSearchParams` ida e volta, valor inválido, padrão fora da URL |
| C-04 | `shared/audio/player-persistence.test.ts` (existe, ampliado) | a playlist, `repeat`, `origin` e a ordem voltam do `tea.player.v1`; dado antigo sem `playlist` continua válido |
| C-04 | `e2e/ouvir-url.e2e.ts` | recarregar e abrir o link refazem a montagem; a fila que tocava volta da mesma faixa e posição, pausada |
| C-05 | `shared/audio/media-session.test.ts` (existe, ampliado), `mini-player.dom.test.tsx` (existe, ampliado) | próxima e anterior da Media Session com a fila de playlist; "Fila · n/total"; "Próximo" ativo com repetir na última |
| C-05 | `e2e/ouvir-tocar.e2e.ts` | a fila toca em sequência, o mini-player acompanha ao navegar, próximo/anterior pela tela e pelo mini-player |
| C-06 | `features/playlist/playlist-tracking.dom.test.tsx` | fim com 80% enfileira com `source: 'playlist'` e o `textId` certo; fim com menos de 80%, pulo e fechar não enfileiram; a repetição da mesma faixa zera a passada |
| C-06 | `shared/listen/listen-queue.test.ts` (existe, ampliado), `features/study/study.server.db.test.ts` (existe, ampliado) | o item guarda `source` (padrão `study` para item antigo); o servidor grava `playlist` e a fase do texto; reenvio não duplica; `source` inválido é recusado |
| C-06 | `e2e/ouvir-escuta.e2e.ts` | a escuta chega uma vez só quando a rede volta, e o contador do texto sobe |
| C-07 | `shared/study-time/study-time-tracker.dom.test.tsx` | o rastreador (extraído) com o `isPlaying` da playlist: conta tocando, não conta pausado fora de Ouvir, conta até 3 min pausado com interação em Ouvir, uma sessão por faixa, solta ao sair da playlist |
| C-07 | `features/study/use-study-time.dom.test.tsx` (existe, **sem alteração**) | a extração não mudou o Desvendar, Praticar e Dominar |
| C-07 | `features/study/study.server.db.test.ts` (ampliado), `domain/study-clock.test.ts` (ampliado) | a sessão `playlist` entra no banco (migração) e respeita o piso por modo (decisão 1) |
| C-08 | `shared/audio/player-missing.test.ts` (existe, ampliado) | `skipped` sobe por faixa sumida, a fila anda; todos sumidos → `missing` |
| C-08 | `features/playlist/playlist-tracking.dom.test.tsx` | aviso "N áudios não existem mais" com o contador; sem aviso quando nada sumiu |
| C-08 | `e2e/ouvir-falha.e2e.ts` | áudio apagado: pula com aviso; rede fora (rota bloqueada): para com "Tentar de novo", volta do mesmo ponto |
| C-09 | `e2e/ouvir-axe.e2e.ts`, `e2e/ouvir-celular.e2e.ts`, `e2e/ouvir-captura.e2e.ts` | axe nas duas vistas; capturas em 1280 e 390 px, claro e escuro, com teclado; vazio; "Tocando" no celular, comparadas com `design/telas/ouvir.html` |
| todos | `features/playlist/ouvir-page.dom.test.tsx` | a tela com axe: montagem, vazio, "Tocando" |

Mutação (`.claude/rules/testing.md`) nas corridas: tirar o `setQueue` que preserva a atual, o reset da passada ao trocar de
faixa e a condição `playlist !== null` do `isPlaying`; ver cair, desfazer. Stryker em `src/domain/playlist.ts` no fim.

## 6. Fora do desenho

- Playlist salva com nome, tempo de estudo e escutas em outras telas, karaokê, loop e velocidade na tela: fora (spec).
- Escuta da playlist de um texto com a tela de estudo aberta: ninguém vê uma playlist e um Praticar ao mesmo tempo; o Praticar
  assume o motor (3.3).
- Atualização ao vivo dos textos tocáveis (outro cadastro enquanto a tela está aberta): a lista é lida ao entrar (como a lista
  de textos). Recarregar traz o novo.
- Duas abas contam o tempo em dobro (igual ao Desvendar na 1.9). Limite candidato; entra em "Limites aceitos" só se virar teste.
- Fila acima de 500 textos: cortada com aviso na montagem (a consulta de reprodução e o `tea.player.v1` têm esse teto). Limite
  candidato.
- O "sessão n" do protótipo some ao recarregar. Limite candidato.
- Sem arraste no celular (D7 já é "editar liga controles"); o toque usa subir e descer.

## 7. Decisões para o dono

1. **Piso de 30 s das sessões na playlist (1.9, D6).** Uma faixa de playlist muitas vezes dura menos de 30 s (o protótipo mostra
   0:31 a 0:58) e cada faixa é uma sessão: com o piso de 30 s a faixa curta e a pulada nunca gravam tempo, e C-07 ("cada faixa
   grava uma sessão") fica falso para elas. Recomendo piso de 5 s só para o modo `playlist` (constante própria, em
   `isRecordableSession(seconds, mode)`, cliente e servidor), mantendo 30 s nos outros. Efeito: uma faixa pulada depois de 5 s
   cria sessão e passa a travar o "Apagar" desse texto (como a escuta já trava). Alternativa: manter 30 s e aceitar o limite.
2. **Reordenar a prévia com "Embaralhar" ligado.** O embaralhar sorteia no "Tocar fila" (D8) e descartaria a ordem manual.
   Recomendo mostrar a prévia na ordem sorteada pela semente da tela, deixar o × sempre ativo e **desativar o arrastar enquanto
   embaralhar está ligado e nada toca** (dica "Desligue Embaralhar para reordenar"); com a fila tocando, arrastar vale sempre
   (a ordem já é concreta). O protótipo mostra a alça sempre: se o dono preferir, a alça aparece e a tela avisa que o
   embaralhar vai sortear de novo.
3. **C-05 diz "próxima/anterior pelo mini-player", mas o mini-player e o protótipo só têm "Próximo".** Recomendo manter só
   "Próximo" (anterior pela tela "Tocando" e pela Media Session) e ler C-05 assim. Acrescentar "Anterior" muda o protótipo do
   mini-player (a tela volta para aprovação) e aperta o painel lateral do computador.
4. **`source` vem do cliente.** O comentário de `schemas.ts` (1.7) diz que `source` nunca vem do cliente; D10 exige gravar
   `playlist`. O servidor só aceita os dois valores do enum e é um rótulo sem efeito de segurança (a fase, a conta e o horário
   seguem validados). Recomendo seguir e corrigir o comentário na T01.
5. **Fila acima de 500 textos.** O teto vem de `PLAYABLE_MAX_VARIANTS` (consulta de reprodução e `tea.player.v1`). Recomendo
   cortar a fila nos primeiros 500 do critério, depois do sorteio, com a linha "Fila limitada a 500 textos" abaixo da lista, e
   registrar em "Limites aceitos".
6. **Arrastar sem biblioteca.** Nada de arraste está instalado. Recomendo o arrastar-e-soltar nativo do HTML (mouse no
   computador) mais Alt+↑/↓ (teclado) e subir/descer (toque), sem dependência nova. A alternativa é `@dnd-kit` (três pacotes),
   que resolveria toque e acessibilidade pronta, ao custo de dependência e de decisão de arquitetura.
7. **O × na faixa que toca.** O item que toca não tem × e não sai da fila (o motor exige a atual em `setQueue`); para tirá-la,
   "Próximo" e depois ×. Recomendo assim: mais simples e sem fila que muda por baixo do áudio.

## Revisão do orquestrador

16/12/2026: revisado contra a arquitetura (§2, §3, §4, §5). Sem peça copiada (o relógio da 1.9 vira peça compartilhada, 3.5),
sem estado em dois lugares (critério na URL, fila só no motor), sem chave nova para entidade existente, sem dependência nova.
As decisões 1 a 7 da seção 7 foram aprovadas pelo dono em 16/12/2026, todas na recomendação: piso de 5 s só no modo
`playlist`; arrastar desligado com embaralhar ligado e nada tocando; mini-player só com "Próximo" (C-05 lido assim);
`source` vindo do cliente, limitado ao enum; fila cortada em 500 com aviso (vai a "Limites aceitos"); arrastar nativo, Alt+↑/↓
e subir/descer no celular; sem × na faixa que toca.
