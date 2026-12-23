# 1.11c: design técnico

Spec: [spec.md](spec.md) · Tarefas: [tasks.md](tasks.md). Escrito na T00 pelo implementador, sem código; revisado pelo
orquestrador antes da T01. É o guia das tarefas: cada uma cita a seção que segue. Desvio depois da aprovação se relata
antes de fazer e volta para cá no mesmo commit.

## 0. Medidas

gzip -9, KB = 1000 bytes: fecho dos imports estáticos dos `preloads` de cada rota no manifesto do Start. "Arquivos" é o
maior número entre as rotas. Builds temporários, desfeitos.

| Opção | login | Hoje | Ouvir | Textos | Detalhe | Praticar | arquivos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Teto | 220 | 245 | 255 | 275 | 260 | 280 | 30 |
| Hoje em dia | 277,5 | 263,8 | 259,8 | 322,3 | 366,7 | 334,3 | 28 |
| `defaultBehavior`, quatro grupos | 212,2 | 234,7 | 245,7 | 328,2 | 353,9 | 334,1 | 77 |
| Só mover esqueletos e erros | 212,8 | 234,5 | 245,8 | 328,5 | 353,7 | 333,2 | 72 |
| Mover + editor tardio | 212,8 | 234,6 | 245,9 | 266,5 | 285,9 | 271,9 | 62 |
| Mover + editor + Markdown tardios | 212,8 | 234,6 | 245,9 | 266,5 | 250,3 | 271,9 | 62 |
| Só o agrupamento (§3.2) | 279,1 | 265,4 | 261,5 | 322,2 | 366,3 | 334,1 | n/a |
| Só editor + Markdown + agrupamento | 279,1 | 265,6 | 261,6 | 262,3 | 271,5 | 275,5 | n/a |
| **Escolhida: mover + editor + Markdown + agrupamento** | **213,7** | **242,6** | **249,7** | **257,3** | **247,7** | **262,4** | **25** |

- Sem agrupamento os arquivos passam de 30; sem uma das outras três mudanças algum teto estoura. As quatro são necessárias.
- Na escolhida, sem teto: arquivados 257,9; novo/editar 238,1 + editor tardio 62,1 (com as dependências); dominar 259,7; desvendar 247,6;
  ajustes 269,2. Margem menor: Hoje, 2,4 KB.
- Um grupo único de código comum não cabe no login (254,5); `strictExecutionOrder` soma ~10 KB e estoura os tetos.
- O Markdown (35,7 KB) só desce quando há nota; o Detalhe medido é o de um texto sem nota.

## 1. Estado

Nada novo no servidor, na URL ou em armazenamento. Só estado de módulo, por aba:

- `features/texts/editor-code.ts`: o componente do editor, depois de baixado.
- `shared/components/markdown-notes.tsx`: o corpo do Markdown baixado (ou a promessa em andamento, ou a falha).

## 2. Servidor e dados

Sem tabela, migração ou server function nova. Muda só quando os loaders de estudo terminam (§3.1).

## 3. Peças

### 3.1 Código por tela (C-01, C-03, C-04)

**Esqueletos e erros** saem das telas e continuam no pedaço inicial (disponíveis sem rede):

- `features/texts/text-states.tsx`: `TextListSkeleton`, `TextListError`, `ArchivedListError`, `TextEditorLoadError`,
  `TextEditorRouteError` (hoje em `text-list.tsx` e `archived-list.tsx`).
- `features/playlist/ouvir-states.tsx`: `OuvirSkeleton`, `OuvirError` (hoje em `ouvir-page.tsx`).

Sem `defaultBehavior` novo no plugin de rotas.

**Editor**, `features/texts/editor-code.ts`:

- `editorPiece`: componente vazio com `preload()` (importa `text-editor-page`, guarda o componente e apaga o próprio
  `preload`) e `failsInPlace: true`.
- `EditorScreen()`: desenha o componente guardado.

`textos.novo` e `textos.$textId.editar` ganham `component: editorPiece` e `codeSplitGroupings: []`. A casca
`textos.tsx` troca `<TextEditorPage />` por `<EditorScreen />`, com a mesma condição: continua uma instância só, e o
primeiro Salvar (novo → editar) não remonta. O router já espera `preload` na navegação e antes de hidratar, então não há
`Suspense`, `lazyRouteComponent` nem mudança de loader. No servidor o mesmo `preload` roda antes de renderizar.

