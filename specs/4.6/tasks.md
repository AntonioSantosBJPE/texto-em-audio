# 4.6, 4.7 e 4.9: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa. Sem T00: usa peças que já existem.
Verificação: completa, porque cria cards do usuário e muda consulta no servidor.

- [x] **T01** Praticar: faixa da tradução, botão e tecla T.
  · feito quando: a faixa acompanha a frase sem mover o texto · prova: C-01, C-02, C-03
- [x] **T02** Triagem: faixa da oferta depois de Aprender, clique e tecla C.
  · feito quando: a frase da palavra anterior vai aos cards sem mover o cartão · prova: C-04, C-05, C-07
- [x] **T03** Quadro da palavra na leitura: botão ao escolher Aprendendo.
  · feito quando: adiciona a frase em que a palavra foi tocada · prova: C-06, C-07
- [x] **T04** Ouvir: última escuta na consulta, ordem no domínio e na URL, playlist rápida.
  · feito quando: a fila sai na ordem da D8 · prova: C-08, C-09
- [x] **T05** Barra dos 7 dias: uma vez por frase nos dias seguintes.
  · feito quando: as duas faces no mesmo dia somam 1 · prova: C-11
- [x] **T06** Capturas, axe e tamanhos.
  · feito quando: capturas conferidas com o protótipo · prova: C-10

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `e2e/praticar.e2e.ts` | passou |
| C-02 | `e2e/praticar.e2e.ts`, posições medidas em 1280, 390 e 320 px | passou |
| C-03 | `practice-translation.dom.test.tsx` e `e2e/praticar.e2e.ts` | passou |
| C-04 | `e2e/triagem.e2e.ts` (inclui depois de agrupar), DOM e banco | passou |
| C-05 | `e2e/triagem.e2e.ts`, 1280x800, 390x844, 390x940 e 320x640, também com falha ao adicionar; capturas | passou: no celular a faixa fica abaixo do cartão (decisão do dono) |
| C-06 | `e2e/leitura-cores.e2e.ts`, Praticar e Desvendar; mutação `cards(0)` derruba os três | passou |
| C-07 | `e2e/triagem.e2e.ts` e `e2e/leitura-cores.e2e.ts` | passou |
| C-08 | `playlist.test.ts` e `playable.db.test.ts` | passou |
| C-09 | `e2e/ouvir-url.e2e.ts` e `ouvir-page.dom.test.tsx` | passou |
| C-10 | capturas, axe e alvos por roteiro temporário; `scripts/check-bundle-size.ts` | passou, com diferenças do protótipo relatadas; Praticar com 29 de 30 arquivos |
| C-11 | `card-stats.db.test.ts` | passou |

## Despachos

- Dono aprovou protótipos, plano, T05 e as linhas da `ideia.md` em 28/12.
- Lote 1 (T01 a T06): implementador Sonnet, 28/12 14:31. Fez T01 a T05: `999b496`, `d9b9604`, `ea801fb`, `bb4b01a`, `86575cb`.
- Lote 2 (T06 e lacunas da C-09): mesmo implementador, 28/12 14:54.
- Verificação completa (toca dados e servidor): reprovou no `5c63423` (faixa com falha cobria controles; prova fraca da C-06). Conformance: sem divergência.
- Lotes 3 e 4 (correções): `1065682`, `de7f965`, `e7d5a5d`, `573e0d4`, `7fc600f`.
- Reverificação do diff das correções: aprovada no `93b700d`. Sobrou o aviso de falha sob o rodapé no celular: `62a815f`, diff revisto pelo orquestrador.

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
| Spec, protótipo e ok do dono | 14:20 | 14:31 | 11 |
| Lotes 1 e 2 | 14:31 | 15:18 | 47 |
| Verificação e conformance | 15:18 | 15:35 | 17 |
| Correções (lotes 3 e 4) | 15:35 | 15:50 | 15 |
| Reverificação e última correção | 15:50 | 16:02 | 12 |
| Fechamento e CI | 16:02 | | |
| **Total até o PR verde** | 14:20 | | cerca de 1h50 (referência: 75 min) |

Horários de 28/12, tirados dos commits; as divisas entre verificação e correção são aproximadas.
