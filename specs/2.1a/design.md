# 2.1a: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md) · Contrato de dados também da [2.1b](../2.1b/spec.md).

## 1. Estado

| Estado | Onde | Dono |
|---|---|---|
| Frase nos cards | tabela `card`; na tela, `inCards` de cada frase em `readStudyText` | servidor; Query `textEntityKeys.study(textId)` |
| Envio e falha do botão | `useState`, por ID de frase (trava em `useRef`) | hook `use-cards` (feature study) |
| Aviso do cadastro | `meta.cardsAtRisk` no reducer de `use-text-editor`: IDs devolvidos pelo servidor e as opções do Salvar | editor |

Desvendar e Detalhe leem a mesma consulta de estudo; não há chave nova. O editor não lê card nenhum: quem sabe o que
vai sair é o servidor, na hora de salvar. A lista de textos não mostra cards e não é invalidada por eles.

## 2. Servidor e dados

### Tabela `card` (T01, migração nova)

| Coluna | Tipo e regra |
|---|---|
| `id` | uuid, PK, `newId()` no servidor |
| `user_id` | uuid, not null, FK `user` `on delete cascade` |
| `sentence_id` | uuid, not null, FK `sentence` `on delete cascade` |
| `kind` | text, not null, check `in ('listening','reading')` |
| `created_at` | timestamptz, not null, default now |

`unique (sentence_id, kind)` e índice em `user_id`. Frase, variante ou texto que sai leva os cards pela cascata.

Estado do FSRS: recomendo criar na migração da 2.1b (ver §7, item 1). Card novo é o card sem estado.

### Contrato da 2.1b: `card_review` (não é criada agora)

| Coluna | Tipo e regra | Por quê |
|---|---|---|
| `id` | uuid v7 do cliente, PK | reenvio não repete (`on conflict do nothing`) |
| `user_id` | FK `user` cascade | dono |
| `card_id` | uuid **null**, FK `card` `on delete set null` | a resposta fica quando o card sai (D6) |
| `text_id` | uuid not null, FK `text` **sem** cascata | impede apagar o texto (D7), como `listen` |
| `kind` | `listening` ou `reading` | os números não dependem do card vivo |
| `rating` | smallint, check 1 a 4 | resposta |
| `round` | integer; `unique (card_id, round)` | `reps` do card quando foi mostrado: duas abas contam uma (D9 da 2.1b) |
| `reviewed_at`, `received_at` | timestamptz | horário do aparelho e do servidor |

A mesma migração acrescenta a `card` as colunas do FSRS, com os nomes e tipos da `ts-fsrs` instalada. `round = 0`
identifica a resposta de card novo (limite diário). Estudo livre (2.1c) grava `round` vazio, que não colide.

### O que entra agora de D3, D6 e D7

| Regra | 2.1a | 2.1b (nada de código antecipado) |
|---|---|---|
| D3 tirar | sai na hora (não existe resposta) | recusa `has_reviews`, diálogo "Tirar dos cards?" e confirmação |
| D6 histórico | nada: o `card` não guarda histórico | `card_review` com `card_id` que esvazia |
| D7 apagar texto | cascata leva os cards; `deleteText` não muda | `card_review` em `textHasEvents`, `textIdsWithOtherEvents` e FK |

### Server functions (`src/server/cards/cards.ts`; wrappers em `features/study/study.server.ts`)

Todas `POST`, com `authed`, Zod (`z.uuid()`), numa transação com `lockUser` (a mesma trava do Salvar e do apagar:
adicionar nunca se intercala com a exclusão de frases). O dono é conferido por `sentence → text_variant → text.user_id`.

| Função | Entrada | Saída | Repetição e casos |
|---|---|---|---|
| `addCards` | `{ sentenceId }` | `ok` ou `not-found` | insere os dois com `onConflictDoNothing()`; repetir dá `ok` |
| `removeCards` | `{ sentenceId }` | `ok` | apaga onde `user_id` e `sentence_id`; já fora, alheia ou sumida: `ok` |
| `addAllCards` | `{ variantId }` | `{ status: 'ok', sentenceIds }` ou `not-found` | cria só o que falta; variante sem frase: lista vazia |

`not-found` vale igual para frase que não existe e de outro usuário. O cliente manda a intenção (adicionar ou tirar),
nunca "alternar". `readStudyText` acrescenta `inCards: boolean` a `StudySentence`, filtrando `card.user_id`.

### Salvar do cadastro (D4 e D5)

`saveTextInput` ganha `cardsAcknowledged: uuid[]` (padrão `[]`). `SaveTextResult` ganha
`{ status: 'cards-at-risk', sentenceIds }`.

Em `writeVariantsAndSentences`, antes de qualquer escrita nas variantes: saem = frases atuais do texto menos as que o
documento mantém (inclui as de variante removida). Se há card do usuário em alguma que saiu e não está em
`cardsAcknowledged`, lança `CardsAtRiskError`; a transação desfaz tudo e devolve todas as frases com card que saem.
A conferência vem depois da de revisão (conflito primeiro) e não roda no atalho `sameContent`, que não grava.

Assim o servidor nunca apaga card sem aviso: se outra aba adicionar um card depois da pergunta, ele não está na lista
aceita e a pergunta volta, com o número novo. A trava impede card novo entre a conferência e o `delete`.

D4 não pede mais código: o upsert por ID preserva a linha (texto, tradução, nota, marcação, primeira parte de dividir,
anterior de juntar); apagar, juntar e refazer a divisão apagam a linha, e a cascata leva o card. `editSentence` não
divide frase. Trocar o áudio só zera os tempos: o card fica e a Escuta espera (D2).

## 3. Peças

- `src/domain/cards.ts` (nova): quantas frases da variante estão nos cards e quantas delas esperam (sem tradução, sem
  áudio ou sem marcação, D2). Puro, sobre `StudyVariant`.
