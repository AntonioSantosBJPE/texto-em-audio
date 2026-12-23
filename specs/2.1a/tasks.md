# 2.1a: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa.
Verificação: completa, porque mexe em dados e no salvamento do cadastro.

- [x] **T00** Design técnico da 2.1a e do contrato de dados da 2.1b (`card`, `card_review`), sem código.
  · feito quando: o orquestrador revisou; decisão de arquitetura levada ao dono · prova: `design.md`
- [x] **T01** Tabela `card`, migração e server functions de adicionar, tirar e adicionar todas.
  · feito quando: regras de dono e de repetição provadas no banco · prova: C-02, C-03, C-05
- [x] **T02** Efeito do salvamento do cadastro e do apagar texto sobre os cards.
  · feito quando: cada operação de D4 e D7 tem teste · prova: C-04, C-06
- [x] **T03** Botão no Desvendar e linha de cards no Detalhe.
  · feito quando: estados do protótipo prontos, inclusive sem rede · prova: C-01, C-02, C-07
- [x] **T04** Aviso no cadastro antes de perder cards.
  · feito quando: aparece só quando há card a perder · prova: C-04
- [x] **T05** E2E e capturas.
  · feito quando: percurso verde e capturas comparadas com o protótipo · prova: C-01, C-08

## Despachos

- T00 → Sonnet, 23/12, 12:14.
- T00 `6e0117e`: design revisado e aprovado. Lote 1 (T01, T02) → Sonnet, 23/12, 12:17.
- Lote 1: `e69b4b3` (T01), `711b039` (T02), devolvido às 12:28. Um teste caiu uma vez no gate sob carga alta e não se repetiu; qual, não se sabe.
- Lote 2 (T03, T04, T05) → Sonnet, 23/12, 12:28.
- Verificação completa: mexe em dados e no salvamento do cadastro.
