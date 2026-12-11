# 1.5b: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final. Na máquina do dono, só os arquivos tocados; a suíte inteira roda no CI.

Situação: aprovado pelo dono em 2026-12-11.

- [ ] **T01** Divisão dos arquivos em grupos pela duração, com os tempos medidos no repositório.
  · feito quando: C-02 e C-03 no unitário · prova: C-02, C-03
- [ ] **T02** CI com quatro grupos e o job final `e2e`.
  · feito quando: verde no PR e vermelho no PR descartável · prova: C-01, C-04, C-05
- [ ] **T03** Encurtar as esperas de áudio e o axe repetido, sem mudar o que se prova.
  · feito quando: cada teste mexido tem a mutação conferida · prova: C-06
- [ ] **T04** Regra de testes, skill `/deliver` e README: só os afetados na máquina, suíte inteira no CI. `arquitetura.md` com o ok do dono.
  · feito quando: C-07 · prova: C-07
- [ ] **T05** Protótipo `marcacao.html`: tecla "espaço" sem o fundo translúcido (aprovado pelo dono em 2026-12-11).
  · feito quando: protótipo igual ao app · prova: captura

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-07 | ver spec | pendente |

## Despachos

- 2026-12-11: dono aprovou o plano, a suíte inteira só no CI e as duas mudanças na `arquitetura.md`.
- Implementador (Sonnet) em T01 a T05.
