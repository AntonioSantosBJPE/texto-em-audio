# 2.1b: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md) · Contrato de `card_review`: [2.1a §2](../2.1a/design.md).

**Biblioteca:** `ts-fsrs` **6.0.1** exata (22/11/2026, passa o `minimumReleaseAge`; Node >= 24; traz `srs-kit` 1.0.1). Só em `domain/review-schedule.ts`:
`await DefaultScheduler({ version: 'FSRS-6', enableFuzz: false })` (uma promessa guardada), `preview({ card, now })` e `review({ card, grade, now })`; `grade`
1 a 4. A API `fsrs()` antiga está obsoleta. Campos: `dueAt`, `lastReviewAt`, `stability`, `difficulty`, `state` (0 a 3), `scheduleStatus` (sai de `state`),
`learningStep`, `scheduledDays`, `reps`, `lapses`, `cardId` (o `card.id`); `review` exige `cardId` e `scheduleStatus` e lança se `now` vier antes de
`lastReviewAt`. Pacote medido: ~12 KB gzip.

## 1. Estado

| Estado | Onde | Dono |
|---|---|---|
| Agendamento | colunas em `card`; fatos em `card_review` | servidor |
| Fila do dia e contagens | consulta `cardEntityKeys.deck` (`shared/lib/card-keys.ts`), `gcTime: 0`, `staleTime: 0` no loader | `features/cards/queries.ts` |
| Sessão (restantes, revelado, respostas, início) | `useReducer` em `use-review-session`, semeado **uma vez** pela consulta (sem refetch) | rota `/cards/revisar` |
| Respostas não confirmadas | `ReviewQueue` (`DeviceQueue`, `tea.review-queue.v1.<userId>`) | `shared/review/review-queue.ts` |

## 2. Servidor e dados

**Migração** (só acrescenta): em `card`, `due_at`, `last_review_at` (timestamptz, null), `stability`, `difficulty` (double precision, 0), `state`,
`learning_step` (smallint, 0), `scheduled_days`, `reps`, `lapses` (integer, 0); check `(reps = 0) = (due_at is null) and (reps = 0) = (last_review_at is
null)`; índice `(user_id, due_at)`. `card_review` como em 2.1a §2. `study_session.text_id` passa a aceitar null; modo ganha `cards`; checks `(mode = 'cards')
= (text_id is null)` e `mode <> 'cards' or variant_id is null`.

Leitores de `study_session` que supõem texto: `recordStudySession` (ramo `cards` sem `from text`; o `do update` compara `text_id is not distinct from` e
`mode`); `recordStudySessionInput` (união por `mode`); `textIdsWithOtherEvents` (filtra null); `listTexts` e `textHasEvents` (filtram por texto: só o tipo);
`readToday` soma tudo, de propósito; `QueuedStudySession`, o esquema da fila, `pendingByText` (ignora null) e o tracker (§3).

**Server functions** (`features/cards/cards.server.ts` sobre `server/cards/review.ts`; `authed` + Zod):

- `getReviewDeck` (GET, `{}`) → `{ status: 'ok', day, dayEndIso, totalCards, newCount, reviewCount, next, cards }`; `next = { inDays, count } | null`; cada
  card traz ids, tipo, texto (número, título, fase), posição, frase, tradução, `variantId`, `startMs`, `endMs`, `createdAt` e o estado FSRS.
- `recordReview` (POST `{ id, userId, cardId, textId, kind, rating, round, reviewedAt, previousReviewAt }`) → `recorded | rejected | wrong_account`. Em
  transação com `lockUser`, nesta ordem:
  1. outra conta: `wrong_account`; `reviewedAt` mais de 5 min no futuro: `rejected`; `id` já gravado: `recorded`.
  2. Card sumido: texto do usuário existe, grava com `card_id` null; senão descarta. Ambos `recorded`.
  3. `round < card.reps`: outra chegou antes (D9), descarta (`recorded`). `round > card.reps`: falta a anterior, `rejected`. `previousReviewAt` diferente de
     `card.last_review_at` (null conta): a anterior da corrente perdeu, descarta (`recorded`).
  4. `at = max(reviewedAt, card.created_at, card.last_review_at)`; agenda; insere `card_review` (`reviewed_at = at`, `text_id` e `kind` do banco, `on conflict
     do nothing`) e só se inseriu atualiza `card`.
