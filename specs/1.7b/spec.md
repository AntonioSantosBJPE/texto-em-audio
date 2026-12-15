# 1.7b: Refatoração antes do Dominar

Porte: médio · Cumpre: arquitetura.md §1 (Pastas: peças de `shared/components`; Fronteiras: a segunda cópia vira peça
compartilhada), §3 (Reprodução: motor único), §4 (Estado: cada estado num lugar; Dados do servidor: uma chave por entidade;
Player) e §6 (Server functions) · Sem protótipo: nenhuma tela muda.

Situação: design técnico revisado; D1 a D6 decididas pelo dono em 15/12/2026 (todas as recomendações). Plano aprovado em 15/12/2026. Entrega implementada e verificada em 15/12/2026.

## Objetivo

Pagar a dívida que a leitura do código achou na 1.7 (`specs/LESSONS.md`, 15/12/2026) antes que o Dominar (1.8) copie de novo:
o motor de áudio ganha uma API de sessão com opções explícitas, as peças repetidas das telas de foco vão para `shared`, o texto
passa a ter uma chave só no Query e as server functions devolvem o resultado num formato só. **Nenhum comportamento muda:** os
testes existentes (unitário, DOM, banco e e2e) são a rede, e só mudam onde a API que exercitam mudou de nome ou de forma.

## Fora

- Qualquer mudança visível, de texto, de rota ou de banco (sem migração).
- O mini-player depois do Praticar: continua como está (limite aceito na 1.7, `specs/1.7/spec.md`, "Limites conhecidos").
- Dominar (1.8). Peças que só uma tela usa continuam na feature.
- Regra nova no gate: só com lição repetida (`CLAUDE.md`).

## Decisões

- **R1 · Sessão do motor:** quem abre uma sessão no motor (marcação, Desvendar, Praticar, mini-player) diz o que quer com opções
  nomeadas, cada uma com um efeito só. Some a flag `keepPlayingHidden`, que hoje tem dois efeitos e é passada pelo Praticar via
  `enterMarking`. O Praticar deixa de se passar por marcação.
- **R2 · Casca do modo foco e teclado:** a casca das telas de foco (Desvendar, Praticar, marcação, onde houver) e o teclado delas
  viram peças de `shared/components` (e hook em `shared`), sobre as guardas já unidas em `src/shared/lib/keys-blocked.ts`.
- **R3 · Falha e esqueleto:** o botão "Tentar de novo" (`RetryButton`), o bloco de falha (`LoadFailure`) e o esqueleto viram peças
  únicas em `shared/components`; cada barra de falha mantém a forma do protótipo (D3). Texto, papel ARIA, foco e aparência ficam
  iguais aos de hoje em cada tela, inclusive o tamanho do botão em Ajustes (zero mudança visível).
- **R4 · Uma chave por texto:** o texto tem uma raiz só no Query, `['text', id]`, com duas visões (`edit` e `study`), em
  `src/shared/lib/text-keys.ts`; invalidar a raiz atinge as duas (D1). Chave de entidade lida por duas features mora em
  `shared/lib` (exceção registrada em `.claude/rules/frontend.md` e `arquitetura.md` §1, com o ok do dono, D6).
- **R5 · Resultado do servidor:** server function com resultado de regra de negócio (não encontrado, outra conta, conflito de
  `revision`, apagar com escuta, idiomas iguais) devolve `{ status, ... }`, nunca `throw`; leitura pura (listas, `getSettings`,
  `getPlayableAudios`) devolve o dado direto (D2). Continuam como erro: sessão ausente (middleware
  `authed`), entrada que o Zod recusa e falha de infraestrutura (banco, storage, rede).

## Design técnico (escrito na T00, revisado antes da T01)

Inventário feito lendo o código em 15/12/2026 (arquivo:linha na branch `feat/1.7b-refatoracao`). Nenhuma tela muda; onde um
desenho mudaria algo visível ou arquitetural, está em "Decisões para o dono" (fim da seção).

### 1. Motor (R1) · `src/shared/audio/player-engine.ts` (1137 linhas)

**Quem abre o quê.** Só duas telas abrem a sessão do motor (`enterMarking`/`exitMarking`): a marcação
(`features/texts/use-marking.ts:48`) e o Praticar (`features/study/use-practice.ts:71`). O Desvendar **não** usa sessão: toca
trechos com `playClip` (`use-sentence-audio.ts:55`, igual ao Detalhe `detail-page.tsx:115` e à edição fina
`use-fine-actions.ts:26`). O mini-player não escreve no motor além de `play/pause/retry/close`; ele só lê `state.marking`
(`mini-player.tsx:239`, `use-mini-player-visible.ts:9`, `media-session.ts:36`).

