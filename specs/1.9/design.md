# 1.9: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00 pelo implementador, sem código; revisado pelo
orquestrador antes da T01. É o guia das tarefas: cada uma cita a seção que segue ("design 3.2" = seção 3.2 daqui). Desvio
depois da aprovação se relata antes de fazer e volta para cá no mesmo commit.

Inventário feito lendo o código em 16/12/2026 (arquivo:linha na branch `feat/1.9-tempo-de-estudo`). A decisão que o desenho
não resolve sozinho (o "último envio" sem `sendBeacon` literal, 4.1 e seção 7) está na seção 7.

## 1. Estado: onde mora cada coisa nova

| Estado | Lugar | Dono (quem escreve) | Observação |
|---|---|---|---|
| Relógio da sessão aberta (ativo, visível, última interação, último pulso do áudio, segundos acumulados) | `ref` com um `ClockState` puro (`domain/study-clock.ts`, seção 3.1), dentro do hook `useStudyTime` (`features/study`) | só o hook; nenhuma tela lê | Não é estado de React: nada renderiza o tempo (Hoje e Progresso são 1.11 e 3.1). Zera ao desmontar a `Session` (as três já são montadas com `key={variant.id}`: `unravel-page.tsx:249`, `practice-page.tsx:185`, `dominate-page.tsx:211`) |
| ID da sessão em curso | `ref` no mesmo hook, gerado por `newId()` (`shared/lib/id.ts`) quando a sessão passa a ser gravável | o hook | Muda quando o relógio devolve uma quebra (30 min parado) |
| Sessão que o servidor ainda não confirmou | fila do aparelho: `localStorage` por conta (`tea.study-queue.v1.<userId>`), na mesma classe-base da fila de escutas (seção 3.2) | `StudySessionQueue.put` (cada batida) e o envio da fila | É a única cópia durável. Item por ID de sessão; a batida seguinte o substitui pelo maior (arquitetura §5: "o servidor guarda o maior", o aparelho também) |
| Posição do áudio e "tocando" | motor de `shared/audio` (arquitetura §4): `getPlayer().subscribe` e `subscribePlayed` (`player-engine.ts:122,149`) | o motor | O hook só escuta; não guarda cópia do estado do motor além do booleano que o relógio precisa |
| Aba visível | `document.visibilityState`, com `visibilitychange` | o navegador | Entra no relógio como evento |
| Interações (toque, clique, tecla, rolagem) | ouvintes do `document` registrados pelo hook | o navegador | Só gravam o horário no `ref` (sem `setState`): rolar não re-renderiza nada |
| Fuso do usuário | servidor: `user_settings.timezone`; Query `['settings']` (`settings/queries.ts:5`) em Ajustes; `StudyText.timezone` no Detalhe | `saveSettings` (`server/settings/settings.ts:61`) | Uma só fonte. O Detalhe o recebe dentro de `getStudyText` (já lê `user_settings`, `server/study/study.ts:99`), sem consulta nova do cliente |
| Valor "pendente" do fuso na tela de Ajustes | `unsaved` do `useSettingsSave` (`use-settings-save.ts:16-27`) | a fila de salvamento existente | Igual aos outros ajustes: salva sozinho (~500 ms), aviso discreto se falha |
| Busca e lista aberta do seletor de fuso | `useState` dentro do `TimezoneSelect` | o componente | Passageiro |
| Lista de fusos e rótulos | derivada na hora no navegador (`Intl.supportedValuesOf('timeZone')`, seção 3.4) | função pura em `domain/timezones.ts` | Não vai ao servidor; no SSR o seletor mostra só o rótulo do valor salvo (como `LanguageSelect`, `language-select.tsx:30`) |
| "Dia" de cada sessão | **não guardado** (D10): calculado na leitura com `localDay(iso, timezone)` | quem lê (1.11 e 3.1) | Esta entrega só entrega a função e a usa no histórico do Detalhe (D11) |

Nada de novo na URL, em cookie ou no Query para o tempo: é efeito de fundo da tela, não dado que ela mostra.

## 2. Servidor e dados

### 2.1 Tabela `study_session` (migração `0011_*.sql`, arquivo `server/db/schema/study-session.ts`, exportado em `schema/index.ts`)

Modelo: `listen` (`schema/listen.ts:25-26`) e `phase_change` (`schema/phase-change.ts`). Só acrescenta; gerada por `pnpm db:generate`.

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | `uuid` PK | UUID v7 do aparelho |
| `user_id` | `uuid` not null | FK `user.id`, `on delete cascade` |
| `text_id` | `uuid` not null | FK `text.id`, **sem cascade**: o banco também recusa apagar texto com sessão (como `listen.text_id`) |
| `variant_id` | `uuid` null | FK `text_variant.id`, `on delete set null` (editar o texto remove variantes; a sessão fica) |
| `mode` | `text` not null | CHECK `in ('unravel','practice','master')`; a 1.10 troca o CHECK para incluir `playlist` |
| `started_at` | `timestamptz` not null | horário do aparelho do primeiro instante ativo; **não muda** depois do primeiro insert |
| `ended_at` | `timestamptz` not null | horário do último instante ativo (D7); só sobe |
| `active_seconds` | `integer` not null | só sobe |
| `received_at` | `timestamptz` not null `default now()` | do servidor, da **primeira** batida (a batida seguinte não o muda: marca quando o servidor soube da sessão) |

CHECKs: `active_seconds >= 0`; `ended_at >= started_at`. Índices: `(user_id, started_at)` (a leitura por dia da 1.11) e
`(text_id)` (a FK e a conferência do apagar). Os CHECKs não ficam apertados demais: `ended_at` e `active_seconds` sobem juntos no cliente,
e a mistura de duas batidas fora de ordem (maior de cada um, `started_at` do primeiro) nunca viola nenhum dos dois.

Contradição achada: o domínio da 1.8 chama o terceiro modo `'dominate'` (`StudyMode`, `domain/phase.ts`), a spec e a arquitetura
dizem `master` na tabela. O banco guarda `master` (spec aprovada); a ponte é uma função pura `studySessionMode(mode: StudyMode)` em
`domain/study-clock.ts`. Nada a decidir; só não confundir os dois nomes.

