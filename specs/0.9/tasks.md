# 0.9: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [ ] **T01** `ci.yml` com os três jobs, ajustes no repositório se o CI exigir (ex.: env de
  teste). · feito quando: C-01 e C-03 · prova: C-01, C-03
- [ ] **T02** Provas de mutação em PRs descartáveis. · feito quando: C-02 · prova: C-02
- [ ] **T03** Proteção da `main` via `gh api` e fluxo de PR no `CLAUDE.md` e no `/deliver`.
  · feito quando: C-04 e C-05 · prova: C-04, C-05

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | execução do CI no PR da 0.9 | |
| C-02 | três PRs de mutação, cada um reprovando o job certo | |
| C-03 | leitura do `ci.yml` | |
| C-04 | push direto recusado; `gh api` da proteção | |
| C-05 | diff do `CLAUDE.md` e do `/deliver` | |

## Despachos

- 2026-12-09: T01–T03 ao implementador (Sonnet)