`shared/lib/route-chunks.ts`: `chunksLoaded` passa a contar como pronta a peça com `failsInPlace` (opção explícita).
A espera da sessão em `_authed` existe porque o pedaço preguiçoso do router recarrega a página quando falha; o editor
nunca recarrega, então não precisa dela. Sem isso, "Novo texto" pela primeira vez com o servidor fora trocaria o erro
dentro do app (hoje) pelo erro do app inteiro.

**Markdown**, em `markdown-notes.tsx` (a API `MarkdownNotes` não muda):

- O corpo vai para `markdown-body.tsx`, importado por um módulo de estado com `use()` dentro de um `Suspense` local.
  O `fallback` é a nota em texto simples (`whitespace-pre-line`). Nem `lazyRouteComponent` (recarrega a página) nem
  `React.lazy` (a falha subiria para a rota).
- `preloadNotes()` nunca rejeita. Os loaders do Detalhe e das telas de estudo a esperam só quando há nota (`text.notes`
  ou nota em alguma frase). Assim o servidor renderiza o Markdown pronto, sem streaming, e a navegação não salta.
- Na hidratação o loader não roda: o HTML do servidor fica até o pedaço chegar. `MarkdownNotes` é `memo` por causa
  disso: uma atualização na fronteira ainda por hidratar (abrir as notas) trocava o HTML do servidor pelo texto simples
  (visto no e2e; achado na T02).

O que acontece quando o código tardio não chega:

| Caso | Editor | Markdown |
| --- | --- | --- |
| Rede ou servidor fora, na troca de tela | `TextEditorRouteError` dentro do app, "Tentar de novo" (`router.invalidate`), sem recarregar | a tela abre (se os dados vierem) com a nota em texto simples |
| Carga direta da URL | o HTML do servidor aparece; a falha vira o mesmo erro, sem laço de recarga | fica o HTML do servidor |
| Deploy novo, arquivo antigo sumido | o mesmo erro; "Tentar de novo" só resolve depois de recarregar a página (§6) | texto simples até recarregar |

Os demais pedaços (os de rota) seguem como na 1.11b.

### 3.2 Agrupamento (C-01, D3)

`vite.config.ts`, só no cliente (`environments.client.build.rolldownOptions.output.codeSplitting`):

- `includeDependenciesRecursively: false`.
- `base`: `tags: ['$initial']`, prioridade 4, com dependências.
- `primitives`: prioridade 3, com dependências; o que o login divide com o app (ícones fora de `icons/`, e de
  `@base-ui` `createBaseUIEventDetails`, `reason-parts`, `useBaseUiId`, `useValueChanged`, `useOnMount`, `useTimeout`,
  `useForcedRerendering`, `useId`).
- `common`: `minShareCount: 5`, prioridade 2.
- `icons`: `lucide-react`, prioridade 1.

A lista `primitives` é frágil a atualização do Base UI; o C-02 pega. O grafo estático medido não tem ciclo entre pedaços.

### 3.3 Teto (C-02)

`scripts/check-bundle-size.ts`, chamado em `buildAndCheck()` de `scripts/gate.ts` depois do `check-client-bundle`.
O CI já roda `gate:all`. Custo: menos de 0,3 s (o build de ~3 s já existe).

- Falha se uma rota com teto passar dele ou de 30 arquivos, ou se houver ciclo estático entre pedaços.
- Teto absoluto da spec, sem base relativa nem tolerância: o gzip é determinístico e a menor folga é 2,4 KB.
- Imprime a tabela de todas as rotas e o pedaço tardio do editor.
- A conta (fecho + gzip) é função pura com teste; o script só lê `dist/`.

### 3.4 Animações (C-05)

`src/styles.css`: `@import "tw-animate-css";` (as classes já estão em `shared/ui`) e
`@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation: none; } }`, fora de `@layer`, o que já vence as utilitárias sem `!important`.
A versão instalada (1.4.0) não trata movimento reduzido. As outras animações do app já param nesse modo; transições não
mudam. É CSS puro, sem efeito na CSP. O Base UI espera a animação de saída (`getAnimations`) antes de desmontar; com
`none` desmonta na hora, e no happy-dom também.