- `removeCards` (2.1a) ganha `confirmed: boolean` e o resultado `has_reviews` (há `card_review` nos cards da frase).

**Quem agenda (C-02).** O servidor grava; o cliente calcula a prévia com a mesma função pura. O instante é fixado ao **revelar** (`reviewedAt`): os botões
usam esse instante e ele vai na resposta, então o intervalo mostrado é o gravado, mesmo enviado dias depois. Sem fuzz, mesmos estado e horário dão o mesmo
resultado; o piso do passo 4 roda igual nos dois lados. Vale o horário do aparelho. Relógio atrasado cai no piso; adiantado mais de 5 min fica na fila (como a
escuta).

**Fila de hoje** (`domain/review-queue.ts`, sem `ts-fsrs`): `buildReviewQueue(candidatos, respostasDeHoje, janela)`, com `dayWindow` no fuso (D2).

- Candidatos: cards do dono, texto não arquivado (D6), prontos (D2: predicado único em `domain/cards.ts`; Leitura pede tradução; Escuta, tradução, áudio
  pronto e marcas com fim > início), e novos ou `due_at < fim do dia`.
- Limites D1: `novos usados` = respostas de hoje com `round = 0`; `revisões usadas` = cards distintos respondidos hoje sem `round = 0` hoje. "De novo" e
  passos não gastam de novo. Passo em andamento (`state` 1 ou 3) entra sempre. Revisões: as mais vencidas até o teto; novos: os mais antigos (`created_at`,
  posição, Escuta antes).
- D3: frase com resposta hoje bloqueia o **outro** tipo (o mesmo card volta). Sem resposta hoje, um só entra: passo em andamento, senão revisão mais vencida,
  senão novo (Escuta primeiro). O irmão vencido há dias espera; como o vencedor anda no calendário, ele ganha o dia seguinte.
- D5: ordena por hash de `dia + cardId` (mistura estável; tirar um não mexe na ordem dos outros). Passos já respondidos hoje vão ao fim, por `last_review_at`.
- `next`: a mesma função no dia seguinte; vazio, o primeiro `due_at` futuro e quantos vencem nesse dia.

## 3. Peças

- **Apagar texto (C-08):** `card_review` entra em `textHasEvents` e `textIdsWithOtherEvents`; a FK `text_id` sem cascata cobre a corrida (`23503` já vira
  `has_history`).
- `DeviceQueue` sem mudança de lógica; `T.textId` passa a `string | null`. Item = entrada do `recordReview` mais, só locais, `sentenceId` e `next` (estado
  calculado); `merge` mantém o existente; `ageOf` = `reviewedAt`.
- Extrair `useDeviceQueue(queue, userId)` (em `_authed` seria a terceira cópia do efeito) e o singleton de fila do navegador (`study-queue.ts`, `listen.ts`).
  `_authed` configura o envio; nada ali importa `ts-fsrs`.
- Extrair de `features/study` para `shared` (feature não importa feature): `use-sentence-audio.ts` vira `shared/audio/use-clip.ts` (`{ id, variantId, startMs,
  endMs }`), com `useScreenAudio`/`ScreenAudio`; `PlayFailure` (sobre o `retry-notice` da 2.1a) vai para `shared/components`.
- Tracker: opções em união (`mode: 'cards'` sem texto e variante; os demais como hoje) e o dono diz quais pulsos de variante contam. `use-review-time` cria um
  tracker por entrada na tela, `isPlaying` = trecho tocando, com interação (C-07).
- Novas: `domain/review-schedule.ts` (converter linha e card da biblioteca, piso, agendar, prévia, "1min/6min/2d"), `domain/review-queue.ts` (fila e
  `applyPending`), `features/cards/{cards-page,review-page,review-card,review-end,use-review-session}`, rotas `cards.index.tsx` e `cards.revisar.tsx`
  (`focusMode`), `features/study/remove-cards-dialog.tsx`.
