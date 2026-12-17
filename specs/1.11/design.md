# 1.11: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00 pelo implementador, sem código; revisado pelo
orquestrador antes da T01. É o guia das tarefas: cada uma cita a seção que segue ("design 3.2" = seção 3.2 daqui). Desvio
depois da aprovação se relata antes de fazer e volta para cá no mesmo commit.

Inventário feito lendo o código em 17/12/2026 (branch `feat/1.11-hoje`). O que o desenho não resolve sozinho está na seção 7.

Achados da leitura que mudam o que a spec supunha (todos resolvidos abaixo ou levados à seção 7):

- A ordem "Estudados recentemente" da 1.7 (`sortTexts(..., 'studied')`, `domain/text-list.ts`) usa **só a última escuta**
  (`lastListenAt`). A D5 da spec diz "última escuta ou sessão". O Desvendar não grava escuta (só sessão e mudança de fase): com a
  ordem de hoje, um texto só desvendado nunca seria "Continuar" nem "em andamento". Decisão 1.
- A arquitetura (§5) já fixa o dia da sessão: "o dia em que ela começou, no fuso do usuário". Isso responde à sessão que cruza a
  meia-noite (3.2). Não é decisão nova.
- Os rótulos "003", "n min", "n textos", "n escutas", "n frases", o link de modo (`ModeLink`) e a barra `<progress>` hoje vivem
  dentro de uma feature cada (`playlist`, `texts`, `study`) ou em duas cópias; a Hoje seria a terceira. Viram peças
  compartilhadas na T03 (3.7).

## 1. Estado: onde mora cada coisa nova

| Estado | Lugar | Dono (quem escreve) | Observação |
|---|---|---|---|
| Minutos de hoje, meta, texto em destaque, outros em andamento, itens da revisão, data | Query `todayKeys.all` (`['today']`), uma consulta | `getToday` (2.1) | D1: uma leitura só. É uma **visão do dia**, não uma entidade: nenhum texto, escuta ou configuração é guardado aqui para outra tela ler. Nada é somado no aparelho (D4) |
| Fila e posição da revisão, "está tocando", pausado | motor (`PlayerState.playlist`, `queue`, `status`) | o motor (existente) | A Hoje só lê. "A revisão está tocando" é derivado: `playlist.origin` igual à chave de `REVIEW_CRITERION` (3.4). Nenhuma cópia em `useState` |
| Semente do embaralhar da revisão | `useState` (número) em `ReviewCard` | o cartão; sorteia a próxima a cada toque | Passageiro. Primeiro render fixo (servidor e navegador desenham o mesmo), como a prévia de Ouvir |
| "Falha ao atualizar" | derivado do Query (`isRefetchError` com dado em tela) | o Query | Nada em `useState`: some quando a leitura seguinte dá certo |
| Escutas e sessões a caminho | filas do aparelho (existem) | rastreadores existentes | A Hoje só **escuta o aviso de entrega** (3.5); não lê a fila para somar |
| Nada na URL, nada em cookie | | | D11. `/` segue sem search |

Nenhum estado novo em localStorage. Nenhum `useEffect` busca dado: o motor da leitura é o Query (3.5).

## 2. Servidor e dados

Sem tabela nova e sem migração. Os índices que a leitura usa já existem: `study_session(user_id, started_at)` (1.9) e os
da lista de textos.

### 2.1 Server function `getToday`

Em `features/today/today.server.ts` (feature nova `today`; ela não importa nenhuma outra feature). `createServerFn` GET com
`authed` e entrada `z.strictObject({})` em `features/today/schemas.ts` (o `scripts/check-server-fns.ts` exige os dois). O
trabalho mora em `server/today/today.ts`, `readToday(db, userId, now = new Date())`: o relógio entra por parâmetro para o teste de
banco fixar a virada do dia.

Saída `{ status: 'ok', ... }` (o formato `{ status }` da 1.7b; falha de leitura é erro de rede do loader, como a lista de textos):

| Campo | Origem |
|---|---|
| `nowIso`, `timezone` | relógio do servidor e `user_settings.timezone`. A tela formata a data **deste** `nowIso` (nunca `Date.now()` no navegador: servidor e hidratação desenham o mesmo) |
| `goalMinutes` | `user_settings.daily_goal_minutes` (`readSettings`, existente; sem linha vale 20) |
| `minutes` | minutos de hoje (3.2), inteiro, já arredondado para baixo |
| `hasTexts` | há algum texto não arquivado (decide o estado "Cadastre seu primeiro texto") |
| `focus` | `null` ou `{ kind: 'continue' \| 'start', text }`; `text` leva `textId`, `number`, `title`, `phase`, `listens`, `sentenceCount`, `durationMs` (`null` sem áudio pronto) |
| `others` | até 4 itens com `textId`, `number`, `title`, `phase`, `listens` (sem duração nem frases: a linha não as mostra) |
| `review` | `null` ou `{ items, playbackRate }`; cada item `{ textId, number, variantId, durationMs }` dos concluídos tocáveis, na ordem por número; vazio vira `null` (o cartão some, D8) |

