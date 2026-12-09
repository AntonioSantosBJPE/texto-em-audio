# 0.3: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [ ] **T01** `CLAUDE.md` na raiz.
  · feito quando: ≤ 50 linhas, todo caminho e comando citado existe · prova: C-01
- [ ] **T02** `.claude/rules/` (`frontend.md`, `server.md`, `testing.md`, `design.md`).
  · feito quando: `paths:` válidos, cada regra cita a seção da arquitetura · prova: C-02
- [ ] **T03** `.claude/agents/` (`implementer.md`, `verifier.md`, `conformance.md`).
  · feito quando: frontmatter válido, verificador e conformance sem escrita · prova: C-03
- [ ] **T04** `.claude/skills/deliver/` (`SKILL.md`, `templates/spec.md`, `templates/tasks.md`)
  e `specs/LESSONS.md`.
  · feito quando: modelos reproduzem as seções de `specs/0.1` e `specs/0.2` · prova: C-04, C-05, C-06

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `wc -l CLAUDE.md`; conferência dos caminhos | pendente |
| C-02 | leitura cruzada com `arquitetura.md` | pendente |
| C-03 | frontmatter dos agentes | pendente |
| C-04 | seções do modelo × specs 0.1 e 0.2 | pendente |
| C-05 | `wc -l CLAUDE.md .claude/**/*.md` < 472 | pendente |
| C-06 | `pnpm gate:all` | pendente |

## Despachos

- (vazio)
