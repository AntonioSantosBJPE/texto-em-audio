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
- [ ] **T05** Capturas, axe e teclado.
  · feito quando: conferidas com o protótipo · prova: C-12

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-12 | ver a spec | pendente |

## Despachos

- Estudo técnico levado ao dono em 29/12/2026: tabela própria, abrir direto com aviso, recomeçar depois do fim.
- Dono aprovou protótipo, spec e plano em 29/12/2026, com autorização para ir até o fim; o merge espera o "sim" dele.
- T00: implementador Sonnet, 29/12 09:15 a 09:19, `e9d0cf3`; revisada e aprovada pelo orquestrador.
- Lote 1 (T01 e T02): mesmo implementador, 29/12 09:19 a 09:31: `73ddca1`, `e9db806`. Login em 219,6 KB (teto 220).
- Lote 2 (T03 a T05): mesmo implementador, 29/12 09:32.

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
| Design · Lote 1 · Verificação · Correções · CI | | | |
| **Total até o PR verde** | | | |
