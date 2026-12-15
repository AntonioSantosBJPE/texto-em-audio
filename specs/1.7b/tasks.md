# 1.7b: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Verificação: Sonnet em contexto novo, ao final.

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só
dos arquivos das áreas mexidas (`.claude/rules/testing.md`). Nenhum comportamento muda: teste que precisa mudar além do nome ou
da forma da API é sinal de defeito; pare e relate. Antes de mutar, commit ou cópia do arquivo.

Situação: T00 feita; D1 a D6 decididas pelo dono em 15/12/2026 (spec, "Decisões para o dono"). Plano aprovado pelo dono em 15/12/2026; T01 a T06 feitas, achados corrigidos em `ae02a57`.

- [x] **T00** Design técnico na spec: ler o código das áreas tocadas e escrever a seção, sem código.
  · feito quando: o orquestrador revisou; decisão de arquitetura levada ao dono · prova: seção na spec
- [x] **T01** Motor: `openSession(id, { rate, pauseWhenHidden, restorePrior })`, `closeSession`, `setSessionRate`; snapshot
  `marking` vira `session`. Marcação e Praticar passam as opções (spec, "Design técnico" 1). Antes de mexer: testes das
  opções isoladas contra a API antiga (a, b, c da tabela 7), vistos passar.
  · feito quando: sem `keepPlayingHidden`, `enterMarking`, `exitMarking` nem `setMarkingRate` em `src/`; um teste por opção;
  `player-practice.test.ts:217-268` só mudou de nome · prova: C-01, C-02 (unitários do motor, e2e `player-*`, `praticar-audio`,
  `marcacao-*`)
- [x] **T02** Teclado e casca: `src/shared/lib/use-focus-keys.ts` e `src/shared/components/focus/` (`FocusFrame`,
  `FocusHeading`). Antes de mexer: `use-focus-keys.dom.test.tsx` contra os três hooks antigos.
  · feito quando: somem `use-unravel-keys.ts`, `use-practice-keys.ts`, `use-marking-keys.ts`; `FocusFrame` fora de
  `unravel-states.tsx`; Desvendar e Praticar usam `FocusHeading` · prova: C-01, C-03 (DOM do hook, e2e `desvendar-foco`,
  `marcacao-foco`, `praticar`, `shell`)
- [x] **T03** Falha e esqueleto: `RetryButton`, `LoadFailure` com `actions`, `SkeletonBlock`/`SkeletonStatus`. Antes de mexer:
  DOM de `RetryButton` (repasse de `ref`/`onFocus`).
  · feito quando: `UnravelError` é `LoadFailure`; os 8 "Tentar de novo" usam `RetryButton`; `Block` só em `shared` · prova:
  C-01, C-04 (DOM dos três componentes, e2e `*-falha`, `detalhe-estados`). D3: zero mudança visível, o botão de Ajustes
  mantém o tamanho de hoje.
- [x] **T04** Uma raiz por texto: `src/shared/lib/text-keys.ts`; `textKeys.detail` e `studyKeys.text` viram visões; salvar e
  apagar invalidam por prefixo; `useRefreshOnDelivery` único no estudo. Antes de mexer: DOM de invalidação (salvar e apagar
  atingem a visão de estudo). D1 e D6 aprovadas: regra e arquitetura já atualizadas.
  · feito quando: nenhuma chave `['texts','detail',…]` ou `['study','text',…]` escrita à mão; hook duplicado removido ·
  prova: C-01, C-05
- [x] **T05** Servidor: `saveSettings` devolve `{ status }`; cliente converte `languages-conflict` em falha da fila. Antes de
  mexer: DOM do conflito virando "Não foi possível salvar". D2: leituras puras ficam sem `status`.
  · feito quando: nenhum `throw` de regra de negócio em `src/server` · prova: C-01, C-06 (`settings.db.test.ts`,
  `settings-page.dom.test.tsx`)
- [x] **T06** Verificação (verifier) e conformance.

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `pnpm gate:all`, e2e no CI, diff dos testes | ok |
| C-02 | busca, unitários do motor, `player-practice.test.ts`, e2e `praticar-audio` | ok |
| C-03 | busca, DOM e e2e de teclado | ok |
| C-04 | busca, DOM do componente, e2e de falha | ok |
| C-05 | busca, DOM/e2e de invalidação | ok |
| C-06 | busca, testes de banco por `status` | ok |

## Despachos

- 15/12 · T00 · implementer (Sonnet) · `55720b3` docs(1.7b): design técnico
- 15/12 · T01 · implementer (Sonnet) · `6b4010a` testes de lacuna, `66de573` openSession; mutações de `pauseWhenHidden` (7 caem) e `restorePrior` (9 caem); afirmações removidas reaparecem renomeadas
- 15/12 · T02 · implementer (Sonnet) · `edcf8d6` useFocusKeys, FocusFrame, FocusHeading (+ `layout` row/stacked); HTML de Desvendar e Praticar idêntico antes e depois; mutações de `repeat` e `[role=menu]` caem
- 15/12 · T03 · implementer (Sonnet) · `2351a14` RetryButton, LoadFailure com `actions`, SkeletonBlock/SkeletonStatus; HTML idêntico salvo um `<div class="grid gap-[18px]">` de um filho em volta da falha do Desvendar e do Praticar (a verificação compara capturas da `main` e da branch); mutações de `ref` e `onClick` caem
- 15/12 · T04+T05 · implementer (Sonnet) · `105cdf5` raiz `['text', id]` (teste de salvar/apagar falhou antes pelo motivo certo; mutações caem), `0a3a19a` `saveSettings` com `languages-conflict` (`settings.concurrency.db.test.ts` passou de `rejected` para `fulfilled` com o `status`, mesma garantia)
- 15/12 · T06 · verifier (Sonnet) · nada bloqueia nem "deveria corrigir"; capturas da falha do Desvendar e do Praticar (1280/390, claro/escuro) idênticas byte a byte entre `main` e branch; 7 mutações caem · conformance (Haiku) · 3 divergências leves
- 15/12 · correções · implementer (Sonnet) · `ae02a57` RetryButton no ícone do mini-player (HTML igual), `variant` no FocusHeading, comentários, `useRefreshStudyOnDelivery` com teste de escuta (mutação cai), `rate` abreviado