Como `readToday` junta, sem copiar regra: `listTexts` (existente, `server/texts/texts.ts`) dá fase, escutas, frases, arquivado,
`createdAt` e, depois da T02, `lastStudiedAt`; `readPlayableTexts` (existente, `server/playlist/playable.ts`) dá os tocáveis (um
áudio por texto, não arquivado, o que a playlist da 1.10 toca) e a velocidade padrão; `readSettings` dá a meta e o fuso; uma
soma em SQL dá os segundos do dia (3.2). As leituras rodam **em série** (no teste a conexão é uma só, como em `playable.ts`).
A escolha do destaque e dos outros, a seleção dos concluídos e o resumo são funções puras de `domain` (3.1), testadas sem banco.

Custo: cerca de doze consultas pequenas por leitura, e a Hoje relê a cada batida de 30 s com a revisão tocando. Num usuário só é
aceitável; o limite está na seção 6 com o gatilho para enxugar.

### 2.2 `lastStudiedAt` em `listTexts` (decisão 1)

`TextSummary` ganha `lastStudiedAt` (ISO ou `null`): o maior entre `lastListenAt` e o maior `ended_at` das sessões de estudo do
texto (qualquer modo, inclusive `playlist`). Uma agregação por texto, no mesmo passo que `textIdsWithOtherEvents` já faz sobre
`study_session`. `lastListenAt` continua (a lista e os testes da 1.7 o usam). Sem a decisão 1, esta seção não existe e a Hoje usa
`lastListenAt`.

## 3. Peças

### 3.1 Regra pura nova: `src/domain/today.ts` (sem React, sem relógio)

| Assinatura (descrição) | O que faz |
|---|---|
| `dayWindow(nowMs, timezone)` | o dia de `nowMs` no fuso: `{ day, startMs, endMs }` (início inclusivo, fim exclusivo). Usa `localDay` e `timezoneOffsetMinutes` de `domain/timezones` (as funções que a 1.9 deixou para a 1.11 e a 3.1); confere o deslocamento de novo no início do dia, para um fuso com horário de verão não errar a janela |
| `minutesFromSeconds(totalSeconds)` | soma em segundos primeiro, depois piso em minutos (D3: "arredonda para baixo" sobre o total, nunca por sessão) |
| `goalProgress(minutes, goalMinutes)` | `{ minutes, goal, remaining, done, percent }`; `remaining` nunca negativo, `done` quando `minutes >= goal`, `percent` limitado a 100 |
| `formatTodayHeading(nowIso, timezone)` | "Quarta · 9 de dezembro" (dia da semana sem "-feira", com maiúscula; `Intl` em `pt-BR` no fuso). C-08 |
| `pickToday(texts)` | recebe os textos (com `archived`, `phase`, `createdAt`, `lastStudiedAt`, `number`, `title`, `listens`, `sentenceCount`); candidatos: não arquivados e fora de `done`; ordena com `sortTexts(..., 'studied')` (3.3); `focus` é o primeiro (`continue` se tem `lastStudiedAt`, senão `start`); `others` são os seguintes **com** `lastStudiedAt`, no máximo 4, só quando o destaque é `continue`; sem candidato, `focus` é `null` |
| `REVIEW_CRITERION`, `reviewOrigin()` | o critério "fase Concluído" (modo `phase`, fases `done`) e a chave dele (`criterionKey` de `domain/playlist`). É o `origin` da fila que a Hoje monta e o que identifica "a revisão" no motor |
| `modeOf(phase)` | `primaryMode(phase)` de `domain/phase` (existente); não é cópia, só o nome usado pela tela (3.8) |

### 3.2 Minutos do dia no fuso

- **Onde fica a conta.** A janela do dia é calculada em JavaScript (`dayWindow`), em instantes. O SQL só soma: `sum(active_seconds)`
  das sessões do usuário com `started_at >= início` e `started_at < fim`, pelo índice `(user_id, started_at)`. O fuso nunca vai ao
  SQL (a 1.9 deixou o aviso: calcular o dia no SQL exigiria conferir o nome contra `pg_timezone_names`). O piso em minutos é
  `minutesFromSeconds` (domínio), testado sem banco; o banco prova a janela.
