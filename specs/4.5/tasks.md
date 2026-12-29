# 4.5: tarefas

Spec: [spec.md](spec.md) · Design: `design.md` (T00). Implementador: Sonnet, um commit por tarefa.
Verificação: completa, porque muda dados, progresso, fila do aparelho e servidor.

- [x] **T00** Design técnico: ler o código da resposta, da fila, das leituras de `card_review`, da sessão e do Desvendar; escrever `design.md`, sem código.
  · feito quando: o orquestrador revisou · prova: `design.md`
- [x] **T01** Migração, marca de desfeita, restauração do card e filtro em todas as leituras.
  · feito quando: segue D1, D4 e D5 no servidor · prova: C-01, C-02, C-03, C-05, C-07, C-08
- [x] **T02** Desfazer na fila do aparelho, na revisão e no estudo livre.
  · feito quando: resposta e desfazer chegam na ordem, com rede, sem rede e em envio · prova: C-03, C-04
- [x] **T03** Desfazer na sessão: botão, tecla Z, tela de fim e falha.
  · feito quando: igual ao protótipo, D2 a D4 · prova: C-04, C-05, C-06, C-07
- [x] **T04** Desvendar em consulta sem gravar a posição e casos da D9.
  · feito quando: igual ao protótipo, D6, D7 e D9 · prova: C-09, C-10, C-12
- [x] **T05** Link no card, sessão guardada na memória e volta ao mesmo card.
  · feito quando: segue a D8 · prova: C-11, C-12
- [x] **T06** Capturas, axe, teclado e tetos do pacote.
  · feito quando: conferidas com o protótipo · prova: C-13

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01, C-05, C-08 | `undo.db.test`; e2e `cards-revisao` (C-05) | verde |
| C-02 | um teste por leitura nos `.db.test`, com mutação | verde |
| C-03, C-04 | `undo.db.test`, testes das duas filas, `review-page.dom.test`; e2e `cards-revisao` | verde |
| C-06, C-07 | `review-page.dom.test`, `free-study.dom.test`; e2e `cards-revisao` e `estudo-livre` | verde |
| C-09 a C-12 | `unravel-consult.dom.test`, `held-session.test`; e2e `cards-consulta` | verde |
| C-13 | axe e teclado nos e2e, capturas comparadas com o protótipo, `check-bundle-size` | verde |

## Despachos

- Estudo técnico levado ao dono em 29/12/2026, 10:46 a 10:50: nove decisões, todas pelas recomendações. O dono autorizou seguir até o PR,
  com o protótipo incluído; o merge espera um "sim" separado.
- T00: implementador Sonnet, 29/12 10:52 a 10:56, `c4af492`; revisada e aprovada pelo orquestrador.
- Lotes 1a (T01) e 1b (T04) em paralelo, o 1b em worktree fora da pasta do projeto, 29/12 a partir das 10:58.
- Lote 1a: 10:57 a 11:05, `2bc76ec`. Lote 1b: 10:57 a 11:07, trazido por cherry-pick. Login em 219,6 KB. A cópia dentro de `.cache` fazia o Biome
  perder as regras de React.
- Lote 2 (T02): 11:08 a 11:20, `f3999ed`. Lote 3 (T03): 11:20 a 11:28, `660421b`. Login em 219,6 KB, no limite.
- Lote 4 (T05): 11:29 a 11:46, `59cd948`. Lote 5 (T06): 11:46 a 11:56, `7c34c53`. Login em 219,6 KB. Aceito pelo orquestrador: nome do link com o
  texto visível (axe) e erro sem rede no layout comum.
- `gate:all` no `c6618d7`: verde de primeira, saída inteira guardada; nenhum teste instável. CI verde no mesmo commit.
- Verificação completa (dados, progresso, fila e servidor), 11:57 a 12:06: um achado que bloqueia (toque duplo no link perdia a sessão). Conformance: ajustes de
  texto do design, regra do servidor e código repetido.
- Correções: 12:06 a 12:16, `4939a31`, `c0d0a82`, `15286bc`, `af05557`. `ConsultFailure` e `UnravelError` ficam separados: juntar leva o login a 219,9 KB.
- Reverificação só do diff das correções, 12:18 a 12:26, no `6a01f97`: aprovada. `gate:all` verde. Observação sem correção: voltar e avançar no navegador com
  o Desvendar ainda baixando leva ao texto; nada se perde.

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
| Estudo, protótipo e spec | 10:46 | 10:52 | 6 |
| Design (T00 e revisão) | 10:52 | 10:58 | 6 |
| Lotes 1a e 1b | 10:57 | 11:07 | 10 |
| Lotes 2 e 3 | 11:08 | 11:28 | 20 |
| Lotes 4 e 5 | 11:29 | 11:56 | 27 |
| Verificação e conformance | 11:57 | 12:06 | 9 |
| Correções | 12:06 | 12:16 | 10 |
| Reverificação | 12:18 | 12:26 | 8 |
| Fechamento e CI | 12:27 | | |

Horários de 29/12. Referência do porte médio: 75 min; passou por ter migração, fila do aparelho e duas telas.
