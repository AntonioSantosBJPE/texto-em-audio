# 0.5: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [x] **T01** Migrações em dia no gate (`drizzle-kit check` e detecção de schema sem migração).
  · feito quando: coluna nova sem migração reprova e com migração passa · prova: C-01
- [x] **T02** `scripts/check-server-fns.ts` com `oxc-parser`, ligado ao `lint`, e
  `scripts/check-server-fns.test.ts`.
  · feito quando: todos os casos de C-02 se comportam como descrito e a mutação de C-03 fica vermelha · prova: C-02, C-03, C-04

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | coluna temporária no schema → `pnpm gate` vermelho; com migração → verde | feito (implementador; aguarda verificação) |
| C-02 | `pnpm vitest run scripts/check-server-fns.test.ts` | feito (implementador; aguarda verificação) |
| C-03 | mutação no script → teste vermelho | feito (implementador; aguarda verificação) |
| C-04 | `pnpm gate` e `pnpm gate:all` | feito (implementador; aguarda verificação) |

## Despachos

- 2026-12-09: T01–T02 ao implementador (Sonnet)