### 2.2 `user_settings.timezone` (migração `0012_*.sql`, `schema/settings.ts:7`)

`text('timezone').notNull().default('America/Recife')` mais CHECK `char_length(timezone) between 1 and 64`. O nome IANA não
dá CHECK de banco (a lista é do ICU/tzdata); a validação é do domínio (3.4), no Zod da entrada e em `toSettings`
(`server/settings/settings.ts:23`), que passa a lançar com fuso desconhecido como já faz com idioma e velocidade. `Settings`
(`domain/settings.ts:20`), `DEFAULT_SETTINGS` (`:29`), `saveSettings` (`:61-86`) e o patch (`features/settings/schemas.ts:17-28`)
ganham o campo `timezone`. Mudar o fuso **não** grava evento (diferente da meta: não há `daily_timezone_change`; D10 aceita
reler o passado com o fuso novo).

### 2.3 Server function da batida

`features/study/study.server.ts` ganha `recordStudySessionBeat` (nome na T02), ao lado de `recordStudyListen` (`:14`): `createServerFn({ method: 'POST' })
.middleware([authed]).validator(recordStudySessionInput).handler(...)`. O script do gate (`scripts/check-server-fns.ts:17-39`) a cobre sem exceção.

Entrada (`z.strictObject`, `features/study/schemas.ts`, mesmo molde de `recordListenInput`, `:44-52`):

| Campo | Validação |
|---|---|
| `id` | `z.uuid({ version: 'v7' })` |
| `userId` | `z.uuid()`; a conta que o aparelho acha que está no app. Se a sessão for de outra, `wrong_account` e nada é gravado (igual à escuta) |
| `textId`, `variantId` | `z.uuid()` |
| `mode` | `z.enum(['unravel','practice','master'])` |
| `startedAt`, `endedAt` | `z.iso.datetime({ offset: true })` → `Date` |
| `activeSeconds` | `z.number().int().min(0).max(604800)` |
| refinamento | `endedAt >= startedAt` e `activeSeconds <= ceil((endedAt - startedAt)/1000) + 1` (`isConsistentSession` do domínio): batida inconsistente é erro de entrada; a tela nunca a envia, e uma que não fecha as contas não pode entrar com tempo inventado |

Saída (R5 da 1.7b, sem `throw` de regra): `{ status: 'recorded' | 'rejected' | 'wrong_account' }`, os mesmos três da escuta (`SendResult`).

| `status` | Quando | Reação da fila do aparelho |
|---|---|---|
| `recorded` | gravou, subiu o total, repetiu (nada a subir), **ou** foi descartada de propósito: texto inexistente, apagado, de outra conta, ou abaixo de 30 s sem linha prévia | solta o item |
| `rejected` | `endedAt` mais de 5 min à frente do servidor (`LISTEN_FUTURE_TOLERANCE_MS`, `domain/listen.ts:8`) | guarda e passa na rodada seguinte (relógio do aparelho adiantado) |
| `wrong_account` | `userId` do corpo ≠ sessão | guarda; esta aba para de enviar (como a fila de escutas) |

Regra em `server/study/study-session.ts` (ao lado de `listen.ts`): `recordStudySession(db, userId, input, now)`.
1. `userId` do corpo ≠ `userId` da sessão → `wrong_account`. `endedAt > now + 5 min` → `rejected`.
2. `db.transaction` com `lockUser(tx, userId)` (`server/texts/lock.ts:6`): a mesma trava que `deleteText` usa. Isto fecha a corrida
   "batida × apagar": ou a batida entra antes e o apagar recusa, ou o apagar vence e a batida acha o texto sem linha. Uma batida por
   30 s por aba não pesa; a trava dura só a instrução.
3. Uma instrução, no molde de `recordListen` (`server/study/listen.ts:23-33`): `insert into study_session (...) select ... from text t
   where t.id = $text and t.user_id = $user` (texto de outra conta ou apagado não gera linha: nada revela se existe), com
   `variant_id` só se a variante for do texto (subselect, como a escuta), e
   `on conflict (id) do update set active_seconds = greatest(study_session.active_seconds, excluded.active_seconds), ended_at =
   greatest(study_session.ended_at, excluded.ended_at) where study_session.user_id = excluded.user_id and study_session.text_id =
   excluded.text_id`. O `where` do `do update` impede que o ID de outra conta ou de outro texto seja mexido (C-08); `started_at`,
   `mode`, `variant_id` e `received_at` nunca entram no `set`.
4. D6 no servidor também: `activeSeconds < STUDY_SESSION_MIN_SECONDS` (30, constante do domínio, a mesma do cliente) **sem linha prévia**
   é descartada com `recorded` (defesa contra um cliente com defeito prender o "Apagar"); a atualização de uma linha que já existe
   passa sempre (o total só sobe). Na prática: a decisão fica numa função pura `isRecordableSession(activeSeconds)` usada nos
   dois lados.

`recordStudySession` fica em `server/study/`, importado só por `study.server.ts` (regra `*.server.ts`).

### 2.4 Apagar (D12) e a lista