- **Todos os modos entram**: `unravel`, `practice`, `master` e `playlist` (D3), sem filtro de modo.
- **Sessão que cruza a meia-noite** conta inteira no dia em que **começou** (arquitetura §5). Consequência registrada como limite
  (seção 6): quem estuda de 23h50 a 0h20 vê o dia novo zerado até a primeira sessão que comece depois da meia-noite (uma pausa de
  30 min ou outro texto/modo abre outra). A alternativa de repartir a sessão pela janela contraria o §5 e o `localDay` que a 3.1
  usará para a ofensiva; não é adotada sem o dono.
- **Sessão de ontem** (no fuso) não entra: o teste usa início às 23h59 e às 00h00 do fuso de Ajustes, não o do banco.
- **Mudar o fuso** em Ajustes vale na leitura seguinte (D10 da 1.9): nada gravado, nada a migrar.
- Minutos não gravados ainda (na fila do aparelho) não entram (D4). A tela mostra o número do servidor.

### 3.3 Reuso da ordem "Estudados recentemente" e da regra dos tocáveis

**Ordem.** `pickToday` chama `sortTexts(texts, 'studied')` de `domain/text-list.ts`: a mesma função da lista de Textos, sem
segunda consulta parecida (decisão da spec). Para que as duas telas concordem quando a sessão conta (decisão 1), a T01 troca o
campo lido pelo ramo `studied` de `lastListenAt` para `lastStudiedAt` (o tipo `Pick<TextSummary, ...>` do `sortTexts` muda de
uma chave para a outra; o empate e os "sem estudo no fim, por Recentes" ficam como estão). Prova: `text-list.test.ts` ganha o
caso "só sessão" e o da lista de Textos passa a ordenar igual à Hoje.

**Tocáveis.** Nada novo na regra: `readPlayableTexts` e `selectTexts`/`summarize`/`buildQueue` de `domain/playlist.ts` são os da
1.10. O servidor aplica `selectTexts(tocáveis, REVIEW_CRITERION)` e manda só os itens; o resumo do cartão ("n textos · n min") é
`summarize` dos itens que `planPlaylist` (3.4) devolve, ou seja, do que realmente toca. Não há `domain/playlist.ts` duplicado.

**Extração necessária.** `usePlaylistQueue.play` (feature `playlist`) monta a fila e a lista de opções do motor dentro do hook,
amarrada à URL e à edição da prévia. A Hoje não pode importá-lo (uma feature não importa outra). A peça compartilhada é uma função
pura nova em `domain/playlist.ts`, `planPlaylist(items, { criterion, edit, shuffle, repeat, seed, rate })`, que devolve
`{ variantIds, init, truncated }` (`init` tem a forma de `PlaylistInit` do motor: `origin`, `repeat`, `shuffled`, `baseOrder`,
`rate`). Ouvir passa a usá-la (comportamento idêntico, provado pelos testes existentes de `ouvir-page` e `playlist`); a Hoje a usa
com `NO_EDIT`, embaralhar ligado, repetir desligado.

### 3.4 Revisar ouvindo: iniciar pela mesma peça e saber que está tocando

- **Iniciar.** O toque em "Tocar" chama `planPlaylist` com os itens da leitura e a semente corrente, e entrega o resultado ao
  motor do mesmo jeito que Ouvir (`player.play(variantIds, 0, { playlist: init })`). Mesma função de plano, mesma chamada ao motor:
  nenhuma regra de fila escrita na Hoje. O mini-player aparece sozinho (há áudio carregado e nenhum cartão de Detalhe à vista).
- **Preparar.** Como em Ouvir, a URL da primeira faixa fica em mãos antes do toque (`player.prepare`), porque o Safari recusa tocar
  depois de uma espera. Na Hoje a semente é a **corrente** e a primeira faixa preparada é a que toca; depois do toque sorteia-se a
  próxima. (Em Ouvir a faixa preparada com embaralhar ligado pode diferir da tocada; é achado lateral, fora desta entrega: seção 6.)
