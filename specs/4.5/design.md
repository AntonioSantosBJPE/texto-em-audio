# 4.5: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00, revisado antes da T01. Desvio se relata antes e volta para cá.

## 1. Estado

| Estado | Onde | Dono |
|---|---|---|
| Resposta desfeita e agendamento de antes | `card_review.undone_at` e `previous_state` | servidor |
| Desfazer ainda não entregue | item na mesma fila da resposta (localStorage) | `shared/review` |
| Último desfazer disponível | `useState` + `ref` em `useCardRun` | `features/cards` |
| Sessão durante a consulta | memória de módulo, `features/cards/held-session.ts` | `features/cards` |
| "Vim dos cards" (`cardsOrigin: { kind, sentenceId }`) | `history.state`; URL limpa | tipo em `shared/lib/history-state` |
| Frases tiradas durante a consulta | memória, `shared/cards/removed-sentences.ts` | `shared/cards` |

## 2. Servidor e dados

**Migração 0020.** `card_review` ganha `undone_at timestamptz` e `previous_state jsonb` (`CardState` do card antes da resposta; nulo nas linhas antigas e no estudo livre; uma coluna porque só o
desfazer a lê; check: nulo quando `round` é nulo). O `unique(card_id, round)` vira índice único parcial `where undone_at is null`, com o mesmo nome, e entra um índice simples em `card_id` (a cascata
do card e o `removeCards` usavam o único). `onConflictDoNothing()` sem alvo cobre o índice parcial; `card_schedule_check` segue certo (o estado restaurado já foi válido).

**Peça única do filtro:** view `card_review_counted` (`pgView` no schema: `card_review` onde `undone_at is null`), que o Postgres funde na consulta. Toda **conta** lê a view; a tabela fica para
gravar, deduplicar e "tem histórico". `recordReview` grava `previous_state: stateOf(current)`.

| Lê a view | Lê a tabela |
|---|---|
| `readDayFacts`, `card-stats`, `knowledge.ts` (SQL), `achievements` (`cardDays`, `readTotals`), `removeCards`, `readHasActivity` | `receiveAnswer` (ID já visto), inserções, `textHasEvents`, `textIdsWithOtherEvents`, `e2e/support` |

**`undoReview`** (`server/cards/undo.ts`; POST, `authed`, Zod; um só para revisão e livre). Entrada: `{ id` (o da resposta)`, userId, cardId, textId, kind, rating 1–4, round | null, reviewedAt }`.
Saída: `{ status: 'recorded' | 'wrong_account' }`. Nunca `rejected`, `ahead` nem `discarded`: o item não pode travar a fila. Em transação com `lockUser`:

| Situação da resposta `id` (do usuário) | Efeito |
|---|---|
| não existe (não chegou, ou descartada pela D9 da 2.1b) | grava a linha **já desfeita** (lápide), sem mexer no card; `card_id` nulo se o card saiu |
| já desfeita | nada |
| sem rodada (livre) | marca |
| com rodada, card saiu | marca |
| com rodada, é a última (`card.reps = round + 1` e `last_review_at = reviewed_at`) | marca e restaura `previous_state` |
| com rodada, há resposta depois (D5), ou sem `previous_state` (servidor antigo) | nada: nem marca, nem restaura |

A lápide usa `onConflictDoNothing` (ID de outra conta: nada) e só entra se o texto é do usuário. Com ela a ordem de chegada entre resposta e desfazer não importa: a resposta atrasada acha o ID e
devolve `recorded`, sem ressuscitar. A nova resposta usa `round` e `previousReviewAt` do estado restaurado (índice parcial livre); se o servidor não restaurou (D5), cai na D9 como hoje.

## 3. Peças

**Fila.** O desfazer é item da mesma fila, sempre enfileirado **atrás** da resposta, que nunca é removida pela tela (em voo não se sabe se chegou). A mesma fila garante que a nova resposta só sai
depois do desfazer (senão a D9 a descartaria).