**Entradas e flags de sessão hoje**

| Peça | Onde | Quem usa |
|---|---|---|
| `enterMarking(id, rate=1, {keepPlayingHidden?})` | engine:850 | marcação, Praticar |
| `exitMarking()` | engine:887 | marcação, Praticar |
| `playFrom(ms, {limitMs?, onReached?})`, `setLimit`, `setMarkingRate` | engine:943/972/981 | marcação, Praticar |
| `playClip` (+ `Clip`) | engine:815 | Desvendar, Detalhe, edição fina (e dentro da sessão: ouvir trecho da marcação) |
| `MarkSession.{rate, limitMs, onReached, pauseWhenHidden, prior, touched}` | `player-mode.ts:17` | engine |
| snapshot `marking: boolean` | `player-types.ts:24`, engine:1080 | mini-player, media-session, `use-marking.ts:57` |

**O que `keepPlayingHidden: true` faz hoje (dois efeitos independentes)**

| Efeito | Onde | Quem depende |
|---|---|---|
| E1. `pauseWhenHidden = false`: o áudio segue com a página escondida | engine:864, lido em :115 | `player-practice.test.ts:19` ("a marcação pausa ao esconder; o Praticar segue"), e2e `praticar-audio` (tela bloqueada, C-09 da 1.7) |
| E2. captura `prior` (fila, índice, ponto do áudio carregado antes) e, ao sair, `restorePrior` (se não tocou) ou `holdSave` (se tocou noutro áudio) | engine:853-860, :887-920, :922 | `player-practice.test.ts:217-268` (limite aceito da 1.7: o mini-player depois do Praticar), e2e `praticar-audio` |

E1 e E2 não precisam andar juntos: um Dominar pode querer um sem o outro. Hoje a marcação passa as duas como `false`.

**API proposta (renomeia e separa; comportamento igual)**

- `openSession(variantId, { rate, pauseWhenHidden, restorePrior })` no lugar de `enterMarking`. As três opções são
  **obrigatórias, sem padrão** (quem chama diz o que quer; some o `= 1` e o `options = {}`).
  - `pauseWhenHidden` (E1): esconder a página pausa o que toca na sessão.
  - `restorePrior` (E2): ao abrir, guarda o áudio carregado antes; ao fechar sem ter tocado devolve-o ao mini-player,
    pausado no mesmo ponto; se tocou, o ponto guardado segue o de antes (`holdSave`).
  - `rate`: velocidade inicial da sessão (já era argumento).
- `closeSession()` no lugar de `exitMarking`; `setSessionRate` no lugar de `setMarkingRate`. `playFrom`, `setLimit` e
  `playClip` não mudam de nome nem de forma.
- Snapshot: `marking` vira `session` (mesmo significado: há sessão aberta). Troca mecânica em 4 arquivos de produção e nos
  testes que a leem (`player-marking`, `player-practice`, `media-session.test`, `mini-player.dom.test`, praticar DOM).
- O que cada tela passa: marcação `{ rate: MARK_START_RATE, pauseWhenHidden: true, restorePrior: false }`; Praticar
  `{ rate: rateRef.current, pauseWhenHidden: false, restorePrior: true }`. Desvendar/Detalhe não abrem sessão.
- `touched` (marcado por `playFrom`, engine:953) é estado interno, não opção; continua só dentro do motor.

**Mini-player depois do Praticar (limite aceito da 1.7).** Fica garantido por ser o mesmo código movido, não reescrito:
`prior`, `touched`, `restorePrior` e `holdSave` mudam de nome de opção, não de lógica. As três provas de
`player-practice.test.ts:217-268` passam a chamar `openSession`/`closeSession` (só o nome muda, as asserções ficam, inclusive
`marking: false` vira `session: false`) e o e2e `praticar-audio` roda inteiro. Lacuna: nada prova cada opção **isolada** na
combinação que hoje não existe; a T01 acrescenta os testes de "Testes a escrever" abaixo.

