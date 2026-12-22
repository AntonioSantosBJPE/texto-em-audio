# 1.11b: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00 pelo implementador, sem código; revisado pelo
orquestrador antes da T01. É o guia das tarefas: cada uma cita a seção que segue. Desvio depois da aprovação se relata
antes de fazer e volta para cá no mesmo commit.

## 1. Estado

| O que | Onde mora |
|---|---|
| Hidratado (login) | `useHydrated()` do roteador |
| Edição de frase ainda não aplicada | campo `sentenceDraft` do formulário (`EditorValues`): `{ variantKey, sentenceKey, text } \| null` |
| Último documento lido (texto apagado) | `useRef` em `TextEditorPage`, por `session.id` |
| Conferência de sessão em andamento | módulo `features/auth/session-check.ts` (uma por vez; só no navegador) |
| Usuário confirmado | `shared/lib/confirmed-user.ts`, ganha `forgetUser()` |

Nada novo no servidor, no Query, na URL ou no localStorage.

## 2. Servidor e dados

Sem tabela, migração ou server function nova. Contratos iguais.

### Pool e storage (C-03, C-04; T03)

- `server/db/pool.ts` (novo, sem `env`, para o teste usar): `createPool(url, overrides?)`. `client.ts` passa a chamá-lo.
  - `connectionTimeoutMillis: 5_000`, `statement_timeout: 15_000`, `query_timeout: 20_000`, `keepAlive: true`.
  - `statement_timeout` cabe: o servidor cancela consulta presa e espera de trava (`lockUser`), e a conexão segue boa;
    `query_timeout`, maior, cobre o banco que não responde. A migração usa pool próprio (`scripts/migrate.ts`) e fica fora.
  - `pool.on('error', …)` registra `db.idle_error`. **Também** `pool.on('connect', (c) => c.on('error', …))`: o `pg-pool`
    tira o ouvinte da conexão emprestada, e uma queda entre duas consultas de uma transação derrubaria o processo.
- `s3-storage.ts`: o objeto de opções vai direto no `S3Client`, sem importar `@smithy` (a versão instalada faz
  `NodeHttpHandler.create(config.requestHandler)`):
  `requestHandler: { connectionTimeout: 5_000, requestTimeout: 15_000, throwOnRequestTimeout: true }`, `maxAttempts: 2`.
  Sem `throwOnRequestTimeout` o prazo só avisa. `S3StorageConfig` ganha `timeouts?` opcional para o teste usar prazos curtos.
  O pior caso é de uns 30 s por chamada.
- `server/log.ts` (novo): `logEvent(level, event, fields)`, o JSON em `stderr` que `removeAudioFiles` já escreve à mão.
  Usado por: `audio.remove_failed`, `audio.cleanup_failed` (o `catch` vazio de `startUpload`), `db.idle_error`,
  `serverfn.failed`. Os campos nunca levam `error.message` de banco cru.

### Erro genérico (C-05; T03)

- `server/errors/client-error.ts` (novo, puro): `toClientError(error): { pass: true } | { pass: false, log }`.
  - Passam intactos: `Response` (o 401 do `authed`), `isRedirect`, `isNotFound` e o erro de validação. O Start lança a
    validação como `Error` comum com a lista de issues em JSON na mensagem (`execValidator`); reconhece-se por essa forma
    (vetor não vazio de objetos com `message` texto e `code` texto). O teste usa uma server function real com `validator`,
    para cair se o Start mudar o formato.
  - Todo o resto vira `new Error('Falha no servidor')`.
  - Log (`describeError`, em `server/log.ts`, o mesmo do `db.idle_error` e do `audio.cleanup_failed`): `name`; de
    `DrizzleQueryError`, o `query` (com `$1`, sem `params`) e do `cause` `code`, `constraint`, `table`, `column` e a
    mensagem. Toda mensagem passa por `maskText`: corta `params:` em diante, troca qualquer `esquema://…` e os trechos entre
    aspas por `?`. A pilha perde a mensagem (que pode ter linhas iguais às da pilha) antes de ficar só com as linhas
    `    at …`; sem achar a mensagem nela, a pilha não vai.
