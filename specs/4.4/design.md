# 4.4: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00, revisado antes da T01. Desvio se relata antes e volta para cá.
Sem migração.

## 1. Estado

| Estado | Onde | Dono |
|---|---|---|
| Quem é difícil | calculado de `card_review_counted` a cada leitura | servidor |
| Lista, textos do filtro, quantidade | Query: `['cards','hard']` e `['cards','hard-count']` (`shared/lib/card-keys`) | `features/cards` |
| Filtro | URL: `?tag=` ou `?textos=`, como em Cards | rota |
| Quantas à vista, traduções reveladas, frase tocando | `useState` da lista | `features/cards` |
| Lista durante a consulta | memória, `features/cards/held-list.ts` | `features/cards` |
| "Vim das frases difíceis" | `history.state.cardsOrigin.kind = 'hard'` | `shared/lib` |
| Treino | URL `/cards/estudo-livre?dificeis=1` + filtro; sessão do estudo livre | `features/cards` |

## 2. Servidor e dados

**Uma consulta só:** `server/cards/hard-sentences.ts`, `readHardRows(db, userId, now)`. Lista, quantidade e treino passam por ela; não há `count`
à parte nem a regra repetida em TS. Sai da medida (`q.sql`), sempre da view:

1. `p`: respostas do usuário com `round` e `card_id`, desde o início do dia `hoje-29` no fuso; o dia é `least(dia local, hoje)` (`studiedDaySql`, `progress/days`).
2. `f`: `distinct on (card_id, dia)` por `reviewed_at, round`. **Só depois** descarta `round = 0` (D4). `rating = 1` erra, o resto acerta.
3. Por card: dias com erro, último erro, acertos depois dele. Junta `card` (tipos ligados), frase, variante, texto do usuário não arquivado, áudio.
4. Por frase: entra com `count(distinct dia com erro) >= 2` (D2) e algum tipo com erro e menos de 2 acertos depois (D6). "Seguidos": dias de revisão,
   não de calendário; depois do último erro todo dia contado é acerto.
5. Ordem: soma dos erros por tipo desc, último erro desc, número do texto, posição da variante, posição da frase, id.

`domain/hard-sentences.ts`: `HARD_WINDOW_DAYS = 30`, `HARD_MIN_DAYS = 2`, `HARD_CLEAR_HITS = 2` (parâmetros do SQL), `HARD_PAGE_SIZE = 20`,
`HARD_TRAINING_SIZE = 20`, os tipos e as funções puras `hardIn(rows, textIds)` e `trainingPick(rows)` (20 primeiras treináveis, com tradução **e** áudio marcado; só cards não superados).
Linha: `{ sentenceId, textId, variantId, textNumber, textTitle, sentencePosition, original, translation, startMs, endMs, hasAudio, kinds: [{ kind, cardId, errors, cleared }] }`.

**Server functions** (`authed` + Zod):

| Função | Entrada | Saída |
|---|---|---|
| `getHardSentences` (GET) | `{}` | `{ status:'ok', rows, texts: { textId, number, title, tags }[], enough }` |
| `getHardCount` (GET) | `{}` | `{ status:'ok', count }` (o `length` da mesma leitura) |
| `getHardTraining` (POST, como `getFreeDeck`, pelo 431) | `{ tag?, numbers? }` | `{ status:'ok', cards: DeckCard[] }` |

- **Paginação e filtro no aparelho**, como o escopo dos Cards: trocar filtro e "Mostrar mais" não releem nem precisam de rede. Medido: 426 linhas;
  a T01 anota o tamanho da resposta. Descartado paginar no servidor: a consulta calcula tudo de todo jeito.
- **Textos e tags do filtro:** os não arquivados com card de tipo ligado (o mesmo universo dos Cards), por consulta leve própria, sem `readCandidates`.
  Assim uma tag sem frase difícil continua escolhida e mostra "Nada no filtro". `resolveScope` (o mesmo na tela e no treino) tira o que sumiu.
- `enough`: há respostas contadas (`round > 0`) em 2 dias ou mais na janela; separa "poucas respostas" de "nenhuma difícil" (§7.3).
- Treino: `readHardRows` → `resolveScope` → `hardIn` → `trainingPick` → `readCandidates(db, userId, { cardIds })` (opção nova, para não ler o baralho todo).

## 3. Peças

**Lista** (`features/cards/hard-page.tsx`, rota `/_authed/cards/dificeis`), protótipo seção `entrega-4-4`.
- `ScopeChips`/`ScopeDialog`: `texts` passa a `Pick<DeckText,'textId'|'number'|'title'|'tags'>`, número = frases difíceis, descrição do diálogo por
  propriedade (§7.4). `useScope` aceita a rota nova. Trocar de filtro volta a 20.
- Extrai `ClipBar` de `review-card` para `shared/components` e `useOpenInText` de `card-session` para `features/cards/use-open-in-text.ts`
  (recebe o destino, o `kind`, um sinal de "o toque ainda vale" e o que fazer antes de sair). Sem cópia.