- **Saber que está tocando.** Hook `useReviewPlayback` em `features/today`, lendo só `usePlayerState()`: "ligada" = `playlist` não
  nulo, `origin` igual a `reviewOrigin()` e fila não vazia. Botão: ligada e `playing` ou `loading` → Pausar (`player.pause()`);
  ligada e `paused` (não terminada) → Tocar, que **retoma** (`player.resume()`), sem refazer a fila embaralhada; qualquer outro caso
  (não ligada, `ended`, `failed`, `missing`) → monta a fila nova. Nenhum estado próprio. Ouvir com o mesmo critério `fases=concluido`
  gera o mesmo `origin`: a Hoje mostra "tocando" também nesse caso, o que é verdade (é a mesma playlist).
- **Abrir Ouvir.** O resto do cartão é um link para `/ouvir` com a URL que `ouvirSearchParams` monta a partir de `REVIEW_CRITERION`
  (hoje `?fases=concluido`; os padrões ficam fora da URL). Nenhuma string de URL escrita à mão na Hoje.
- Acessibilidade: o play/pause é um botão fora do link (os dois não se aninham), com nome "Tocar a revisão" / "Pausar a revisão".

### 3.5 Atualizar os minutos sem estado em dois lugares (D4, C-06)

A leitura é sempre o Query; o que muda é **o gatilho** de uma releitura:

| Gatilho | Mecanismo |
|---|---|
| Abrir a tela | loader da rota com `fetchQuery` e `staleTime: 0`, `gcTime: 0` na rota (Ouvir e Textos fazem igual) |
| Voltar o foco | `refetchOnWindowFocus: 'always'` só nesta consulta. O `staleTime` padrão de 30 s do app faria um retorno rápido não reler; `'always'` relê e não duplica a leitura no carregamento (não mexe em `refetchOnMount`) |
| Batida de 30 s | o rastreador do tempo de estudo (`shared/study-time`) põe a sessão na `StudySessionQueue`, que envia na hora e avisa `onDelivered` **depois do servidor confirmar**. Um hook novo `useOnStudySessionDelivered`, par do `useOnListenDelivered` em `shared/listen/use-listen-queue.ts`, invalida `todayKeys.all`. Vale para qualquer modo e não só para a revisão; com a Hoje aberta e a playlist tocando é o que faz o número andar |
| Escuta confirmada | o `useOnListenDelivered` existente também invalida `todayKeys.all` (muda escutas e a ordem) |

Sem estado em dois lugares: nada soma segundos no aparelho nem guarda "minutos locais"; o aviso de entrega só diz "o servidor
tem coisa nova, releia". A resposta que chega é a única verdade. `invalidateQueries` cancela a leitura em voo e começa outra
(`cancelRefetch`), então a resposta velha não sobrescreve a nova; a T04 prova com leitura atrasada.

### 3.6 Modo da fase e URL de cada modo

`primaryMode(phase)` de `domain/phase.ts` (existente) é o "modo da fase". O texto de cada botão é o nome do modo, não o da fase.

| Fase do texto | Modo | Botão | URL (variante omitida: abre a primeira) |
|---|---|---|---|
| Novo | `unravel` | Desvendar | `/textos/$textId/desvendar` |
| Desvendando | `unravel` | Desvendar | `/textos/$textId/desvendar` |
| Praticando | `practice` | Praticar | `/textos/$textId/praticar` |
| Dominando | `dominate` | Dominar | `/textos/$textId/dominar` |
| Concluído | não aparece (D5 e D7 excluem concluídos) | | |

O "Começar" (D6) usa o mesmo mapa: texto novo vira Desvendar. A linha de "Outros em andamento" abre o Detalhe (`/textos/$textId`);
o círculo abre o modo da fase, como link irmão da linha (o título é o link esticado, o círculo fica acima dele; dois `<a>`
nunca se aninham).

### 3.7 Peças compartilhadas (extrair, sem copiar)

Cada item sai de onde mora e vira peça de `shared`, com o chamador antigo passando a importá-la. Nenhuma muda de comportamento;
as suítes existentes valem como prova.

