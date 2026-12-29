# 4.2: tarefas

Spec: [spec.md](spec.md) · Design: `design.md` (T00). Implementador: Sonnet, um commit por tarefa.
Verificação: completa, porque muda dados, progresso do usuário e servidor.

- [x] **T00** Design técnico: ler o código do Desvendar, da fila do aparelho e da mudança de fase; escrever `design.md`, sem código.
  · feito quando: o orquestrador revisou · prova: `design.md`
- [x] **T01** Tabela, migração, leitura junto do texto e gravação; `arquitetura.md` §2 e §4.
  · feito quando: segue D1, D5 e D7 · prova: C-05, C-07, C-08
- [x] **T02** Envio pela fila do aparelho e abertura na frase salva, com o aviso.
  · feito quando: segue D2 a D6 · prova: C-01 a C-04, C-06
- [x] **T03** Servidor: as duas passagens de Novo numa transação.
  · feito quando: segue D9 · prova: C-10
- [x] **T04** Painel de fim com a autoavaliação e a ida ao Praticar.
  · feito quando: igual ao protótipo, D8 a D12 · prova: C-09, C-10, C-11
- [x] **T05** Capturas, axe e teclado.
  · feito quando: conferidas com o protótipo · prova: C-12

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | e2e `desvendar-posicao` | verde |
| C-02 | e2e `desvendar-posicao` | verde |
| C-03 | e2e `desvendar-posicao`; `desvendar.dom.test` | verde |
| C-04 | e2e `desvendar-posicao` e `desvendar` | verde |
| C-05 | `unravel-position.db.test` | verde |
| C-06 | e2e `desvendar-posicao`; `position-queue.dom.test` | verde |
| C-07 | `unravel-position.db.test` | verde |
| C-08 | `unravel-position.db.test` | verde |
| C-09 | e2e `desvendar-fim`; `unravel-end.dom.test` | verde |
| C-10 | `phase-change.db.test`, `schemas.test`; e2e `desvendar-fim` | verde |
| C-11 | `unravel-end.dom.test` | verde |
| C-12 | e2e `desvendar-axe` e `desvendar-foco`; `unravel-end.dom.test`; capturas comparadas com o protótipo | verde |

## Despachos

- Estudo técnico levado ao dono em 29/12/2026: tabela própria, abrir direto com aviso, recomeçar depois do fim.
- Dono aprovou protótipo, spec e plano em 29/12/2026, com autorização para ir até o fim; o merge espera o "sim" dele.
- T00: implementador Sonnet, 29/12 09:15 a 09:19, `e9d0cf3`; revisada e aprovada pelo orquestrador.
- Lote 1 (T01 e T02): mesmo implementador, 29/12 09:19 a 09:31: `73ddca1`, `e9db806`. Login em 219,6 KB (teto 220).
- Lote 2 (T03 a T05): mesmo implementador, 29/12 09:32 a 09:41: `42de8ec`, `f074451`, `759d45b`. Desvendar em 268,9 KB (teto 300).
- Verificação completa (dados, progresso e servidor), 29/12 09:42 a 09:51, no `17981e1`: aprovada, 5 mutações pegas. Conformance: sem divergência que valha (o texto "única frase" já existia).
- Correções: `71cfe37` (teste do `replace` nos links do fim e anúncio dos avisos para leitor de tela), 09:51 a 09:55; diff revisto pelo orquestrador.
- Fechamento: `gate:all` falhou uma vez nos testes, sem o nome guardado; depois, três rodadas verdes e os testes DOM da entrega cinco vezes em 2 núcleos, todos verdes. Teste instável não identificado.

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
| Design (T00 e revisão) | 09:14 | 09:19 | 5 |
| Lote 1 | 09:19 | 09:31 | 12 |
| Lote 2 | 09:32 | 09:41 | 9 |
| Verificação e conformance | 09:42 | 09:51 | 9 |
| Correções | 09:51 | 09:55 | 4 |
| Fechamento e CI | 09:55 | | |

Horários de 29/12, contados do "sim" do dono; o estudo técnico e o protótipo vieram antes. Referência: 75 min.
