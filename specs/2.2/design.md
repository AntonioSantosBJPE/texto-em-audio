# 2.2: design técnico
Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Cobre as três fases. Desvio se relata antes de fazer.
## 1. Estado
| Estado | Dono |
|---|---|
| Palavra, ligações, histórico | Postgres; no navegador, consultas `['words', …]` |
| Escolha ainda não confirmada | `WordQueue` (memória + localStorage por conta), **por cima** do servidor, nunca escrita no cache |
| Cores ligadas | cookie `word-colors` (`on` padrão, `off`), lido no SSR como o menu |
| Quadro aberto, diálogo, posição na triagem | `useState`; trocar uma escolha não muda a posição |
| Palavra aberta, idioma, busca, filtros, ordem, quantos mostrar | URL |

Frases da arquitetura estendidas (nenhuma contrariada): §4 "dados do servidor no Query" (há também a fila, como nas escutas); §5 eventos com ID do cliente (`word_status_change`); §2 `word.status` é estado
gravado com histórico, não conta. `.claude/rules/frontend.md` ainda diz "otimista só em escutas e ajustes": o orquestrador atualiza (arquitetura §4 já cita).
## 2. Servidor e dados
### Tabelas (`server/db/schema/word.ts`, uma migração, só acrescenta)
- **`word`**: `id`, `user_id` (cascade), `language`, `term`, `status` (check nos 4, padrão `new`), `base_word_id`, `meaning` (check ≤ 200), `note` (check ≤ 2000), `created_at`, `updated_at`; `grouped` gerada
  (`base_word_id is not null`) e `base_grouped` gerada (sempre `false`).
  - `unique(user_id, language, term)`; `unique(id, user_id, language, grouped)`; índice em `base_word_id`.
  - D2/D9 no banco: FK `(base_word_id, user_id, language, base_grouped)` → `(id, user_id, language, grouped)`, sem cascata, e `check(base_word_id <> id)`. Recusa base de outro usuário ou idioma e segundo nível,
    sem trigger. Por isso, ao agrupar uma base, as formas dela mudam **antes** dela.
- **`word_occurrence`**: PK `(sentence_id, word_id)`, `user_id`, `text_id`, `times`; FKs de frase, texto, palavra e usuário em cascata; índices em `word_id` e `text_id`. Frases iguais no mesmo texto (D6,
  `sentenceKey`): só a primeira (ordem de variante e posição) tem linhas. Contar fica sendo `count(*)`, `sum(times)` e `count(distinct text_id)`.
- **`word_status_change`**: `id`, `user_id` (cascade), `word_id`, `kind` (`status` | `group` | `ungroup`), `from_status`, `to_status`, `base_word_id` (só em group/ungroup, check), `source` (`triage` | `reading`
  | `words`), `changed_at`, `received_at`. FKs de palavra **sem cascata**: o banco recusa apagar palavra com histórico (apagar o usuário funciona, tudo sai na mesma instrução). Índices `(word_id, changed_at)` e
  `(user_id, changed_at)`.
- **`text.words_synced_at`** (nulo): marca da carga dos antigos.

**Curva da 3.1.** Cada palavra se reconstrói só pelos próprios eventos: nasce `new` em `created_at`; `status` troca o estado; `group` a tira da contagem (o grupo é a base); `ungroup` a devolve com `to_status`.
Forma levada junto com a base ganha o próprio `group`. Base criada (D10) com status diferente de `new` ganha um `status`. Por isso o status só se grava em eventos da unidade (base ou solta), e a forma espelha a
coluna sem evento. `changed_at` nunca anda para trás por palavra.
### Extração (`server/words/sync.ts`, T02)
- `linkedWordIds(tx, textId)` antes de gravar ou apagar; `syncTextWords(tx, userId, textId, language, before)` depois. Calcula o desejado de todas as frases (`extractWords`; repetida pelo `sentenceKey` só conta
  uma vez), insere palavras com `on conflict do nothing`, lê os ids, compara com as ligações atuais e só insere, apaga e atualiza `times` no que mudou, em lotes de 1.000 linhas (C-12). Por fim `pruneWords(tx,
  userId, before)`.
- `saveText` chama dentro da transação, sob `lockUser`. Os ids de frase sobrevivem quando o cliente os envia (upsert); frase nova, sem id ou de outra variante ganha outro e a antiga sai pela cascata: a
  diferença cobre os dois. Se idioma e a lista ordenada de `(sentence_id, original)` não mudaram (tradução, marcação, nota), não faz nada.