### 3.5 Foco (C-06, C-07, C-08)

- **C-06** `queue-list.tsx`: o efeito que já devolve o foco após mover passa a atender o tirar. No clique, guarda o
  `variantId` do próximo item com "tirar" (pula o que está tocando) ou do anterior, e foca `[data-remove="id"]` depois
  que `items` muda. Sem vizinho, chama `onNoNeighbor()`, e a `ouvir-page` foca o título "Fila" no próprio clique (ele
  fica na tela quando a lista vira `Empty`). `SectionLabel` ganha `titleId` opcional (`id` e `tabIndex={-1}` no `h2`).
- **C-07** `tags-section.tsx`: `add(raw, { keepDraft })`. A sugestão usa `keepDraft: true` e foca `#text-tag`, inclusive
  quando o limite recusa a tag.
- **C-08** `number-stepper.tsx`: `aria-disabled` e clique sem efeito no lugar de `disabled`, com as classes
  `aria-disabled:`. O botão continua focável. Os testes que leem `.disabled` passam a ler `aria-disabled`.
- **C-08** "Tentar de novo": no clique, antes de reenviar, a tela foca o primeiro controle habilitado da linha do
  primeiro campo pendente (`save.unsaved`), achada por `data-setting` (opção nova de `SettingsRow`). É o vizinho da
  mudança que falhou, não o começo da página. `useFocusRescue` não serve: só daria um alvo fixo depois da troca.

### 3.6 Mini-player (C-09)

`mini-player.tsx`, `<section>` do menu lateral: `grid-cols-[minmax(0,1fr)]`, como o `.sp` de `design/telas/ouvir.html`.
Hoje o item de grid com o título tem `min-width: auto` e empurra os botões para fora.

### 3.7 Limpeza (C-10)

- `features/study/use-canonical-search.ts`: `useCanonicalSearch({ to, textId, search, canonical })`. Compara as chaves
  de `canonical` com `search` e, se diferem, navega com `replace: true, state: true`. Usado por Detalhe, Praticar,
  Desvendar (`variante`, `frase`) e Dominar (`variante`, `repetir`, `minutos`).
- `ScreenAudio` vai para um arquivo da feature, usado por Praticar e Dominar, ainda como irmão antes da tela (a ordem
  dos efeitos importa).
- Os 12 nomes da revisão não têm uso nem dentro do próprio arquivo: apagar a declaração inteira, e os imports que
  sobrarem.
- Esperas fixas:

| Onde | Destino |
| --- | --- |
| `cadastro.e2e.ts`, 30 ms entre voltar e avançar | fica, com o motivo: o intervalo curto é o caso testado |
| `cadastro.e2e.ts`, 2000 ms depois de "Continuar editando" | `expect.poll` até não haver server function em voo |
| `player-lifecycle.e2e.ts`, 500 ms após o Salvar abortado | esperar o status "Não foi possível salvar" |
| `player-lifecycle.e2e.ts`, 2000 ms após o Salvar sem sessão | esperar a resposta 401 e o status que ela deixa |
| `ajustes.e2e.ts`, 800 ms com o envio preso | fica, com o motivo: só o tempo prova que o valor antigo não aparece |

## 4. Concorrência

- **Duas abas:** nada compartilhado muda.
- **Voltar e avançar rápido, sair no meio:** `preload` é o mesmo `import()` repetido; o router descarta a navegação
  superada. O pedaço que chega depois só preenche o módulo.
- **Primeiro Salvar:** `editorPiece` já está carregado; novo → editar não espera nem remonta.
- **Rede ou servidor fora:** tabela da §3.1. O pedaço que falhou é pedido de novo na tentativa seguinte (no Chromium o
  `import()` falho não fica em cache; Firefox e Safari podem guardar até recarregar).
- **Markdown:** a promessa é uma por tentativa (nunca uma nova a cada render). Falha marca o estado; o próximo
  `preloadNotes()` tenta de novo. Na falha, a promessa do `use()` fica pendente e o texto simples permanece.
- **Sessão expirada no "Novo texto" ou "Editar" pela primeira vez:** como hoje (o 401 vem do loader).
- **Foco:** quem moveu o foco antes de a lista mudar não é puxado de volta (o alvo só vale para o tirar pedido).