**Dividir o arquivo?** Não nesta entrega. O que é separável sem tocar comportamento (cache de URLs: `cache`, `inflight`,
`versions`, `epoch`, `validCached`, `getItem`, `fetchAndCache`, engine:438-487, ~50 linhas) é pouco; o resto (sessão, trecho,
vigilância) mexe nos mesmos campos privados (`queue`, `index`, `status`, `wantsPlay`) e só sairia passando `this`, o que
aumenta o risco sem ganho. Fica como opcional para o dono (D5).

### 2. Casca do modo foco e teclado (R2)

**Cópias do teclado**

| Arquivo:linha | Teclas | Barra (`blocked`) | Diverge em |
|---|---|---|---|
| `features/study/use-unravel-keys.ts:3-31` | Espaço, `←`, `→`, `T` | `keysBlocked(event)` | usa a guarda compartilhada |
| `features/study/use-practice-keys.ts:5-62` | Espaço, `←`, `→`, `R`, `-`, `+`/`=` | `keysBlocked(event, '[role="menu"]')` | barra também com a lista de velocidade aberta |
| `features/texts/use-marking-keys.ts:5-27` | Espaço, `Z` | **cópia inline** de `keysBlocked` (linhas 5-13) e do soltar do espaço (linha 31) | não usa `src/shared/lib/keys-blocked.ts` |

Em comum nas três: `window` com `keydown`/`keyup`; `preventDefault` antes de checar `repeat`; ação só se `!event.repeat`;
soltar do espaço engolido; ouvintes recriados quando as ações mudam. A marcação ainda duplica a lógica que a 1.7 uniu em
`keys-blocked.ts`.

**API proposta:** `src/shared/lib/use-focus-keys.ts` (hook, ao lado de `keys-blocked.ts`):
`useFocusKeys(bindings, options?)`.
- `bindings`: objeto `{ [tecla]: () => void }`. A tecla é `'Space'` (casa por `event.code`) ou o `event.key` em minúsculas
  (`'arrowleft'`, `'r'`, `'-'`, `'+'`, `'='`, `'t'`, `'z'`). Cada tela passa só as suas.
- `options.extraBlockSelector?`: repassado a `keysBlocked`/`swallowSpaceRelease` (o Praticar passa `'[role="menu"]'`).
- Faz sozinho: guarda `keysBlocked`; `preventDefault`; um disparo por pressão (`!repeat`); engole o soltar do Espaço.
  Ações lidas por referência estável (ref), de modo que o efeito só se religa se as teclas mudam, não a cada render.
- Os três arquivos `use-*-keys.ts` somem; cada tela chama `useFocusKeys({...})`. Os dicionários de tecla ficam na tela.

**Cópias da casca** (o que é duplicado de fato, dentro e entre features)

| Peça | Arquivo:linha | Observação |
|---|---|---|
| `FocusFrame` (`mx-auto max-w-[640px] px-4 py-6 desk:py-10`) | `study/unravel-states.tsx:8`, importada por `practice-page.tsx:15`, `unravel-page.tsx:28` | uma definição, mas mora em `unravel-states` e o Praticar a importa de lá |
| faixa do alto: voltar ao texto + `#nnn · rótulo` + título | `study/unravel-parts.tsx:49-108` (`TopBar`) e `study/practice-parts.tsx:47-95` (`PracticeTopBar`) | o miolo (link `Voltar ao texto` com `originState`, bloco número/título) é igual; o `<header>` externo difere (flex vs grid de 3 colunas), o rótulo ("Desvendar ·" escondido no celular vs só a variante) e a parte direita (contador de frases vs de escutas) |
| marcação | `texts/marking-screen.tsx` (~linha 195) | casca própria (`fixed inset-0`, cabeçalho próprio, sem `ModeSwitch`): é outra casca, não cópia |
| `useScreenAudio` | `study/use-sentence-audio.ts:35` | uma só definição, usada por Desvendar, Praticar e Detalhe |

**API proposta** (`src/shared/components/focus/`):
- `FocusFrame` (move sem mudar).
- `FocusHeading({ textId, variante, number, title, language, label })`: o link "Voltar ao texto" + `#nnn · label` + `<h1>`.
  `label: ReactNode`, porque o Desvendar esconde "Desvendar ·" no celular (`unravel-parts.tsx:83-90`) e o Praticar mostra só a
  variante (`practice-parts.tsx:78`). O `<header>` externo, o contador e o `ModeSwitch` ficam em cada tela porque o layout
  desktop é diferente (flex vs grade de 3 colunas, do protótipo), não é cópia. O Dominar monta o dele com a mesma peça.
