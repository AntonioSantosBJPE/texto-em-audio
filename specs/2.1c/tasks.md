# 2.1c: tarefas

Spec: [spec.md](spec.md) · Design: `design.md` (T00). Implementador: Sonnet, um commit por tarefa.
Verificação: completa ao fim de cada fase, porque mexe em dados, na fila do aparelho e no progresso do usuário. Um PR por fase.

- [x] **T00** Design técnico das três fases, sem código: estudo livre no histórico, configurações, escopo na URL e números.
  · feito quando: o orquestrador revisou; decisão de arquitetura levada ao dono · prova: `design.md`

## Fase 1: limites, tipos e escopo

- [x] **T01** Migração das configurações e a fila do dia obedecendo a limites, ordem, tipos e escopo.
  · feito quando: o que já foi respondido desconta e o agendamento de tipo desligado fica · prova: C-01, C-03, C-04, C-08
- [x] **T02** Seção Cards em Ajustes.
  · feito quando: salva como os outros ajustes e trava o último tipo ligado · prova: C-03
- [x] **T03** Escopo na tela Cards: tags, "Escolher textos" e a nota do que fica para amanhã.
  · feito quando: recarregar e voltar mantêm o escopo · prova: C-01, C-02, C-09

## Fase 2: estudo livre

- [x] **T04** Gravar e reenviar respostas de estudo livre sem tocar no agendamento.
  · feito quando: mutação que mexe na data derruba teste · prova: C-05, C-06, C-08
- [x] **T05** Cartão "Estudo livre", sessão com Errei e Acertei e o fim dela.
  · feito quando: percurso por teclado e sem rede verde · prova: C-05, C-06, C-09

## Fase 3: números

- [ ] **T06** Total, maduros, acerto em 30 dias, próximos 7 dias e cards por texto.
  · feito quando: números batem com os eventos no fuso do usuário · prova: C-07, C-08
- [ ] **T07** E2E, capturas e fechamento.
  · feito quando: verdes e comparadas com o protótipo · prova: C-09, C-10

## Despachos

- Spec, protótipo e plano aprovados pelo dono em 23/12/2026. T00 → Sonnet, 23/12, 14:39.
- Pacote: o dono decidiu não trocar o `zod` pelo `zod/mini`; a folga é a da 2.1d.
- T00 revisada, 23/12, 14:43, `5b9f734`. L1 (domínio, parte da T01) → Sonnet, na sequência.
- L1 pronto, 23/12, 14:49, `65f2e93`. Um vermelho único em "testes (afetados)" na primeira tentativa de commit, sem saída guardada; não se repetiu em 5 gates. A partir daqui, a saída do gate vai para arquivo.
- Complemento do protótipo, D17 a D22 e registros na arquitetura aprovados pelo dono, 14:50.
- Banco de teste próprio desta pasta: `app_test_21c`.
- 2.1d na `main` (`da70af3`) e juntada aqui antes do L2.
- L2-base (migração e gravação) `2731928`, 14:54. L2b (servidor da fila, T01) `8be0876`, 15:02. T02 (Ajustes, em pasta própria) `55b60a9`, 15:03. L3 (tela Cards, T03) `1dbd31b`, 15:13.
- Verificação da Fase 1: **completa** (dados do usuário, fila do aparelho, limite do dia), 23/12, 15:14.
