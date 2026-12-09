# 0.9: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [x] **T01** `ci.yml` com os três jobs, ajustes no repositório se o CI exigir (ex.: env de
  teste). · feito quando: C-01 e C-03 · prova: C-01, C-03
- [x] **T02** Provas de mutação em PRs descartáveis. · feito quando: C-02 · prova: C-02
- [x] **T03** Proteção da `main` via `gh api` e fluxo de PR no `CLAUDE.md` e no `/deliver`.
  · feito quando: C-04 e C-05 · prova: C-04, C-05

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | execução do CI no PR da 0.9 | ok: verde em [48418669453](https://github.com/AntonioSantosBJPE/texto-em-audio/actions/runs/48418669453) (e antes, [48414952318](https://github.com/AntonioSantosBJPE/texto-em-audio/actions/runs/48414952318)); PR #1 |
| C-02 | três PRs de mutação, cada um reprovando o job certo | ok: [verificar](https://github.com/AntonioSantosBJPE/texto-em-audio/actions/runs/48418700813) (Biome, PR #5), [e2e](https://github.com/AntonioSantosBJPE/texto-em-audio/actions/runs/48418715146) (console.error, PR #6), [seguranca](https://github.com/AntonioSantosBJPE/texto-em-audio/actions/runs/48418728097) (chave AWS falsa, PR #7); PRs fechados, branches apagadas |
| C-03 | leitura do `ci.yml` | ok: `ci.yml` só com `contents: read`, actions por SHA, sem `pull_request_target` nem `secrets.*` |
| C-04 | push direto recusado; `gh api` da proteção | ok: push recusado (GH006); proteção ativa com os checks `verificar`, `e2e` e `seguranca` |
| C-05 | diff do `CLAUDE.md` e do `/deliver` | ok: diff do `CLAUDE.md` e de `deliver/SKILL.md` |

## Despachos

- 2026-12-09: T01–T03 ao implementador (Sonnet)