- `features/security/function-middleware.server.ts` (novo): `serverFnGuard = createMiddleware({ type: 'function' })`,
  registrado em `start.ts` como `functionMiddleware: [serverFnGuard]`. Sendo global, envolve `authed`, `validator` e
  handler, inclusive `getSessionUser` e as chamadas do SSR (o `__executeServer` roda a mesma cadeia), então o que o
  `dehydrate` leva ao HTML já é genérico. O `.client` do mesmo middleware é o da seção de sessão (C-14).
  Como `csrf` e `browserHeaders`, entra na lista de exceções de `scripts/check-server-fns.ts`, com o motivo (§6).
- Nenhum cliente ou teste lê o texto do erro hoje: as telas mostram mensagem própria.
- Better Auth (`create-auth.ts`): a resposta não leva SQL, mas o log dele levava token e e-mail. `logger.log` manda a
  mensagem (mascarada) e os erros (`describeError`) ao `logEvent`, descartando os demais argumentos. Na 1.7.29 o roteador
  do `better-call` ainda faz `console.error` do erro inteiro quando o `onError` devolve sem resposta: `onAPIError.throw`
  faz o erro subir até o `handler` embrulhado, que loga `auth.request_failed` e responde 500. Os outros `console` do pacote
  são o do próprio logger (substituído), avisos de texto fixo e o `debugLogs` do adaptador (desligado).

### Fase da escuta (C-13; T04)

`recordListen` continua uma instrução só (`insert … select … on conflict do nothing`); no lugar de `t.phase`:

```
coalesce(
  (select to_phase from phase_change p where p.text_id = t.id and p.changed_at <= :listened
   order by p.changed_at desc, p.received_at desc, p.id desc limit 1),
  (select from_phase from phase_change p where p.text_id = t.id and p.changed_at > :listened
   order by p.changed_at asc, p.received_at asc, p.id asc limit 1),
  t.phase)
```

- Empate `changed_at = listened_at`: vale a fase nova. Duas mudanças no mesmo instante: desempata `received_at`, depois `id`.
- Texto com fase e sem `phase_change` (seed, dado antigo): cai em `t.phase`. O `user_id` já está garantido por `t`.
- Reenvio não altera (`on conflict`). Escutas já gravadas ficam como estão.

## 3. Peças

### Login (C-01; T01) — `login-form.tsx`

- `<form method="post">` (cinto de segurança: nunca GET com senha na URL) e botão `disabled={!hydrated || submitting}`.
  Botão padrão desligado também barra o Enter.
- `useLayoutEffect` de montagem lê os dois campos do DOM (ref do form) e faz `setFieldValue` do que não estiver vazio.
  Tem de ser antes do primeiro redesenho, senão o input controlado volta a `''`.

### Entrada (C-02; T02)

- `domain/texts.ts`: `normalizeTranslation` passa a
  `raw.replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? ' ' : run)).trim()`: mesmo resultado, linear.
- `features/texts/schemas.ts`: um ajudante local `raw(max, message)` = `z.string().max(rawMax(max), message).pipe(…)`, com
  `rawMax = max * 2 + 1000`. O `pipe` não roda a normalização quando o limite cru falha (conferido no Zod instalado).
  Aplicado em: `translation`, `note`, `fullTranslation`, `original` (hoje sem limite por frase; cru de
  `TEXT_MAX_PER_VARIANT`, mensagem dos 20 mil), `title`, `label`, `sourceUrl`, `notes` (já não normaliza) e cada tag.
  Mensagens: a do limite de sempre; no `sourceUrl`, a do endereço; na tag, "Tag inválida." (a tela normaliza antes e nunca a vê).
- Vetores (`tags`, `sentences`, `variants`): conferido que o Zod instalado não processa os elementos de um vetor acima do
  `.max` nem roda o `superRefine`. Nada muda; entra um teste.
- Conferidas e sem mudança: `normalizeTag` e `normalizeSourceUrl` (lineares ou já limitadas), busca e `textIdInput`
  (`.max` antes de normalizar), `fileName`, login.
- Muda de comportamento, aceito por D4: valor com mais espaços em volta que a folga passa a ser recusado.

### Player (C-07 a C-09; T05) — `player-engine.ts`

- **C-07** `handleFailure`: ao decidir renovar, `pendingSeekMs = position`, `metadataReady = false`, `playedFromMs = null`.
  Assim `seekTo`, trecho e sessão feitos na espera gravam em `pendingSeekMs`. Na resposta usar o **estado atual**:
  `attach(item, this.pendingSeekMs ?? position, this.wantsPlay)`; o mesmo no ramo "áudio apagado" (`wantsPlay`) e no de
  falha (`fail(this.pendingSeekMs ?? position)`). `pause()` e `resume()` não mudam.