`deleteText` (`server/texts/texts.ts:522-563`): na transação que já tem `lockUser` e confere `listen` (`:539`) e `phase_change`
(`:541-545`), entra a terceira conferência em `study_session` (mesmo `select ... limit 1`). Para não ficar com três cópias do mesmo
trecho, a conferência vira uma função `textHasEvents(tx, textId)` (escuta, mudança de fase ou sessão) usada ali; o status continua
`has_history` e o `isForeignKeyViolation` (`:517`) já cobre a sessão que chega entre a conferência e o apagar, porque
`study_session.text_id` não cascateia. Nenhuma tela muda de texto: o motivo é o mesmo ("Tem histórico de estudo. Dá para
arquivar.", `text-card.tsx:36`).

`listTexts` (`texts.ts:177-182,217`): `hasHistory` ganha o terceiro conjunto (uma consulta agrupada a mais em `study_session`; as
duas existentes viram uma função `textIdsWithEvents(db, userId, textIds)` que devolve o conjunto das duas tabelas sem contagem,
pois só `listen` precisa do total). O menu "Apagar" também respeita a fila: `text-card.tsx:41` passa a `text.hasHistory || listens > 0 ||
studyPending > 0` com o estado da fila de sessões (3.2), pela mesma razão que a escuta conta a fila (a sessão ainda a caminho).

### 2.5 Leitura do Detalhe e do histórico (D11)

`readStudyText` (`server/study/study.ts:99-102,143`): a consulta a `user_settings` que hoje lê só `defaultPlaybackRate` lê também
`timezone`; `StudyText` (`domain/study.ts:125`) ganha `timezone: string` (validado por `isValidTimezone`, senão o padrão). O
Detalhe passa `text.timezone` ao `PhaseHistory` (`detail-page.tsx:193`), que o passa a `formatHistoryDate` (`phase-history.tsx:56`).
`HISTORY_TIMEZONE` (`domain/phase.ts:105`) some; `formatHistoryDate(iso, nowIso, timezone)` (`:121`) recebe o fuso (o mesmo valor no
servidor e no navegador, para a hidratação não divergir) e o padrão `DEFAULT_TIMEZONE = 'America/Recife'` passa a morar em
`domain/settings.ts`. A mudança de fase em Ajustes aparece no Detalhe na próxima abertura (a consulta do estudo é `staleTime: 0` no loader).

### 2.6 Seed e apoio de e2e

`e2e/support/db.ts:resetTexts` (`:20-26`) apaga `study_session` antes de `text` (FK sem cascade) e ganha `addStudySession` e
`readStudySessions` ao lado de `addListens`; `resetSettings` (`:5-15`) já apaga `user_settings`, que volta ao fuso padrão. O seed
(`server/db/seed-texts.ts`) não ganha sessão: texto semeado sem evento continua apagável nos e2e que dependem disso.

## 3. Peças

### 3.1 Regra pura do relógio (`src/domain/study-clock.ts`, sem React, sem `Date` interno)

O tempo entra sempre como `atMs` injetado (teste com número, sem relógio falso de verdade). Nada de contar ticks (arquitetura §5):
o estado guarda **horários**, e os segundos saem de integrar intervalos de estado constante entre dois horários.

Constantes: `INTERACTION_CAP_MS = 3 * 60_000` (teto por interação, §5), `SESSION_GAP_MS = 30 * 60_000` (quebra), `AUDIO_PULSE_GRACE_MS = 5_000`
(ver abaixo), `STUDY_SESSION_MIN_SECONDS = 30` (D6), `STUDY_SESSION_BEAT_MS = 30_000` (a batida).

| Assinatura | O que faz |
|---|---|
| `type ClockEvent` | `{ kind: 'audio'; playing: boolean }` (começou ou parou de tocar **nesta variante**), `{ kind: 'pulse' }` (o áudio avançou: `subscribePlayed`), `{ kind: 'interact' }`, `{ kind: 'visibility'; visible: boolean }`; todos com `atMs` |
| `createClock(init: { atMs; visible; playing }): ClockState` | sessão vazia no horário de entrada, com o que já é verdade na montagem |
| `advanceClock(state, toMs): { state; closed: ClosedSession \| null }` | fecha a conta até `toMs` (integral abaixo) e, se faltam 30 min ou mais entre o último instante ativo e `toMs`, devolve a sessão que acabou em `closed` e começa outra vazia. `toMs` anterior ao último horário visto é tratado como igual a ele (relógio do aparelho voltou: nunca soma tempo negativo) |
| `applyClockEvent(state, event): { state; closed }` | `advanceClock` até `event.atMs` e depois muda o campo do evento. `interact` guarda a última interação; `pulse` guarda o último avanço do áudio |
| `readClock(state): ClockSnapshot` | `{ startedAtMs \| null, lastActiveAtMs \| null, activeSeconds }` (segundos inteiros, para baixo): o que a batida envia, depois de um `advanceClock` até agora |
| `isRecordableSession(activeSeconds)` | `>= 30` (a spec diz "passa de 30 s" no D6 e "a partir de 30 s" na tarefa; vale o `>=`, e o servidor usa a mesma função) |
| `isConsistentSession({ startedAtMs, endedAtMs, activeSeconds })` | a conferência da entrada (2.3) |
| `studySessionMode(mode: StudyMode)` | `unravel`→`unravel`, `practice`→`practice`, `dominate`→`master` |

A integral: entre dois horários o estado é constante e **ativo é a união de dois intervalos que começam os dois no mesmo ponto**, então
a soma é fechada: `ativo = max(0, max(fimDoAudio, fimDaInteração) - início)`, com
`fimDoAudio = min(para, últimoPulso + 5 s)` se estava tocando (senão vazio) e `fimDaInteração = min(para, últimaInteração + 3 min)`
se a aba estava visível (senão vazio). Daí saem as regras:
- áudio tocando conta o tempo todo (com a aba escondida também, D3: Dominar com a tela apagada);
- parado e visível, conta até 3 min depois da última interação (D2, D4: um teto por interação; outra interação estende o teto);
- escondida **sem** áudio, não conta a partir do instante em que escondeu (o evento `visibility` fecha a conta até ali), sem esperar os 3 min (D3);
- mostrar a aba de novo não é interação: só volta a contar o que sobrou dos 3 min;
- 30 min sem nenhum instante ativo quebram a sessão (D7); o `ended_at` é `lastActiveAtMs`, não o horário em que a quebra foi percebida.

**Pulso do áudio, não só "tocando".** `AUDIO_PULSE_GRACE_MS` é um acréscimo pequeno ao texto da §5, que fala em "áudio tocando". O estado
`playing` do motor continua `playing` se o aparelho dorme com o áudio no meio (tampa fechada, sem evento de pausa); sem o pulso, ao
acordar a regra somaria horas. O pulso vem do `subscribePlayed` do motor, que já é a medida confiável do que o elemento tocou, inclusive com a
aba escondida (`use-listen-session.ts:29-33`). Áudio carregando ou parado há mais de 5 s sem avanço deixa de contar sozinho. Se o
orquestrador preferir a regra literal, é só tirar o pulso (uma linha na integral); o resto do desenho não muda.

### 3.2 Fila do aparelho (D8): a da 1.7 vira genérica, sem cópia

Hoje `ListenQueue` (`shared/listen/listen-queue.ts`) é a fila de `QueuedListen`. Uma segunda cópia para sessões é proibida (`frontend.md`):
a classe vira `DeviceQueue<T>` e as duas filas são instâncias dela.

| Peça | Mudança de API |
|---|---|
| `shared/listen/device-queue.ts` (sai de `listen-queue.ts`) | `class DeviceQueue<T extends { id: string; textId: string }>` com deps: `keyPrefix`, `itemSchema` (Zod), `send(item, userId)`, `merge(existing, incoming): T` (mesmo ID), `ageOf(item): number` (para `stale`), mais as deps de hoje (`storage`, `now`, `setInterval`, `clearInterval`, `page`). Métodos: `signIn`, `signOut`, `put(item)` (novo: grava ou funde por ID e tenta enviar), `flush`, `start`, `subscribe`, `getSnapshot`, `onDelivered`. O comportamento atual (parar na primeira falha, pular `rejected`, `wrong_account`, `online`, `storage`, 30 s) não muda |
| `ListenQueue extends DeviceQueue<QueuedListen>` | mantém `enqueue({ textId, variantId })` (monta o item e chama `put`), então `practice-page.tsx:61` e `dominate-page.tsx:56` não mudam; `merge` nunca é chamado (ID novo por escuta) |
| `StudySessionQueue extends DeviceQueue<QueuedStudySession>` (`shared/listen/study-session-queue.ts`, `getStudyQueue`, `configureStudyQueue`) | `QueuedStudySession = { id, textId, variantId, mode, startedAt, endedAt, activeSeconds }` (ISO). `merge`: `activeSeconds` e `endedAt` pelo maior, o resto do item que já estava. Chave `tea.study-queue.v1.<userId>` |
| `use-listen-queue.ts` | `useStudyQueueState()` ao lado de `useListenQueueState()` (mesmo molde), só para o menu "Apagar" |

Uma correção que a fila de escutas não precisava e a de sessões precisa: **o item que mudou durante o envio não pode ser solto**. A sessão
aberta recebe batidas novas (`put` com total maior) enquanto a anterior ainda está a caminho; quando a resposta velha chega, o
`drain` só remove o item se o guardado ainda for igual ao enviado (comparação do conteúdo); se mudou, o item fica e a rodada seguinte leva o novo.
Para escutas o item nunca muda, então o comportamento é o mesmo. Teste de corrida com o envio pendente (3.5).

O envio da fila de sessões usa `keepalive` (4.1). A raiz do app configura as duas filas (`routes/_authed.tsx:19,55-62`): o efeito de
`signIn`/`start`/`signOut` passa a cobrir as duas instâncias.

### 3.3 Hook de rastreio comum (`features/study/use-study-time.ts`)

`useStudyTime({ textId, variantId, mode })`: um hook, chamado **uma vez em cada `Session`** das três telas
(`unravel-page.tsx:28`, `practice-page.tsx:48`, `dominate-page.tsx:41`), logo depois de `useListenCount`/da sessão de áudio, sem retorno.
Não vai em `useListenSession` (`use-listen-session.ts:21`): o Desvendar não usa essa sessão (toca trechos pelo `useSentenceAudio`,
`use-sentence-audio.ts:51`), e misturar as duas coisas a daria a uma tela que não precisa dela.

| O que liga | Como | Evento do relógio |
|---|---|---|
| Interação (D2) | ouvintes do `document` (`pointerdown`, `keydown`, `wheel`, e `scroll` em captura, pois rolagem não borbulha), passivos; um por segundo no máximo | `interact` (só grava o horário no `ref`; sem `setState`) |
| Áudio tocando | `getPlayer()?.subscribe` e a leitura inicial de `getSnapshot()`: `playing = status === 'playing' && variantId === esta variante` (clipe do Desvendar também é `playing`; áudio de outro texto não conta) | `audio` |
| Áudio avançando | `getPlayer()?.subscribePlayed` filtrado por esta variante, um por segundo no máximo | `pulse` |
| Aba | `visibilitychange` | `visibility`, e **a mesma função de entrega** (abaixo) quando fica escondida |
| Fechar a aba | `pagehide` | a função de entrega |
| Batida | `setInterval` de 30 s (`STUDY_SESSION_BEAT_MS`): só dispara a conferência, **não conta nada** (o tempo vem do relógio) | a função de entrega |
| Desmontar a tela (sair, trocar de texto, modo ou variante) | a limpeza do efeito | a função de entrega |

**A função de entrega** (uma só para batida, esconder, fechar e desmontar): `advanceClock(agora)`; se `closed` for gravável, entrega o
item dessa sessão; depois lê a atual e, se for gravável e tiver **crescido** desde o que já foi entregue, entrega
`getStudyQueue()?.put(item)`. Quebra de 30 min zera o ID (a próxima sessão gera outro). A diferença entre "batida" e "último
envio" desaparece: toda entrega vai pela fila, que persiste antes de enviar. `put` sem conta no app devolve sem fazer nada (SSR e
tela sem `signIn`, como `enqueue`).

