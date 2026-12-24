# 2.1c: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md) · Base: [2.1b](../2.1b/design.md).

## 1. Estado

| Estado | Onde | Dono |
|---|---|---|
| Limites, ordem dos novos, tipos | `user_settings` | servidor |
| Resposta de estudo livre | `card_review` com `round` nulo | servidor |
| Cards de hoje, respostas de hoje, textos e tags | consulta `cardEntityKeys.deck` (como hoje: `gcTime: 0`, relida a cada entrada) | `features/cards` |
| Escopo | URL: `/cards?tag=viagem` ou `?textos=1,14`; a mesma busca em `/cards/revisar` | rota |
| Textos marcados no estudo livre | `useState` até iniciar; depois `/cards/estudo-livre?textos=1,14` | tela e rota |
| Sessão | `useState`, fotografia da entrada | `use-card-run` |
| Respostas livres não confirmadas | fila própria, `tea.free-review-queue.v1.<userId>` | `shared/review` |
| Números | consulta `cardEntityKeys.stats`, à parte | `features/cards` |

## 2. Servidor e dados

**Estudo livre no histórico.** `card_review.round` nulo é o estudo livre (o schema da 2.1b já o reservou): sem migração nessa tabela; o `unique(card_id, round)` não colide
com nulos; `rating` 1 = Errei, 3 = Acertei. Descartadas: coluna `mode` (repetiria `round`, com um check só para não divergirem) e tabela própria (o isolamento viria de graça,
mas apagar texto, "Tirar", histórico da 3.1 e o `id` deduplicado passariam a ler duas tabelas). O risco da escolha é uma consulta nova esquecer o filtro: mutação em §5.

| Quem lê `card_review` hoje | O que muda |
|---|---|
| `recordReview`: `id` já gravado | nada (o `id` vale para os dois) |
| `readReviewDeck`: respostas de hoje | nada: já filtra `isNotNull(round)`, o que tira o livre do limite (D2) e do bloqueio do irmão (D3). Ganha teste |
| `removeCards`: `has_reviews` | passa a filtrar `isNotNull(round)`: só há data a perder com revisão normal (§7.1) |
| `textHasEvents`, `textIdsWithOtherEvents` | nada: contam qualquer resposta, então texto só com estudo livre também só arquiva (D7) |
| `e2e/support/db.ts` (limpar, contar) | limpar não muda; contar ganha a opção de contar só as livres |
| Novo, acerto em 30 dias | filtra `round is not null` |

`card` não muda no estudo livre: nada de data, `reps` ou `last_review_at`.

**Migração** (só acrescenta) em `user_settings`: `new_cards_per_day` int 20 (check 0 a 100, múltiplo de 5); `reviews_per_day` int 200 (25 a 1000, de 25 em 25);
`new_card_order` text `mixed` | `last`, padrão `mixed`; `listening_cards`, `reading_cards` boolean true; check `listening_cards or reading_cards`. Zod e `domain/settings` com as mesmas faixas.

**Último tipo (D9).** `saveSettings` já enfileira as gravações com `for update`. Se o patch deixaria os dois desligados, os campos de tipo são ignorados, o resto é salvo e a
resposta `saved` traz o que vale: a segunda aba vê o tipo voltar, travado, com o motivo. Descartado recusar com status: a `SaveQueue` repetiria para sempre o mesmo patch e
perderia os outros campos juntados nele. A tela envia só o tipo tocado.

**Server functions** (`authed` + Zod):

- `getReviewDeck` → `{ status:'ok', day, dayStartIso, dayEndIso, limits, texts, pool, facts, totalCards, next }`. `pool`: **todos** os cards que podem entrar hoje (prontos, tipo ligado, texto não
  arquivado, novos ou vencidos até o fim do dia), sem corte; `facts`: respostas normais de hoje; `texts`: `{ textId, number, title, phase, tags, free }` dos textos não arquivados com card de tipo ligado (`free` = prontos).
  O corte passa para o aparelho (§3). `next` continua no servidor (`findNextReview` recebe os limites).