- Item: `{ id` (novo v7)`, undo: <id da resposta>, cardId, textId, kind, rating, round, reviewedAt, undoneAt }`; na revisão também `sentenceId` e `previous: CardState`. `itemSchema` vira união
  estrita; `ageOf` = `undoneAt`; os campos enviados passam no schema do servidor por construção (teste).
- **Chave nova `.v2.`** nas duas filas. Aba com o código antigo descarta item que não reconhece ao regravar a `v1`; ela não toca na `v2`. Itens antigos continuam válidos.
- **Envio em `shared/review/review-send.ts`, tardio** (as filas vão na primeira visita e o `/login` tem teto): `configureReviewSend(send, sendUndo)`, e o mesmo na livre, montam o `send`, o `drop`
  (corrente perdida) e o `beforeRead` que `configure*Queue` recebe. O `beforeRead`, antes de cada leitura da `v2`, passa para ela o que houver na `v1` e só esvazia a `v1` depois de gravada. Sem
  espaço, a `v1` espera. O desfazer entregue tira da fila a resposta desfeita. `withPending` mora em `domain/review-pending.ts`; o piso do horário, em `domain/review-time.ts`.
- `DeviceQueue`: `pending` (o "N respostas serão enviadas") não conta o desfazer (item com `undo`) nem a resposta que ele desfaz. `pendingByText` e `unsaved` seguem com tudo (texto com desfazer a
  caminho não se apaga).
- `lostChain` olha só respostas (um desfazer não é "a anterior" nem elo). A nova resposta tem a mesma `round` e `reviewedAt` novo: não nasce da desfeita.
- `withPending(pool, facts, pending, undone)`: tira dos `facts` e das pendentes os IDs desfeitos; card do `pool` que está no estado da desfeita (`reps = round + 1`, mesmo `lastReviewAt`) volta a
  `previous`. Um seletor puro em `shared/review` separa respostas e desfeitas; `useReviewDeck` o aplica ao `seen`. `use-refresh-today` só olha IDs e não muda.
- "Próxima revisão" no fim só com `items()` vazio (não `pending === 0`).

**Sessão (`useCardRun`).** Guarda um só passo: `{ remaining` e `answers` de antes`, rating, undo() }`; `rules.answer` devolve `undo`, que põe o item na fila. Nota nova substitui; desfazer consome o
`ref` na hora (clique ou tecla dupla). `undo()`: enfileira (se falhar, devolve o `ref` e mostra "Não foi possível desfazer. Tente de novo."), recalcula `reveal(card)` (`reviewedAt` e intervalos novos;
`revealing` trava nota e espaço), então restaura `remaining` (some a cópia do "De novo") e `answers`, `turn + 1`. Vale com o card seguinte já revelado.

**Tela (`CardSession`).** Botão "Desfazer “<nota>”" abaixo das notas, do "Mostrar resposta" e, no fim, de "Voltar para Hoje"; tecla `Z`; dica `Z desfazer`. No fim, espaço e números saem das teclas (o
espaço precisa acionar o botão focado). `WaitingNotice` desce para depois do botão (protótipo: "o aviso segue por último"). Região `role="status"` sempre montada, só para leitor: "Resposta desfeita.",
limpa na próxima nota. Foco: o card remonta revelado e o foco vai à resposta. **Áudio:** `ReviewCard` montado já revelado não toca sozinho.

**Link.** A linha "#014 · Título · frase 12" do card revelado vira **botão** com cara de link (nome "Abrir no texto: #014 · Título · frase 12", com prefixo só para leitor: o nome tem de conter o texto visível, WCAG 2.5.3): sem `href`, não abre em outra aba, onde o
`history.state` se perderia e a posição seria gravada. Navega (push) para o Desvendar com `?variante=<do card>` e `state.cardsOrigin`.

