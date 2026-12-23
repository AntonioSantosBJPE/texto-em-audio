# 2.1b: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa.
Verificação: completa, porque grava o progresso do usuário e tem fila e corrida.

- [x] **T00** Design técnico: regra do FSRS, contrato da fila de revisão, reenvio e tempo de estudo, sem código.
  · feito quando: o orquestrador revisou · prova: `design.md`
- [x] **T01** Regra pura: agendar, montar a fila de hoje e trazer de volta os errados.
  · feito quando: provada com mutação manual · prova: C-01, C-02, C-03
- [x] **T02** `card_review`, migração estado do FSRS em `card` e server functions de ler a fila e responder; tirar card com resposta pede confirmação.
  · feito quando: repetição e dono provados no banco · prova: C-01, C-02, C-04, C-08, C-09
- [x] **T03** Respostas pela fila do aparelho e tempo de estudo em modo `cards`.
  · feito quando: nada se perde sem rede · prova: C-05, C-07
- [x] **T04** Tela Cards, item no menu e diálogo "Tirar dos cards?" no Desvendar.
  · feito quando: estados do protótipo prontos · prova: C-01, C-10
- [x] **T05** Sessão em modo foco, áudio, teclado e fim.
  · feito quando: percurso completo no navegador · prova: C-03, C-06, C-10
- [x] **T06** E2E e capturas.
  · feito quando: verdes e comparadas com o protótipo · prova: C-05, C-06, C-10

Desvios aceitos na T05: `useState` em vez de `useReducer` na sessão; testes com nomes e lugares diferentes dos do design §5.

## Despachos

- T00 → Sonnet, 23/12, 12:33. Branch em cima da feat/2.1a-criar-cards, sem esperar o merge.
- T00 `170294a`: design revisado e aprovado. Lotes 1 e 2a (T01 e migração) → Sonnet, 23/12, 12:38.
- Verificação completa: grava o progresso do usuário e tem fila e corrida.
