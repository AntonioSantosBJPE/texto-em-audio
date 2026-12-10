# 1.2b: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação (Sonnet, contexto novo) e conformance (Haiku) ao final.

## Lote A: regras e servidor

- [x] **T01** Regras em `src/domain`: incompleto, filtros, ordem e URL.
  · feito quando: C-01 · prova: C-01
- [x] **T02** Migração (`archived_at`, colunas e índices da busca) e busca no servidor.
  · feito quando: C-02 a C-04 · prova: C-02 a C-04
- [x] **T03** Arquivar, desarquivar e apagar no servidor.
  · feito quando: C-05 a C-07 · prova: C-05 a C-07

## Lote B: tela

- [x] **T04** Busca, filtros, ordem e URL, com os estados da lista.
  · feito quando: C-08 a C-10 e C-13 · prova: C-08 a C-10 e C-13
- [x] **T05** Menu "⋯", tela de arquivados, confirmação e avisos.
  · feito quando: C-11 a C-13 · prova: C-11 a C-13
- [x] **T06** Cadastro com texto apagado em outra aba.
  · feito quando: C-14 · prova: C-14
- [x] **T07** E2E, axe, capturas e ajustes visuais.
  · feito quando: C-08, C-09 e C-14 a C-17 · prova: C-08, C-09 e C-14 a C-17

## Fechamento

- [x] **T08** Verificador, conformance e percurso no navegador do harness sobre o build (orquestrador).
  · feito quando: achados corrigidos ou em "Limites aceitos" · prova: registro abaixo

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `src/domain/text-list.test.ts` (unitário, lote A) | ok |
| C-02 | `src/domain/text-search.test.ts` e `src/server/texts/search.db.test.ts` (lote A) | ok |
| C-03 | `src/server/texts/search.db.test.ts` e `search.migration.db.test.ts` (lote A) | ok |
| C-04 | `src/server/texts/search.plan.db.test.ts` (lote A); 40 mil frases: 1,1 ms em termo raro, 17,8 ms em termo comum | ok |
| C-05 | `src/server/texts/archive.db.test.ts` (lote A) | ok |
| C-06 | `src/server/texts/archive.db.test.ts` (lote A) e `texts.concurrency.db.test.ts`: apagar e salvar com a mesma tag, com a trava do usuário segurada e a ordem forçada (cai sem `lockUser` em `deleteText`) | ok |
| C-07 | `src/features/texts/texts.server.db.test.ts` e `archive.db.test.ts` (lote A) | ok |
| C-08 | DOM: `src/routes/_authed/textos.dom.test.tsx` (uma consulta, resposta atrasada, esmaecido, falha e "Tentar de novo"). E2E: `e2e/lista-busca.e2e.ts` (rede atrasada com `page.route`). Mutação: chave da busca constante derruba o e2e da resposta atrasada e os dois DOM | ok |
| C-09 | E2E `e2e/lista-busca.e2e.ts`: recarregar, voltar do texto, voltar e avançar sem esperar, menu "Textos" limpa. Mutação: sem sincronizar o campo com a URL derruba os testes de voltar/avançar e do menu | ok |
| C-10 | `src/routes/_authed/textos.dom.test.tsx`: filtrar não refaz a lista, contagens das fases iguais | ok |
| C-11 | `src/features/texts/text-actions.dom.test.tsx`: menus por mouse e teclado, foco depois de arquivar e apagar | ok |
| C-12 | `src/features/texts/text-actions.dom.test.tsx`: sucesso, falha, já apagado, pedido repetido de arquivar e desarquivar com a resposta pendente (cai sem `busy`), clique duplo em apagar e em "Tentar de novo", foco em "Cancelar" | ok |
| C-13 | `src/features/texts/text-list.dom.test.tsx`: nenhum resultado, todos arquivados, nenhum arquivado, primeiro uso | ok |
| C-14 | DOM em `src/features/texts/conflict.dom.test.tsx`; e2e em `e2e/cadastro.e2e.ts` (apagar numa aba e salvar na outra; arquivar numa e salvar na outra) | ok |
| C-15 | `e2e/lista-busca.e2e.ts`: axe em claro e escuro na lista, nos menus, no diálogo e nos arquivados; 390 px sem rolagem horizontal e com 44 px de toque | ok |
| C-16 | `pnpm captures`: `captures/2026-12-10/textos-*` em 1280 e 390, claro e escuro, comparadas com o protótipo (ajustes de espaçamento e de largura feitos) | ok |
| C-17 | `pnpm gate` 8,7 s; `pnpm gate:all` e `pnpm e2e` verdes (ver relatório) | ok |

## Despachos

- 2026-12-10: lote A (T01 a T03) ao implementador (Sonnet): entregue, sem desvios. Busca com 40 mil frases
  (mediana de 10): 1,1 ms em termo raro, 17,8 ms em termo presente em todos os textos
- 2026-12-10: lote B (T04 a T07) ao implementador (Sonnet)
- 2026-12-10: verificação (Sonnet) e conformance (Haiku): nenhum defeito de uso que bloqueie; faltava teste do clique duplo em
  arquivar, do timer ao sair da tela e da trava ao apagar; busca vazia depois de normalizar achava tudo
- 2026-12-10: percurso no navegador do T3 Code sobre o build (orquestrador): URL com filtros no login, menu, arquivar sem
  rede e tentar de novo, desarquivar, apagar com e sem rede, foco, busca, limpar e 390 px; console limpo. Termo digitado
  logo antes de abrir um cartão conferido com clique e teclado reais no Playwright. Achou: fonte da ordenação e número
  das fases desalinhado
- 2026-12-10: correções ao implementador (Sonnet), cada teste novo confirmado por mutação