D5 e D7 saem da própria estrutura: a `Session` é remontada por variante (`key={variant.id}`), e cada tela é uma rota, então trocar
de texto, modo ou variante desmonta o hook e entrega o que tinha. Voltar à mesma tela depois é **outra** sessão (D7: "fecha ao sair
da tela"); sessões curtas seguidas não se somam (D6, aceito). A montagem em dobro do modo estrito (dev) entrega uma sessão vazia,
que não é gravável e some.

### 3.4 Fuso em Ajustes (D9) e datas (D10, D11)

Revisto depois da decisão do dono (seção 7, item 2): só os quatro fusos oficiais do Brasil, por cidade. Lista fixa no código, sem
tabela curada nem `Intl.supportedValuesOf`.

`src/domain/timezones.ts` (puro):

| Assinatura | O que faz |
|---|---|
| `TIMEZONES` | lista fixa e ordenada por deslocamento: `America/Noronha` "Fernando de Noronha", `America/Recife` "Recife", `America/Manaus` "Manaus", `America/Rio_Branco` "Rio Branco"; `type Timezone` derivado dela. Padrão `America/Recife` (§2) |
| `isTimezone(name): name is Timezone` | pertence à lista. Usada no Zod do patch (`z.enum`), em `toSettings` (valor fora da lista cai no padrão) e em `StudyText` |
| `timezoneOffsetMinutes(name, atMs): number` | pelo `Intl` (`timeZoneName: 'longOffset'`), o deslocamento no instante dado |
| `formatUtcOffset(minutes): string` | `UTC−3` (sinal de menos tipográfico do protótipo) |
| `timezoneLabel(name, nowMs): string` | `"Recife (UTC−3)"`, o texto do botão fechado e das opções |
| `deviceTimezone(): Timezone \| null` | o do aparelho, só se estiver na lista |
| `localDay(iso, timezone): string` | `AAAA-MM-DD` do instante naquele fuso; é a função que a 1.11 e a 3.1 usam para o dia da sessão (D10); aqui `formatHistoryDate` passa a usá-la |

`TimezoneSelect` (`shared/components/timezone-select.tsx`, ao lado de `language-select.tsx`, **no mesmo molde dele**: o `Select` que os
idiomas já usam, sem combobox nem busca). Aberto: "Usar o do aparelho: <cidade> (UTC±)" no topo só quando o do aparelho está na lista e
é outro; depois as quatro opções, a selecionada com "✓". Conforme o bloco "Entrega 1.9 · Fuso horário" do protótipo
(`textos-login-ajustes.html`); no celular a linha ocupa a largura toda. Escolher grava `save.change({ timezone })` (`settings-page.tsx`,
linha nova em "Estudo", depois da velocidade padrão), com o texto de apoio "Em que dia conta o seu estudo."

Implementação (T08): o atalho "Usar o do aparelho" é um `SelectItem` de valor `device` (não um botão solto), para a lista continuar um
`listbox` só de `option` (axe) e navegável por teclado; escolhê-lo grava o fuso do aparelho, nunca o valor `device`. A cidade escolhida
sai em negrito (`data-selected`), como no protótipo. O script de capturas ganhou os passos `+~abrir:<combobox>` e `+~aparelho:<fuso>`.

Migração 0012: `timezone text not null default 'America/Recife'` com `CHECK` nos quatro valores (o banco também barra valor fora da lista).

### 3.5 Resumo do que muda onde

| Arquivo (novo ou editado) | Mudança | Tarefa |
|---|---|---|
| `domain/study-clock.ts` (+ teste) | regra do relógio, constantes, modo | T01 |
| `server/db/schema/study-session.ts`, migração 0011, `server/study/study-session.ts`, `study.server.ts`, `schemas.ts` | tabela, batida, Zod | T02 |
| `server/texts/texts.ts` (`deleteText`, `listTexts`) | sessão trava o apagar e entra em `hasHistory` | T02 |
| `domain/timezones.ts`, `domain/settings.ts`, `settings/schemas.ts`, `server/settings/settings.ts`, schema `settings.ts`, migração 0012, `domain/study.ts`, `server/study/study.ts`, `domain/phase.ts`, `phase-history.tsx`, `detail-page.tsx` | fuso: dado, validação, histórico do Detalhe | T03 |
| `shared/listen/device-queue.ts`, `listen-queue.ts` | extração sem mudar comportamento (commit próprio) | T04 |
| `shared/listen/study-session-queue.ts`, `use-listen-queue.ts`, `routes/_authed.tsx` | fila de sessões, `merge`, item que mudou em voo, `keepalive` | T05 |
| `features/study/use-study-time.ts` e as três `Session` | rastreio nas três telas | T06 |
| `features/texts/text-card.tsx` (menu "Apagar") | considera a fila de sessões | T07 |
| `shared/components/timezone-select.tsx`, `settings-page.tsx` | fuso em Ajustes | T08 |
| `e2e/*`, `e2e/support/db.ts` | provas de fechar aba, rede fora, apagar, fuso | T09 |

## 4. Concorrência e falhas

### 4.1 O "último envio" sem `sendBeacon` literal (decisão 1 da seção 7)

A arquitetura e a spec (C-03) dizem `sendBeacon`. O que `sendBeacon` dá é um POST que sobrevive ao fechamento da aba, com a sessão do
usuário. Duas coisas impedem o uso literal sem abrir uma exceção na arquitetura:
- `sendBeacon` não deixa pôr cabeçalho. Uma server function do TanStack Start (1.170) é chamada com `x-tsr-serverFn` e corpo seroval em
  `/_serverFn/<id>`, um id gerado no build; apontar o `sendBeacon` para ele depende de detalhe interno que muda sem aviso.
- A outra saída é uma rota de servidor própria (`routes/api/…`) que repete `authed`, Zod e a regra: fora de `createServerFn`, o script do
  gate (`check-server-fns.ts`) não a vê e seria preciso uma exceção na lista (§6: "exceções só em lista com o motivo").

O desenho usa o que a própria biblioteca oferece: toda chamada de server function aceita `fetch` por chamada (`createServerFn.d.ts:26,51`,
`FetcherBaseOptions`; o `serverFnFetcher` o usa no lugar do global, `serverFnFetcher.js:73`). A fila de sessões envia com
`fetch(url, { ...init, keepalive: true })`, que **sobrevive ao descarregar da página como o `sendBeacon`** (mesma garantia da plataforma, corpo
pequeno, bem abaixo dos 64 KB) e sai pela mesma server function, com `authed` e Zod, dentro do CSRF existente
(`request-middleware.server.ts:10-15`: o navegador manda `Sec-Fetch-Site: same-origin`; o filtro já cobre `serverFn`). O cookie de sessão vai
junto (mesma origem). Nenhuma exceção no gate, nenhuma rota nova.

Se o descarregar matar o envio antes de sair, **nada se perde**: o item já foi gravado no `localStorage` (síncrono, antes do envio) e a
fila o reenvia ao abrir o app, ao voltar a rede e a cada 30 s (D8). O e2e C-03 prova o caminho real (fechar a aba e achar a sessão no banco).

### 4.2 Duas abas do mesmo texto

Cada aba tem a sua `Session`, o seu relógio e o seu ID de sessão: duas linhas em `study_session`, nada colide. As filas das duas
abas dividem a chave do `localStorage` da conta; a fila já relê antes de gravar e reage ao evento `storage` (`listen-queue.ts`, `#read`,
`#onStorage`), então a janela de perda de uma atualização é a de hoje, e aqui ela se cura sozinha (a batida seguinte reenvia o total
maior; só a última entrega de uma sessão não tem "batida seguinte", e o limite é o mesmo da escuta). **Tempo que as duas abas
contam ao mesmo tempo soma duas vezes** (um Dominar tocando escondido e outra aba lida com interação): não há como a fila saber. É um
limite a registrar (seção 6 e decisão 4).

### 4.3 Sair no meio, voltar rápido, trocar de modo

Sair da tela desmonta o hook e entrega o que ele tinha (3.3). Trocar de modo é trocar de rota e de hook: duas sessões, cada uma no seu
modo (D5). Voltar rápido abre uma sessão nova; as duas viram linhas separadas, cada uma só gravada se passar de 30 s. A batida que
estava em voo e a entrega do desmonte falam do mesmo ID e a fila funde pelo maior; o item que mudou durante o envio fica (3.2).

### 4.4 Rede fora e resposta atrasada

Batida que falha **não rejeita nada para a tela**: a fila guarda e tenta de novo (`online`, 30 s, abrir o app). O total é o que vai, não o
incremento: a próxima batida o substitui, e o servidor guarda o maior, então a ordem de chegada não importa (batida 2 antes da 1: o
`greatest` mantém a 2) e reenviar não duplica (`ON CONFLICT` pelo ID). Resposta velha de um envio não solta o item mais novo (3.2).

### 4.5 Relógio do aparelho

- Voltou para trás: o relógio ignora o recuo (`advanceClock`); a sessão não perde nem ganha tempo.
- Adiantado mais de 5 min: o servidor recusa `rejected`, o item fica na fila e passa quando o relógio do servidor alcança (como a escuta);
  enquanto isso o tempo dessa sessão não conta no servidor. É o comportamento que a arquitetura pede (§5).
- Dormiu com o áudio "tocando": o pulso do áudio (3.1) impede somar a noite inteira.
- Fuso do aparelho diferente do de Ajustes: não importa para a medida (tudo em instantes); só decide o dia na leitura (D10).

### 4.6 Apagar × batida

Pela trava do usuário (2.3, passo 2): batida antes do apagar, o apagar recusa com `has_history`; apagar antes, a batida acha o texto sem
linha e volta `recorded` (descartada, sai da fila). Sessão abaixo de 30 s nunca existe no servidor e não trava nada (D6): quem abre um
texto novo por engano continua podendo apagá-lo.

## 5. Testes por critério

Testes novos ao lado do código; só os arquivos de e2e das áreas mexidas (`testing.md`), com `workers: 1`.

| Critério | Prova | Arquivo |
|---|---|---|
| C-01 | unitário com horários injetados: áudio com pulsos conta tudo; parado, 3 min exatos depois da última interação (e 3 min + 1 ms não); nova interação estende; escondida sem áudio para na hora; escondida com áudio conta; mostrar não é interação; 30 min sem ativo quebra (29 min 59 s não) com `ended` no último instante ativo; relógio que volta; pulso que some (5 s) para; o limiar `>= 30` (29 e 30); `isConsistentSession`; `studySessionMode`. Mutação (Stryker) em `study-clock.ts` | `src/domain/study-clock.test.ts` |
| C-02 | banco: grava; reenvio igual não duplica; total maior sobe; total **menor** depois do maior não desce (as duas ordens de chegada); `ended_at` só sobe; `started_at`, `mode`, `received_at` não mudam; variante de outro texto grava `variant_id` nulo; `ON CONFLICT` com o ID de outra conta ou de outro texto não mexe a linha | `src/server/study/study-session.db.test.ts` |
| C-02 | DOM: o hook com o motor do `player-test-kit` e relógio falso: batida aos 30 s põe o item na fila com `mode`, variante, total e `endedAt`; uma sessão por (texto, modo, variante); trocar de variante entrega a anterior e abre outra; um caso por tela (`unravel`, `practice`, `master`) nos testes de rota existentes; interação conta, mover o mouse não | `src/features/study/use-study-time.dom.test.tsx`; casos novos em `textos.$textId.desvendar.dom.test.tsx`, `…praticar.dom.test.tsx`, `…dominar.dom.test.tsx` |
| C-02 | DOM da fila: `put` funde pelo maior; item que mudou com o envio pendente **não** é solto (envio com a primeira chamada pendente até a segunda `put`; mutação: tirar a comparação e ver cair) | `src/shared/listen/device-queue.dom.test.tsx` (o teste atual `listen-queue.dom.test.tsx` segue verde sem mudança de asserção) |
| C-03 | banco: aceita com a sessão da conta; `wrong_account` com outro `userId`. E2E: com `page.clock`, interage, avança 40 s, fecha a aba (`page.close`) e a linha aparece em `study_session`; sem esperar tempo de verdade | `src/server/study/study-session.db.test.ts`, `e2e/tempo-estudo.e2e.ts` |
| C-04 | DOM: rede fora (envio rejeita), nada some; volta a rede (evento `online`), o item sai da fila **uma vez** e o fake do servidor tem uma linha só. E2E: `context.setOffline(true)`, 40 s no relógio falso, `setOffline(false)`, a linha chega uma vez | `device-queue.dom.test.tsx`, `use-study-time.dom.test.tsx`, `e2e/tempo-estudo.e2e.ts` |
| C-05 | DOM: 29 s ativos e sair: nada na fila; 30 s: um item. Banco: batida com 29 s sem linha prévia é descartada (`recorded`, zero linhas); com linha prévia, passa | `use-study-time.dom.test.tsx`, `study-session.db.test.ts` |
| C-06 | unitário: `isValidTimezone` (aceita `America/Recife`, `UTC`; rejeita vazio, apelido, caixa trocada, lixo, 65 caracteres), rótulo e deslocamento num instante fixo (Santiago e Recife), `formatUtcOffset`, busca sem acento, `localDay` na virada do dia e do ano, nome em português e o plano B. Banco/servidor: salvar `timezone` e lê-lo; Zod recusa o inválido (`settingsPatch`) e `toSettings` lança com linha editada à mão. DOM: a linha em "Estudo", salva sozinha uma vez após ~500 ms, busca "sao paulo" acha "São Paulo", "Usar o do aparelho" só quando é outro (`Intl` do aparelho trocado), falha mostra o aviso; o Detalhe mostra a data no fuso salvo. Capturas 1280 e 390, claro e escuro (fechado e aberto) | `src/domain/timezones.test.ts`, `src/domain/phase.test.ts` (data com fuso), `src/features/settings/schemas.test.ts`, `settings.server.db.test.ts`, `src/server/settings/settings.db.test.ts`, `settings-page.dom.test.tsx`, `src/routes/_authed/textos.$textId.dom.test.tsx`, `pnpm captures` |
| C-07 | banco: `deleteText` recusa com só uma sessão (e passa com texto sem evento); `listTexts` marca `hasHistory`; a sessão que chega entre a conferência e o apagar cai na FK. DOM: menu "Apagar" desligado com o motivo quando `hasHistory` (e quando a fila de sessões tem item do texto). E2E: sessão semeada no banco, o menu fica desligado | `src/server/texts/texts.db.test.ts` e `texts.concurrency.db.test.ts`, `src/features/texts/text-actions.dom.test.tsx`, `e2e/apagar-escuta.e2e.ts` (ou um arquivo novo `apagar-sessao.e2e.ts`) |
| C-08 | banco: batida de outra conta não grava nem altera linha existente; texto apagado vira `recorded` sem linha; sem `throw` | `study-session.db.test.ts` |

**E2E das áreas mexidas** (`testing.md` não tem linha para o Dominar nem para "tempo de estudo"; pedido de acrescentar à tabela na
verificação): Desvendar (`desvendar`, `desvendar-audio`, `desvendar-foco`, `desvendar-falha`, `desvendar-abas`, `desvendar-axe`,
`desvendar-200`), Praticar (`praticar`, `praticar-audio`, `praticar-escuta`, `praticar-falha`, `praticar-fila`, `praticar-200`), Dominar
(`dominar`, `dominar-audio`, `dominar-escondida`, `dominar-fechamento`), Detalhe (`detalhe-estados`, `detalhe-caminhos`), Lista
(`lista`, `lista-escutas`, `apagar-escuta`), Ajustes (`ajustes`, `ajustes-velocidade`, `fluxo`), `shell`, mais os novos
`tempo-estudo`, `ajustes-fuso` e (se separado) `apagar-sessao`. A mudança de `src/server/db` cai na linha "na dúvida" da tabela: PR em
rascunho, o CI roda tudo.

**Testes existentes afetados:** os que montam `Settings`, `DEFAULT_SETTINGS`, `StudyText` ou `TextSummary` (campo novo `timezone`);
`phase.test.ts` (assinatura de `formatHistoryDate`); `seed.db.test.ts` e os que apagam texto (a nova FK); `listen-queue.dom.test.tsx`
(importa de `listen-queue`: o arquivo continua exportando `ListenQueue` e as constantes).

## 6. Fora do desenho

- **Mostrar** minutos, meta e ofensiva: Hoje (1.11) e Progresso (3.1). Esta entrega só entrega `localDay` e os dados.
- Sessão `playlist`: 1.10 (o CHECK de `mode` muda lá; o `StudyMode` do domínio não ganha o valor aqui).
- Evento de mudança de fuso: não há (D10); o dia é relido com o fuso atual.
- Validar o nome do fuso também contra o Postgres (`pg_timezone_names`): se a 1.11 calcular o dia **no SQL**, deve conferir; calculado no JS
  com `localDay` (o plano deste desenho), o `Intl` que valida é o que lê. Não vale uma consulta lenta a cada salvamento.
- Limites candidatos a "Limites aceitos" da spec (registrar na verificação, com o teste que os documenta):
  1. **Duas abas ativas ao mesmo tempo contam em dobro** (4.2).
  2. Sessão de menos de 30 s não existe (D6) e a leitura rápida, repetida, de um texto novo não se soma.
  3. Só os quatro fusos do Brasil (decisão do dono); outros países ficam para quando forem pedidos.
  4. Item de uma sessão que chega depois de o relógio do aparelho voltar mais de 5 min fica na fila até o servidor alcançar (igual à escuta).
- `pnpm gate` não cobre o navegador real: a prova de `keepalive` e de fechar a aba é só do e2e (C-03).

## 7. Decisões para o dono

1. **Último envio por `fetch` com `keepalive` em vez de `sendBeacon` literal** (C-03, arquitetura §5 e "Decisões" da spec). Mesmo
   efeito (POST que sobrevive ao fechar a aba, com a sessão do usuário), pela mesma server function com `authed` e Zod, dentro do CSRF
   existente e do script do gate, **sem exceção na lista** (4.1). O `sendBeacon` literal pede uma rota de servidor fora do
   `createServerFn` e **uma exceção** em `scripts/check-server-fns.ts`, ou depender do id interno de `/_serverFn/…`. Recomendação: adotar o
   `keepalive`. Pede o "sim" porque `arquitetura.md` §5 e a C-03 citam `sendBeacon` pelo nome (a arquitetura só muda com autorização;
   se aprovado, a C-03 e a §5 passam a dizer "envio que sobrevive ao fechamento, `keepalive`" na verificação).
2. **Alcance dos nomes de cidade em português** (D9, "nome em português"). O `Intl` não dá cidade exemplar, então o desenho usa uma tabela
   curada e cai no nome IANA em inglês para o resto (limite 3). Recomendação: tabela de uns 150 fusos (Brasil inteiro, Portugal, Américas,
   Europa, capitais de Ásia e África); o restante em inglês. Alternativa: lista só do que está na tabela (esconde o resto), o que corta quem
   está num fuso raro.
3. **Pulso do áudio** (3.1): `AUDIO_PULSE_GRACE_MS = 5 s` acrescenta um critério ao "áudio tocando conta" da §5, para o aparelho que dorme
   com o áudio "tocando" não somar a noite. Recomendação: manter. Não muda nenhum critério da spec.
4. **Duas abas ativas simultâneas contam em dobro** (limite 1). Recomendação: aceitar e registrar. Evitar exigiria uma trava entre abas
   (lease no `localStorage`) com corrida própria, para um uso raro de um usuário só.

Não é decisão, só aviso: o valor `master` da tabela x `dominate` do domínio (2.1) e o `>= 30` do limiar (3.1) estão resolvidos no desenho.

## Divisão em tarefas

Para o `tasks.md`. Cada tarefa: um commit, gate verde, marcada `[x]` no mesmo commit. Fase única (spec D1), verificação ao fim.

- **T00** Design técnico (este documento). · feito quando: o orquestrador revisou; decisões 1 a 4 respondidas · prova: `design.md`
- **T01** `src/domain/study-clock.ts` (3.1): constantes, `createClock`, `advanceClock`, `applyClockEvent`, `readClock`, `isRecordableSession`,
  `isConsistentSession`, `studySessionMode`. · feito quando: unitários verdes (cada regra de C-01 e o limiar de C-05) e mutação do arquivo sem
  sobrevivente relevante · prova: C-01
- **T02** Sessão no servidor (2.1, 2.3, 2.4): tabela e migração 0011, `recordStudySession` com trava e `ON CONFLICT` que só sobe, Zod,
  server function, `deleteText` e `listTexts` com a sessão, `textHasEvents`, apoio de e2e (`resetTexts`, `addStudySession`). · feito quando:
  testes de banco verdes, inclusive duas conexões (batida × apagar), a ordem inversa das batidas e mutação do filtro de dono e do `greatest`
  · prova: C-02 (banco), C-03 (banco), C-05 (banco), C-07 (banco), C-08
- **T03** Fuso: dado e domínio (2.2, 2.5, 3.4): `domain/timezones.ts` (quatro fusos do Brasil), `timezone` em `Settings`, schema, migração 0012, Zod,
  `toSettings`, `StudyText.timezone`, `PhaseHistory` e `formatHistoryDate` com o fuso. · feito quando: unitários, banco e o teste do Detalhe verdes ·
  prova: C-06 (dado, servidor e histórico)
- **T04** Extração da fila (3.2) **sem mudar comportamento**: `DeviceQueue<T>`, `ListenQueue` como subclasse; commit próprio. · feito quando: o teste da fila
  de escutas e os do Praticar e do Dominar passam sem alterar asserção · prova: suíte DOM existente
- **T05** Fila de sessões (3.2, 4.1): `put` com `merge`, item que mudou em voo, `StudySessionQueue`, `configureStudyQueue` com `keepalive` na raiz,
  `useStudyQueueState`. · feito quando: testes de fila verdes, inclusive corrida (envio pendente) com mutação · prova: C-02 (fila), C-04 (fila)
- **T06** Rastreio nas três telas (3.3): `useStudyTime` e uma chamada em cada `Session`. · feito quando: DOM do hook e um caso por tela verdes,
  sem regressão no Desvendar, Praticar e Dominar · prova: C-02 (DOM), C-04 (DOM), C-05 (DOM)
- **T07** Apagar no cliente (2.4): o menu considera a fila de sessões. · feito quando: DOM do menu verde · prova: C-07 (DOM)
- **T08** Fuso em Ajustes (3.4, protótipo "Entrega 1.9 · Fuso horário"): `TimezoneSelect` no molde do `LanguageSelect`, a linha em "Estudo". · feito quando:
  DOM e axe verdes e capturas 1280/390 claro/escuro iguais ao protótipo, fechado e aberto (com e sem "Usar o do aparelho") · prova: C-06 (DOM e capturas)
- **T09** E2E (seção 5): `tempo-estudo.e2e.ts` (fechar aba, rede fora), `ajustes-fuso.e2e.ts`, apagar com sessão, e os e2e existentes das áreas
  mexidas atualizados. · feito quando: os arquivos da lista da seção 5 verdes na máquina · prova: C-03, C-04, C-06, C-07
- **T10** Verificação (verifier) e conformance; percurso no navegador sobre o build (1280 e 390, claro e escuro, rede fora, teclado no seletor);
  limites aceitos na spec; lição, backlog e a linha do Dominar e do tempo de estudo no `testing.md` se o dono autorizar. · feito quando: C-01 a C-08 verdes ·
  prova: relatório do verifier

## Revisão do orquestrador

16/12/2026. Revisado contra a arquitetura: a fila vira peça genérica (sem cópia), o rastreio é um hook só para as três telas, o
limiar de 30 s é a mesma função no cliente e no servidor, o dia é calculado na leitura (sem coluna). Decisões do dono, no mesmo dia:
1. `fetch` com `keepalive` no lugar do `sendBeacon` literal: aprovado; `arquitetura.md` §5, a spec (D1, C-03) e o backlog atualizados.
2. Fuso: só os quatro fusos oficiais do Brasil, por cidade (Fernando de Noronha, Recife, Manaus, Rio Branco), sem busca; padrão Recife.
   A seção 3.4, a T03 e a T08 foram reescritas, e o protótipo também.
3. Pulso do áudio de 5 s: mantido.
4. Duas abas contam em dobro: aceito como limite.
Avisos resolvidos sem o dono: `dominate` no domínio e `master` no banco por `studySessionMode`; limiar `>= 30`. A linha do Dominar e do
tempo de estudo no `.claude/rules/testing.md` entra na T10 (é regra de processo, não de produto).
