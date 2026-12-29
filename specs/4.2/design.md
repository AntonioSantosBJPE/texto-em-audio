# 4.2: design técnico
Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00, sem código. Desvio depois da aprovação se relata antes de fazer e volta para
cá no mesmo commit.

## 1. Estado
| O quê | Onde | Observação |
|---|---|---|
| Frase com a tela aberta | URL `frase`, **sempre explícita, inclusive `frase=1`** | "sem `frase`" passa a significar só "retomar" |
| Última frase vista | tabela `unravel_position` | uma linha por variante |
| Ainda não confirmada | fila do aparelho `tea.position-queue.v1.<userId>` | um item por variante |
| Último envio desta aba | `Map` na memória da própria fila, por conta e variante | cobre o item entregue depois de a leitura ter saído |
| Aviso "Continuando" | `useState` na `Session` | some em qualquer `goTo` e no fim |
| Escolha, falha e conflito do fim | `useState` no painel de fim | fase vem de `text.phase` (consulta do estudo) |

Primeira frase: hoje `sentenceParam` (`domain/study.ts:69`) a omite, e `useCanonicalSearch` (`use-canonical-search.ts:69`) apagaria `frase=1`.
`sentenceParam` sai; `goTo` (`unravel-page.tsx:98`) e o canônico (`:288`) escrevem `index + 1`. "Começar do início" e "Ver de novo" são `goTo(0)` (vão
a `?frase=1` e gravam a frase 1). Trocar de variante ou de modo (`mode-switch.tsx:25`) navega sem `frase` e retoma a da variante. Links com `frase`
seguem iguais. Nenhum link do app manda `frase` hoje. Variante desconhecida na URL continua ignorando `frase` (`domain/study.ts:60`) e retoma a
primeira. `useCanonicalSearch` passa a navegar com `resetScroll: false`: agora roda em toda abertura, e sem isso a lista ao lado perde a rolagem até a
frase atual (mesmo motivo de `unravel-page.tsx:110`).

## 2. Servidor e dados
**Tabela** `unravel_position` (`db/schema/unravel-position.ts`, migração 0019, só acrescenta):

- `variant_id` uuid PK → `text_variant` **cascade**; `user_id` uuid not null → `user` cascade;
- `sentence_id` uuid **nulo** → `sentence` **set null**, com índice; `seen_at` timestamptz not null (hora do aparelho).

Não é evento: não entra em `textHasEvents` (`texts.ts:588`) nem tem chave para `text`; apagar o texto leva a linha pela variante. Apagar a variante
apaga a linha; apagar a frase deixa `sentence_id` nulo (abre na primeira, D7). Salvar só apaga frases que saíram (`texts.ts:420-427`): dividir
conserva o ID da primeira parte e mover conserva o ID; juntar apaga a de baixo, e a posição nela volta à primeira. **Fim** = `sentence_id` nulo
**com** `seen_at`: a linha fica, então envio atrasado não ressuscita posição.

**Gravação** `server/study/unravel-position.ts`, por `recordUnravelPosition` (POST, `authed`, em `study.server.ts`): entrada `{ userId, textId,
variantId, sentenceId: uuid | null, seenAt }` → `{ status: 'recorded' | 'rejected' | 'wrong_account' }`, na ordem de `study-session.ts:30`.

1. `userId` diferente do da sessão → `wrong_account`; `seenAt` mais de 5 min à frente → `rejected`.
2. Transação com `lockUser` (a mesma de salvar e apagar): a frase não some entre conferir e gravar.
3. Um só `insert … select` de `text_variant` + `text` (dono, `textId`), exigindo frase nula ou da variante, com `on conflict (variant_id) do update …
   where excluded.seen_at > unravel_position.seen_at and user_id = excluded.user_id`.
4. Texto, variante ou frase inexistente ou alheio: nenhuma linha e **`recorded`** (a fila solta; nada é revelado nem emperra). Igual ou mais antigo:
   nada muda, `recorded`.

