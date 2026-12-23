# 1.11d: tarefas

Spec: [spec.md](spec.md). Sem design técnico: a peça nova é um script, provado em protótipo.

- [x] **T01** `pnpm e2e:lanes`: e2e em até quatro filas isoladas. · C-01 · prova: três rodadas e um caso que falha
- [x] **T02** CI com seis grupos e durações regravadas. · C-02 · prova: rodada do PR
- [x] **T03** Fluxo novo na skill, nos papéis, nas regras, no `CLAUDE.md` e na `arquitetura.md` §7 (orquestrador). · C-03
- [x] **T04** Medir o fluxo novo no restante da 1.11c. · C-04 · prova: tabela no fechamento da 1.11c

## Despachos

- 23/12/2026: T01 e T02 ao implementador (Sonnet); T03 com o orquestrador, em paralelo.
- Verificação: leve (ferramenta de teste e documentação; nada do app muda). CI do PR e conferência do orquestrador.
- Conformance (Haiku), 23/12/2026: sobras do fluxo antigo no texto, corrigidas. O achado do Garage não procede: o layout é do nó, e o
  script o prepara uma vez antes das filas.
- 23/12/2026: T01 (`4298127`) e T02 (`e4411a6`) em 13 min.

## Provas

- **C-01:** 15 arquivos, 102 testes nesta branch, três rodadas seguidas verdes sem nova tentativa: 78, 73 e 72 s com o build.
  As 112 do experimento eram do código da 1.11c, que tem testes a mais. Falha de propósito sai com 1; Ctrl+C não deixa processo sobrando. Não testado: a primeira rodada num Garage recém-criado.
- **C-02:** `resumo 6` com 202 a 204 s por grupo; CI do PR 34 em 5,1 min (307 s; antes, 7,4), os seis grupos entre 222 e 275 s, tudo verde.
- **C-03:** diff da T03.
- **C-04:** medido na 1.11c (`specs/1.11c/tasks.md`, Tempo). As metas seguem em observação.
