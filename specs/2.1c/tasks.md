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
- [x] **T07** E2E, capturas e fechamento.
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
- Verificação da Fase 2 aprovada em `63f02f7`, com duas ressalvas levadas à Fase 3. PR 42 na `main` (`551f298`), 16:16.
- Ressalvas da Fase 2: `db8738c` (armazenamento cheio) e `c0c8f92` (estudo livre com centenas de textos), 16:19.
- `verifier` da Fase 3 (completa), sobre `8f54eda`: números iguais ao SQL em 160 comparações, **reprovada** por falta de
  teste da D19 nos 7 dias. Correções `1ff319b` e `da206b2`, 16:31.
- Reverificação, só em `8f54eda..da206b2`, até 16:44: **aprovada**, com três ajustes: `99f7e9d` (foco quando o
  painel não carrega) e `b8d9ef3` (testes da fila), aprovados pelo `verifier` até 17:03.
- CI vermelho em `b8d9ef3`: "3 frases" casava com "0 de 3 frases" no preparo de três e2e. Corrigido em `4ab9192`; com o
  pedido atrasado, 12 de 12 falham antes e passam depois. Em 100 execuções sem atraso, 2 caíram por `ERR_NETWORK_CHANGED`
  ao baixar arquivos, sem asserção do teste falhar; origem não confirmada.
- Barra "hoje", botão desligado e aviso "Alterações salvas": aprovados pelo dono às 17:10, vão na 2.1e.

## Tempo por etapa (23/12/2026)

| Etapa | Horário | Duração |
|---|---|---|
| Plano aprovado e design (T00) | 14:39 a 14:43 | 4 min |
| Fase 1: lotes | 14:43 a 15:14 | 31 min |
| Fase 1: verificação, correções e reverificação | 15:14 a 15:55 | 41 min |
| Fase 2: lotes (em paralelo com a Fase 1) | 15:14 a 15:32 | 18 min |
| Fase 2: junção, verificação e merge | 15:47 a 16:16 | 29 min |
| Fase 3: lote e conformance (em paralelo com a Fase 2) | 15:32 a 16:10 | 38 min |
| Fase 3: verificação e correções | 16:10 a 17:32 | 1 h 22 |
| Total | 14:39 a 17:32 | 2 h 53 |

As fases correram em paralelo, por isso a soma das linhas passa do total.