- **C-08** `onPause` vale quando `element.paused`, `item !== null` e o estado é `playing`, ou `loading` com `wantsPlay`.
  Proteção contra a pausa do próprio motor (no navegador o evento chega depois): ao trocar a fonte com a URL em mãos,
  `play()` já deixou `paused` falso; esperando a URL, `item` é `null`; `fail`, `openSession`, fim do trecho e limite já
  saíram de `loading`. `endingClip` e `ended` continuam.
- **C-09** `next`/`previous` deixam de exigir `item`; barram só `empty` e `missing`.
  - Sem `item`, se nenhum outro da fila existir, recarregam o atual (pelo id, na posição que sobrou); sem ele,
    `settleMissing`. Com `item`, como hoje.
  - `previous` com 3 s ou mais, ou no primeiro, sem URL: recarrega o atual de 0 (`loadAt` com URL nova), pois `seekTo`
    não age sem fonte e a carga pendente guarda o ponto antigo. Vale também para a faixa falha que ainda tem item (a URL
    dele não serve e `seekTo` não age em `failed`).
  - A recarga do "próximo" mantém o ponto e a intenção de tocar de antes.
  - Os botões (mini-player, Media Session, Ouvir) já dependem só de `canGoNext`.

### Editor (C-10 a C-12; T06)

- **C-10** `TextEditorPage`: guarda o último `found` desta abertura. Se a releitura der `not-found` e há guardado, segue
  montando o `TextEditor` com ele e passa `removed`; `useTextEditor` faz `dispatch({ type: 'deleted' })` num efeito (o
  aviso, o Salvar desligado e a pergunta ao sair já existem). Sem guardado, `NotFound` como hoje.
- **C-11** `TextEditorPage`: `stillHere()` compara `router.history.location.pathname` com a tela desta abertura
  (`/textos/novo` ou `/textos/<id>/editar`). `afterSave` (antes de cada `goStep`, também no `then`), `finish` (antes de
  `dirty.current = false` e de navegar) e `changeMarking(false)` (usa `history.back`) só agem se `true`. A gravação segue
  atualizando o cache e o player (D7). Vale também na janela entre "Sair sem salvar" e a desmontagem (loader pendente),
  que um "está montado?" não cobre. Além da URL, um ref guarda a abertura em tela (`null` ao desmontar), para quem saiu
  e abriu "Novo texto" de novo (mesma URL) não ser puxado. `changeMarking(true)` (abrir a marcação) também passa por
  `stillHere()`, assim como a URL da aba de variante (`changeVariant`): a variante nova ganha ID na resposta e o efeito
  reescrevia a URL.
  O ref é gravado em `useLayoutEffect`: a limpeza da URL na abertura (`?modo=marcar` sem o que marcar, `?variante=`
  inexistente) sai de um efeito do filho, que roda antes dos `useEffect` do pai.
- **C-12** o rascunho sobe para o formulário, como o `tagDraft`:
  - `editor-model.ts`: `sentenceDraft` em `EditorValues` e `withPendingSentence(values)` (aplica `editAt`; texto vazio
    mantém o original, como hoje), no molde de `withPendingTag`.
  - `useTextEditor`: `save()` aplica as duas pendências antes de validar e limpa o rascunho. `dirty` exposto =
    `meta.dirty` **ou** rascunho diferente do original (via `useStore`), e é ele que vai para `onDirtyChange`, "Próximo",
    "Concluir", o rótulo de status e o efeito que aceita revisão nova do servidor (senão ela apagaria o rascunho).
    Digitar soma em `edits.current`, para a resposta no ar não se dizer limpa. Cancelar zera o rascunho e não suja.
  - `SentenceList`/`SentenceRow`: a linha em edição é a do rascunho (não mais o `useState`), e sobrevive a trocar de passo
    ou de aba. "Nova variante" com cópia também aplica antes. A lista recebe só a chave e funções estáveis (textarea segue não controlada, `defaultValue` do rascunho),
    para digitar não redesenhar as linhas. Abrir outra frase, "Editar texto completo" e dividir de novo aplicam antes.
    "Aplicar"/Enter aplicam; "Cancelar"/Esc descartam.
  - Aplicar com texto alterado marca a mudança (`markEdited`), para um Salvar que falha não deixar a tela "limpa". Só a
    edição recém-aberta puxa o foco; a que volta junto com o passo, não.