**SSR: dentro da regra, sem exceção nova.** A rota não usa `ssr: false`: a lista é só o que o servidor sabe (D9, "entra depois de enviada").
- Loader no navegador: `prepareReviewDelivery`, `await flush()`, `fetchQuery` com `staleTime: 0`. No servidor, só a leitura.
- Na abertura direta o HTML pode vir antes do que está preso: ao montar, com item na fila, `flush` e invalida; `useOnReviewDelivered` invalida lista e quantidade.
- Falha: `errorComponent` com "Tentar de novo", com o aviso comum do app ("Confira a conexão e tente de novo."), também sem rede.

**Quantidade em Cards** (entre "Revisão de hoje" e "Estudo livre", só com cards): `useQuery`, fora do loader, sem Suspense e sem `throwOnError`.
Carregando ou falhou: só o link; 0: "nenhuma agora". `staleTime: 0`, `gcTime: 0`; a releitura por entrega de resposta invalida. Cards adianta o pedaço da lista.

**Origem.** `CardsOrigin.kind` ganha `'hard'`: é a mesma dimensão ("para qual tela volto"), sem flag. `cardsOriginOf` aceita; rótulo e mensagem do aviso
viram mapas por `kind` ("Aberta pelas frases difíceis…", "Voltar às frases difíceis"). O Desvendar não muda mais nada (já não grava posição).
O treino aberto pela lista **é** estudo livre: abrir no texto dali leva `kind:'free'`, volta à sessão pela `held-session` de hoje (mesma entrada, mesma URL,
logo o mesmo treino), sem campo novo nela. A `held-session` ignora `'hard'`: a lista não é sessão.

**Volta à lista.** Na desmontagem, se o destino tem `cardsOrigin`, `held-list` guarda `{ entry (__TSR_key), userId, data, shown, revealed, sentenceId }`
(vale para o toque e para o avançar do navegador). O loader, na mesma entrada e conta, repõe `data` no Query e não envia nem lê (volta sem rede); em
qualquer outra entrada apaga e lê. A rolagem é a do `scrollRestoration` do roteador (a altura já vem certa por `data` + `shown`); o foco vai ao "Abrir no
texto" da frase com `preventScroll`. Frase tirada dos cards na consulta (`removed-sentences`) sai do que foi guardado; sem ela, foco no título.
"Abrir no texto" é botão com cara de link (motivo da 4.5). Recarregar no meio da consulta perde quantidade e reveladas (igual à sessão da 4.5).

**Pedaço do Desvendar.** A lista o adianta ao montar (e o dela). No toque, se não veio, `ConsultFailure` no lugar, com a lista montada e escondida
(não perde nada); "Voltar às frases difíceis" mostra de novo na mesma rolagem. Não navega.

**Ouvir (D10).** A lista **não** usa `useScreenAudio`/`ScreenAudio`: entrar não pausa. `playClip` do motor já volta ao ponto (mesmo áudio) ou substitui.
Cada linha usa `useClip`; a lista guarda qual linha pediu (`activeId`), senão duas frases do mesmo áudio aparecem tocando. "Parar" chama `stop`.
`retry` do `useClip` passa a aceitar onde pôr o foco (hoje vai ao primeiro `[data-listen]` da página). Sair da tela para o trecho (limpeza do `useClip`).

**Treino.** Rota do estudo livre: sem `dificeis`, como hoje (só `textos`); com `dificeis=1`, aceita `tag` ou `textos`. `free-page` recebe uma **fonte**
(dados: consulta, título, mensagem de vazio, destino de sair, fim) escolhida pela URL; sem `if` espalhado. `CardSession`, `EmptySession`, `SessionError`:
`leave` vira destino (`to` + `search`). `ReviewEnd` ganha o botão final por propriedade. Sair, fim e vazio levam à lista com o filtro (`replace`).
Recarregar relê pela regra e embaralha. Treino usa a fila livre: nada muda em `card`, limite ou lista (D13).

**Pacote.** `/login` está em 219,6 de 220: **risco principal**. A rota entra na entrada do app. O arquivo dela fica no mínimo (`validateSearch` igual ao de
Cards, loader por `import()`, telas em `codeSplitGroupings`); a mudança da rota livre é uma função em `domain/review-scope`. A T02 começa criando a rota
vazia e medindo. Se passar de 219,6: para e relata, sem subir teto. `CEILINGS_KB` ganha `/_authed/cards/dificeis: 300`, como as demais.

## 4. Concorrência

- **Duas abas:** a lista é foto; revisão na outra aba entra na próxima entrada ou releitura. O treino relê no servidor: a frase que saiu não entra.
- **Voltar rápido / toque duplo (0 e 200 ms):** o `useOpenInText` da 4.5 (um pedido por vez, confere caminho e `__TSR_key`); "Voltar" usa `useBackToCards`
  (uma volta só). Pedaço que chega depois de sair ou trocar o filtro não navega.