- A marcação **não** entra em `FocusFrame`/`FocusHeading` (casca de tela cheia própria); entra só no teclado.

### 3. Falha e esqueleto (R3)

**Variações de "falha"** (texto · papel · foco · aparência)

| # | Arquivo:linha | Forma | Texto | Papel | Foco |
|---|---|---|---|---|---|
| 1 | `shared/components/load-failure.tsx:5` (`LoadFailure`) | bloco tracejado | título + "Confira a conexão e tente de novo." | `alert` | sem tratamento |
| 2 | `study/unravel-states.tsx:29` (`UnravelError`) | **cópia do 1** + link "Voltar para Textos" | idem | `alert` | sem |
| 3 | `study/play-failure.tsx:5` (`PlayFailure`) | barra, borda `destructive/45`, 13,5 px | "Não foi possível tocar. Confira a conexão." ou áudio apagado (sem botão) | `alert` | quem usa devolve (`practice-page.tsx:~85`) |
| 4 | `settings/settings-page.tsx:57` | barra, borda `destructive 40%`, fundo card, 13 px, sem classe de toque | "Não foi possível salvar" | `alert` | sem |
| 5 | `shared/components/notice-region.tsx:72` | aviso flutuante com botão | mensagem do aviso | (região viva) | sem |
| 6 | `texts/player-card.tsx:86-105` | `<p>` vermelho + botão | "Não foi possível tocar o áudio." | `alert` | `useFocusRescue` + refs próprios |
| 7 | `texts/audio-panel.tsx:203-216` | `<p>` vermelho + botões (Tentar de novo, Escolher outro, Cancelar) | `upload.message` | `alert` | sem |
| 8 | `shared/components/mini-player.tsx:256/280/308` | `RetryButton` + `useControls` | "Tentar de novo" (ícone no estreito) | n/a | `useFocusRescue` + refs próprios |
| (9) | `texts/marking-controls.tsx:155` | rótulo do botão principal | "Tentar de novo" | n/a | tem o próprio |

Os itens 3-8 **não são a mesma coisa vestida diferente**: o protótipo desenha cada um por conta própria (`design/telas`:
`.err` de Desvendar/Detalhe, `.savefail` de Ajustes, `.aud .err` do cadastro, aviso do rodapé, mini-player). Unir em um só
componente mudaria a aparência de alguns (ver D3). O que de fato repete é o botão e o bloco do item 1. Desenho:

- `RetryButton` (`shared/components/retry-button.tsx`): o botão "Tentar de novo" (outline, `sm`, altura de toque no celular),
  repassa `ref`, `onFocus`/`onBlur`, `data-*` e `onClick`. Usado em 1, 2, 3, 4, 5, 6, 7 e 8 (o `RetryButton` do mini-player
  é um ícone no layout estreito: ele embrulha este componente em vez de repetir a classe).
- `LoadFailure` (já em `shared/components`) ganha `actions?: ReactNode` (renderizado depois do botão). `UnravelError` vira
  `<FocusFrame><LoadFailure heading=… onRetry=… actions={<Link>Voltar para Textos</Link>} /></FocusFrame>` e sai de
  `unravel-states.tsx`. Nenhuma mudança visível: o bloco é o mesmo, o link já estava no mesmo lugar.
- `PlayFailure`, a barra de Ajustes, o aviso, o `<p>` do cadastro e o do player de cartão **ficam** onde estão (cada um é uma
  forma do protótipo), trocando só o botão por `RetryButton`. O foco continua com `useFocusRescue` (já em `shared/audio`).
- Esqueleto (`shared/components/skeleton.tsx`): `SkeletonBlock({ size })` (a barra `mb-2.5 rounded-lg bg-muted`, hoje duplicada em
  `detail-states.tsx:8` e `unravel-states.tsx:11`) e `SkeletonStatus({ label, children })`
  (`role="status" aria-label aria-busy="true" grid content-start`). `DetailSkeleton` e `UnravelSkeleton` mantêm o desenho
  de cada tela e usam as duas peças. `TextListSkeleton` (`text-list.tsx:318`) fica como está: forma de cartão, `aria-busy`
  no contêiner externo e `role="status"` no interno, e unir mudaria a árvore de acessibilidade (D3).

Prova do R3: teste DOM de `RetryButton` e de `LoadFailure` (com `actions`) e de `SkeletonStatus` (papel, rótulo, `aria-busy`).

