# 1.8: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Verificação: Sonnet em contexto novo, ao fim de cada fase.

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só
dos arquivos das áreas mexidas (`.claude/rules/testing.md`), com o `workers: 1` do `playwright.config.ts`. Nunca `git checkout`
sobre trabalho não commitado; antes de mutar, commit ou cópia do arquivo.

Situação: protótipos e D1 a D19 aprovados em 15/12/2026. T00 escrita, aguardando a revisão do orquestrador; as tarefas abaixo são o rascunho do plano e serão
fechadas depois do design técnico, para o ok do dono.

- [x] **T00** Design técnico na spec: ler o código das áreas tocadas e escrever a seção, sem código.
  · feito quando: o orquestrador revisou; decisão de arquitetura levada ao dono · prova: seção na spec

### Fase 1: mudança de fase e Detalhe (rascunho)

- [ ] **T01** Regra de fase em `src/domain` · prova: C-01
- [ ] **T02** Tabela `phase_change`, migração, server function e apagar com os dois eventos · prova: C-02, C-03
- [ ] **T03** Detalhe: cartão por fase, "Começar a desvendar", painel/diálogo, histórico e contador dividido · prova: C-04 a C-08
- [ ] **T04** Verificação da fase 1 (verifier) e conformance

### Fase 2: Dominar (rascunho)

- [ ] **T05** Regra de repetição em `src/domain` · prova: C-09
- [ ] **T06** Tela do Dominar, rota, seletor de três modos · prova: C-10 a C-16
- [ ] **T07** Fechamento: foco, axe, capturas · prova: C-17 a C-19
- [ ] **T08** Verificação da fase 2 (verifier) e conformance

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-19 | ver spec | pendente |

## Despachos

- (vazio)