- **Sessão:** "De novo" e todo card que sai em passo (`state` 1 ou 3, inclusive Difícil e Bom de card novo) vão para o fim, sem esperar (D4, C-03); o fim só
  com a lista vazia. Contador `feitas + 1 / feitas + restantes`. Sair não grava nada (D7). Espaço revela, 1 a 4 respondem, P ouve (`useFocusKeys`).
- **Recarregar com fila cheia:** a tela monta depois da hidratação (o SSR não vê o `localStorage`; antes, esqueleto). O loader tenta `flush()` antes de ler;
  `applyPending(deck, itens de antes da leitura ∪ atuais)`, só para itens com `round >= card.reps`: tira o card (ou o devolve ao fim com `next`, se em passo),
  tira o irmão (D3) e desconta novos e revisões do limite. A tela Cards usa a mesma função: a contagem não mostra o já respondido.
- **Áudio:** Escuta toca num efeito por apresentação (`cardId` + vez: o "De novo" sozinho toca de novo). Autoplay barrado: o motor fica `paused` sem aviso e o
  botão segue. Trocar de card para o trecho e invalida a carga pendente. `failed` mostra "Não foi possível tocar esta frase." e `retry()`; `missing` usa o
  mesmo aviso. `useScreenAudio` pausa ao entrar; o modo foco esconde o mini-player (D12). O loader da sessão já carrega o agendador (responder sem rede).
- **Cache:** adicionar e tirar invalidam `cardEntityKeys.deck` e o estudo do texto; resposta entregue invalida o baralho na tela Cards e no fim da sessão. O
  resto não precisa: o baralho é relido a cada visita.
- **Diálogo** (D3 da 2.1a): `has_reviews` abre "Tirar dos cards?"; confirmar repete com `confirmed: true`.
- **Menu (D11):** item Cards em `NAV_ITEMS`; na `BottomNav`, itens `flex-1 min-w-0 px-1` (5 x 61 px em 320; 75 em 390), rótulo sem quebra. Medir nas duas
  larguras no e2e.
- **Pacote:** tetos em `check-bundle-size.ts` para `/_authed/cards/` e `/_authed/cards/revisar` (medido + ~5 KB) e conferência nova: o marcador `FSRS-6` não
  aparece no fecho de nenhuma outra rota.
- Classes que o Node roda (seed): sem parameter property nem `enum`; campo declarado e atribuído no construtor, união de literais.

## 4. Concorrência

- Clique duplo e tecla repetida: `rate` só vale revelado; a segunda não acha nada. Reenvio e duas abas no mesmo item: mesmo `id`.
- Duas abas ou aparelhos: trava do usuário, `round` e `unique(card_id, round)`; vale a primeira. A corrente offline que perdeu é descartada inteira
  (`previousReviewAt`), sem agendar o que a tela não mostrou.
- Ordem: a fila envia na ordem; falha para a rodada; `rejected` pula, e a sucessora também volta `rejected`.
- Rede fora: o baralho em memória segue; nada navega nem relê. Loader sem rede: "Não foi possível carregar os cards." Card apagado no meio: gravado sem
  `card_id`; áudio sumido vira o aviso. Troca de conta: fila por chave, `wrong_account` e recarga pelo `_authed`. Resposta pendente trava o "Apagar" do texto.

## 5. Testes por critério