### Sessão sem espera (C-14; T07)

- `features/auth/session-check.ts` (novo): `configureSessionCheck({ currentHref, goToLogin, reload, onExpired })`,
  registrado pela casca num efeito (como `configurePlayer`), e `confirmSession(): Promise<void>`, uma por vez (quem chama
  durante uma recebe a mesma promessa). Lê `getSessionUser()`:
  - erro de rede ou de servidor: nada (a tela fica; a próxima troca confere de novo);
  - `null`: `onExpired()` (`player.sessionExpired()`) e
    `navigate` para `/login?redirect=<href lido agora, na chegada da resposta>`; se já está em `/login`, nada. O
    `forgetUser()` só vem depois, se a ida se concluiu. A navegação barrada deixa a promessa do roteador pendente, então a
    conferência também termina pelo aviso de recusa (`shared/lib/leave-refused.ts`, chamado pelo `LeaveGuard` no
    "Continuar editando"): nenhuma leitura fica pendurada. Quem já escolheu "Sair sem salvar" não é perguntado de novo pela
    ida ao login que vier enquanto a tela de destino carrega;
  - as leituras observadas pelo editor (texto e áudios) não tentam de novo um 401 (`shared/lib/query-retry.ts`): cada
    tentativa conferiria a sessão e a pergunta voltaria sozinha;
  - outro `id`: `reload()`, que a casca registra como `location.reload()`. Sem `queryClient.clear()`: a recarga já
    descarta a memória toda, e limpar com consulta no ar joga `CancelledError` no console (visto em `player-lifecycle`). Recarregar refaz tudo para a conta nova, sem
    sobrar estado de componente, fila ou player da anterior;
  - mesmo `id`: `rememberUser` (nome pode ter mudado).
- `_authed.beforeLoad`: mesma tela, como hoje. Com `known !== null` **e os pedaços (chunks) das rotas de destino na
  memória**, `void confirmSession()` (sem esperar) e devolve `known`. Senão (primeira carga, volta do login, tela por
  carregar), espera o `getSessionUser()` como na `main`: erro aparece no `AppError`; sem sessão, `forgetUser()` e
  redirecionamento (a troca já passou pelo `LeaveGuard`); outra conta recarrega. O SSR não muda.
  - Por quê: o `lazyRouteComponent` não lança quando o `import()` falha, guarda o erro e, no desenho, chama
    `window.location.reload()` (uma vez por mensagem, `sessionStorage`). Com a rede ou o servidor fora isso tira a pessoa
    do app. A conferência falha antes e a troca para por ali.
  - `shared/lib/route-chunks.ts`, só API pública: `route.options.<componente>.preload` some depois de o pedaço chegar;
    `router.routesById` e `router.getMatchedRoutes`. No ócio, depois de a casca montar, carrega `component` e
    `errorComponent` (e os demais) das telas do menu e dos pais delas, para o caso comum não esperar. As outras telas
    esperam a conferência enquanto algum pedaço delas não tiver chegado (inclusive o `errorComponent`).
  - Toda rota com `errorComponent` e sem `pendingComponent` leva `wrapInSuspense: true` (`_authed`, `textos.novo`,
    `textos.$textId.editar`). O roteador só embrulha a rota em `Suspense` enquanto o `errorComponent` lazy tem `preload`
    (`Match.tsx`); carregado o pedaço, a fronteira sumia na renderização seguinte, o editor era remontado, o digitado se
    perdia e o 401 levava ao login sem perguntar. `src/routes/route-suspense.dom.test.tsx` cobra rotas novas.
  - Limite: um pedaço que falhou no ócio pode ficar guardado como falho pelo navegador; a tela dele espera a conferência
    e, com o servidor de volta, o roteador recarrega uma vez.
- **401 do loader antes da conferência:** o `.client` do `serverFnGuard`, só em chamadas **GET** (leituras), ao receber
  `Response` 401 faz `await confirmSession()` e relança. Se a sessão caiu, a navegação ao login já substituiu a carga
  pendente, e o erro dela não chega a `errorComponent`: não há tela de erro genérica (o teste tem de provar). O registro da casca só acontece no
  navegador; sem ele (SSR, `/login`) o erro passa direto. `getSessionUser` não dá 401, então não há recursão. As escritas
  (POST, filas do aparelho, Salvar) ficam como hoje: falha na própria tela, sem arrancar a pessoa de um editor.