### 4. Chave por texto (R4)

| Chave | Definida | Chamada | Dado |
|---|---|---|---|
| `['texts','detail',id]` | `texts/queries.ts:12` (`textKeys.detail`), usada por `textQueryOptions` (:35) e `editorSourceQueryOptions` (:39) | `getText` → `readTextForEdit` (`texts.server.ts:25`) | `{status:'found', text: TextDocument, userTags, markOffsetMs}`: documento editável, `revision`, notas, tradução |
| `['study','text',id]` | `study/queries.ts:4` (`studyKeys.text`), `studyTextQueryOptions` (:12) | `getStudyText` → `readStudyText` (`study.server.ts:7`) | `{status:'found', text: StudyText}`: variantes com duração do áudio, frases com tempos, escutas por fase, velocidade padrão do usuário |

**Os dados não são os mesmos.** São duas projeções do mesmo texto: o estudo traz escutas e velocidade e não traz
`revision`, `userTags` nem `markOffsetMs`; a edição traz o inverso. Uma só função com um formato único forçaria um dos lados a
carregar o que não usa (a edição levaria as escutas, o estudo as tags do usuário) e acoplaria `domain/study` a `domain/texts`.

**Desenho proposto:** uma **chave-raiz por texto** e uma "visão" por formato, em `src/shared/lib/text-keys.ts` (puro, sem
React): `textEntityKeys.text(id) = ['text', id]`, `.edit(id) = ['text', id, 'edit']`, `.study(id) = ['text', id, 'study']`.
- `textKeys.detail(id)` e `studyKeys.text(id)` viram aliases dessas funções (as features seguem em `queries.ts`, importando
  de `shared`, que é permitido).
- Invalidar `textEntityKeys.text(id)` atinge as duas visões por prefixo; nenhuma feature precisa conhecer a do vizinho (era a
  causa de "a edição salva sem conhecer esta chave", `study/queries.ts:9`).
- As demais chaves de texto (`['texts','list']`, `['texts','search',…]`, `new-data`, `audios`) não mudam: não são "o texto".

**Invalidações e escritas atuais dessas chaves**

| Onde | O que faz | Depois |
|---|---|---|
| `use-text-editor.ts:283-290` | lê `detail` e grava `setQueryData(detail, …)` ao criar | `edit(id)` + `invalidate(text(id))` para a visão de estudo |
| `use-text-editor.ts:424` | `setQueryData(detail, result)` ao salvar | igual + invalida só a visão `study` (o prefixo inteiro apagaria o que acabou de gravar) |
| `use-text-actions.ts:107` | `removeQueries(detail(id))` ao apagar | `removeQueries(text(id))` (hoje a visão de estudo do texto apagado fica no cache) |
| `study/detail-page.tsx:67` e `practice-page.tsx:50` | `invalidateQueries(studyKeys.text(id))` ao entregar escuta | `study(id)`; o código é **duplicado** (mesmo `useOnListenDelivered` nos dois): vira um hook `useRefreshOnDelivery` do estudo, usado pelos dois |
| `unravel-page.tsx` | não invalida (não recebe escuta) | igual |
| rotas `textos.$textId.{index,desvendar,praticar,editar}.tsx` | `fetchQuery` com `staleTime: 0` e `gcTime: 0` na rota | iguais (o que impede dado velho ao abrir a tela) |

Critério C-05 ("salvar, escutar e apagar invalidam essa chave"): hoje salvar **não** invalida a visão de estudo (só o
`staleTime: 0` do loader protege); apagar deixa a visão de estudo no cache até o GC. A T04 conserta os dois por prefixo, sem
efeito visível, e prova com um teste que muda a chave do texto e confere as duas visões.

### 5. Servidor (R5)

A maior parte já devolve `{ status }`. Inventário de todas as `createServerFn` (6 arquivos `*.server.ts`, 17 funções):