**Leitura**: `leftJoin` de `unravel_position` (filtrada por `user_id`) na consulta das variantes de `readStudyText` (`study.ts:38-48`), sem ida a
mais. `StudyVariant.savedPosition: { sentenceId: string | null; seenAt: string } | null`. Detalhe, Praticar e Dominar usam a mesma consulta e ignoram
o campo. A entrega **não** invalida a consulta (seria uma releitura por frase): o loader já busca com `staleTime: 0` (`queries.ts:16`) e a fila cobre
o que estiver a caminho.

**Novo → Praticando** (estende `changePhase`, `phase-change.ts:200`): campo opcional `unraveling: { id }`. `changePhaseInput` (`schemas.ts:115`)
aceita `new → practicing` **só** com ele, e ele **só** nesse par, com avaliação. Mesma transação: confere `fase atual = new`, grava o `update` para
`practicing` e os dois eventos (`new → unraveling` sem avaliação, com `unraveling.id`; `unraveling → practicing` com a avaliação, com `id`). Reenvio:
`id` já gravado → `recorded`; como entram juntos, nada duplica. ID tomado em qualquer dos dois desfaz tudo (`IdTakenElsewhere`). Ordem: o histórico
ordena por `received_at` e depois `id` (`study.ts:100`; os carimbos, por `changed_at, received_at`, `achievements.ts:51`). A primeira passagem recebe
`received_at = now − 1 ms`, sem depender da ordem dos IDs.

## 3. Peças
- `domain/study.ts`: `resumeSentenceIndex(sentenceIds, saved, local)` → índice do mais novo por `seenAt`; nulo, ausente ou frase que não existe → 0.
- `shared/listen/position-queue.ts` (novo): `DeviceQueue` (`device-queue.ts:88`) com `id = variantId`, `merge = (_, incoming) => incoming` (a última
  escrita no aparelho é a última vista, mesmo se o relógio voltar), `ageOf` por `seenAt`; `put` também guarda no `Map`; `latest(variantId)` = o mais
  novo entre `Map` e `items()`. Singleton como `study-queue.ts`; `configure` e `useDeviceQueue` em `_authed.tsx:28-34,133`, envio com `keepalive`. A
  base não muda. Os itens ficam na chave da conta, como nas outras filas. Conferir o teto do pacote no build.
- `features/study/use-unravel-position.ts` (novo): resolve o índice quando a URL não tem `frase`, grava e diz se está pronto. `ready` =
  `useSyncExternalStore(nada, () => true, () => false)`.
- `UnravelPage` (`unravel-page.tsx:271-304`): com `frase`, manda a URL; sem, o hook. **Canônico e gravação só com `ready`**. `Session` recebe
  `resumed` (abriu sem `frase`); aviso = `resumed && índice > 0`, acima da frase (`role="status"`, como no protótipo); "Começar do início" é o `again`
  de `:154` (foco em "Ouvir").
- Gravação: um efeito por `(sentence.id, ended)`, inclusive ao abrir: `put` da frase, ou nulo no fim, com `seenAt` agora. Cobre botões, setas, lista,
  voltar do fim e escolher no fim a mesma frase.
- `features/study/assessment-choice.tsx` (extraído de `phase-dialog.tsx:97-140`): pergunta + radios nativos (`AssessmentChoice`, com a opção só visual
  `compact` do protótipo) e `PhaseFailure` (alerta com `RetryButton`). `PhaseDialog` passa a usá-los sem mudar o que mostra.