- `deleteText`: `before`, apaga (cascata), `pruneWords`. Arquivar não muda nada (D5).
- D4 (`pruneWords`): apaga se sem ligação, `status = new`, significado e anotação vazios, sem base, sem formas e sem linha no histórico (como palavra ou como base). Trocar o idioma é o mesmo caminho: ligações
  novas, antigas podadas.
- Dois salvamentos com a mesma palavra nova: a trava do usuário os ordena; a unicidade é o cinto.
### Carga dos textos antigos (C-02)
`scripts/migrate.ts`, depois das migrações: `backfillWords(db)` percorre textos com `words_synced_at` nulo, um por transação, sob `lockUser`, sem mexer em `updated_at` nem `revision`. `saveText` grava a marca.
Rodar de novo não lê nada. `db:migrate` passa a `node --import ./scripts/register-resolver.mjs scripts/migrate.ts`. O e2e (`e2e/support/app.ts`) roda `db:migrate` e `db:seed` (o seed usa `saveText`); o banco de
teste usa só o `migrate` do Drizzle. **Não há Dockerfile nem deploy no repositório**: a imagem futura tem de rodar esse script. `resetTexts` do e2e passa a apagar histórico e palavras. Limite: após rollback,
texto salvo pela versão antiga só se acerta no salvamento seguinte.
### Server functions (`shared/words/words.server.ts`; lógica em `server/words/`)
Todas `authed` + Zod (`shared/words/schemas.ts`). Id malformado, inexistente ou alheio dão `not-found` (C-09).

```
Word        = { term, status: WordStatus, baseTerm: string | null, meaning }      (WordStatus é o de domain/words/count.ts)

getTextWords({ textId })        -> { status:'found', language, words: (Word & { inText, texts })[] } | { status:'not-found' }
    inclui, com inText:false, a base que não aparece no texto; `texts` = textos com aquele termo
getDictionary({ language? })    -> { language, languages: Language[], tags: string[],
                                     words: (Word & { texts, sentences, createdAt, tags: number[] })[] }
    sem `language`: o de Ajustes; na base, textos, frases e tags são do grupo (distintos); na forma, só dela
applyWordOp(op + userId)        -> { status: 'applied' | 'not-found' | 'invalid' | 'rejected' | 'wrong_account' }
getTriage({ textId })           -> { status:'found', number, title, language, translationLanguage,
                                     items: { term, sentence: { id, variantId, original, translation, startMs, endMs,
                                              hasAudio }, start, end, suggestIgnore, suggestBase: string|null }[] }
    um item por unidade do texto, na ordem da primeira aparição (qualquer status; a tela filtra); sugestões sobre as frases sem repetir; `hasTerm` = dicionário do idioma  (T04)
getWordDetail({ language, term })          -> { status:'found', word: Word & { note }, forms: Word[], texts, sentences,
                                               history: { kind, from, to, baseTerm, term, source, at }[] } | not-found (T09)
getWordSentences({ language, term, page }) -> { total, items: { sentenceId, textId, number, title, variantId, original,
                                               translation, startMs, endMs, hasAudio, inCards }[] }  5 por página  (T09)

op = { id (v7), at (ISO), source, language } +
     { kind:'status', terms: string[], status } | { kind:'meaning' | 'note', term, value } |
     { kind:'group', term, baseTerm } | { kind:'ungroup', term }
```

`applyWordOp`, numa transação sob `lockUser`:

- A operação identifica a palavra por `(idioma, termo)`, nunca por id: a base criada no otimismo não tem id ainda.
- Já existe histórico com `op.id` → `applied` sem reaplicar (reenvio não desfaz escolha mais nova). `at` mais de 5 min no futuro → `rejected`.
- `status`: resolve a unidade (a base, se for forma); igual → nada; senão atualiza base e formas numa instrução e grava um evento. Lote numa operação só ("Marcar restantes"); o primeiro evento leva `op.id`, os
  outros `newId()`.
- `group`: `baseTerm` tem de ser uma palavra pela D1 (`extractWords` devolve um só termo, igual a ele; senão `invalid`). Não existe → cria com o status da forma (D10). É forma → usa a base dela (um nível). Já
  está lá, ou é o próprio termo → nada; é forma do próprio termo → `invalid`. Move formas e depois a palavra, com o status da base.