| Peça | Hoje | Vai para | Usada por |
|---|---|---|---|
| `numberLabel`, `textsLabel`, `totalLabel` | `features/playlist/labels.ts` | `shared/lib/labels.ts` (`criterionLabel` fica em `playlist/labels.ts`, que importa dali) | playlist, today |
| `listensLabel`, `sentencesLabel` | `features/texts/text-card.tsx` (`sentencesLabel` reexportado por `text-list.tsx` para um teste) | `shared/lib/labels.ts`; o reexporte e o teste passam a importar de lá | texts, today |
| `ModeLink` | `features/study/phase-card.tsx` | `shared/components/mode-link.tsx` (mesma API: modo, `textId`, `variante`, `className`, `origin`, `playIcon`) | study, today |
| `ProgressBar` (o `<progress>` nativo com as classes da barra) | duas cópias: `audio-panel.tsx` e `translation-step.tsx` | `shared/components/progress-bar.tsx` | texts (as duas), today. A CSP proíbe `style` inline e o `<progress>` dispensa `useCssVar`, o que também o faz renderizar certo no servidor |
| `useOnStudySessionDelivered` | não existe | `shared/listen/use-listen-queue.ts` | today |
| `planPlaylist` | dentro de `usePlaylistQueue.play` | `domain/playlist.ts` (3.3) | playlist, today |
| Rótulo do nome do modo ("Desvendar", "Praticar", "Dominar") | texto solto em `mode-switch.tsx` e em `phase-card.tsx` | `shared/lib/phases.ts` (`MODE_LABEL`), usado por `ModeSwitch`, `PhaseCard` e a Hoje | study, today |

### 3.8 Telas e componentes novos (`features/today`, rota `routes/_authed/index.tsx`)

| Arquivo | Papel |
|---|---|
| `queries.ts` | `todayKeys` e `todayQueryOptions()` (`retry: false`, `refetchOnWindowFocus: 'always'`) |
| `today-page.tsx` | lê a consulta com `useSuspenseQuery` (`data`, `isRefetchError`, `refetch`), escolhe o estado (vazio, normal, sem destaque) e liga as peças. Duas colunas no computador (Continuar e Revisar à esquerda, Outros à direita), uma coluna no celular; mesmo componente, classes responsivas |
| `goal-card.tsx` | "14 / 20 min", `ProgressBar`, "faltam n min" ou "✓ Meta do dia batida" (`goalProgress`); faixa no computador, cartão no celular |
| `focus-card.tsx` | "Continuar"/"Começar": `#número · fase · escutas`, título, `duração · frases` e o `ModeLink` com o nome do modo |
| `others-list.tsx` | linhas: número, título (link para o Detalhe), selo da fase, escutas, círculo com o modo |
| `review-card.tsx` | o cartão "Concluídos · n textos · n min · embaralhado", o botão (3.4) e o link para Ouvir |
| `today-states.tsx` | `TodaySkeleton` (esqueleto com os blocos de `shared/components/skeleton.tsx`, no formato da tela), `TodayError` (`LoadFailure` com o `h1` "Hoje" e `router.invalidate()`) |
| `stale-notice.tsx` | o aviso do topo (3.9) |
| `use-refresh-today.ts` | os dois ouvintes de entrega (3.5) |
| `use-review-playback.ts` | 3.4 |

O `h1` "Hoje" e a data no topo ("Quarta · 9 de dezembro", `formatTodayHeading`) ficam fora do que o estado troca, como em Ouvir.
Sem `style` inline em nenhum arquivo (regra de `frontend.md`, reprovada por `pnpm lint`): largura de barra pelo `<progress>`,
tamanhos por classe, nada de variável CSS escrita no JSX. O esqueleto e o aviso usam só tokens do tema.

### 3.9 Falha ao atualizar com dado em tela, usando o que existe

- **Sem dado** (primeira leitura falha): o `errorComponent` da rota mostra `LoadFailure` (`shared/components/load-failure.tsx`) com
  "Não foi possível carregar", o texto de apoio e o `RetryButton`, que chama `router.invalidate()`. É o molde de Ouvir e Textos.
- **Com dado** (a releitura falha): `useSuspenseQuery` só lança erro quando não há dado (o padrão do `throwOnError` dos hooks
  suspensos), então a tela continua com o último resultado e `isRefetchError` fica verdadeiro. `StaleNotice` mostra no topo, acima da
  meta, a faixa de `role="alert"` do protótipo com o mesmo `RetryButton`, que chama `refetch()` e fica desligado enquanto relê. A
  faixa é peça nova só nas classes (borda com `destructive`, cartão); botão, texto de falha e tokens são os existentes. O
  `NoticeRegion` não serve: é o aviso flutuante de ações, de 3 s, e o protótipo aprovado quer a faixa fixa no topo.

## 4. Concorrência