- `features/study/use-cards.ts` (nova): `add`, `remove`, `addAll`, pendentes e falha por frase. Sem atualização otimista
  (arquitetura §4): o botão só muda com a resposta; enquanto isso, `aria-busy` e `aria-disabled` (o foco fica). Na
  resposta: `setQueryData` só das frases daquela chamada e `invalidateQueries(study)`, que cancela leitura antiga no ar.
- `features/study/card-button.tsx` (nova): o botão do protótipo, `aria-pressed`, dentro de `SentencePanel`.
- `features/study/cards-row.tsx` (nova): a linha "Cards" no `aside` do Detalhe, da variante aberta (D8).
- `features/study/play-failure.tsx`: extrair a casca do aviso com "Tentar de novo" (`retry-notice.tsx`, com `role` por
  opção) e usá-la no `PlayFailure` e na falha dos cards (`status`, como no protótipo).
- `features/texts/use-text-editor.ts`: ação `cardsAtRisk`; `save` aceita `cardsAcknowledged` e devolve `null` ao
  perguntar; `confirmCards()` repete o Salvar com as mesmas opções (`next`, `finish`, `revision`) e os IDs aceitos;
  `dismissCards()` mantém o documento sujo. Vale para Salvar, Próximo, Concluir, "Salvar a minha" e a marcação.
- `features/texts/cards-dialog.tsx` (nova): `AlertDialog` como o `RestartDialog`, "Voltar ao texto" e "Salvar";
  renderizado fora do passo escondido, para aparecer também sobre a tela de marcação.
- `cacheSaved` já invalida `textEntityKeys.study`; `use-text-actions` já remove a raiz do texto ao apagar.

## 4. Concorrência

- Clique duplo: a trava por frase ignora o segundo; no servidor, a restrição única cobre o que escapar.
- Duas abas: aba velha que adiciona o já adicionado, ou tira o já tirado, recebe `ok` e a tela se acerta. Frase apagada
  noutra aba: `not-found`, sem aviso, e a consulta é relida.
- Resposta atrasada: muda só as frases da própria chamada; falha e envio são guardados por ID, então trocar de frase não
  leva o aviso junto. Sair da tela no meio: o `setQueryData` vale e a volta relê (`staleTime: 0`, `gcTime: 0`).
- Rede fora (C-07): a chamada falha, o botão continua no estado anterior e aparece "Não foi possível adicionar." com
  "Tentar de novo". Sem fila: card não é evento.
- Salvar contra adicionar: `lockUser` ordena. Adicionou antes, o Salvar pergunta; salvou antes, `not-found`.
- Resposta perdida do Salvar confirmado: o reenvio cai no `sameContent` e volta `saved`.

## 5. Testes por critério

| Critério | Arquivos |
|---|---|
| C-01 | `server/cards/cards.db.test.ts`, `routes/_authed/textos.$textId.desvendar.dom.test.tsx`, `e2e/cards.e2e.ts` |
| C-02 | `cards.db.test.ts`, `domain/cards.test.ts`, `routes/_authed/textos.$textId.dom.test.tsx`, `cards.e2e.ts` |
| C-03 | `cards.db.test.ts` (mutação: tirar o `unique`), `cards.concurrency.db.test.ts`; trava do clique no DOM |
| C-04 | `server/texts/cards-on-save.db.test.ts` (cada operação de D4; card adicionado depois da pergunta), `features/texts/cards-warning.dom.test.tsx` |
| C-05 | `cards.db.test.ts`: três funções, `inCards` e `cardsAcknowledged` com dados de outro usuário |
| C-06 | `cards-on-save.db.test.ts` (apagar texto com cards) |
| C-07 | DOM do Desvendar e do Detalhe |
| C-08 | `cards.e2e.ts` (axe, 1280 e 390, claro e escuro, teclado, console) e capturas |

Ajustar as fixtures de `StudySentence` (`inCards`). E2E das áreas, no fim do lote: `cards`, `desvendar`,
`desvendar-axe`, `desvendar-200`, `detalhe-estados`, `detalhe-variantes`, `cadastro`, `fluxo`, `traducoes`.

## 6. Fora do desenho

- Arquivado (D6 da 2.1b) é filtro da fila, na 2.1b; os cards não mudam ao arquivar.
- O diálogo de apagar texto não cita os cards (fica como está). 2.1b: a resposta enfileirada leva `text_id` e tipo; se o card saiu nesse meio tempo, é gravada com `card_id` vazio.

## 7. Decisões para o dono

1. **Estado do FSRS**: a spec (Decisões) o põe na tabela desde já; recomendo que entre na migração da 2.1b. Sem a
   `ts-fsrs` instalada, as colunas seriam um palpite do formato dela, sem leitor, e migração só acrescenta. Criar depois
   não custa: todo card da 2.1a é novo. Se aprovado, ajustar a linha da spec.
2. **Diálogo "Tirar dos cards?"**: está no protótipo sob a 2.1a, mas sem respostas é inalcançável. Recomendo que vá com
   a recusa `has_reviews` para a 2.1b (T02 e T04 de lá), e que a T03 daqui não o inclua.
3. **Textos fora do protótipo**: recomendo "Não foi possível tirar." na falha ao tirar e o singular natural
   ("1 frase que saiu deste texto está nos cards. Ao salvar, os cards dela saem também; o histórico fica.").

## Revisão do orquestrador

23/12/2026: aprovado. Itens 1 e 2 da §7 aceitos: mudam só em qual das duas entregas o trabalho entra, não as regras do dono.
Item 3 aceito, no tom do protótipo. Ajuste: a resposta sem rede de um card que saiu não é descartada (D6 e C-05 da 2.1b).