- `ungroup`: sem base → nada; senão solta, ficando o status que já espelha (D11).
- `meaning`/`note` valem para a unidade (§7, item 1). Sem histórico: última escrita vence.
## 3. Peças
### Compartilhadas: quem cria
| Arquivo | O que é | Tarefa |
|---|---|---|
| `domain/words/{extract,count,suggest}.ts` | `extractWords(sentence, language)`; `countVocabulary({ group, status }[])`, `sentenceKey`, `countDistinctSentences`, `WordStatus`; `suggestIgnore(occurrences, language)` e `suggestBase(term, language, hasTerm)`, só na triagem | T01 (pronta) |
| `domain/words/ops.ts` | `Word`, `WordOp`, `applyWordOps(words, ops)` puro; `vocabularyOf(words)`: as `inText` como `{ group: baseTerm ?? term, status }` → `countVocabulary` | T03 |
| `shared/lib/word-keys.ts` | `wordKeys.all/text(textId)/dictionary(language)/detail(language,term)/sentences(language,term,page)/triage(textId)`, todas sob `['words']` | T03 |
| `shared/words/{words.server,schemas,queries}.ts` | functions e `textWordsQueryOptions`, `dictionaryQueryOptions` (`retry:false`) | T03 (T04/T09 acrescentam as suas) |
| `shared/words/word-queue.ts`, `word-delivery.ts` | fila e `startWordDelivery(userId)` idempotente | T03 |
| `shared/words/use-words.ts` | `useLiveWords(data)`, `useWordActions(language, source)`, `useWordFailures()` | T03 |
| `shared/words/status-choice.tsx` | `<StatusChoice value onChange keys?/>` (K, A, I quando `keys`) | T03, do protótipo |
| `shared/words/meaning-field.tsx` | `<MeaningField term value onSave maxLength label/>`: salva após 500 ms, ao sair do campo, desmontar e `pagehide` | T03, do protótipo |
| `shared/words/word-notices.tsx` | aviso de falha definitiva ("volta e avisa") | T03, do protótipo |
| `shared/words/group-dialog.tsx` | `<GroupDialog term language suggestion open onOpenChange source finalFocus?/>`; agrupa sozinho pela fila | **T04, primeiro commit** (T07 e T09 usam) |
| `shared/components/wizard-step.tsx` | `StepButton` extraído de `wizard-steps.tsx`, se o passo 4 mostrar a barra | T04 |
| `shared/cards/` | `cards.server.ts`, `use-cards.ts` (`onChanged(textId, ids, inCards)` no lugar do `textId` fixo), `card-button.tsx`, diálogo de remover, saídos de `features/study` | T09 |

Telas: triagem em `features/triage` (T04); bloco em `features/study/vocabulary-block.tsx` (T05); leitura e quadro em `features/study/{word-text,word-panel}.tsx` e `shared/lib/word-colors.ts` (T06, T07);
`features/words` e rotas `palavras{,.index,.$term}.tsx` (T08, T09). "Ver no dicionário" entra no `word-panel` na T09. Arquivos disputados pelas três frentes: `routeTree.gen.ts` (regerar no merge), `CEILINGS_KB`
(cada um sua linha), `detail-page.tsx` (T05 e T09).
### Reaproveitadas
- `DeviceQueue` (fila das escutas): `WordQueue extends` ela, com `textId: null`. Mudança: `#publish` avisa também quando o **conjunto de ids** muda (hoje só a quantidade), sem efeito nas outras filas.
  `SaveQueue` não serve: morre com a tela.
- `useClip` + `ScreenAudio` ("Ouvir" na triagem, "Ouvir desta frase"), `useFocusKeys`, `Dialog` (gaveta), `RetryNotice`, `useLazyModule`, `useIsPhone`, `LanguageSelect`.
## 4. Concorrência
### Fila e tela (T03)
- `useLiveWords({ mark, words })` = `applyWordOps(words, [entregues depois de mark, …pendentes])`. Cada `queryFn` anota `mark = journalMark()` **antes** de pedir (0 no SSR); a fila guarda em memória o que o
  servidor confirmou, com número de ordem, escrito dentro do `send`, antes de o item sair. Assim leitura que saiu antes da gravação e chega depois não mostra o valor antigo, e a tela seguinte vê a escolha
  pendente sem o `beforeLoad` esperar (lição da 2.1c).