- `getFreeDeck` (GET `{ numbers }`, 1 a 500) → `{ status:'ok', cards }`: prontos, de tipo ligado, dos textos do dono não arquivados; número desconhecido é ignorado.
- `recordFreeReview` (POST `{ id, userId, cardId, textId, kind, rating: 1|3, reviewedAt }`) → `recorded | rejected | wrong_account`, em transação com `lockUser`, como o `recordReview`:
  outra conta; 5 min no futuro; `id` repetido; card sumido grava com `card_id` nulo se o texto é do dono. A busca do card e esse caminho viram função comum aos dois.
- `recordReview`: sem mudança. Não confere limite nem tipo: resposta de sessão já aberta é sempre gravada.
- `getCardStats` (GET) → `{ status:'ok', total, mature, retention: number|null, nextDays: number[6] }`.

**Números.** Fuso só em JavaScript (`dayWindow`/`localDay`), como na Hoje. `total`/`mature` (`scheduled_days >= 21`, D14) e `nextDays` (amanhã a +6, por `due_at`, só prontos)
saem do mesmo `readCandidates`, filtrado por tipo ligado e não arquivado. `retention`: respostas com `round` não nulo desde o início do dia `hoje-29`; a primeira por
(card, dia local), descartada se `round = 0`; `rating >= 2` acerta; vazio = `null`; resposta de card já removido fica fora (não dá para agrupar). Custo: 200/dia são ~6 mil linhas em 30 dias,
pelo índice `(user_id, reviewed_at)` que já existe; `due_at` e `card_id` também já têm índice. Sem índice novo, sem número guardado.

## 3. Peças

**Uma função pura para tudo** (`domain/review-queue.ts`), usada por tela, sessão e contagens:

- `withPending(pool, facts, pendentes)` → `{ pool, facts }`: resposta do aparelho vira fato (mesmo `id` não repete) e, se `round >= reps`, o card recebe `next`. Substitui o `applyPending`, que só
  acertava o limite porque o respondido estava no baralho cortado; com escopo e limite mutável isso deixa de valer.
- `buildReviewQueue(pool, facts, window, { limits, textIds })` → `{ cards, newCount, reviewCount, leftNew, leftReviews }`. `left*` = o que o limite cortou ("ficam para amanhã"; o irmão bloqueado não conta).
  Constantes `NEW_CARDS_PER_DAY`/`REVIEWS_PER_DAY` saem. `last`: os novos vão depois das revisões, antes dos que voltam.
- Por texto e por tag: a mesma função com o `textIds` do grupo (cards já agrupados por texto). "Hoje" dos 7 dias: `scheduledToday(pool, facts, window)` sobre o `pool`/`facts` pós-`withPending`: agendados (`reps > 0`), um por frase pela mesma regra da fila (D3), sem corte.

**O corte vem depois do escopo**, com orçamento único: `limite - usados hoje` (os usados contam o dia inteiro, em qualquer escopo). Ex.: limite 20; 25 novos antigos no texto A, 5 novos em #viagem.
Todos mostra 20 (A); #viagem mostra 5; respondidos os 5, Todos mostra 15. Descartado cortar antes: #viagem mostraria 0 tendo 5 novos. Consequência: a soma por texto pode passar do "Todos".

**Escopo** (`domain/review-scope.ts`): `parseScope` (`tag` pelo leitor de texto da lista, que desfaz número, `true` e `null` do roteador; `textos` como no `/ouvir`, por número; os dois juntos, vale `textos`),
`scopeParams` e `resolveScope(scope, texts)`: tag ou texto que sumiu, foi arquivado ou ficou sem card sai; sem sobra, "Todos". A tela reescreve a URL com `replace` só depois de ler com sucesso.
Tag válida sem card hoje fica ("Nada para revisar em #x"). Números em vez de UUID: URL curta com 200 textos; o número só se reaproveita ao apagar o texto mais novo sem histórico.
Menu "Cards" não leva busca (D1); "Sair da sessão" leva. Rotas com `shouldReload: false`: trocar de escopo não relê.

