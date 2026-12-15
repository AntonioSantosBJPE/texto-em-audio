# 1.8: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00 pelo implementador, sem código; revisado pelo
orquestrador antes da T01. É o guia das tarefas: cada uma cita a seção que segue ("design 3.1" = seção 3.1 daqui). Desvio
depois da aprovação se relata antes de fazer e volta para cá no mesmo commit.

Inventário feito lendo o código em 15/12/2026 (arquivo:linha na branch `feat/1.8-dominar`). Nenhuma decisão de arquitetura nova:
o que precisa de resposta do dono está em "Decisões para o dono" (fim da seção), inclusive as contradições achadas entre a spec,
o protótipo e a regra.

## 1. Estado: onde mora cada coisa nova

| Estado | Lugar | Dono (quem escreve) | Observação |
|---|---|---|---|
| Fase atual, histórico de mudanças, "Cadastrado" (`createdAt`), escutas por fase | Query, visão `study` da raiz `['text', id]` (`textEntityKeys.study`, `shared/lib/text-keys.ts:6`) | `readStudyText` (`server/study/study.ts:47`) | Uma consulta só. `StudyText` (`domain/study.ts:243`) ganha `createdAt` e `phaseChanges` (mais novo primeiro). `listens.byPhase` (`study.ts:90-98`) já existe: o contador dividido (D16) não pede nada novo do servidor |
| Depois de mudar a fase | invalidar `textEntityKeys.text(id)` (a raiz, não a visão) | hook de mudança de fase (`features/study`) | Atinge `study` e `edit` por prefixo (R4 da 1.7b). A lista de Textos não precisa de invalidação: a rota busca com `staleTime: 0` ao entrar (`routes/_authed/textos.index.tsx`) |
| Modo (`repetir`) e valor (N ou X) do Dominar | URL: `?variante=&repetir=` ou `&minutos=` (Zod em `features/study/schemas.ts`) | `navigate({ replace: true, state: true })`, como a variante | Troca de modo e de valor substituem a entrada: Voltar sai do Dominar, não percorre valores. Domínio converte busca ↔ `RepeatMode` (seção 3) |
| Quantas vezes já foram, escutas somadas "+N", fim ("Pronto") | `useReducer` dentro de `useRepeatRun` (novo, `features/study/use-repeat-run.ts`), montado na `Session` do Dominar com `key={variant.id}` | só o hook; a tela lê | Estado passageiro da tela (§4 da arquitetura: `useState`). Recarregar ou sair zera, de propósito (D5 só põe modo e valor na URL) |
| Tempo tocando para X minutos | `ref` com um `PlayClock` puro (`domain/repeat.ts`), dentro de `useRepeatRun` | ouvinte de `player.subscribe` do motor, fora do React | Relógio de parede, só enquanto `status === 'playing'` (ver 3.5). O que aparece na tela ("restam 14:20") é derivado, com um `setInterval` de 1 s só com a página visível |
| Velocidade da tela | `useState` + `ref` no hook comum `useListenSession` (extraído do Praticar) | `changeRate`/`stepRate` | Entra com `text.defaultPlaybackRate`; não grava em Ajustes (igual ao Praticar, `use-practice.ts:169-177`) |
| Passada (trechos tocados), pedido de tocar, "carregando" | hook comum `useListenSession` (hoje dentro de `usePractice`, `use-practice.ts:50-63`) | idem | Os mesmos `ref` e eventos do motor (`subscribePlayed`) |
| Painel "Mudar de fase" aberto | `useState` no `StudyDetail` (`detail-page.tsx:56`) | o link "Mudar de fase" | Passageiro. Fica fora da URL: voltar não reabre o painel |
| Fase escolhida e avaliação escolhida, "enviando", falha | `useState` dentro do componente do painel (montado só aberto, então reinicia a cada abertura) | o painel | A fase de origem (`from`) é a que a tela mostrava ao abrir (D18) |
| ID da mudança em curso | `ref` no hook `usePhaseChange`, preso ao conteúdo `${from}>${to}:${avaliação}` | o hook | Mesmo conteúdo reenvia o mesmo ID (D18); conteúdo diferente gera ID novo (ver 4.3). Gerado por `newId()` (`shared/lib/id.ts`) |
| Aviso "A fase mudou em outra aba" e a falha do "Começar a desvendar" | `useNotice` + `NoticeRegion` (`shared/components/notice-region.tsx`), já usados na lista | `StudyDetail` | Reuso, sem peça nova |
| Fila de escutas e contador otimista | `getListenQueue()` e `useListenCount` (`shared/listen`) | iguais ao Praticar | O Dominar chama `enqueue` com o mesmo item |

Tema, menu e posição de áudio: nada muda (o motor continua sendo o único dono do áudio, §3 e §4).

## 2. Servidor e dados