| Situação | O que o desenho garante |
|---|---|
| Duas abas | Cada aba lê o servidor; nada é gravado pela Hoje. Duas abas tocando contam tempo em dobro (limite da 1.9, não novo). Cada aba tem a própria fila do aparelho: o aviso de entrega vem da fila daquela aba |
| Voltar rápido (sair e entrar na Hoje) | O loader relê (`staleTime: 0`, `gcTime: 0`); a revisão que toca é do motor e sobrevive: o botão volta a "Pausar" porque lê `origin` e `status` |
| Sair no meio | Nada a desfazer: a tela não tem escrita. A sessão e a escuta pendentes saem pela fila do aparelho (1.7 e 1.9) |
| Rede fora ao abrir | `errorComponent` com "Tentar de novo"; rede fora ao reler: faixa no topo e o conteúdo fica (3.9). A playlist já tocando segue pelo motor |
| Resposta atrasada | `invalidateQueries` cancela a leitura em voo e começa outra; a velha não sobrescreve a nova. Duas invalidações em seguida (entrega de sessão e de escuta) acabam numa leitura só visível. A T04 prova com uma leitura que fica pendente até a segunda acontecer |
| Virar o dia com a tela aberta | A data e os minutos vêm da mesma resposta; ficam do dia antigo até a próxima releitura (foco, entrega de sessão ou entrar de novo). Com a revisão tocando a releitura é em até 30 s. Limite na seção 6 |
| Meta mudada em Ajustes (outra aba) | A meta vem na leitura; a Hoje a mostra na próxima releitura. Não há chave `['settings']` lida aqui, então não há invalidação cruzada a manter |
| Texto concluído, arquivado ou apagado em outra aba | A próxima leitura reflete. A fila já montada segue pelo motor e o motor pula o áudio que sumiu (aviso global da 1.10) |
| Duplo clique em Tocar | `player.play` substitui a fila; nada é gravado no ato (eventos nascem do fim da faixa). O segundo clique ainda vê o estado antigo por um quadro e refaz a fila, igual a Ouvir |
| Tocar com a fila de Ouvir já no motor | Substitui a fila (como qualquer outro "tocar"); a Hoje passa a "ligada" na hora, pelo `origin` |
| Trocar de conta | As leituras são por sessão (`authed`); a chave `['today']` fica no cache da página, como as outras telas |

## 5. Testes por critério

Rodar com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez. Para cada teste novo, a pergunta "falharia se o comportamento
estivesse errado?" (`testing.md`).

| Critério | Provas | Arquivos |
|---|---|---|
| C-01 | unitário: janela do dia (início, fim, 23h59 e 00h00 em Recife, Manaus, Noronha e Rio Branco; dia seguinte começa exatamente em `endMs`), piso do total (59 s é 0 min; sessões de 40 s e 40 s dão 1 min, não 0), `goalProgress` (batida exata, acima, `remaining` sem negativo). Banco: sessões de todos os modos entram; ontem no fuso fica fora e hoje no fuso entra mesmo quando em UTC é outro dia; sessão iniciada às 23h50 e terminada às 00h20 conta no dia em que começou; outra conta não entra; sem linha de ajustes vale meta 20 e Recife; mudar o fuso muda o resultado. DOM: "14 / 20 min", "faltam 6 min", "✓ Meta do dia batida" com a barra cheia, `progress` com `value`/`max` | `domain/today.test.ts` (novo), `server/today/today.db.test.ts` (novo), `features/today/today.server.db.test.ts` (novo: `authed` e `strictObject`), `features/today/today-page.dom.test.tsx` (novo) |
| C-02 | unitário: o mais recente por `lastStudiedAt`; só sessão conta; arquivado e concluído fora; empate cai na ordem de Recentes; sem estudo cai em `start`. Banco: `lastStudiedAt` é o maior entre escuta e sessão e nulo sem nenhuma. DOM: número, fase, escutas, duração e frases; o botão leva ao modo da fase (Praticar em Praticando) | `domain/today.test.ts`, `domain/text-list.test.ts` (caso só sessão), `server/texts/texts.db.test.ts` (`lastStudiedAt`), `today.db.test.ts`, `today-page.dom.test.tsx`, e2e `hoje-continuar` |
| C-03 | DOM: "Começar" com Desvendar; sem textos, "Cadastre seu primeiro texto" com Novo texto e a meta visível; só concluídos, sem destaque (decisão 2) | `today-page.dom.test.tsx`, e2e `hoje-continuar` |
| C-04 | unitário: no máximo 4, sem repetir o destaque, mesma ordem, só com estudo; vazio some. DOM: a linha abre o Detalhe e o círculo abre o modo; sem outros a seção não existe | `domain/today.test.ts`, `today-page.dom.test.tsx`, e2e `hoje-continuar` |
| C-05 | unitário: `planPlaylist` (embaralha com semente, `origin`, `baseOrder`, corta em 500) e o resumo; Ouvir segue igual (suítes existentes de playlist). DOM com o motor de teste (`player-test-kit`): tocar monta a fila embaralhada com `origin` de `REVIEW_CRITERION` e o botão vira Pausar; Pausar pausa; Tocar de novo retoma sem trocar a ordem; fila de outro critério não vira "tocando"; sem concluídos tocáveis o cartão não existe; o link tem `?fases=concluido`. E2E: tocar sem sair da Hoje, mini-player no pé do menu (computador) e acima da barra (celular), abrir Ouvir com o critério | `domain/playlist.test.ts` (`planPlaylist`), `today-page.dom.test.tsx`, `use-review-playback.dom.test.tsx` (novo), e2e `hoje-revisar` |
| C-06 | DOM: entrega de sessão e de escuta invalidam a consulta e o número muda quando o servidor devolve outro; voltar o foco relê; resposta velha atrasada não sobrescreve a nova; sem entrega não relê. E2E: sessão semeada com 14 min e 55 s, revisão tocando por alguns segundos e a batida (relógio do navegador adiantado, se o `page.clock` cobrir `setInterval` e `Date.now` do rastreador; senão uma espera real de ~35 s num único teste) mostra 15 min sem recarregar | `use-refresh-today.dom.test.tsx` (novo), `shared/listen/use-listen-queue` (teste do novo hook), e2e `hoje-revisar` |
| C-07 | DOM: esqueleto (`role="status"`, `aria-busy`); falha sem dado com "Não foi possível carregar" e "Tentar de novo" que relê; falha ao atualizar mantém o conteúdo com a faixa no topo e o botão relê e a faixa some. E2E: `+~lento` mostra o esqueleto, rede fora ao abrir mostra a falha e o botão recupera; rede fora ao voltar o foco mantém a tela | `today-page.dom.test.tsx`, e2e `hoje-falha` |
| C-08 | unitário: `formatTodayHeading` ("Quarta · 9 de dezembro") com instante perto da meia-noite em dois fusos (o dia muda com o fuso), sem "-feira", maiúscula | `domain/today.test.ts` |
| C-09 | capturas do build em 1280 e 390 px, claro e escuro, de cada estado do protótipo (normal, tocando, sem texto, sem estudo e meta batida, sem concluídos, carregando, falha, falha ao atualizar); axe e teclado (Tab percorre meta, destaque, linhas, círculos, play e link do cartão; foco visível); console sem erro | e2e `hoje-axe`, `hoje-celular`, `pnpm captures` |

