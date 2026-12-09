# 0.3: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [x] **T01** `CLAUDE.md` na raiz.
  · feito quando: ≤ 50 linhas, todo caminho e comando citado existe · prova: C-01
- [x] **T02** `.claude/rules/` (`frontend.md`, `server.md`, `testing.md`, `design.md`).
  · feito quando: `paths:` válidos, cada regra cita a seção da arquitetura · prova: C-02
- [x] **T03** `.claude/agents/` (`implementer.md`, `verifier.md`, `conformance.md`).
  · feito quando: frontmatter válido, verificador e conformance sem escrita · prova: C-03
- [x] **T04** `.claude/skills/deliver/` (`SKILL.md`, `templates/spec.md`, `templates/tasks.md`)
  e `specs/LESSONS.md`.
  · feito quando: modelos reproduzem as seções de `specs/0.1` e `specs/0.2` · prova: C-04, C-05, C-06

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `wc -l CLAUDE.md`; conferência dos caminhos | passou |
| C-02 | leitura cruzada com `arquitetura.md` | passou |
| C-03 | frontmatter dos agentes | passou |
| C-04 | seções do modelo × specs 0.1 e 0.2 | passou |
| C-05 | `wc -l CLAUDE.md .claude/**/*.md` < 472 | passou |
| C-06 | `pnpm gate:all` | passou |

## Despachos

- 2026-12-09: T01–T04 ao implementador (Sonnet)
