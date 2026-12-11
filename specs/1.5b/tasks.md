# 1.5b: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final. Na máquina do dono, só os arquivos tocados; a suíte inteira roda no CI.

Situação: aprovado pelo dono em 2026-12-11.

- [x] **T01** Divisão dos arquivos em grupos pela duração, com os tempos medidos no repositório.
  · feito quando: C-02 e C-03 no unitário · prova: C-02, C-03
- [x] **T02** CI com quatro grupos e o job final `e2e`.
  · feito quando: verde no PR e vermelho no PR descartável · prova: C-01, C-04, C-05
- [x] **T03** Encurtar as esperas de áudio e o axe repetido, sem mudar o que se prova.
  · feito quando: cada teste mexido tem a mutação conferida · prova: C-06
- [x] **T04** Regra de testes, skill `/deliver` e README: só os afetados na máquina, suíte inteira no CI. `arquitetura.md` com o ok do dono.
  · feito quando: C-07 · prova: C-07
- [x] **T05** Protótipo `marcacao.html`: tecla "espaço" sem o fundo translúcido (aprovado pelo dono em 2026-12-11).
  · feito quando: protótipo igual ao app · prova: captura

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-02 | `scripts/e2e-groups.test.ts` (N de 1 a 5, nenhum grupo vazio com 4, diferença dentro do maior arquivo) e `playwright test --list` por grupo: 31 + 63 + 52 + 42 = 188 testes em 29 arquivos (191 menos os 3 que sobraram dos 4 de axe, que viraram 1) | ok; o CI conta os mesmos 188 |
| C-03 | teste unitário do arquivo novo, sem duração | ok |
| C-06 | mutação conferida por teste mexido (relatório da T03) | ok |
| C-07 | `pnpm e2e e2e/<arquivo>.e2e.ts` e `.claude/rules/testing.md` | ok |
| C-01 | três execuções seguidas: 3 min 14 s (48809413908), 3 min 37 s (48810159896) e 3 min 16 s (48810899948) | ok |
| C-04 | PR descartável (execução 48806694031): um teste quebrado deixou o grupo 4 e o `e2e` vermelhos; execução cancelada (48806633298) também reprovou o `e2e` | ok |
| C-05 | mesma execução, com os arquivos embaralhados (semente 7): só o teste quebrado falhou. O `0-seed` fica fora do embaralhado | ok |

## Despachos

- 2026-12-11: dono aprovou o plano, a suíte inteira só no CI e as duas mudanças na `arquitetura.md`.
- Implementador (Sonnet) em T01 a T05: feito, sem push.
- A prova do CI achou um defeito: arquivo de e2e novo reprovava o gate, porque o teste do script dependia da lista atual. Corrigido em
  `3540e84`.
- Verificador (contexto novo): nada bloqueia. Corrigidos: total de grupos com uma fonte só, arquivo em subpasta, tabela de afetados,
  corte do MP3 em quadro válido e foco sem relógio.
- Na primeira execução o grupo 3 perdeu 3 min 20 s no espelho do `apt`. O Chromium passou a ser instalado sem ele.
- Na terceira medição o `verificar` falhou: o limite de 180 s cortou a instalação do ffmpeg no meio, com o espelho do `apt` lento, e a
  segunda tentativa achou o `dpkg` interrompido. O limite passou a valer só para o download.