- **Sair no meio:** treino entrega pela fila; o trecho para.
- **Rede fora:** filtro, "Mostrar mais", tradução e a volta funcionam; abrir a lista ou o treino mostra erro com "Tentar de novo"; Ouvir mostra a falha na linha.
- **Resposta atrasada:** a invalidação relê; `shown` e filtro ficam.

## 5. Testes por critério

| C | Arquivo · casos | Mutação que derruba |
|---|---|---|
| 01 | `server/cards/hard-sentences.db.test.ts`: um caso por filtro, virada no fuso, dia 30 x 31, 1 x 2 acertos, dois tipos, "De novo" repetido no dia, estreia | view → tabela (um caso com desfeita em lista, quantidade e treino); `round = 0` descartado antes da primeira do dia; sem a saída D6 |
| 02 | mesmo arquivo, duas contas, as três leituras e textos/tags | tirar o `user_id` |
| 03 | medida com `sim.mjs`/`load.sql`, primeira chamada, três leituras; anotada em `tasks.md` (fora do gate) | — |
| 04 | `domain/hard-sentences.test.ts`; `features/cards/hard-page.dom.test.tsx` (ordem, 20/40, filtro, inválido, vazios, falta tradução/áudio); e2e `cards-dificeis` | filtrar depois de cortar em 20 |
| 05 | DOM (duas frases do mesmo áudio); e2e: 2ª ou 3ª linha, posição antes e depois, player tocando ao entrar | usar `useScreenAudio`; sem `activeId` |
| 06 | DOM `hard-consult.dom.test.tsx` e `unravel-consult`; e2e: seta, aviso, `goBack`, filtro + 40 + rolagem + foco, toque duplo 0/200 ms, posição no banco | sem `held-list`; sem a guarda do toque |
| 07 | `hard-sentences.db` (só tipos não superados, 20 treináveis); `free-study.dom` (treino, sair, vazio); e2e recarregar, agendamento e lista iguais | incluir o superado; pegar 20 antes de filtrar treináveis |
| 08 | e2e `cards-dificeis-falha`: `setOffline(true)` e rota abortada na lista, no treino e na quantidade; DOM da linha sem número | contagem no loader de Cards |
| 09 | axe, teclado, 390/1280, temas, capturas; `check-bundle-size` | — |

Mudam: `cards-page.dom` e `cards-test-utils` (mocks), `review-page.dom` (hook extraído), `cards-origin.test`, `review-scope.test`. T05 põe os dois e2e novos
na linha "Cards e revisão" de `.claude/rules/testing.md`.

## 6. Fora do desenho

Tirar da lista, marcar frases, número guardado, índice novo. `card-stats` e `knowledge` seguem com a própria "primeira do dia" (outra janela e outra saída);
unificar fica fora. Lista sem limite no payload: rever se passar de ~2 mil difíceis. `word-sentences` tem o mesmo defeito latente do "tocando" em duas
frases do mesmo áudio: fora do escopo, só registrado.

## 7. Decisões para o dono

Nada contraria a `arquitetura.md` (§4 já ajustada). Pontos que spec e protótipo não fecham; o desenho segue a recomendação:

1. **D2, "2 dias ou mais", somando os tipos.** A consulta medida soma dias por tipo: Escuta e Leitura erradas no mesmo dia valeriam 2. Recomendo dias
   distintos da frase (o que o texto diz); o número da linha e a ordem seguem por tipo, como no protótipo ("Dias com erro").
2. **D9, sem áudio marcado.** Recomendo a regra do estudo livre por card: sem tradução nada treina; sem áudio treina só a Leitura. O aviso "fica fora do
   treino" aparece quando nenhum tipo não superado dá para treinar. A leitura literal da D9 tiraria também a Leitura.
3. **"Poucas respostas"** não tem definição: recomendo a do `enough` (§2).
4. **Diálogos "Mais tags" e "Escolher textos"** não estão desenhados na 4.4, e o texto atual diz "o que há para hoje". Recomendo "Só aparecem tags (textos)
   com cards. O número é o de frases difíceis."
5. **Fim do treino:** o protótipo mostra título, contagem, nota e os botões, sem acertos, tempo e barra do `ReviewEnd`. Recomendo seguir o `ReviewEnd` de
   hoje, só com o título, a nota e o botão novos; se o dono quiser o desenho ao pé da letra, os números viram opcionais.
6. **Superado na linha:** recomendo mostrar e somar os erros dos dois tipos, mesmo o já superado (ele só não vai ao treino).

## Revisão do orquestrador

29/12/2026: aprovado, com quatro ajustes. (1) §7.2: vale a D9 ao pé da letra, aprovada pelo dono: sem tradução **ou** sem áudio marcado, a frase inteira fica
fora do treino, também na Leitura; o aviso aparece sempre que falta um dos dois. (2) Falha sem rede usa o aviso comum do app. (3) Sem nenhuma frase difícil (total,
não do filtro), os filtros não aparecem. (4) O universo de tags e textos do filtro segue o dos Cards. §7.1, 3, 4, 5 e 6: aceitos como recomendado, por autorização
do dono de seguir até o fim; vão no relatório final.