- Na hidratação o `useSyncExternalStore` usa o retrato do servidor (sem pendentes): HTML igual, depois aplica.
- Entregue ou descartada: `invalidateQueries(wordKeys.all)`. Telas de palavras e de estudo leem com `staleTime: 0`. Salvar e apagar texto fazem `removeQueries(wordKeys.all)`.
- Ordem: uma fila, um envio por vez, na ordem de entrada; rede, 500 ou `rejected` param a rodada (nunca pulam: a `send` lança). `not-found`/`invalid` → `discarded`: sai, a tela volta ao servidor e
  `useWordFailures` avisa.
- Duas abas: a fila do storage é a mesma; envio em dobro morre no `op.id` e nas operações repetidas sem efeito. A outra aba vê os pendentes pelo evento `storage` e, quando um some, invalida. A última escolha
  vale (D7).
- O op `group` leva no aparelho o `baseStatus` conhecido pelo diálogo, para a tela pintar certo antes da resposta.
- Sair no meio, fechar, rede fora: o item está no storage e vai a cada 30 s, na volta da rede ou na próxima tela de palavras. Depois de recarregar em outra tela, quem religa é `startReviewDelivery` (já tardio),
  que chama `startWordDelivery`: **nada novo no `_authed`**. As telas de palavras também chamam, para não perder o primeiro clique.
- Limite: `meaning` reenviado após resposta perdida pode cobrir texto mais novo de outro aparelho.
### Triagem (T04)
Itens pendentes: unidades com status `new` na entrada (lista fixa na sessão; o estado de cada item vem vivo). Forma agrupada conta como decidida. "Restantes" é o `terms` das ainda `new`. Base que
continua `new` depois de agrupar toma o lugar da forma na sessão (§7, item 3).
### Leitura (T06, T07)
- Tokens por frase calculados uma vez por variante (`useMemo` com `extractWords`), no SSR e no navegador iguais.
- `WordRun` memoizado por frase (tokens + assinatura dos status dela). O karaokê continua pondo `--p` no elemento `[data-sentence]`, e `lit`/`loop` só mudam classe do invólucro: palavras não redesenham (C-11).
- Cores **desligadas**: o DOM de hoje, sem mudança. **Ligadas**, no Praticar: a frase vira `<span data-sentence>` (sem botão, que não pode conter botões) com um botão visível só no foco, nome igual à frase, que
  mantém o Tab e o `aria-current`; cada palavra é `<span role="button" data-word>` (quebra de linha com a pontuação igual à de hoje), `tabIndex` 0 na frase atual (a mostrada no rodapé) e -1 nas outras, Enter
  abre. Frase sem tempo também tem palavras.
- Um clique só no contêiner: `closest('[data-word]')` abre o quadro; senão `closest('[data-sentence]')` toca.
- Espaço, ←, →, R, -, + seguem como hoje, inclusive com palavra focada; quadro aberto é `role="dialog"`, que já os barra. O áudio não para. Esc devolve o foco à palavra.
- Desvendar: só a frase grande ganha palavras (todas com Tab); a lista lateral fica sem cor; `T` e ←/→ seguem.
- Loader: `prefetchQuery` das palavras junto do texto, e elas seguram a tela no máximo 300 ms depois dele (resposta rápida vem no HTML); passado isso, a tela abre e as cores entram ao chegar. No servidor a consulta pendente sai do cache, para o documento não esperar. Se falhar, lê sem cores e com aviso, nunca derruba o estudo.
- Nada se move com as cores atrasadas: o desenho das frases, o controle e a legenda valem desde a abertura (invisíveis até lá), e o aviso de falha fica depois do texto.
- "Vezes" no quadro: contadas no texto aberto (frases sem repetir `sentenceKey`), do termo clicado; "textos" vem de `texts`.
- O cookie é lido no servidor e no cliente (`createIsomorphicFn`), como `readCollapsed`.
### Palavras (T08, T09) e diálogo
- Uma consulta com o idioma inteiro (5.000 ≈ 80 KB gzip; SQL agregado, sem N+1); busca sem acento, status, tag, ordem e fatia de 100 em função pura de `features/words`, no navegador.
- URL: `/palavras?idioma&q&status&tag&ordem&mostrar` e `/palavras/<termo>` com os mesmos. Rota-casca mostra lista + `Outlet`; no celular o CSS esconde a lista com palavra aberta. ↑/↓ andam na lista filtrada,
  com `replace`. Forma aberta pela URL mostra o próprio termo, com "forma de …". Busca de forma acha a base (D25).