| Função | Devolve | `throw` de regra de negócio? |
|---|---|---|
| `getSessionUser` (`auth/session.server.ts`) | usuário ou `null` | não (exceção do `authed`, documentada no script do gate) |
| `getSettings` / `updateSettings` | `Settings` / `Settings` | **sim**: `LanguagesConflictError` (`server/settings/settings.ts:58`) quando texto e tradução ficam no mesmo idioma contra o valor gravado |
| `getPlayableAudios` | lista | `RangeError` acima do máximo (`audio/playback.ts:17`): é guarda de entrada que o Zod já barra antes (`player/schemas.ts:4`), fica |
| `getStudyText` | `{found}|{not-found}` | não |
| `recordStudyListen` | `recorded|rejected|wrong_account` | não |
| `getTexts`, `getNewTextData`, `searchTexts` | lista/objeto/ids | não (leituras sem resultado de regra) |
| `getText` | `{found}|{not-found}` | não |
| `saveText` | `saved|invalid|conflict|not-found` | não (o `InvalidTimingError` é capturado dentro da transação, `texts.ts:481`) |
| `archiveText` / `unarchiveText` | `ok|not-found` | não |
| `deleteText` | `ok|has_listens` | não (FK vira `has_listens`, `texts.ts:549`) |
| `startAudioUpload` | `ok|not-found|rejected` | não |
| `confirmAudioUpload` | `ready|not-found|file-missing|mismatch|invalid` | não |
| `getTextAudios` | lista | não |

Continuam `throw` e continuam assim: `Response 401` do `authed`, recusa do Zod, banco/storage fora, "linha sumiu durante a
transação" (invariante).

**Resta um só `throw` de regra de negócio:** `updateSettings`. Desenho: `saveSettings` devolve
`{ status: 'saved'; settings: Settings } | { status: 'languages-conflict' }` (mesma convenção de `status` em kebab-case/snake
já usada nas outras uniões; **não há tipo genérico comum hoje e não se cria um**: cada união descreve os seus casos). No
cliente, o `send` do `SaveQueue` (`use-settings-save.ts:20`) converte `languages-conflict` em rejeição, porque a fila já trata
rejeição como falha ("Não foi possível salvar" + "Tentar de novo"): mesma mensagem e mesma tela de hoje, e a fila
(`save-queue.ts`) não muda. `onSaved` recebe `result.settings`. Testes: `settings.db.test.ts:128-142` (`rejects.toBeInstanceOf`)
passam a afirmar `status`; `settings-page.dom.test.tsx` troca o retorno do mock por `{status:'saved', settings}`.
Ver D2 sobre as leituras sem `status`.

### 6. Outras cópias (arquitetura §1: fase, trilha de frases)

- **Fase:** `PhaseBars` (`shared/components/phase-bars.tsx`) tem um só uso (`texts/text-card.tsx:125`); os rótulos de fase
  já estão unificados em `shared/lib/phases.ts` e o Detalhe tem os seus passos (`study/detail-parts.tsx:15-40`) com outra
  forma. Não há segunda cópia; não mexer.
- **Trilha de frases:** `SentenceTrack` (`study/practice-parts.tsx:250`) só o Praticar usa; `ThinProgress` e `SentenceItems`
  (`unravel-parts.tsx`) só o Desvendar. O Dominar pode reutilizar; só então vão para `shared`. Não mexer agora.
- Cópia achada fora do pedido: `useOnListenDelivered(... invalidateQueries)` duplicado (R4, acima).

### 7. Ordem, tamanho e rede de testes

| Ordem | Tarefa | Tamanho | Testes que cobrem | Lacuna → teste a escrever **antes** de mexer |
|---|---|---|---|---|
| 1 | T01 motor | G (motor + 2 telas + ~6 arquivos de teste renomeados) | `player-marking.test.ts`, `player-practice.test.ts`, `player-clip.test.ts`, `player-engine.test.ts`, `media-session.test.ts`, `mini-player.dom.test.tsx`, e2e `marcacao-*`, `praticar-audio`, `player-*` | Cada opção isolada e a combinação que não existe: (a) `restorePrior: true` com `pauseWhenHidden: true` (esconder pausa e o áudio de antes ainda volta); (b) `pauseWhenHidden: false` com `restorePrior: false` (segue tocando escondida e **não** restaura nem segura o ponto); (c) `closeSession` sem ter aberto não faz nada. Escrever primeiro contra a API antiga (`keepPlayingHidden`), ver passar; renomear; ver passar |
| 2 | T02 casca e teclado | M | e2e `desvendar-foco`, `marcacao-foco`, `praticar`; DOM do Praticar com teclas | **Sem teste de unidade do teclado** (só e2e e um DOM do Praticar). Escrever `use-focus-keys.dom.test.tsx` antes: com o hook antigo de cada tela (Espaço dispara e engole o soltar, `repeat` conta uma vez, bloqueado em campo de texto/diálogo/Ctrl, `[role=menu]` só no Praticar); migrar e repetir o mesmo teste no hook novo |
| 3 | T03 falha/esqueleto | M | e2e `*-falha`, `detalhe-estados`, DOM `player-card`, `audio-upload`, `settings-page`, `mini-player` | Nenhum teste afirma o foco do "Tentar de novo" nas barras; escrever DOM de `RetryButton` (repasse de `ref`/`onFocus`) antes de trocar os 8 usos |
| 4 | T04 chave | P | DOM `text-actions`, `textos.$textId.dom`, `conflict.dom`, `marking-step.dom` | **Nada prova que salvar/apagar atinge a visão de estudo** (a rota protege com `staleTime: 0`). Teste DOM antes: com a visão de estudo no cache, salvar no cadastro e apagar a invalida/remove |
| 5 | T05 servidor | P | `settings.db.test.ts`, `settings.server.db.test.ts`, `settings-page.dom.test.tsx` | `settings.db.test.ts:128-142` afirma a classe de erro: passa a afirmar `status: 'languages-conflict'` e que nada foi gravado. No cliente, falta um DOM que prove que o conflito vira "Não foi possível salvar" + "Tentar de novo" (hoje só a falha de rede é provada): escrever antes, com o mock rejeitando |

