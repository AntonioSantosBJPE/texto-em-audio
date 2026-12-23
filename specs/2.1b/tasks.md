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
- Lotes 1 e 2a: `67d108c` (T01), `f68616f` (migração `0015`), devolvidos às 12:49.
- Lotes 2b, 3a e 3b: `ad193e7`, `a68d76a` (T02), `fefc488` (T03), `10815fd`, `99e1cc7`, devolvidos às 13:06.
- Lotes 4a, 4b e 5: `bb50d85`, `0d0d09c` (T04), `f1f2874` (junta a 2.1a e a `main`), `c199cb2`, `6ffb84e`, devolvidos às 13:24.
- `conformance` (Haiku) em `6ffb84e`: 7 itens para corrigir, 2 aceitos (acima).
- `verifier`, parte 1 (dados e fila) em `6ffb84e`: reprovou. Corrente sem rede que perdia para outro aparelho prendia o card.
- Lote 6 e correções: `1bb4c0b`, `cc78cea`, `a83fee4` (T06), `a2ecbdc`, `5d0dcca`, `3d1cfb3`, `a161db3`, `b21b323`, `d70e64d`.
- `verifier`, parte 2 (navegador) em `b21b323`: passou, com dois itens a corrigir (foco na sessão, e2e de falha).
- Correções: `3fdd9da`, `8bfd3f7`, `a38582f`; `cda3fe4` registra na arquitetura a exceção de SSR aprovada pelo dono.
  Reverificação só do diff.

## Limites aceitos

- Depois de tirar um card, cada resposta antiga dele conta como revisão no limite do dia.
- Um aparelho com baralho antigo pode responder Escuta e Leitura da mesma frase no mesmo dia; o servidor grava as duas.
- Com o armazenamento do navegador cheio ou bloqueado, a resposta sem rede fica só na memória da aba.

## Tempo

| Etapa | Duração |
|---|---|
| Design (T00) e revisão | 5 min |
| Lotes 1 e 2a | 11 min |
| Lotes 2b, 3a e 3b | 16 min |
| Lotes 4a, 4b e 5 | 18 min |
| Lote 6 e correções da parte 1 | 24 min |
| Verificação, parte 2 | 6 min |
| Correções finais | 9 min |