**Sessão guardada.** `useCardRun` guarda na desmontagem, **só se** o destino tem `cardsOrigin`: fila restante, respostas, revelação (com o `reviewedAt` dela), passo do desfazer, `startedAt`, `next`,
fim do dia, conta e a chave da entrada do histórico da sessão (`__TSR_key`). Restaura só na **mesma entrada** (voltar do navegador ou `history.back()`), mesma conta e, na revisão, antes do fim do dia;
senão é jogada fora. Menu, "Sair" ou outra sessão criam entrada nova, então não restauram; carregar os Cards também apaga. Não há vigia de rotas. Com sessão guardada, o loader não faz `flush` nem
relê, e a página monta a sessão direto, sem a consulta do baralho (vale sem rede); a ordem do estudo livre vem guardada. Ao restaurar, saem os cards das frases tiradas (e o passo do desfazer, se era
de uma delas); sem nada, fim da sessão, ou "Nada para revisar agora." sem resposta nenhuma. O tempo da consulta conta como Desvendar (o rastreio dos cards para ao desmontar).

**Toque no link.** Só vale com o histórico ainda na sessão: depois do primeiro toque (ou do "Sair") a tela segue montada, e um segundo guardaria a entrada errada e empilharia outra. Com o pedaço
ainda baixando, responder ou sair cancela o toque.

**Pedaço do Desvendar sem rede.** Trocar de tela sem o código recarrega a página e perde a sessão. A sessão adianta, ao abrir, o do Desvendar (`features/cards/unravel-chunk.ts`) e o da própria tela
(`preloadScreens`, para voltar sem esperar a conferência da sessão); no toque, se o do Desvendar não está, tenta de novo e, falhando, mostra ali mesmo o erro (`ConsultFailure`: "Tentar de novo",
"Voltar à revisão"), sem navegar. `shared/components/consult-failure.tsx` é o erro da consulta aqui e no Desvendar.

**Desvendar em consulta** (há `cardsOrigin`; só `features/study`, sem importar `features/cards`):
- Sem `frase` na URL, acha `sentenceId` em todas as variantes (vale para frase movida); sumida → primeira da variante da URL, com o aviso "Esta frase não está mais no texto…" (derivado do ID,
  sobrevive a recarregar) e a frase entra nas tiradas. Depois manda a URL.