**2.1 Tabela `phase_change`** (arquivo novo `server/db/schema/phase-change.ts`, exportado em `schema/index.ts:3`; migração só
acrescenta, gerada por `pnpm db:generate` como `0010_*.sql`, `0009_famous_sage.sql` é o modelo da `listen`).

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid` PK | UUID v7 do aparelho |
| `user_id` | `uuid` not null | FK `user.id`, `on delete cascade` (como `listen`) |
| `text_id` | `uuid` not null | FK `text.id`, **sem cascade**: o banco também recusa apagar texto com mudança (como `listen.text_id`) |
| `from_phase`, `to_phase` | `text` not null | CHECK `in ('new','unraveling','practicing','mastering','done')` |
| `self_assessment` | `smallint` null | CHECK `in (60, 80, 95)` quando não nulo |
| `changed_at` | `timestamptz` not null | horário do aparelho |
| `received_at` | `timestamptz` not null `default now()` | do servidor |

CHECKs de tabela: `from_phase <> to_phase`; `to_phase <> 'new'`; `((from_phase = 'new' and to_phase = 'unraveling') =
(self_assessment is null))` (a D12 no banco: vazio exatamente em `new → unraveling`, nunca nas outras). Índices: `(user_id,
text_id)` e `(text_id)` (o segundo serve à FK e à conferência do apagar), como `listen` (`schema/listen.ts:25-26`).
Nenhuma outra tabela muda. `text.phase` continua `text not null default 'new'`; **`text.revision` e `text.updated_at` não mudam**
na mudança de fase (como `setArchived`, `texts.ts:498`): a fase não está no documento editável (`saveText` não a escreve), então
mudar de fase noutra aba nunca vira conflito de edição.

**2.2 Server function `changePhase`** (`features/study/study.server.ts`, regra em `server/study/phase-change.ts`, ao lado de
`listen.ts`). `authed` + Zod (`changePhaseInput` em `schemas.ts`, `z.strictObject`):

| Campo de entrada | Validação |
|---|---|
| `id` | `z.uuid({ version: 'v7' })` |
| `textId` | `z.uuid()` |
| `fromPhase`, `toPhase` | `z.enum(PHASES)` |
| `selfAssessment` | `z.union([z.literal(60), z.literal(80), z.literal(95)]).nullable()` |
| `changedAt` | `z.iso.datetime({ offset: true })` → `Date`, como `recordListenInput` (`schemas.ts:63`) |
| refinamento | `isValidPhaseChange(from, to, assessment)` do domínio: combinação impossível (mesma fase, voltar a `new`, avaliação faltando ou sobrando) é barrada na entrada, como o `RangeError` de `getPlayableAudios` (guarda de entrada, não resultado de regra). A tela nunca a envia |

Saída, sem `throw` de regra (R5 da 1.7b):

| `status` | Quando | Reação da tela |
|---|---|---|
| `recorded` | gravou, **ou** o ID já existe nesta conta e neste texto (reenvio) | invalida a raiz do texto, fecha o painel |
| `conflict` + `currentPhase` | `text.phase` já não é `fromPhase` | invalida, fecha, aviso "A fase mudou em outra aba" |
| `not-found` | UUID inexistente, texto de outra conta ou apagado; ou o ID já existe em outra conta/outro texto (nada revela se existe) | invalida; o Detalhe mostra "Texto não encontrado" |
| `rejected` | `changedAt` mais de 5 min no futuro (`LISTEN_FUTURE_TOLERANCE_MS`, `domain/listen.ts:8`) | falha: aviso "Não foi possível mudar a fase. Confira a conexão." com "Tentar de novo" (o horário do aparelho está errado; passa quando o relógio alcança) |

Transação (uma só): (1) rejeita o futuro antes de abrir; (2) `lockUser(tx, userId)` (`server/texts/lock.ts:6`, a mesma trava de
salvar, apagar e confirmar áudio; serializa com `deleteText` sem inventar outra); (3) lê o texto por `id` e `user_id` (sem
linha: `not-found`); (4) procura `phase_change` por `id`: existe nesta conta e neste texto → `recorded` (**reenvio com resposta
perdida**, antes de comparar fases); existe noutro lugar → `not-found`; (5) `text.phase !== fromPhase` → `conflict`; (6) `update
text set phase` **primeiro** e `insert phase_change` depois (a ordem deixa o CHECK da tabela provar que uma falha desfaz a outra,
C-02); (7) `recorded`. `ON CONFLICT DO NOTHING` fica no `insert` por segurança (§5), mas a conferência do passo 4 já decide o
resultado. `received_at` vem do relógio do servidor (como `recordListen`, `listen.ts:20`). Texto arquivado muda de fase
normalmente.

**2.3 Apagar** (`deleteText`, `server/texts/texts.ts:522-552`). O status deixa de ser `has_listens`: proposta **`has_history`**
("tem histórico de estudo", D19). Mesma transação e mesma trava: o `select ... from listen ... limit 1` (`texts.ts:539`) vira
"existe escuta **ou** existe mudança de fase" (duas conferências na mesma `tx`); o fallback `isForeignKeyViolation` (`texts.ts:549`)
já cobre a mudança que chega entre a conferência e o apagar, porque `phase_change.text_id` também não cascateia. Renomeia
`DeleteTextResult`, `DeleteOutcome` (`use-text-actions.ts:10`), o ramo do diálogo (`delete-text-dialog.tsx:54`) e os testes.
Lista de Textos: `TextSummary` (`domain/texts.ts:127`) ganha `hasHistory: boolean` (escuta **ou** mudança de fase), calculado em
`listTexts` (`texts.ts:177-182`, uma consulta agrupada a mais de `phase_change`); o menu usa `hasHistory || listens > 0` (o
`listens` local conta a fila do aparelho, `text-card.tsx:41`) e o motivo vira "Tem histórico de estudo. Dá para arquivar."
(`DELETE_BLOCKED_REASON`, `text-card.tsx:36`). O campo é explícito, e não derivado de `phase !== 'new'`, porque o e2e e o seed
ajustam `text.phase` direto no banco (`e2e/support/db.ts:55`) e a derivação mentiria. Depois de uma recusa do servidor, o remendo
otimista do cache (`use-text-actions.ts:100-103`) passa a marcar `hasHistory: true`.

**2.4 Leitura do Detalhe.** `readStudyText` ganha uma consulta a mais **dentro da mesma server function** (não há segunda ida do
cliente): `phase_change` do texto e da conta, `order by received_at desc, id desc` (a ordem de gravação, a mesma de `text.phase`;
com `changed_at` do aparelho um relógio errado poderia pôr no topo uma mudança que não é a atual), mais `created_at` do texto
(`row.createdAt`, hoje não lido, `study.ts:134`). Forma nova em `domain/study.ts`: `StudyPhaseChange = { id, fromPhase, toPhase,
selfAssessment: 60 | 80 | 95 | null, changedAt: string (ISO) }`.

**2.5 Seed e apoio de e2e.** `seed-texts.ts`: um texto com histórico de fases e escutas em mais de uma fase (a lista
`SeedText.listens`, `seed-texts.ts:32`, vira uma lista de `{ count, hoursAgo, phase }` e ganha `phaseChanges`; o texto
`phase: 'practicing'` e o `'mastering'` hoje não têm `phase_change`, `seed-texts.ts:66,93`). `seedListens` (`:150`) e a nova
`seedPhaseChanges` só semeiam texto sem evento, como hoje. `e2e/support/db.ts:resetTexts` (`:20-26`) apaga `phase_change` antes
de `text` (FK sem cascade); ganha `addPhaseChange` ao lado de `addListens`.

## 3. Peças

**3.1 Regras puras novas (`src/domain`, sem React, sem código aqui).**

`domain/phase.ts` (C-01):

| Assinatura | O que faz |
|---|---|
| `SELF_ASSESSMENTS = [60, 80, 95]`, `type SelfAssessment` | os três valores |
| `type StudyMode = 'unravel' \| 'practice' \| 'dominate'` | os três modos (o `ModeSwitch` hoje tem o seu literal, `mode-switch.tsx:339`) |
| `isValidPhaseChange(from, to, assessment): boolean` | qualquer fase para qualquer outra, menos a mesma e menos `new`; avaliação nula exatamente em `new → unraveling` (ver D1 abaixo sobre `new → outras`) |
| `nextPhase(phase): Phase \| null` | `new→unraveling→practicing→mastering→done`; `done` não tem próxima |
| `assessmentQuestion(from): string \| null` | "Quanto você entende lendo?" (`unraveling`), "…lendo e ouvindo?" (`practicing`), "…só ouvindo?" (`mastering`, `done`); `null` em `new` (D13) |
| `primaryMode(phase): StudyMode` e `otherModes(phase): [StudyMode, StudyMode]` | `new`/`unraveling`→`unravel`; `practicing`→`practice`; `mastering`/`done`→`dominate`; os outros dois, na ordem Desvendar, Praticar, Dominar (D14) |
| `primaryActionLabel(phase): string` | "Começar a desvendar", "Continuar desvendando", "Continuar praticando", "Continuar dominando", "Ouvir no Dominar" |
| `historyEntries(changes, createdAt): HistoryEntry[]` | de `StudyPhaseChange[]` (já em ordem) para linhas `{ key, title, assessment, at }`: "Dominar", "Voltou para Praticar" (a fase de destino vem antes da de origem na ordem das fases), "Desvendar iniciado" (só `new → unraveling`, sem avaliação) e "Cadastrado" por último (D17) |

`domain/repeat.ts` (C-09):

| Assinatura | O que faz |
|---|---|
| `REPEAT_TIMES = { min: 1, max: 20, default: 5 }`, `REPEAT_MINUTES = { min: 5, max: 60, step: 5, default: 15 }` | limites da D5 |
| `type RepeatMode = { kind: 'times'; times: number } \| { kind: 'minutes'; minutes: number }` | |
| `repeatModeFromSearch({ repetir, minutos }): RepeatMode` | valor fora do limite, fora do passo ou de outro tipo cai no padrão (C-12); `repetir` válido ganha de `minutos`; só `minutos` válido dá X minutos; nada dá N = 5 |
| `repeatSearchOf(mode)` | a URL canônica: N = 5 sem parâmetro; N ≠ 5 → `repetir`; X → `minutos` sempre (marca o modo) |
| `steppedRepeat(mode, direction): RepeatMode` | `−`/`+` do passo, parando nos limites; trocar de tipo vai para o padrão do tipo |
| `type PlayClock`, `clockSetPlaying(clock, playing, nowMs)`, `clockElapsedMs(clock, nowMs)` | tempo acumulado só enquanto toca, com `nowMs` injetado (teste com relógio falso) |
| `type RepeatRun = { passes, listens }`, `EMPTY_RUN`, `afterPass(mode, run, counted, elapsedMs): { run, done }` | uma vez que chegou ao fim: soma a vez, soma a escuta se contou, e diz se acabou (N: `passes >= times`; X: `elapsedMs >= minutes*60000`) |
| `remainingMs(mode, elapsedMs)`, `repeatStatus(mode, run, elapsedMs, done): string` | "vez 3 de 5", "restam 14:20 · 3 vezes", "tempo acabou · termina esta vez · 7 vezes", "Pronto: 5 de 5 vezes" |

Regra da checagem de fim: avaliada **só quando a vez termina**, nunca no meio (a D4 vale também para quem baixa o N abaixo do
que já foi: a vez em curso termina e então para).

**3.2 O que o Dominar reaproveita do Praticar, sem copiar.** Hoje a medição da passada, a abertura da sessão, a velocidade e o
estado de "pedi para tocar" estão **dentro de `usePractice`** (`use-practice.ts:47-202`), misturados com o laço de frase e o
karaokê (que o Dominar não tem). Segunda cópia vira peça comum, dentro de `features/study` (não precisa de `shared`: só estudo a
usa):

| Peça nova (`features/study`) | Sai de | API (sem código) | Quem usa |
|---|---|---|---|
| `use-listen-session.ts`: `useListenSession({ variant, initialRate, onListen })` | `use-practice.ts:50-73, 133-134, 169-185` | devolve `{ status, playing, busy, failed, missing, rate, changeRate, stepRate, play(fromMs, options), pause, toggle, completePass(): boolean, retry, requestEnded() }`. Faz: abre e fecha a sessão (`openSession(variant.id, { rate, pauseWhenHidden: false, restorePrior: true })`, `use-practice.ts:71`), assina `subscribePlayed` e acumula a passada, controla o pedido de tocar e o "carregando". `completePass()` = `passCounts` sobre a passada, zera a passada, chama `onListen` se contou e devolve se contou (o Praticar ignora o retorno) | Praticar e Dominar |
| `listen-parts.tsx` | `practice-parts.tsx`: `ListenCounter` (`:28`), `SpeedMenu` (`:275`), `QueueNotice` (`:437`), `NoAudio` (`:452`) | movem sem mudar; `NoAudio` ganha a opção explícita `message: string` (hoje o texto "Envie o áudio para praticar lendo e ouvindo." é fixo); `PracticeTopBar` (`:48`) vira `ListenTopBar` com a opção `mode: 'practice' \| 'dominate'`, que só vai para o `ModeSwitch` | Praticar e Dominar |
| `mode-switch.tsx` | `ModeSwitch` (`:333`) | `mode: StudyMode`; terceiro link `Dominar` para `/textos/$textId/dominar` com a mesma variante, `replace`, `state`; cor `--phase-dominar`. A `nav` "Modo" e o rótulo não mudam | três telas |
| `use-refresh-study-on-delivery.ts` | já compartilhado | sem mudança; o Dominar o chama | Detalhe, Praticar, Dominar |
| `listenSplit` e `PHASE_ACTIVITY` | `detail-parts.tsx:199-211` | movem para `shared/lib/phases.ts` como o campo `activity` de `PHASE_INFO` (rótulo de ação: "Desvendar", "Praticar"…) e uma função `listenSplit`; passam a ter três usos (cartão, lateral do Dominar, histórico) | Detalhe, Dominar |

**Ajustes feitos na T06 (desvios pequenos do desenho acima):** (a) `useListenSession` não devolve `toggle`: tocar depende
de onde começar (o Praticar olha o laço, o Dominar a posição), então cada tela compõe `playing ? pause() : play(...)` com
`play(fromMs, options)` e `pause()` da sessão; (b) o terceiro link do `ModeSwitch` (Dominar) entra na T07, junto com a rota:
sem a rota o link exigiria um cast, e os testes do Praticar afirmam hoje dois links no seletor (a T06 não muda asserção). Na T06
o `ModeSwitch` só passa a aceitar `StudyMode`.

**Ajustes feitos na T07 (desvios pequenos):** (a) a URL de repetição é canonicalizada (variante, `repetir`, `minutos`) com `navigate replace`; (b) a lateral "Neste texto" usa `PHASE_INFO.activity`; (c) no "Pronto", Espaço equivale a "Ouvir mais"; (d) sem áudio, o Dominar mostra `NoAudio` sem `PartialNotice`; (e) o link Dominar do `ModeSwitch` e a retirada do cast em `phase-card.tsx` entraram aqui. Uma asserção do Praticar mudou por mandato da D15 (o seletor passa a ter três links).

O `usePractice` passa a chamar `useListenSession` e fica só com o que é do Praticar: laço, frase, `jumpTo`, `step`. **Mesma
conduta**: o fim do áudio continua passando por `reached` (`use-practice.ts:83-97`), que agora chama `completePass()` e depois
`seekTo(0)`. A extração é a primeira tarefa da fase 2, sozinha, com os testes do Praticar como rede (DOM `textos.$textId.praticar.dom.test.tsx`,
`player-practice.test.ts` e e2e `praticar*`, `ajustes-velocidade`); nenhum teste do Praticar muda de asserção.

**3.3 Peças que já existem e o Dominar só chama.** `useFocusKeys` (`shared/lib/use-focus-keys.ts:293`) com
`{ Space, arrowleft, arrowright, '-', '+', '=' }` e `extraBlockSelector: '[role="menu"]'` (a lista de velocidade, como no Praticar,
`practice-page.tsx:276-287`); `FocusFrame` e `FocusHeading` com `layout="stacked"` (`shared/components/focus`); `LoadFailure` e
`RetryButton` (a falha da carga da rota, via `UnravelError`/`UnravelSkeleton` como o Praticar, `textos.$textId.praticar.tsx:15`);
`PlayFailure` (`features/study/play-failure.tsx`, falha de tocar e "áudio não existe mais"); `PartialNotice` **não** entra (D8: a
marcação parcial não importa no Dominar); `useScreenAudio` (pausa o que tocava ao entrar e para o trecho ao sair) montado como
irmã **antes** da `Session`, como em `practice-page.tsx:389-408`; `useListenCount`, `getListenQueue().enqueue`.
`ModeSwitch` é a única peça compartilhada que muda de forma (acima). **Nenhuma peça nova em `shared`.**

**3.4 Sessão do motor.** `openSession(variant.id, { rate, pauseWhenHidden: false, restorePrior: true })`, exatamente as opções
do Praticar (D7: com a tela escondida segue tocando e contando; `restorePrior` mantém o limite aceito do mini-player depois da
tela). `closeSession()` no cleanup do efeito `[variant.id]`. Controles: voltar e avançar 5 s por `player.skipBack()` e
`player.skipForward()` (`player-engine.ts:268-274`, `SKIP_MS = 5000`, `player-types.ts:90`); velocidade por `setSessionRate`;
tocar por `playFrom(from, { onReached })`, que também reativa o aviso de fim (o `onReached` do motor dispara uma vez só e é limpo,
`player-engine.ts:1031-1039`). **Posição no fim** (depois de um pulo parado até o fim): `play` normaliza para 0, como `resume`
faz com `ended` (`player-engine.ts:215-218`).

**3.5 Como saber que "chegou ao fim" (D3) e como medir os X minutos (D4).**

- **Fim da vez:** o `ended` do elemento (`player-engine.ts:99-105`) soma o último pedaço à passada (`recordPlayed(durationMs)`),
  vai para `onEnded` (`:742-759`) que deixa `snapshot.ended = true` e chama `reachSessionLimit` → o `onReached` que o Dominar
  passou em `playFrom`. É o mesmo caminho do Praticar (`use-practice.ts:86`). O `reached` do Dominar: `completePass()` (soma a
  escuta ao topo se cobriu 80%), `afterPass(mode, run, counted, elapsedMs)` e, se não acabou, `playFrom(0, { onReached })` para a
  próxima vez; se acabou, `seekTo(0)` e a tela de "Pronto". **Pular para a frente** chega ao fim por `seekTo` + `ended`: conta a
  vez sem escuta (buracos na passada, `PLAYED_MAX_STEP_MS`). Pular parado até o fim **não** conta vez (não houve `ended`; nada
  tocou).
- **Nada depende de `requestAnimationFrame`:** `ended`, `timeupdate` (via `subscribePlayed`) e `player.subscribe` são eventos do
  elemento e correm com a tela escondida; o laço de quadros só desenha o anel (para sozinho escondido, `player-engine.ts:1104`).
  Reiniciar a vez a partir do `ended` com a tela bloqueada usa o mesmo elemento já "ativado" por um toque; é o limite aceito
  na seção 6.
- **X minutos:** relógio de parede, não soma de `timeupdate`. Um ouvinte de `player.subscribe` (fora do React, dentro de
  `useRepeatRun`) chama `clockSetPlaying(clock, snapshot.status === 'playing', Date.now())` a cada mudança; só `playing` conta
  (carregando, pausa, falha e fim param o relógio, então "pausar congela o que resta"). A 0,5× o minuto continua sendo um minuto
  de ouvir (relógio, §5 da arquitetura: "nada de contar ticks"). `clockElapsedMs` é lido no fim da vez para decidir `done`; a
  contagem regressiva da tela usa um `setInterval` de 1 s ligado só com `document.visibilityState === 'visible'` e não decide
  nada. Escondida, o fim da vez ainda decide corretamente porque lê o relógio, não o intervalo.

**3.6 Rota e telas.** `routes/_authed/textos.$textId.dominar.tsx` (cópia fina da do Praticar: `staticData: { focusMode: true }`,
loader `fetchQuery({ ...studyTextQueryOptions(id), staleTime: 0 })`, `shouldReload: false`, `gcTime: 0`, `pendingComponent:
UnravelSkeleton`, `errorComponent: UnravelError`), `validateSearch: dominateSearch` em `schemas.ts` (variante como `detailSearch`;
`repetir` e `minutos` como inteiro de texto ou número, `.catch(undefined)`). O `routeTree.gen.ts` é regerado pelo plugin e vai no
commit. Arquivos novos em `features/study`: `dominate-page.tsx` (resolve variante, sem áudio/sem frases, `Session`),
`dominate-parts.tsx` (anel, barras das vezes, caixa "Repetir", lateral "Neste texto", fim), `use-repeat-run.ts`,
`use-listen-session.ts`, `listen-parts.tsx`. Detalhe: `phase-card.tsx` (sai de `detail-parts.tsx:130`), `phase-dialog.tsx`,
`use-phase-change.ts`, `phase-history.tsx`. O "sheet" do celular é o `Dialog` de `shared/ui/dialog.tsx` com classes que o prendem
embaixo em `max-desk` (sem editar `shared/ui` e sem peça nova); o foco volta ao link "Mudar de fase" por `finalFocus` (C-17).
"Começar a desvendar" deixa de ser `<Link>` e vira botão que grava e depois navega (D11).

## 4. Concorrência

| # | Caso | O que o desenho garante |
|---|---|---|
| 4.1 | Duas abas mudam a fase | As duas mudanças passam por `lockUser` e comparam `fromPhase` com `text.phase` na mesma transação. A segunda recebe `conflict` com a fase atual: invalida, fecha o painel e mostra "A fase mudou em outra aba" (C-07, com duas abas de verdade). Nenhuma linha extra, nenhum `text.phase` perdido |
| 4.2 | Mudar de fase enquanto outra aba apaga | Mesma trava: apagar primeiro → `changePhase` devolve `not-found` e o Detalhe mostra "Texto não encontrado"; mudar primeiro → `deleteText` vê a mudança e devolve `has_history` (diálogo de apagar mostra a recusa e oferece arquivar, como com escuta). Se a mudança chegasse entre a conferência e o apagar, o FK de `phase_change.text_id` faz o banco recusar e o `catch` já devolve `has_history` (`texts.ts:549`). Teste de banco com duas conexões (padrão de `texts.concurrency.db.test.ts`) |
| 4.3 | Reenviar após falha com o mesmo ID | O ID fica no `ref` do painel enquanto o conteúdo é o mesmo. A resposta perdida (o servidor gravou, o aparelho não soube) volta como `recorded` no passo 4 da transação, antes de comparar fases: sem isso o reenvio daria `conflict` e a tela mentiria "outra aba". Escolher outra fase ou outra avaliação depois da falha gera ID novo (não se reenvia outro conteúdo sob o mesmo ID). Clique duplo: um `ref` de "enviando" barra o segundo pedido (o botão fica desligado). Teste de corrida: primeira chamada pendente até a segunda acontecer |
| 4.4 | Dominar com escuta na fila e sem rede | A vez termina e a escuta entra na fila (`enqueue`), o contador sobe na hora e não desce (`useListenCount`); a repetição segue, porque nada espera o servidor. O áudio em si só falha se a URL assinada expirar ou o arquivo não carregar: então `failed`, `PlayFailure` e "Tentar de novo" (o motor volta ao ponto). O "+N escutas" do "Pronto" conta o que a tela somou, sem esperar o envio |
| 4.5 | Sair no meio | Cleanup: `closeSession()`, os ouvintes e o `setInterval` saem. A passada incompleta não conta (como no Praticar); escutas já enfileiradas seguem a fila. Mudança de fase em voo ao sair: o servidor grava mesmo assim e a invalidação pela raiz (`queryClient` do app, não do componente) deixa o Detalhe certo na volta |
| 4.6 | Trocar de modo ou de valor tocando | A troca é só de URL com `replace`: a `Session` não remonta (`key={variant.id}`), o áudio segue. Trocar de modo (N ↔ X) zera `passes`, `listens` e o relógio (`RepeatRun` e `PlayClock` reiniciados); a **passada** do áudio não zera, porque a escuta é da passada e não da contagem. Mudar o valor vale na hora: `done` só é reavaliado quando a vez termina (3.1) |
| 4.7 | Voltar rápido no histórico com a URL de repetição | Valor e modo moram na URL e se substituem, então Voltar leva ao Detalhe e Avançar reabre o Dominar já com o mesmo `repetir`/`minutos`. A contagem recomeça (estado passageiro). Montar/desmontar rápido (inclusive `StrictMode`) é seguro: `openSession`/`closeSession` são os da 1.7b, `closeSession` sem sessão é no-op (`player-engine.ts:889`), e `ScreenAudio` irmã garante a ordem dos efeitos |
| 4.8 | Resposta atrasada de `changePhase` depois de outra mudança | O painel só fecha pela resposta da **sua** tentativa (`ref` com o ID da tentativa); resposta de uma tentativa antiga é ignorada. A invalidação por prefixo cancela busca em voo e a mais nova vence (padrão do Query, 1.7b §8) |
| 4.9 | Escuta atrasada na fila e fase | O servidor grava `listen.phase` com a fase **do texto na hora da gravação** (`listen.ts:25-30`), como a D4 da 1.7. Uma escuta que ficou offline e só chega depois de a fase mudar leva a fase nova. Janela real: no máximo 30 s depois de a rede voltar (a mudança de fase também exige rede). Ver "Decisões para o dono" |

## 5. Testes a escrever, por critério

Camadas: U unitário (`*.test.ts`), D DOM (`*.dom.test.tsx`), B banco (`*.db.test.ts`), E e2e (Playwright, só dos arquivos tocados,
`testing.md`). Mutação (Stryker) em `domain/phase.ts` e `domain/repeat.ts` no fechamento de cada fase.

| Critério | Camada | Testes (arquivo novo ou existente) |
|---|---|---|
| C-01 | U | `phase.test.ts`: matriz das 25 combinações de fase x avaliação nula/60/80/95 contra a tabela da D10/D12; pergunta e ação por fase; modo principal e "outros dois"; `historyEntries` (voltou, iniciado, cadastrado, ordem). Mutação: trocar `<>` por `=`, tirar o `new` da recusa, inverter "voltou" |
| C-02 | B | `server/study/phase-change.db.test.ts`: mesmo ID duas vezes (e reenvio depois de a fase mudar); atomicidade (chamada direta com combinação que o CHECK recusa depois do `update`: `text.phase` não muda); `conflict` com a fase atual; outra conta e texto inexistente (sem linha); ID de outra conta; horário +5 min recusado e +4 min aceito; `received_at` do servidor (mutação: tirar o filtro de `user_id` e ver cair); CHECKs da tabela cada um (SQL cru) |
| C-03 | B, D, E | `texts.db.test.ts`/`archive.db.test.ts`: apagar recusado com escuta, só com mudança, com as duas; `texts.concurrency.db.test.ts`: mudar de fase x apagar em duas conexões; `text-actions.dom.test.tsx`: motivo novo no menu; `apagar-escuta.e2e.ts`: motivo novo, e mudança gravada em outra aba com o diálogo aberto leva à recusa (duas abas de verdade) |
| C-04 | D, E | `textos.$textId.dom.test.tsx`: as cinco fases (etiqueta, trilha, ação principal, outros dois modos, "Mudar de fase" ausente em `new`); sem áudio, Praticar e Dominar `aria-disabled` com a descrição "Para praticar ou dominar, envie o áudio."; `detalhe-estados.e2e.ts` e `detalhe-praticar.e2e.ts` atualizados |
| C-05 | D, E | `phase-dialog.dom.test.tsx`: abre com a próxima marcada e botão desligado com o motivo "Escolha quanto você entende."; pergunta por origem; voltar de fase pede a avaliação; a gravação fecha e o Detalhe mostra etiqueta/trilha/ação/histórico novos (com a server function trocada na borda); foco volta ao link. Novo `fase-mudar.e2e.ts`, celular (390) e computador (1280) |
| C-06 | B, E | banco: `new → unraveling` grava com `self_assessment` nulo e trava o apagar; novo `fase-comecar.e2e.ts`: clique grava, abre o Desvendar, histórico mostra "Desvendar iniciado", menu "Apagar" desligado |
| C-07 | D, E | `use-phase-change.dom.test.tsx`: falha mantém painel e escolha; "Tentar de novo" reenvia o **mesmo** ID; escolha nova gera ID novo; clique duplo envia uma vez (primeira chamada pendente); resposta de tentativa velha ignorada. Novo `fase-falha.e2e.ts`: rede fora com `context.setOffline`, e duas abas (a primeira muda, a segunda recebe o aviso e a fase atual) |
| C-08 | B, D | banco: `byPhase` só com fases com escuta e ordem das fases; `phaseChanges` mais novo primeiro por `received_at`; DOM: contador dividido só com mais de uma fase; histórico "Voltou para", "Desvendar iniciado", "Cadastrado" por último |
| C-09 | U | `repeat.test.ts`: `afterPass` N e X (cada chegada ao fim conta, para em N, X só termina na vez); relógio só com `playing` (pausa congela), com `nowMs` injetado; `steppedRepeat` nos limites 1/20 e 5/60; `repeatModeFromSearch` com lixo (0, 21, 7 min, texto, os dois juntos); trocar de modo zera. Mutação: `>=` por `>`, passo 5 por 1 |
| C-10 | E | novo `dominar.e2e.ts` com o áudio curto do seed: tocar até o fim conta no banco e no topo, com a fase do texto; pular para a frente chega ao fim sem escuta, conta a vez; N = 2 para com "Pronto: 2 de 2 vezes" e "Ouvir mais 2 vezes" |
| C-11 | D, E | `dominate-page.dom.test.tsx`: ±5 s, velocidade entra com a de Ajustes e não grava, teclado com foco em vários botões, lista de velocidade aberta e modificadoras (`use-focus-keys.dom.test.tsx` já prova o hook); `dominar-teclado.e2e.ts` curto |
| C-12 | D, E | rota: `repetir`/`minutos` válidos, inválidos e juntos; recarregar mantém; `+`/`−` escrevem na URL com `replace`; e2e dentro de `dominar.e2e.ts` |
| C-13 | E | `dominar-escondida.e2e.ts`: como o C-09 da 1.7 (aba marcada escondida, quadros congelados): a vez continua medida e conta; X minutos decide pelo relógio |
| C-14 | E | `dominar-audio.e2e.ts` (como `praticar-audio`): entrar pausa outro áudio, sair para o som, mini-player depois igual, seletor troca entre os três na mesma variante |
| C-15 | D, E | sem áudio (aviso e "Enviar áudio"), marcação parcial toca, texto inexistente, outra conta (`second-user.ts`) |
| C-16 | D, E | falha e demora do texto e do áudio com "Tentar de novo" (modelo `praticar-falha.e2e.ts`) |
| C-17 | E | anúncios ("Pronto", escuta nova), foco ao link "Mudar de fase" ao fechar, `lang` por texto |
| C-18 | E | axe (claro e escuro) do Dominar e do painel; alvo de 44 px; 390 px sem rolagem horizontal; capturas contra o protótipo |
| C-19 | gate | `pnpm gate` em 60 s, `gate:all`, CI |

**E2E existentes afetados** (rodar por arquivo, `testing.md`): `desvendar`, `desvendar-abas`, `desvendar-audio`, `desvendar-falha`,
`praticar-audio` (clicam "Começar a desvendar", que agora grava; `desvendar.e2e.ts:165-168` clica duas vezes no mesmo texto, com "Voltar
ao texto" no meio: o segundo clique passa a ser "Continuar desvendando"); `detalhe-estados`, `detalhe-praticar`, `detalhe-caminhos`, `detalhe-audio`,
`detalhe-variantes` (cartão por fase, motivo "Para praticar ou dominar, envie o áudio."); `apagar-escuta`, `lista`, `lista-escutas`
(motivo "Tem histórico de estudo. Dá para arquivar."); `desvendar-foco`, `praticar`, `praticar-escuta`, `praticar-falha`,
`praticar-fila`, `praticar-200`, `ajustes-velocidade`, `shell`, `player-shell` (o seletor passa a ter três links; o Praticar
muda por dentro na extração); `0-seed` (seed novo). Testes DOM/banco existentes que mudam: `textos.$textId.dom`,
`textos.$textId.{desvendar,praticar}.dom`, `text-actions.dom`, `text-list.dom`, `study.server.db`, `listen.db`, `texts.db`,
`archive.db`, `texts.concurrency.db`, `seed.db`, `player-practice.test.ts` (só se a extração mover nome, sem afrouxar asserção).

## 6. Fora do desenho (e limites)

- "Minimizar e navegar" e ouvir navegando (1.10); sessão, tempo de estudo e meta (1.9); mudar de fase fora do Detalhe (D9);
  fila no aparelho para mudança de fase (D18); mini-player depois do Dominar igual ao do Praticar (limite aceito da 1.7).
- A `PartialNotice` não entra no Dominar (D8). Sem trilha de frases, sem karaokê, sem laço.
- **Nenhuma** peça nova em `shared`; `shared/ui` intocado.
- Limite a registrar na verificação: **recomeçar a vez a partir do `ended` com a tela bloqueada** (3.5) não tem prova no
  Chromium sem janela (como o C-09 da 1.7: a aba só é "marcada" escondida). O percurso real fica para o celular do dono no fim do
  MVP; o risco é o navegador recusar o `play()` sem gesto. Mitigação no desenho: o mesmo elemento já tocado por gesto, e a
  tela mostra o estado real (parado, "Tocar") se o `play()` for recusado, em vez de dizer que toca.
- Limite a registrar: fase da escuta atrasada na fila (4.9).

## 7. Ordem sugerida das tarefas (rascunho para o orquestrador)

Fase 1: T01 `domain/phase.ts` (C-01) · T02 tabela, migração, `changePhase`, `deleteText`/`hasHistory`, seed, apoio de e2e
(C-02, C-03 banco) · T03 Detalhe: cartão por fase, "Começar a desvendar" como botão, painel, histórico, contador, motivo do menu
(C-03 DOM/e2e, C-04 a C-08) · T04 verificação.
Fase 2: T05 `domain/repeat.ts` (C-09) · T06 **extração sem mudar o Praticar**: `useListenSession`, `listen-parts`, `ModeSwitch`
com `StudyMode` (os testes do Praticar são a rede; commit próprio) · T07 Dominar: rota, página, partes, `useRepeatRun`
(C-10 a C-16) · T08 fechamento (C-17 a C-19) · T09 verificação.

## 8. Decisões para o dono

1. **Origem `new` na regra (contradição leve com "Decisões / Mudança de fase").** A spec diz "qualquer fase para qualquer
   outra, menos a mesma e menos voltar a `new`". A tela só oferece `new → unraveling` (o cartão do Novo não tem "Mudar de fase",
   D9) e não há pergunta de avaliação para `new` (D13). Proposta: o domínio **só aceita `new → unraveling`** a partir de `new`
   (aperta a regra; o CHECK do banco funciona com as duas). Se preferir a regra larga, `new → praticar` exigiria uma avaliação
   sem pergunta definida.
2. **Painel a partir de Concluído.** D10 diz "abre com a próxima fase marcada", mas `done` não tem próxima, e o protótipo não
   mostra o painel de Concluído. Proposta: abre **sem fase marcada**, botão desligado com "Escolha a fase". Precisa de aprovação
   (tela nova no protótipo).
3. **Conflito entre D18 e a nota do protótipo.** D18: "painel fecha e o Detalhe mostra a fase atual". Nota de
   `detalhe-texto.html` (`note18`): "o diálogo avisa 'A fase mudou em outra aba' e mostra a atual". Proposta: seguir a D18
   (fecha, aviso `info` no `NoticeRegion` do Detalhe, 3 s). Dizer qual vale.
4. **"Começar a desvendar" sem protótipo de falha e de conflito.** Passa a gravar antes de navegar (botão, não link). Proposta:
   falha = aviso `bad` do `NoticeRegion` com "Não foi possível mudar a fase. Confira a conexão." e "Tentar de novo" (mesmo ID);
   conflito (outra aba já mudou) = o mesmo aviso da D18, sem navegar, e o cartão passa a mostrar a ação da fase atual.
   Tela de estado nova: precisa entrar no protótipo antes da T03.
5. **Fim do modo X minutos.** O protótipo só desenha o "Pronto" do N. Proposta de texto para X: "Pronto: 7 vezes em 15 minutos." e
   botão "Ouvir mais 15 minutos" (o `+N escutas` igual). Pede desenho.
6. **Trocar de modo tocando e baixar o valor.** O áudio segue tocando, a contagem zera, a passada não (4.6). Baixar N abaixo do
   que já foi só encerra no fim da vez corrente (3.1). Confirmar.
7. **Fuso do histórico.** Datas "05 dez" precisam de um fuso, e `user_settings.timezone` só chega na 1.9. Proposta: formatar com
   `America/Recife` fixo (o padrão previsto da coluna), igual no servidor e no cliente (evita divergência de hidratação), e
   mostrar o ano só quando difere do atual. Na 1.9 passa a ser o do usuário.
8. **Fase da escuta atrasada na fila (4.9).** Aceitar o limite (a escuta leva a fase do momento da gravação, janela de até 30 s
   depois de a rede voltar) ou o servidor calcular a fase pela `listened_at` e o histórico (mais complexo, quebra seeds sem
   `phase_change`). Proposta: aceitar e registrar como limite.
9. **Nome e campo do apagar.** `has_listens` → `has_history` (status do servidor e `DeleteOutcome`), `TextSummary.hasHistory`
   (a spec dizia "nada novo na lista", mas o menu precisa saber da mudança de fase sem escuta) e a cópia do diálogo de recusa
   ("Este texto ganhou uma escuta e não pode mais ser apagado…", `delete-text-dialog.tsx:99`), que hoje fala só de escuta.
   Proposta de texto: "Este texto ganhou histórico de estudo e não pode mais ser apagado. Dá para arquivar."
10. **Protótipo antigo no mesmo arquivo.** Em `detalhe-texto.html`, a seção "Como a tela fica depois" (linhas ~619, ~656 e o sheet
    "Próxima fase: Dominar" do celular) ainda mostra "Mudar para Dominar" e um sheet sem os chips, diferentes dos blocos "Entrega
    1.8" (D9: "Mudar de fase"). O código segue os blocos "Entrega 1.8"; pedir a correção do arquivo para a conformance não
    apontar divergência falsa (`design/` não é meu).
11. **`PHASE_INFO.activity`.** Uma mudança pequena em `shared/lib/phases.ts` (campo novo) e a mudança de forma do `ModeSwitch`:
    não criam peça nova, mas tocam duas peças compartilhadas. Confirmar que cabem neste porte.

**Revisão do orquestrador (15/12/2026).** Resolvidas sem efeito de produto: (1) a partir de `new` só vale `new → unraveling`
(o protótipo não oferece outra); (3) vale a D18: o painel fecha e o aviso vai ao `NoticeRegion` (nota do protótipo corrigida);
(6) confirmado como em 4.6 e 3.1; (7) `America/Recife` fixo até a 1.9, ano só quando difere do atual; (8) aceito, entra em
"Limites aceitos"; (10) o rascunho antigo do Detalhe foi alinhado aos blocos 1.8; (11) cabe neste porte (`ModeSwitch` é de
`features/study`; `PHASE_INFO` ganha um campo). Desenhados no protótipo para o dono aprovar com o plano: (2) painel a partir de
Concluído, (4) falha e conflito do "Começar a desvendar", (5) fim do X minutos; e o texto do (9).

Nada aqui muda `arquitetura.md` (a §2 já foi atualizada na D12) nem o comportamento do Praticar.