Existentes afetados pelas extrações (3.7), que devem passar **sem alteração** além do caminho de import: `ouvir-page.dom.test.tsx`,
`queue-list.dom.test.tsx`, `text-list.dom.test.tsx`, `text-card`, `audio-upload.dom.test.tsx`, `translation-step.dom.test.tsx`,
`use-study-time.dom.test.tsx`, `no-inline-style.dom.test.tsx` (a Hoje entra na varredura de `style` inline: o teste do `ProgressBar`
renderiza no servidor e não pode achar `style=`).

E2E (`e2e/hoje-*.e2e.ts`, um arquivo não depende de outro) e a linha da tabela de `.claude/rules/testing.md` na T07:

| Arquivo | O que prova |
|---|---|
| `hoje-continuar` | C-01, C-02, C-03, C-04: minutos da conta do e2e e meta (a sessão semeada começa em `startMs + 1 s` do dia do fuso, não em "agora menos um minuto", para não oscilar perto da meia-noite), Continuar e Outros, modo por fase, Começar, sem textos |
| `hoje-revisar` | C-05, C-06: tocar sem sair, mini-player, pausar, abrir Ouvir com `?fases=concluido`, sem concluídos some, a batida muda os minutos |
| `hoje-falha` | C-07: esqueleto, falha ao abrir, falha ao atualizar |
| `hoje-axe` | C-09: axe em 1280 e teclado |
| `hoje-celular` | C-09: 390 px (mini-player acima da barra, faixa de falha, uma coluna) |

## 6. Fora do desenho