- Com C-05: o 401 atravessa o `.server` intacto; erro do `getSessionUser` chega genérico e é tratado como "não sei".
- **Defeito conhecido do backlog** (falha da sessão mostra erro sem menu): o desenho o resolve na troca de tela dentro do
  app, porque a casca já não depende da resposta e a falha passa a ser a da tela, dentro da casca. Na primeira carga com o
  servidor fora continua o `AppError`. O `backlog.md` é do dono: o orquestrador decide se anota.

## 4. Concorrência

| Situação | O que o desenho garante |
|---|---|
| Várias trocas de tela com a conferência pendente | Uma conferência só; o destino do login é a tela da hora da resposta. |
| Conta trocada em outra aba | Antes da resposta o servidor já filtra pela sessão nova; na resposta, recarrega. Escritas seguem barradas por `wrong_account`. |
| Sessão vencida com editor sujo | A ida ao login passa sempre pelo `LeaveGuard`: a pessoa vê "Sair sem salvar?" e pode copiar antes. Ficando, o usuário segue confirmado (a troca não espera nem redireciona por cima do aviso), a conferência termina como recusada e a próxima pergunta de novo. |
| Conta trocada com editor sujo | O `reload` passa pelo aviso do navegador (`beforeunload`). |
| Pausar, buscar ou trocar de faixa durante a renovação | `generation`/`attempt` descartam resposta velha; o resto vale pelo estado atual. |
| Pausa do sistema no carregamento | Fica pausado; o `play()` pendente é abortado e a renovação em curso respeita `wantsPlay`. |
| Sair durante um Salvar | O servidor grava; a resposta atualiza o cache e não navega. |
| Releitura com texto apagado | O digitado fica; nada é enviado. |
| Escuta enviada tarde | A fase é a do horário em que foi ouvida. |
| Rede ou servidor fora | Nenhuma troca de tela recarrega a página. Tela com os pedaços na memória abre e mostra a própria falha; sem eles, a falha é a do app (`AppError`), como na `main`. |

## 5. Testes por critério

Cada correção começa pelo teste que falha. Uma suíte por vez, `VITEST_MAX_WORKERS=6 nice -n 19`.

| C | Arquivos | Prova |
|---|---|---|
| 01 | `e2e/login.e2e.ts` | Scripts retidos: botão desligado, preenche, Enter; URL sem `email`/`password`; solta; envia sem redigitar e entra. |
| 02 | `domain/texts.test.ts`, `features/texts/schemas.test.ts` | Mesmo resultado da regex antiga numa tabela; 1 MB de espaços < 100 ms; cada campo acima do cru recusado com a mensagem de sempre; vetor grande não normaliza. |
| 03 | `server/db/pool.db.test.ts` (novo, pool próprio) | `pg_terminate_backend` na conexão ociosa e na emprestada entre consultas; a consulta seguinte responde. Sem o ouvinte o Vitest acusa a exceção. |
| 04 | `server/db/pool.db.test.ts`, `server/storage/s3-storage.test.ts` | Servidor TCP mudo: conexão do banco e `head` falham no prazo curto; `pg_sleep` estoura o `statement_timeout`. |
| 05 | `server/errors/client-error.test.ts`, `features/security/function-middleware.test.ts` | `DrizzleQueryError` vira genérico e o log não tem os valores; `redirect`, `notFound`, 401 e validação (server function real) intactos. |
| 07, 08 | `shared/audio/player-engine.test.ts` ou `player-lifecycle.test.ts` | Resposta retida: pausa continua pausado; busca vale; pausa externa em `loading`; pausa atrasada do próprio motor (emitida com `paused` falso) não pausa. O `player-test-kit` já permite emitir. |
| 09 | `shared/audio/player-queue.test.ts` | Carregando e falho: próximo, anterior (antes e depois de 3 s, e no primeiro). |
| 10, 11 | `e2e/cadastro.e2e.ts` | Apaga por outra página e devolve o foco; resposta do `saveText` retida, "Sair sem salvar", solta: URL e histórico intactos (primeiro Salvar e "Concluir"). |
| 12 | `features/texts/sentences.dom.test.tsx`, `editor-model.test.ts` | Salvar inclui; abrir outra aplica; sair pergunta; Cancelar descarta e não suja; troca de passo mantém. |
| 13 | `server/study/listen.db.test.ts` | Antes, entre, depois, no instante exato, sem mudança e reenvio. |
| 14 | `e2e/login.e2e.ts` (com `e2e/support/session.ts`), `routes/_authed.dom.test.tsx`, `features/auth/session-check.test.ts`, `features/security/function-middleware.test.ts` | Conferência retida: a tela troca; sessão apagada no banco leva ao login e volta à tela; outra conta recarrega sem dado da anterior; 401 do loader antes da conferência não mostra erro genérico; rede fora não derruba. |

