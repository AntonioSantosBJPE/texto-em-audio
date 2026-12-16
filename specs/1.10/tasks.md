# 1.10: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Verificação: Sonnet em contexto novo, ao fim (fase única, D1).

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só
dos arquivos das áreas mexidas (`.claude/rules/testing.md`), com o `workers: 1` do `playwright.config.ts`. Nunca `git checkout`
sobre trabalho não commitado; antes de mutar, commit ou cópia do arquivo. Teste que precisa de espera extra para passar é
defeito: reproduza e relate. Limite aceito entra em "Limites aceitos" da spec no mesmo commit do teste que o documenta.

Situação: protótipo e D1 a D14 aprovados em 16/12/2026. T00 em andamento.

- [ ] **T00** Design técnico: ler o código das áreas tocadas e escrever `design.md`, sem código.
  · feito quando: o orquestrador revisou; decisão de arquitetura levada ao dono · prova: `design.md`

As tarefas T01 em diante entram depois da revisão do `design.md`.

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-09 | definidas com as tarefas | pendente |

## Despachos

- (vazio)