**Fila do aparelho: outra**, `shared/review/free-review-queue.ts` (`DeviceQueue`, sem `drop`, `ageOf` = `reviewedAt`). A da 2.1b não muda (chave e esquema): o guardado antes da atualização segue
sendo entregue. Cada fila drena sozinha, então um tipo não trava nem descarta o outro. Na mesma chave, uma aba ainda com o código antigo descartaria o item livre ao regravar (esquema estrito).
`review-delivery` liga as duas; `useReviewQueueState` passa a somar as duas (aviso de espera e trava do "Apagar" sem mudar quem usa).

**Sessão.** `use-card-run(cards, { reveal(card), answer(card, revelado, nota) → { stored: false } | { again: card|null } })` guarda restantes, revelado, respostas, vez, trava de tecla repetida e tempo de estudo.
`card-session.tsx` recebe título, faixa, botões como **dados** (`{ nota, rótulo, detalhe, tom }`, que também definem as teclas) e o fim. Revisão: prévia FSRS e `again` se em passo. Livre: sem prévia,
fila livre, `again` se Errei (D4). `ReviewCard` recebe o selo (`NOVO`) como nó. Nada de `mode="free"` dentro das peças. Livre embaralha na entrada; recarregar embaralha de novo.

**Reuso:** `filter-chip`, `NumberStepper`, `SettingsSection/Row`, `ui/checkbox`, `ui/dialog`, `Share`. Novo `ui/switch` pelo CLI do shadcn. `ReviewEnd` ganha título, barra e nota final por propriedade.
**Ajustes → qualquer tela:** a fila de Ajustes fica registrada enquanto a tela existe; o `beforeLoad` de `_authed` a faz enviar e espera até 3 s antes de ler. O que entrar depois invalida as leituras.
**Números** e "por texto": `stats` em `useSuspenseQuery` com `Suspense` e fronteira de erro próprios; o loader da rota não espera. "Por texto" vem do baralho, não de `stats`.

**Pacote** (tetos não sobem; medir a cada lote; a 2.1d baixa ~6 KB):

| Rota | Passa a levar | Teto |
|---|---|---|
| `/_authed/cards/` | escopo, chips, lista do estudo livre; diálogo "Escolher textos" e painel de números em `lazy`, adiantados com `preloadScreens` para o sem rede | 246 |
| `/_authed/cards/revisar` | `parseScope`, sessão comum | 263 |
| `/_authed/cards/estudo-livre` (nova, `ssr: false`, foco) | sessão comum e fila; não importa `review-schedule` | novo: medido + ~5 KB |

## 4. Concorrência

- Duas abas desligando um tipo cada: a trava serializa, a segunda não desliga (§2). Limite mudado noutra aba: vale na próxima leitura (foco ou entrada).
- Sessão aberta: fotografia da entrada; mudar limite, tipo ou escopo não a altera (D11 vale na próxima leitura). Voltar e abrir de novo relê e desconta o respondido, confirmado ou pendente (`withPending`).
- Clique duplo: `answer` só vale revelado e a referência é consumida na hora. Reenvio: mesmo `id`. Duas abas no estudo livre: duas respostas, as duas contam (não há rodada).
- Livre e normal no mesmo card ao mesmo tempo: a livre não toca `card` nem `round`; a normal agenda como se ela não existisse.
- Sem rede: a sessão livre segue em memória e guarda na fila; abrir sem rede mostra "Não foi possível carregar os cards." Números sem rede: erro próprio, sem esqueleto eterno (e2e com a rede fora).
- Card ou texto apagado no meio: gravada sem `card_id`, ou descartada se o texto sumiu. Troca de conta: chave por conta e `wrong_account`.

## 5. Testes por critério