- Afetados por T07: `_authed.dom.test.tsx` (o redirecionamento passa a ser assíncrono; "com o servidor fora" ganha a troca
  de rota) e os e2e que contam chamadas ("a 1ª é a sessão": `*-falha`, `lista`, `dominar`, `praticar-escuta`). A
  conferência continua saindo antes da leitura, mas rodar todos os `*-falha` e `shell` na T07 e ajustar pelo conteúdo do
  pedido, não por espera. Em `lista`, "sem rede já na chamada da sessão" passa a esperar o erro
  da própria lista, com o menu (é o efeito descrito em "Defeito conhecido"). A tabela de `testing.md` manda `login`, `cadastro`, `shell`, `ouvir-escuta`.

### C-06 (T08)

O `h1` com o título existe no Detalhe **e** nas telas de modo (`FocusHeading`) e no editor nos passos 2 e 3 (`StepTitle`);
a URL muda antes de a tela trocar. Então a espera passa na tela velha. Correção: ajudante em `e2e/support` que espera a
URL do Detalhe, o título e **nenhum** link "Voltar ao texto" (só existe nos modos); vindo do editor, também o botão do
rodapé sumido ("Concluir" ou "Próximo: …"). Causa reproduzida segurando o `getStudyText` do Detalhe: a espera antiga passa com o Desvendar montado.

Mesma ambiguidade: `desvendar-audio` (:97-103 e :151-152), `dominar-audio` (:51, :65, :85), `praticar-audio` (:49, :66),
`desvendar-foco` (:229), `desvendar` (:154), `praticar-falha` (:67) e `desvendar-falha` (:85) (a URL sozinha não prova a
troca), `audio` (:61, :73, vindo do editor), `detalhe-caminhos` (:108, vindo do editor), `detalhe-variantes`
(:128, idem), e mais um caso em `desvendar-audio` (:193) e em `desvendar` (:76), `detalhe-praticar` (:60, sentido Detalhe → modo: esperar o link "Voltar ao
texto"). Na T08, repassar os `getByRole('heading', …, level: 1)` de título logo após um clique (`detalhe-caminhos`,
`dominar-fechamento`).

## 6. Fora do desenho

- Limite do corpo do pedido (parse do JSON antes do Zod): proxy, 1.12.
- Transação com o banco morto no meio: o `query_timeout` vale por consulta, então o `rollback` pode somar mais um prazo.
- Relógio do aparelho errado desloca a fase derivada; é o mesmo horário que já ordena os eventos.
- Resposta de Salvar que chega com a pergunta "Sair sem salvar?" ainda aberta age como hoje: D7 vale depois da escolha.
- Logs com pino: 1.12; `logEvent` é o ponto de troca.

## 7. Decisões para o dono

Nenhuma. Para o orquestrador confirmar:

- Conta trocada: recarregar a página (recomendado) em vez de só limpar o Query e invalidar o roteador, que deixaria o
  estado local dos componentes da conta anterior na tela.
- Sessão vencida numa **leitura** em segundo plano (releitura ao voltar o foco) também leva ao login. É o mesmo D1.
- Anotar no `backlog.md` o alcance do defeito conhecido (seção 3, C-14), com autorização do dono.

## Revisão do orquestrador

22/12/2026: aprovado, sem decisão nova para o dono. Confirmado: conta trocada recarrega a página; sessão vencida numa leitura em
segundo plano também leva ao login (é o D1); o alcance do defeito conhecido se anota no `backlog.md` no fechamento.

22/12/2026 (depois do lote 1): uma feature não importa outra, então o ponto de registro da conferência (`registerSessionCheck` /
`requestSessionCheck`, sem lógica) mora em `shared/lib`, ao lado de `confirmed-user.ts`. A lógica segue em
`features/auth/session-check.ts`, a casca registra e o `serverFnGuard` só chama o registro.