- `useRecordPosition` e a retomada desligados; a reescrita canônica não espera a fila de posição. `state: true` (frase, variante, modo, Praticar) preserva a origem; recarregar também.
- Seta do topo e o aviso fazem `history.back()`: a entrada anterior é a sessão, sem empilhar. Rótulo conforme `kind`. O aviso fica ao trocar de frase e no fim; painel de fim sem mudança ("Voltar ao
  texto" sai da consulta). `NoSentences` também mostra o aviso.
- `ResumeNotice` vira `StudyNotice` (texto, ação), usado pelos dois.
- "Tirar dos cards" ali registra a frase em `removed-sentences` depois da confirmação do servidor.

**Pacote.** Nada em login, `_authed` ou `base`. Cards: desfazer, sessão guardada, ícone. Desvendar: aviso e modo consulta. `history-state` só ganha tipos. O implementador confere `/login` ≤ 219,6 KB
(se um auxiliar em `route-chunks` pesar na casca, ele fica em `features/cards`).

## 4. Concorrência

- **Sem rede:** resposta, desfazer e nova resposta ficam nessa ordem na fila e sobrevivem a recarregar.
- **Em voo ou resposta perdida no caminho:** o desfazer vai atrás; se o servidor não a tem, grava a lápide. Reenvio posterior não ressuscita.
- **Resposta `rejected` (relógio adiantado):** o desfazer passa na frente e grava a lápide; entregue, ele tira da fila a resposta junto (o servidor já a tem).
- **Duas abas (mesmo localStorage, sem lock):** cada volta relê e segue a ordem guardada; envio repetido é idempotente e o servidor serializa por `lockUser`. Card respondido pela outra aba depois: D5,
  nada muda.
- **Voltar rápido / clique duplo:** `ref` consumido na hora. **Sair no meio:** a fila entrega; o desfazer na tela some. **Recarregar:** sessão nova.
- **Leitura do baralho no meio:** `withPending` com `undone` cobre o que ainda não foi entregue; a entrega invalida e relê. Limite aceito: entre a leitura que já tinha a resposta e a seguinte, um card
  que o servidor tirou do `pool` pode faltar na contagem.

## 5. Testes por critério

| C | Provas (novos ou estendidos) |
|---|---|
| 01 | `server/cards/undo.db.test.ts`: novo, revisão e passo; card idêntico campo a campo; nova nota igual à de quem nunca respondeu |
| 02 | um teste por leitura (7) em `review`, `card-stats`, `progress`, `achievements`, `cards` `.db.test`; texto continua só arquivável; mutação trocando a view pela tabela |
| 03 | `undo.db` (repetido, antes da resposta, atrasado) e `review-queue.test`, `free-review-queue.test` |
| 04 | filas: três ou mais itens (A, desfazer, B, C), A em voo, A `rejected`, A `discarded`, recarregar, `v1`→`v2`, sem contar no aviso; `domain/review-queue.test` (`withPending`, card que não é o primeiro); `review-page.dom`; e2e `cards-revisao` com `setOffline` |
| 05 | `undo.db` e e2e `cards-revisao` com segundo contexto |
| 06 | `review-page.dom` (De novo, desfazer no meio de três cards, tecla, fim, falha ao guardar, sem autoplay); e2e: foco, `Z` |
| 07 | `free-review.db`, `free-study.dom`, e2e `estudo-livre` |
| 08 | `undo.db` com dois usuários |
| 09 | `unravel-consult.dom` novo (frase do meio, movida, apagada); `review-page.dom` (link só revelado); e2e `cards-consulta.e2e.ts` |
| 10 | e2e: posição no banco igual após abrir, trocar, fim e recarregar; pelo Detalhe grava |
| 11 | e2e `cards-consulta`: seta, aviso, `goBack`; livre com três cards na mesma ordem; DOM da `held-session` (conta, dia, outra entrada) |
| 12 | e2e: rede toda fora no toque (com e sem o pedaço) e no loader; tirar o card na consulta |
| 13 | e2e axe, teclado, 390 e 1280, claro e escuro; capturas; `check-bundle-size` |

Mudam: testes das duas filas, `full-storage.test`, `review-delivery.dom`, `cards-page.dom` (chaves), `cards-test-utils` (mock do desfazer), `review-page.dom` e `free-study.dom` (aviso mais abaixo,
teclas no fim), `unravel-page` (consulta).

## 6. Fora do desenho

Desfazer depois de sair ou recarregar, mais de um passo e sincronizar a sessão guardada entre abas. Aba com o código antigo não desfaz nada, mas não apaga o desfazer (chave `v2`). Frase editada em
outro aparelho durante a consulta: a sessão é uma foto, como hoje. Sem regra nova no gate: a view e os testes da C-02 seguram o filtro.

## 7. Decisões para o dono

1. A §8 diz "migrações só acrescentam". A 0020 **troca** o único `(card_id, round)` por um índice único parcial. Não remove coluna e o app anterior segue gravando (voltar a ele faria contar as
   desfeitas). Sem a troca, a nova resposta na mesma rodada não entra. Recomendo aceitar.
   Os eventos imutáveis (§5) já têm a exceção do `undone_at` autorizada. Nada mais contraria a arquitetura.

## Revisão do orquestrador

29/12/2026: aprovado, com três ajustes. (1) Em `withPending`, o horário comparado com o do card é o efetivo (com o piso da 2.1b), não o `reviewedAt` cru. (2) A C-11 se prova também
depois de trocar de frase, de variante e de recarregar no texto: `history.back()` só serve se nada empilhar. (3) A frase movida para outra variante corrige a variante na URL. §7: aceito pelo
orquestrador, por decorrer da D1 aprovada e não remover coluna; vai no relatório final para o dono conferir. O link passa da T04 para a T05.