A ordem é a do `tasks.md`; não há dependência entre elas (podem ir em qualquer ordem, um commit cada). Risco maior: T01
(arquivo de 1137 linhas, caminho do mini-player). T03 tem o maior risco de mudança visível. T04 e T05 são pequenas.

### 8. Concorrência (duas abas, voltar rápido, sair no meio, rede fora, resposta atrasada)

- **Sessão do motor.** O motor é por aba (um `HTMLAudioElement` por página); a sessão não grava nada no aparelho enquanto
  aberta (`PlaybackMode.canSave`), então duas abas não disputam o ponto por causa dela. `openSession` repete como antes:
  chama `cancelClip`, zera a vigilância e incrementa a geração na carga; a resposta de URL atrasada de uma sessão fechada é
  descartada pela `generation`/`epoch` existentes. Não muda.
- **Voltar rápido / sair no meio.** `closeSession` roda no cleanup do `useEffect` (`[variant.id]` no Praticar, `[player,
  variantId]` na marcação): trocar de variante fecha a anterior e abre a nova na mesma ordem de hoje. `closeSession` sem sessão
  é no-op (`if (session === null) return`, engine:889) e fica coberto pelo teste (c) da T01; vale para o `StrictMode` (abre,
  fecha, abre).
- **Rede fora.** Sem rede a carga cai em `failed` e a sessão continua aberta (`retry` volta ao ponto pedido, provado em
  `player-marking.test.ts:230`). Nada na T01 toca `handleFailure`.
- **Troca de chave do Query (R4).** `invalidateQueries` por prefixo cancela a busca em voo (padrão do Query) e refaz as
  consultas ativas; resposta atrasada de uma busca antiga não sobrescreve a nova. A rota mantém `staleTime: 0` e `gcTime: 0`,
  então abrir a tela sempre busca. Duas abas: uma aba que salva só invalida o cache da própria aba; a outra continua
  mostrando o dado antigo até abrir a tela de novo, **igual a hoje** (o `revision` do `saveText` é quem barra a perda de
  dados, `status: 'conflict'`). Salvar grava `setQueryData(edit)` e invalida só `study`, para o formulário aberto não ser
  sobrescrito pela própria invalidação.
- **Resultado do servidor (R5).** `languages-conflict` chega como resposta normal; a fila envia um pedido por vez e, na falha, mantém o valor
  que falhou para tentar de novo (`save-queue.ts:#loop`), igual a hoje com o `throw`; a corrida de duas abas segue resolvida
  pela trava `FOR UPDATE` do servidor.
- **Teclado.** O hook compartilhado religa os ouvintes só quando as teclas mudam; ao desmontar a tela remove os dois
  (`keydown`/`keyup`); um `keydown` de uma tela que saiu não dispara (cleanup síncrono).

### 9. Decisões para o dono

Decididas pelo dono em 15/12/2026: D1 a D6 conforme as propostas abaixo; em D3, zero mudança visível (o botão de Ajustes
mantém o tamanho de hoje; a altura de toque fica para uma entrega de tela, pelo protótipo); em D5, sem divisão do motor.


