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

- [x] **T06** Total, maduros, acerto em 30 dias, próximos 7 dias e cards por texto.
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
- Conformance da Fase 1: nada que bloqueie; cópias de peça vão no L6, o resto na branch de correções.
- `verifier` da Fase 1, 15:15 a 15:23: **reprovado** em `39a46af`. Limite ou tipo mudado em Ajustes não valia ao tocar logo em Cards (C-03); CI com "Ouvir trecho" (`marcacao`) vermelho, teste antigo que já oscilava. Correções → Sonnet, em pasta própria.
- T04 `1bfedc3`, 15:19, em pasta própria (Fase 2, adiantada).
- T05: `23e89bd`, `b1e6130` (cópias da conformance), `6816ad2`, 15:32. T06 (Fase 3, adiantada) → Sonnet, em `feat/2.1c-numeros`.
- Correções da Fase 1, 15:21 a 15:41: `380c94e` ("Ouvir trecho": defeito do teste), `6969c8a` (Ajustes → outras telas), `17a47e2`, `48a00db`. Reverificação → mesmo `verifier`, só no diff das correções.
- Reverificação da Fase 1, 15:42 a 15:54: aprovada em `5641b50`, com uma ressalva (envio pendurado de Ajustes atrasa 3 s cada troca de tela), levada à Fase 2. PR 41 na `main` (`bdd0ad8`), 15:55.
- Junções: `bc981fb` (Fase 2) e `c6ba4a8` (Fase 3). Conformance das Fases 2 e 3 em curso desde 15:53.
- Ressalva da Fase 1 corrigida em `63f02f7`. `verifier` da Fase 2 (completa) desde 16:02.
- T06 `10370b3`; conformance da Fase 3 (um item que bloqueava: falta de e2e com a rede fora) corrigida em `6d7166e`, `c4e286f`, `7d048eb`; junção da Fase 2 `8656f3a`.
