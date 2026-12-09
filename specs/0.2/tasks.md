# 0.2: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [x] **T01** `scripts/gate.ts` e scripts `gate` e `gate:all` no `package.json`.
  · feito quando: C-01 a C-04 passam · prova: C-01, C-02, C-03, C-04
- [x] **T02** Fronteiras no `biome.json` (`overrides` com `noRestrictedImports`).
  · feito quando: os casos de C-05 são reprovados e o caso permitido passa · prova: C-05
- [x] **T03** `.githooks/pre-commit` (versão do gitleaks, `gitleaks git --staged --redact`,
  `pnpm gate`) e `prepare` no `package.json`.
  · feito quando: os quatro casos de C-06 se comportam como descrito · prova: C-06

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | erro de tipo temporário → `pnpm gate` sai 1 | passou |
| C-02 | saída do vitest nos dois cenários | passou |
| C-03 | `GATE_BUDGET_MS=1 pnpm gate` sai 1 | passou |
| C-04 | `pnpm gate:all` sai 0 | passou |
| C-05 | `pnpm lint` com cada arquivo temporário | passou |
| C-06 | `git commit` nos quatro casos | passou |

## Despachos

- 2026-12-09: T01–T03 ao implementador (Sonnet)