| Critério | Arquivos |
|---|---|
| C-01 | `domain/review-queue.test.ts` (corte depois do escopo com o exemplo acima, por texto e tag = sessão, `withPending`), `server/cards/review.db.test.ts`, `e2e/revisao-escopo.e2e.ts` |
| C-02 | `domain/review-scope.test.ts`, `cards-page.dom.test.tsx`, e2e (recarregar, voltar) |
| C-03 | `review-queue.test.ts`, `settings.db.test.ts`, `settings.concurrency.db.test.ts` (mutação: sem a guarda), `settings-page.dom.test.tsx` |
| C-04 | `review.db.test.ts` (desligar e ligar: colunas iguais) |
| C-05 | `server/cards/free-review.db.test.ts` (card idêntico, limite e irmão; mutações: atualizar `due_at`, tirar o `isNotNull(round)`), `removeCards` e apagar texto |
| C-06 | `shared/review/free-review-queue.test.ts` (inclui item cru da 2.1b ainda entregue), `free-review.db.test.ts`, `e2e/estudo-livre-falha.e2e.ts` |
| C-07 | `server/cards/card-stats.db.test.ts` (virada no fuso, primeira do dia, sem resposta), DOM da falha dos números |
| C-08 | os `db.test` de baralho, livre e números com dados de duas contas |
| C-09, C-10 | `e2e/estudo-livre.e2e.ts`, `revisao.e2e.ts`, `ajustes.e2e.ts` (teclado 1, 2, P, axe, 390/1280, temas), capturas; `check-bundle-size` |

## 6. Fora do desenho

- Sem desfazer, sem gráficos, sem cards na Hoje. `pool` sem paginação: milhares de novos pesam na leitura (~60 KB gzip por 1000 cards); limite candidato.
- Estudo livre não retoma ao recarregar (as respostas já dadas ficam). Marcação de textos não sobrevive a sair da tela.

**Lotes** (até 25 min; "a/b" em paralelo, sem arquivo em comum).

- Fase 1: L1 domínio (`review-queue`, `review-scope`, testes). L2 a: migração, ajustes e Ajustes (T02) / b: `review.ts`, `removeCards` (T01). L3 tela Cards: baralho novo, escopo, diálogo, avisos (T03).
  L1 define os tipos de que L2b e L3 dependem; L3 depois de L2.
- Fase 2: L4 a: `free-review.ts` e server functions / b: fila livre e envio (T04). L5 `use-card-run` e `card-session`, sem mudança visível. L6 cartão, rota, fim e teto (T05).
- Fase 3: L7 a: `card-stats` no servidor / b: painel e "por texto" com dados fixos, pelo contrato de §2 (T06). L8 e2e e capturas (T07).

## 7. Decisões do dono (todas aprovadas como recomendado)

1. **"Tirar dos cards?" com só estudo livre.** Recomendo tirar sem perguntar: o texto do diálogo fala em datas que esse card não tem. As respostas ficam.
2. **Soma por texto ou tag maior que o total**, quando o limite corta. Recomendo aceitar (o número é o que aquele escopo mostraria).
3. **Card esperando tradução ou marcação** nos números: recomendo contar em "cards" e "maduros" e não nos 7 dias. Arquivados e tipos desligados fora de todos.
4. **Barra "hoje":** recomendo todos os agendados vencidos até hoje, sem o limite (D15: "só cards já agendados").
5. **Limite de novos em 0:** recomendo que novos não contem em "ficam para amanhã" nem causem "Limite de hoje alcançado".

6. **"A mesma fila do aparelho" (spec, Decisões).** O desenho usa o mesmo motor e a mesma garantia de reenvio, em fila separada (§3). Recomendo aceitar essa leitura.
7. **Textos que faltam no protótipo** (antes da T03, T05 e T06): o que "Mais tags" abre; chip de um texto só e "Nada para revisar em …" com textos; "ficam para amanhã" no singular,
   só com revisões e com as duas; uma frase de limite (o protótipo tem três); "Devidos por texto" ou "Para hoje, por texto"; e onde ficam números e "por texto" no celular.

## Revisão do orquestrador


Revisado em 23/12/2026, sem mudança de rumo. O que fica combinado além do texto acima:

- Gate verde em todo commit: o L1 cria as funções novas ao lado de `applyPending` e das constantes; quem troca o uso (L2b, L3) apaga o antigo no mesmo lote.
- `pool` sem corte é limite aceito, a rever com mais de 3 mil cards novos.
- O dono aprovou em 23/12/2026 as recomendações do §7 e o complemento do protótipo (seção "Entrega 2.1c"). Vale também: o acerto em 30 dias não inclui respostas de card já tirado.
- `arquitetura.md` (§2, configurações; §4, exceção de SSR do estudo livre) atualizada com o ok do dono.