Provado em protótipo: editor tardio (bloqueado, atrasado, carga direta, sem recarga). **Não** prototipados, a provar na
T02: falha e hidratação do Markdown do jeito da §3.1, e o `failsInPlace` com o servidor fora.

## 5. Testes por critério

| Critério | Prova |
| --- | --- |
| C-01 | `check-bundle-size` sobre o build, tabela antes e depois, arquivos por rota |
| C-02 | teste da função de medida (passa e reprova); mutação: import estático do editor de volta, Textos vai a ~318 KB e o script falha |
| C-03 | e2e `cadastro`, `detalhe-variantes`, `desvendar`, `shell` (o `consoleGuard` pega hidratação e CSP); carga direta com o pedaço atrasado não perde o digitado (e ele é salvo, T05b); `markdown-notes.dom.test` e testes de tela com nota passam a usar `findBy` |
| C-04 | e2e `rede-fora`, `login`, `cadastro`, `*-falha`; casos novos: editor bloqueado (erro no app, repetir abre sem recarregar), servidor fora no primeiro "Novo texto", Markdown bloqueado (texto simples, sem recarga); `route-chunks` com `failsInPlace` |
| C-05 | e2e que lê `animationName` do diálogo, menu, seletor e dica, com `emulateMedia` nos dois modos, abrindo e fechando; medidas de caixa logo após abrir passam a chamar `animationsSettled` (ex.: `fluxo.e2e.ts`) |
| C-06 | `queue-list.dom.test` e `ouvir-page`: próximo, anterior, vazio e pulando o que toca |
| C-07 | `tags-variants.dom.test`: rascunho mantido e foco no campo, também no limite |
| C-08 | `number-stepper.dom.test` (foco fica no limite, clique não muda) e `settings-page.dom.test` (foco após "Tentar de novo"), com axe |
| C-09 | `player-shell.e2e`: em 1280 px, botões dentro da seção e a seção dentro do menu, clique em cada um, captura |
| C-10 | testes de tela existentes de URL canônica, teste do hook, `grep` dos 12 nomes, gate, e2e das telas de estudo, `cadastro`, `player-lifecycle`, `ajustes` |

## 6. Fora do desenho

- Pedaços de rota que somem num deploy seguem com a recarga única do router (1.11b).
- Editor ou Markdown que sumiram num deploy só voltam com F5: recarregar sozinho contraria o C-04.
- O Markdown que falhou não é retentado na mesma montagem; a próxima visita tenta.
- O que se digita no editor (ou no login) antes de a página hidratar entra no formulário (T05b,
  `shared/lib/use-typed-before-hydration.ts`): campos de texto com `name`, só os que diferem do HTML do servidor. A leitura
  é no desenho da hidratação, porque o React devolve ao `<textarea>` o texto do servidor. Fica de fora o que se digitar, num
  `<textarea>` que já tinha texto, entre esse desenho e o fim da hidratação. O seletor de idioma não é nativo e nasce
  desligado até hidratar.
- Os campos de texto do editor têm `autocomplete="off"`: no "voltar" por carga completa o navegador repunha o que eles
  tinham, e a leitura acima adotava o valor velho como digitado. O login não muda (gerenciador de senhas).
- A medida é da primeira visita e não conta o código tardio. Desvendar, Dominar, arquivados, edição e Ajustes não têm teto.

## 7. Decisões para o dono

Nada. Para o orquestrador confirmar: a regra `failsInPlace` (§3.1) e o limite do F5 após deploy (§6).

## Revisão do orquestrador

22/12/2026: aprovado, com estas condições.

- `failsInPlace` confirmado: vale só para a peça do editor, que nunca recarrega a página. Um teste cobra que ela não
  recarrega; sem isso a opção não pode ser usada.
- O limite do F5 depois de um deploy (§6) está aceito: o digitado vale mais que a recarga automática.
- T01 entrega o script e os testes da conta; a chamada no `gate:all` entra no último commit da T02, quando os tetos passam.
  Nenhum commit fica com `gate:all` vermelho.
- As partes não prototipadas (§4) são provadas primeiro na T02. Se a falha ou a hidratação do Markdown não funcionar como
  desenhado, parar e relatar antes de trocar o desenho.
- "Reduzir movimento": conferir que nenhum indicador de carregamento some com `animation: none` (parado pode, invisível não).