- Otimismo na lista: contagens do grupo recém-agrupado só se acertam na releitura.
- "Agrupar com…" consulta `getDictionary` do idioma (mesma chave da tela): sugestão primeiro, busca por termo, sem o próprio termo e suas formas; escolher forma leva à base. Digitado que não existe e é palavra:
  "Criar «be»" (D10). Falha ao ler: `RetryNotice` dentro do diálogo.
### Pacote
- Nenhuma peça nova em `/_authed/`, `/cards/` ou login; `vite.config.ts` tira `shared/words` e `domain/words` do grupo `common` (T03). O item de menu "Palavras" (T08) é o único acréscimo à casca e depende da
  folga da 2.1f.
- Triagem e detalhe: `vocabulario` teto **260**; Palavras: lista **260**, `$term` **270**. Detalhe (260) e Praticar (280) mantêm o teto: medir na T05 e na T06.
- Quadro (popover do shadcn/Base UI no desktop, gaveta `Dialog` no celular) e `GroupDialog` por `useLazyModule`, com "Tentar de novo"; o quadro não sai antes de o pedaço chegar e o áudio segue. `dialog` mora no
  pedaço `popups`: e2e sobre o build antes do commit (lição 2.1c). Popover posiciona só no cliente (CSSOM, a CSP aceita).
## 5. Testes por critério
| C | Arquivos |
|---|---|
| C-01, C-02 | testes de `domain/words` (T01); `server/words/sync.db.test.ts`, `backfill.db.test.ts`; `texts.db.test.ts` |
| C-03, C-09 | `server/words/words.db.test.ts` (restrições por SQL direto, reenvio, mutação), `domain/words/ops.test.ts` |
| C-04 | `ops.test.ts`, `count.test.ts`, `words.db.test.ts`, DOM do bloco |
| C-05 | DOM `features/triage`, `e2e/triagem.e2e.ts` |
| C-06, C-11 | DOM de leitura e quadro, `e2e/leitura-cores.e2e.ts` (500 frases, nós de palavra intactos ao tocar), `check-bundle-size` |
| C-07 | função de filtro, DOM, `e2e/palavras.e2e.ts` |
| C-08 | `word-queue.test.ts`, DOM com envio pendurado e troca de tela com peças reais, `e2e/palavras-falha.e2e.ts` (com `setOffline`), duas abas |
| C-10, C-12 | axe e capturas; medida em banco (500 frases; 5.000 palavras) |

E2E de Praticar que clicam na frase passam a gravar o cookie `word-colors=off` (o clique no meio cai numa palavra, D21); os novos cobrem ligadas. `0-seed` e `e2e/support/db.ts` mudam na T02.
## 6. Fora do desenho
- Sem coluna de busca nem paginação no servidor; sem índice de posição da palavra na frase (recalcula-se ao ler).
- Palavra nova nunca tocada que sai pela D4 some da curva da 3.1; textos antigos nascem nela no dia da carga.
- Sem tempo real entre aparelhos: a tela se acerta ao reabrir ou focar.
## 7. Decisões (resolvidas pelo orquestrador por delegação do dono, 24/12/2026)
1. **Significado e anotação no grupo:** são da base; o quadro de uma forma mostra e edita os dela; ao agrupar, base sem significado herda o da forma. A forma guarda o seu e o recupera ao separar.
2. **Trocar o idioma do texto** não leva status: a palavra é outra (D2); a tocada fica no idioma antigo com 0 frases.
3. **Base que continua nova depois de agrupar na triagem** (criada ou já existente): toma o lugar da forma na sessão, com a mesma frase, e pede a decisão na hora. Assim a triagem termina sem novas escondidas.
   Substitui o que §4 "Triagem" diz sobre a visita seguinte.
## Revisão do orquestrador
24/12/2026: aprovado. T03 dividida: T03a (servidor: `words.server`, `server/words`, `queries`) e T03b (navegador: `ops`, `schemas`, `word-keys`, fila, entrega, `use-words`, com o `send` injetado), em paralelo; as peças
visuais da T03 (`status-choice`, `meaning-field`, `word-notices`) saem depois do protótipo.

Protótipo (24/12/2026): seções "Entrega 2.2" aprovadas. Botão, campo, chip, controle segmentado, passos do cadastro e menu usam as peças que o app já tem, mesmo onde o protótipo desenhou outro contorno;
não se cria o token `--line`. Vale do protótipo: disposição, textos, os sublinhados por status (nova contínuo, aprendendo tracejado, ignorada pontilhado) e a frase atual com contorno e fundo neutro quando há cores.
