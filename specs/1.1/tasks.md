# 1.1: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final; conformance: Haiku.

- [x] **T01** TanStack Query integrado ao router e ao SSR.
  · feito quando: um `QueryClient` por requisição, build sem erro de CSP · prova: C-09
- [x] **T02** Idiomas e regras da meta em `domain`, duas tabelas com migração, server functions.
  · feito quando: C-01 a C-04 · prova: C-01 a C-04
- [x] **T03** Tela, salvamento automático, avisos e tema, com `queries.ts` e Select do shadcn.
  · feito quando: C-05, C-06, C-10 · prova: C-05, C-06, C-10
- [x] **T04** E2E, capturas e ajustes visuais.
  · feito quando: C-07 a C-09, C-11, C-12 · prova: C-07 a C-09, C-11, C-12

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | teste de banco | verde: `pnpm test:db` (settings.db.test.ts) |
| C-02 | teste de banco | verde: `pnpm test:db` (settings.db.test.ts e settings.server.db.test.ts) |
| C-03 | teste de banco | verde: `pnpm test:db` (settings.db.test.ts) |
| C-04 | teste de banco | verde: `pnpm test:db` (settings.server.db.test.ts, 401; settings.db.test.ts, isolamento) |
| C-05 | teste DOM | verde: `pnpm test:dom` (settings-page.dom.test.tsx; fila em save-queue.test.ts) |
| C-06 | teste DOM | verde: `pnpm test:dom` (settings-page.dom.test.tsx) |
| C-07 | e2e | `pnpm e2e`: navegar com POST atrasado (sai em menos de 350 ms; na volta o valor antigo nunca aparece), Sair, idioma com aviso, duas abas com tela desatualizada: passaram |
| C-08 | e2e | `pnpm e2e`: tema (classe, SSR, cookie), escuro→sistema e Sistema acompanhando o aparelho (`emulateMedia`) em outra tela: passaram |
| C-09 | e2e sobre o build | `pnpm e2e`: HTML do servidor traz "30 min", sem `/_serverFn/` na hidratação; abrir o Select sem violação de CSP: passaram |
| C-10 | teste DOM com axe | verde: `pnpm test:dom` (settings-page.dom.test.tsx, axe claro/escuro, teclado, limites) |
| C-11 | capturas comparadas com o protótipo | `pnpm captures /ajustes` 1280/390 claro/escuro lidas contra o protótipo; corrigido no celular: sem título "Tema", Sair à esquerda |
| C-12 | `pnpm gate:all` e `pnpm e2e` | gate:all verde (biome, typecheck, testes, build); e2e 17 passaram (após o lote de correções) |

T01: `pnpm e2e` (7 testes existentes) verde sobre o build com a integração SSR do Query, sem erro de CSP;
`router.dom.test.tsx` prova um `QueryClient` por chamada e o nonce no SSR. C-09 completo (HTML com os
valores, sem nova busca) só na T04, quando a rota tem consulta.

T02: a corrida das duas primeiras gravações, de idiomas que só colidem juntos e da meta repetida tem teste com
conexões de verdade (`settings.concurrency.db.test.ts`, banco próprio apagado ao fim); sem o `FOR UPDATE` três
desses testes falham (mutação feita e desfeita). `test-db.ts` passou a traduzir `db.transaction` em SAVEPOINT:
antes, uma transação do app dentro do teste dava COMMIT e vazava dados entre testes.

T03: `pnpm gate:all` verde e `pnpm e2e` (7 existentes) verde. O contraste do axe não é medido no happy-dom;
fica para as capturas (T04). Mutações feitas e desfeitas: ordem do merge na falha e `chase` da fila
(save-queue.test.ts) e a classe do `<html>` no root (`__root.dom.test.tsx`).

T04: o Select do Base UI quebrava a CSP (`style` inline no SSR e `<style>` ao abrir). Solução: `SelectFallback` até
montar no cliente e `CSPProvider disableStyleElements` com o CSS equivalente em `styles.css`.

Percurso no navegador do T3 Code, sobre o build (1280/390, claro/escuro): cliques rápidos, envio lento, falha e
"Tentar de novo", teclado, limites, tema, duas abas, navegar e "Sair" antes dos 500 ms, banco conferido, console limpo.
Achou dois defeitos (idiomas em duas abas e tema Sistema parado), refeitos no navegador depois da correção.

## Despachos

- 2026-12-09: T01–T04 ao implementador (Sonnet)
- 2026-12-09: verificação (Sonnet) e conformance (Haiku)
- 2026-12-09: lote de correções ao implementador (Sonnet): idiomas em par (abas desatualizadas), Sistema acompanha o
  aparelho, título 40/32 px só em Ajustes (as demais telas do protótipo divergem entre si), e2e com POST atrasado
  (volta com `gcTime: 0` na rota, porque o roteador mostrava o match antigo antes do loader), teste de `signOut`
  na rota e comentários redundantes removidos