- **Limites candidatos** (entram em "Limites aceitos" da spec no commit do teste que os documenta):
  1. Sessão que cruza a meia-noite fica no dia em que começou (arquitetura §5): o dia novo mostra 0 min até começar outra sessão.
  2. Com a aba aberta pela virada do dia, data e minutos ficam velhos até a próxima releitura.
  3. Mais de 500 concluídos tocáveis: o cartão conta a fila de 500 (como Ouvir: "Fila limitada a 500 textos"); o payload leva todos.
  4. Custo por leitura (cerca de doze consultas, por reaproveitar `listTexts` e `readPlayableTexts` inteiras). Gatilho para enxugar:
     passar de uns 500 textos ou de uma leitura acima de 200 ms; a saída é extrair a agregação de estudo e a lista de tocáveis em
     consultas só do que a Hoje mostra.
  5. As escutas da Hoje são as do servidor; a lista de Textos e o Detalhe somam as da fila do aparelho (`useListenCount`). Um
     número pode diferir por segundos. Não somar no aparelho é o D4.
  6. "Voltar" no Detalhe aberto a partir da Hoje segue a regra atual (origem só da lista de Textos): não volta para a Hoje por
     estado, só pelo histórico do navegador. Estender `history-state` para a Hoje fica para quando o dono pedir.
- **Achado lateral, fora do escopo**: em Ouvir, com Embaralhar ligado, a faixa preparada antes do toque (`prepare`, com a semente
  da prévia) pode não ser a primeira da fila que toca (a semente é sorteada no toque). Só afeta o Safari. A Hoje não repete o
  defeito (3.4); corrigir Ouvir mexe em comportamento testado e fica a critério do orquestrador.
- Ofensiva, onda e conquistas, ícone de Ajustes no topo e "Revisão de hoje" dos cards: fora, como na spec.
- Sem link para mudar a meta (D12).

## 7. Decisões para o dono

Cada frase da arquitetura que o desenho estende ou contraria (lição da 1.9), e as decisões que dela saem.

**Estende, sem contrariar (nenhuma precisa de ok):**

- §4 "loader com `fetchQuery`/`staleTime: 0` nas telas que precisam da versão atual": a Hoje é essa tela; segue.
- §4 "depois de salvar, invalidar a consulta": aqui a invalidação vem do **aviso de entrega** das filas do aparelho (o evento que
  muda o número), não de um salvar da própria tela. Mesmo princípio, outro gatilho.
- §4 / `frontend.md` "uma entidade tem uma chave só": a Hoje não guarda entidade, guarda uma visão do dia com os itens da revisão
  copiados do que a playlist lê. É o que o D1 do dono pediu (uma leitura que junta tudo); a chave `playlistKeys.texts()` de Ouvir
  não é tocada e relê ao entrar (`staleTime: 0`), então nenhuma tela mostra o dado da outra.
- Configuração do Query: `refetchOnWindowFocus: 'always'` só na consulta da Hoje (o padrão do app é o `staleTime` de 30 s).
- §5 "o dia da sessão é o dia em que ela começou": seguido (3.2). O limite 1 da seção 6 é consequência, não contradição.
- §2/`server.md` "progresso é calculado dos eventos": minutos e `lastStudiedAt` saem de `study_session` e `listen`; nada novo é gravado.

**Decisões para o dono** (aprovadas em 17/12/2026, "sim": as três recomendações):

1. **"Estudados recentemente" passa a contar a sessão, nas duas telas.** Fato: hoje a ordem da lista de Textos usa só a última
   escuta; a spec (D5) diz "escuta ou sessão" e também "a mesma ordem da lista". As duas frases só valem juntas se a lista também
   passar a contar sessão. O Desvendar não grava escuta, então sem isso um texto que só foi desvendado não é "Continuar" nem "em
   andamento". Efeito visível: na lista de Textos, "Estudados recentemente" passa a levar em conta o último estudo de qualquer modo
   (e não só a última escuta). **Recomendação: sim** (2.2, 3.3). Se não, a Hoje usa só a escuta e o Desvendar fica fora do
   "Continuar".
2. **Estado não desenhado: só há textos concluídos ou arquivados.** O protótipo cobre vazio, sem estudo, sem concluídos, meta
   batida e os de falha; não cobre "tenho textos, mas todos concluídos". **Recomendação:** sem destaque e sem "Outros"; a tela
   mostra a meta e o cartão Revisar ouvindo (se houver concluídos com áudio), sem texto novo nem estado novo no protótipo. Se
   também não houver concluídos com áudio, só a meta. Se o dono preferir uma mensagem ("Tudo concluído"), isso volta ao protótipo.
3. **Texto incompleto como destaque.** Um texto sem frases, sem áudio ou sem marcação pode ser o "Continuar" ou o "Começar". As
   telas de destino já explicam o que falta (Desvendar sem frases, Dominar "ainda não tem áudio"). **Recomendação:** não filtrar
   nesta entrega (a Hoje não inventa regra de "pronto para estudar"); se virar incômodo, entra com protótipo.

## Revisão do orquestrador

(a preencher)