| Critério | Arquivos |
|---|---|
| C-01 | `domain/review-queue.test.ts` (limites, fuso, D2, D3, D6, ordem, `applyPending`), `server/cards/review.db.test.ts`, `features/cards/cards-page.dom.test.tsx` |
| C-02 | `domain/review-schedule.test.ts` (4 respostas, piso, prévia = review), `review.db.test.ts` (gravado = prévia do item) |
| C-03 | `use-review-session.test.ts`, `e2e/revisao.e2e.ts` |
| C-04 | `review.db.test.ts`, `review.concurrency.db.test.ts` (mutação: sem a trava e sem o `unique`), DOM do clique duplo |
| C-05 | `shared/review/review-queue.test.ts`, `features/cards/review-page.dom.test.tsx` (recarga com fila), `e2e/revisao-falha.e2e.ts` (`setOffline`) |
| C-06 | `review-page.dom.test.tsx` (`failed`, autoplay barrado), `e2e/revisao-audio.e2e.ts` |
| C-07 | `server/study/study-session.db.test.ts`, `today.db.test.ts`, teste do tracker, `revisao.e2e.ts` |
| C-08, C-09 | `texts.db.test.ts`, `review.db.test.ts` (baralho, resposta e `removeCards` com dados de outro usuário) |
| C-10 | `revisao.e2e.ts` (teclado, axe, 320/390/1280, claro e escuro, console), capturas |

Afetados: `app-shell.dom.test.tsx`, tracker, fila de sessões, `check-bundle-size.test.ts`. E2E das áreas: `cards`, `shell`, `rede-fora`, `player-shell`,
`desvendar`, `desvendar-audio`, `tempo-estudo`, `praticar-fila`, `lista`.

**Lotes** (até 25 min; pares "a/b" em paralelo, sem arquivo em comum). L2b e L4b pedem as telas da 2.1a nesta branch.

1. T01: dependência, `review-schedule`, `review-queue`, predicado de pronto.
2. a: migração e leitores de `study_session` (`server/`, `features/study/schemas.ts`). b: extração de áudio e aviso.
3. a: `review.ts`, `cards.server.ts`, `has_reviews`, apagar texto (T02). b: `shared/review`, `shared/listen`, tracker (T03).
4. a: tela Cards, menu, chaves, fila no `_authed` (T04). b: diálogo e invalidação no Desvendar (`features/study`).
5. T05: sessão, teclado, áudio, fim, tetos do pacote.
6. T06: e2e e capturas.

## 6. Fora do desenho

- Sem desfazer, sem cards na Hoje, sem limites em Ajustes (2.1c). Resumo do fim vale só para a sessão em memória.
- Limites conhecidos: frase tirada e readicionada no mesmo dia perde o bloqueio de D3; tirar com resposta ainda na fila não pergunta (a resposta é gravada sem
  card); sem rede, áudio de variante não carregada pede "Tentar de novo".

## 7. Decisões para o dono

1. **FSRS-6 ou FSRS-7.** O padrão da 6.0.1 é o 7 (intervalos fracionários); `ideia.md` pede "o mesmo do Anki atual". Recomendo o **FSRS-6**, explícito, com
   passos padrão (1 min e 10 min) e retenção 0,9.
2. **Passos voltam na sessão.** Com os passos padrão, Difícil e Bom em card novo também voltam (6 e 10 min), não só "De novo". Recomendo aceitar (é o Anki, e
   os intervalos do protótipo são esses).
3. **Frases da arquitetura que o desenho estende** (sem mudar o texto; recomendo aceitar): §4 "atualização otimista só em escutas e ajustes" (a sessão avança
   e a contagem desconta antes da confirmação); §5 "o horário do evento vem do aparelho" (`reviewed_at` tem piso na criação e na última resposta); §2
   "progresso vem dos eventos" (o estado FSRS em `card` é guardado, como o "estado FSRS" já previsto).
4. **Aparelho com relógio adiantado:** as respostas ficam na fila sem aviso próprio, como as escutas. Recomendo aceitar.
5. **Textos fora do protótipo:** "1 resposta será enviada quando a rede voltar."; "Próxima revisão: em N dias, X cards."; sem próxima, a linha some. Recomendo
   aprovar e acrescentar ao protótipo.

## Revisão do orquestrador

23/12/2026: aprovado. O dono autorizou seguir as recomendações do orquestrador; os cinco itens da §7 foram aceitos como recomendados e vão no
relatório final para ele conferir. Os textos do item 5 entram no protótipo no fechamento.