- **D1 · Onde mora a chave do texto e o que "uma chave" quer dizer.** Os formatos divergem (seção 4). Proposta: raiz
  `['text', id]` com duas visões (`edit`, `study`) em `src/shared/lib/text-keys.ts`, invalidando por prefixo. Pede decisão
  porque (a) "uma chave só" vira "uma raiz, duas visões"; (b) a regra `frontend.md` diz "chaves ficam em `queries.ts` da
  feature" e "outra feature não cria chave própria", o que não se cumpre sem um lugar compartilhado que a arquitetura §1 não
  prevê; (c) acrescenta o conserto de dois defeitos latentes (salvar não invalida o estudo; apagar não limpa o estudo), sem
  efeito visível. Alternativa: uma server function de superset (descartada pelo custo e acoplamento).
- **D2 · Alcance do R5.** O texto da spec diz "toda server function devolve `{ status }`". Só `updateSettings` lança erro de
  regra; as leituras puras (`getTexts`, `getSettings`, `getPlayableAudios`, listas) não têm resultado de regra e embrulhá-las
  em `{status:'ok'}` mexeria em ~12 pontos de cliente sem ganho. Proposta: valer para funções com resultado de regra (já
  quase todas); leituras ficam sem `status`. Confirmar.
- **D3 · Unificação de falha/esqueleto.** O protótipo define a barra de falha de cada lugar de um jeito (borda 45% vs 40%,
  fundo, tamanho, preenchimento). Unir as barras num componente mudaria pixels. Proposta: unir só o botão (`RetryButton`) e o
  bloco `LoadFailure`, deixar cada barra como está. A mudança visível da proposta: o botão da barra de Ajustes ganha a altura
  de toque (44 px) no celular, como os outros. Se o dono quiser uma barra única, a tela muda **primeiro no protótipo**.
- **D4 · Marcação fora da casca compartilhada.** A tela de marcar tem casca de tela cheia própria (sem barra de modos);
  entra só no teclado (`useFocusKeys`), não em `FocusFrame`/`FocusHeading`. Confirmar.
- **D5 · Dividir `player-engine.ts`?** Proposta: não nesta entrega (seção 1). Se o dono quiser, extrair o cache de URLs
  (~50 linhas) numa T01b sem mudar comportamento.
- **D6 · Regra `.claude/rules/frontend.md`.** Se D1 for aprovada, a linha "Chaves e opções ficam em `queries.ts` da
  feature" precisa de uma exceção ("chave de entidade lida por duas features mora em `shared/lib`"). Arquivo de regras: só com
  autorização.

## Limites aceitos (registrados na verificação)

- (vazio)

## Critérios

- **C-01** Nenhum comportamento muda: `pnpm gate:all` verde e o e2e inteiro verde no CI do PR. Teste existente só muda onde a API
  que ele usa mudou; o diff dos testes não remove nem afrouxa afirmação (o verificador confere arquivo por arquivo).
- **C-02** Motor: `keepPlayingHidden` não existe mais em `src/`; o Praticar não chama a entrada da marcação; cada opção da sessão
  tem um teste unitário do seu efeito, e o comportamento do mini-player depois do Praticar continua provado
  (`player-practice.test.ts` e e2e `praticar-audio`).
- **C-03** Casca e teclado: as telas de foco usam as peças de `shared`; não sobra cópia do teclado nem da casca nas features
  (busca no código); testes DOM e e2e de teclado das telas de foco seguem verdes.
- **C-04** Falha e esqueleto: `RetryButton`, `LoadFailure` (com `actions`) e o esqueleto em `shared/components`, com teste DOM
  próprio (texto, papel, "Tentar de novo" chama a nova tentativa, repassa `ref` e foco); nenhum botão "Tentar de novo" nem bloco
  de esqueleto copiado nas features (busca no código); nenhuma classe visual muda (diff); e2e de falha e demora verdes.
- **C-05** Chave: o texto tem uma raiz só, `['text', id]` (busca no código: nenhuma chave de texto escrita à mão); salvar no cadastro, escutar no Praticar e apagar invalidam essa chave,
  e o Detalhe e o estudo mostram a versão nova (DOM ou e2e que já existem, ou um novo se nenhum cobre a troca de tela).
- **C-06** Servidor: nenhuma server function lança erro de regra de negócio (o último, `updateSettings`, vira `status`) (busca no código e teste de banco por `status`); o
  cliente trata cada `status` como antes (as mesmas mensagens e telas).