- `use-phase-change.ts:237`: `change(from, to, avaliação, { throughUnraveling })`; a tentativa (`:244`) guarda os dois IDs.
- `features/study/unravel-end.tsx` substitui `EndPanel` (`unravel-parts.tsx:272`). `usePhaseChange` mora **dentro dele**: sair do painel ("Ver de
  novo", ←, outra tela) faz a resposta voltar `null` e não navega sozinha.

| Situação (variante, fase) | Ações (além de "Ver de novo" e "Voltar ao texto") |
|---|---|
| sem áudio, qualquer fase | "Ir para Praticar" desligado, motivo, "Enviar áudio" (mesmo destino de `phase-card.tsx:95`) |
| `new` ou `unraveling` | "Quanto você entende lendo?", "Mudar para Praticar", "Praticar sem mudar a fase" |
| `practicing` ou adiante | "Ir para Praticar" |

- Ir ao Praticar: `replace: true, state: true`, mesma variante, como o seletor de modos: a origem (`history-state.ts:21`) segue e o Voltar sai para o
  Detalhe. Tempo de estudo: nada novo (`use-study-time.ts:11` entrega e o Praticar abre outra).
- Durante o envio o painel segura a fase de quando se tocou (como `panelFrom`): a invalidação de `use-phase-change.ts:255` traz `practicing` antes de
  navegar. Conflito: mostra "A fase mudou em outra aba." e as ações da fase já relida. `not-found`: a releitura troca a tela por "Texto não
  encontrado".
- Teclado: no fim, `useFocusKeys` (`unravel-page.tsx:146`) liga **só** `arrowleft`. Hoje Espaço é engolido (`use-focus-keys.ts:53`) e não marcaria nem
  acionaria nada. Nos radios as teclas já não valem (`keys-blocked.ts:9`): setas e Espaço são do grupo.
- Foco: abrir o painel → título (`:87`); falha → fica no botão (usa `aria-disabled`); conflito → título.

## 4. Concorrência
- Avançar depressa: um envio por vez; os intermediários se fundem na fila e o próximo leva o mais recente (`device-queue.ts:208-216`). Seta segurada
  conta uma vez (`use-focus-keys.ts:55`). Sem atraso artificial.
- Sair logo depois ou fechar a aba: o item já está no `localStorage` e o envio usa `keepalive`.
- Rede fora: fica na fila (reenvio ao voltar a rede, a cada 30 s e ao abrir); sem aviso. `rejected` é pulado, não trava.
- Duas abas: a mesma fila; o servidor é idempotente e só aceita `seen_at` maior. Aba antiga que grava frase apagada é descartada.
- Dois aparelhos: vence o `seen_at` maior; na tela aberta manda a URL (D2). Recarregar uma aba antiga com `frase` é ver aquela frase agora, e ela
  passa a ser a salva.
- Retomar no mesmo aparelho: `resumeSentenceIndex` compara servidor, fila e `Map` pelo horário.
  - **Navegação interna**: a fila já existe; a frase sai certa no primeiro desenho.
  - **Abertura direta**: o HTML do servidor traz a posição salva (certa sem pendência). Na hidratação vale o mesmo valor (`ready` falso, sem
    divergência); em seguida, se a fila tiver item mais novo, a tela troca uma vez. Essa troca só existe com envio pendente. Nada é gravado nem
    escrito na URL antes disso, para o valor do servidor não passar por cima.
- Salvar o texto em outra aba: trava do usuário; frase apagada antes → descarte; depois → `set null`.
- Sair no meio da mudança de fase: o servidor conclui ou não; a tela não navega sozinha; reabrir mostra a fase real.

## 5. Testes por critério
| Critério | Prova |
|---|---|
| C-01, C-02, C-03, C-04 | novo `e2e/desvendar-posicao.e2e.ts` (retomar por Hoje e Detalhe, outro contexto, `frase=1` vence, recarregar, fim, "Começar do início"), com frase que não é a primeira nem a última |
| C-05, C-07, C-08 | novo `server/study/unravel-position.db.test.ts` (atrasado vs. novo e vs. fim, reenvio, futuro, outra conta, dois usuários; dividir, mover, apagar frase, variante, texto; `savedPosition` na leitura) |
| C-06 | mesmo e2e: com `setOffline`, avançar e ver o item esperar, voltar a rede e conferir o banco; com só a gravação abortada, sair, reabrir na frase da fila e liberar. `position-queue.dom.test` (último vence, troca de conta, `Map`, descarte solta) |
| retomada | `domain/study.test.ts`; `desvendar.dom.test.tsx` (aviso, hidratação sem gravar o valor do servidor, `frase` sempre na URL) |
| C-09, C-10 | novo `e2e/desvendar-fim.e2e.ts`; `phase-change.db.test.ts` (duas passagens, ordem, reenvio, conflito, ID tomado sem meia gravação); `schemas.test.ts` |
| C-11, C-12 | novo `unravel-end.dom.test.tsx` (quatro estados, falha, conflito, resposta depois de sair, teclas, foco, axe); `phase-dialog.dom.test.tsx` segue verde sem mudar; e2e de teclado em `desvendar-foco`, axe e capturas em `desvendar-axe` (1280/390, claro/escuro) |

Existentes que mudam (verificado por busca; rodar os arquivos):

- `e2e/desvendar.e2e.ts`: `:36` (URL sem `frase`), `:56`, `:134`, `:140` (`{}` vira `{ frase: '1' }`); `:80-110` e `:112` passam a ver o POST da
  posição (manter a prova de que nenhuma resposta traz texto nem e-mail; liberar a falha no console).
- `e2e/desvendar-abas.e2e.ts:66`; `desvendar-foco`, `-audio`, `-axe`, `-200`, `detalhe-caminhos`, `shell`; e os que abrem o Desvendar duas vezes e
  contam com a primeira frase (`cards`, `tempo-estudo`, `leitura-cores`).
- `desvendar.dom.test.tsx` `:204-258` (contrato da URL) e o mock da server function nova em quem monta a tela; `domain/study.test.ts`
  (`sentenceParam`); fixtures de `StudyVariant` ganham `savedPosition: null`.

## 6. Fora do desenho
Sem rede nenhuma a tela não reabre (o loader busca o texto). Fechar a aba com envio em voo: a frase vista depois só sai na próxima abertura
do aparelho. Depois do fim, voltar pelo histórico ou recarregar uma entrada com `frase` grava essa frase (D2, D4). Relógio atrasado perde para
o outro aparelho (D5). Sem `created_at`/`updated_at`: não é tabela de cadastro.

## 7. Decisões para o dono
**Texto proposto para `arquitetura.md`** (§2 e §4 autorizados com D1; §5 não):

- §2, "Tabelas do MVP": "`unravel_position` (4.2): `variant_id` (chave), `user_id`, `sentence_id` (vazio depois do fim ou com a frase apagada),
  `seen_at` (hora do aparelho). Uma linha por variante; não é evento e não impede apagar o texto."
- §4, linha nova: "| Última frase vista no Desvendar (vale só sem `frase` na URL) | servidor; no aparelho, a fila do que falta enviar |"
- §5, em "Gravação": "A posição do Desvendar não é evento: o servidor guarda só a vista por último, pela hora do aparelho, com a mesma recusa de 5
  min; a fila do aparelho guarda uma por variante."

Frases da arquitetura que o desenho estende: §4 "Cada tipo de estado tem um lugar só" (a posição fica na URL com a tela aberta e no servidor fora
dela) e "Atualização otimista só no contador de escutas, nos ajustes e nas palavras" (a fila passa a valer sobre o servidor também na posição).

1. **§5**: incluir a frase acima? Recomendo sim; a spec já diz que a entrega cumpre a §5.
2. **Otimista na posição** (§4): decorre da D6; recomendo aceitar, com o texto da linha nova da §4.
3. **C-06**: "reabrir" se prova com só o envio da posição falhando, porque sem rede nenhuma o app não abre o texto. Recomendo aceitar, sem leitura
   offline nesta entrega.

## Revisão do orquestrador
<pendente>
