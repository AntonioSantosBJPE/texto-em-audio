# 4.11: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: completa, porque retira testes e mexe nos jobs exigidos pela `main`.

- [x] **T01** Regravar `scripts/e2e-durations.json` com logs verdes de 30/12 (37 arquivos estavam sem duração).
  · feito quando: nenhum arquivo sem duração · prova: `node scripts/e2e-groups.ts resumo 6`
- [x] **T02** Portas do e2e e das filas abaixo de 32768 (`e2e/support/env.ts`, `scripts/e2e-lanes.ts`), com teste. · prova: C-04
- [x] **T03** `ffmpeg` e `ffprobe` por download com SHA-256 fixado no lugar do apt, em `verificar`. · prova: C-05
- [x] **T04** Duas filas por máquina no CI, pelo `e2e-lanes`, com a saída ao vivo e `regravar` ainda funcionando. · prova: C-02, C-03
- [x] **T05** Oito máquinas, a última de fila única com os testes de medição. · prova: C-01, C-02
- [x] **T06** Corrigir os três testes fracos: progresso de 25% do `audio-upload`, fim do `marcacao-celular`, fim de "apagar a variante" do
  `player-lifecycle`. · prova: C-07
- [x] **T07** Retirar R1 a R10 e juntar J1, com a mutação de cada linha feita antes. · prova: C-06
- [x] **T08** Acelerar: áudio curto onde a prova é a fila ou o aviso; URL vencida sem espera fixa. · prova: tempo antes e depois
- [x] **T09** Durações finais, `.claude/rules/testing.md`, `arquitetura.md` (linhas 59 e 373, texto aprovado), `backlog.md`, lições e tempos.

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | cinco rodadas seguidas de `01bd706`: mediana 277 s, máximo 293 s | passa |
| C-02 a C-07 | verificação completa sobre `cf66d3c` e reverificação do diff até `01bd706` | passam |

## Medições no CI

| Mudança | Commit | Rodada | Total (s) | Grupo mais lento (s) | `verificar` (s) |
|---|---|---|---|---|---|
| Antes (mediana de 28 a 30/12) | `377f436` | 42 rodadas | 466 | 454 (29 e 30/12) | 178 (29 e 30/12) |
| Durações, portas e `ffmpeg` (T01 a T03), seis máquinas | `b91f0e5` | verde | 457 | 434 | 200 |
| Duas filas por máquina (T04), seis máquinas | `61e09e3` | vermelha: corrida antiga em `ajustes`, corrigida em `a78dda5` | 321 | 299 | 140 |
| Oito máquinas (T05) | `a4e5825` | verde | 273 | 247 | 134 |
| Testes retirados e acelerados (T06 a T08) | `a78dda5` | vermelha: corrida antiga em `player-lifecycle`, corrigida em `f2236cc` | 350 | 330 (90 s de prazo estourado) | 144 |
| As duas corridas corrigidas | `cf66d3c` | vermelha: exceção do React em `/cards` (abaixo) | 335 | 312 | 205 |
| Durações novas (T09) | `96fc8f3` | verde | 276 | 255 | 198 |
| Esqueleto das telas de cards fora do pedaço lazy | `f68e3b6` | verde | 270 | 245 | 134 |
| idem, 2ª rodada | `f68e3b6` | verde | 267 | 243 | 202 |
| idem, 3ª rodada | `f68e3b6` | verde | 285 | 249 | 178 |
| idem, 4ª rodada | `f68e3b6` | vermelha: banco parado por 10 s (abaixo) | 275 | 251 | 202 |
| Postgres dos testes em memória | `3ff1468` | verde | 267 | 218 | 203 |
| idem, 2ª rodada | `3ff1468` | verde | 283 | 260 | 137 |
| idem, 3ª rodada | `3ff1468` | vermelha: janela do carimbo cobria a Hoje em `hoje-cards`, corrigida em `8c3dcd5` | 251 | 222 | 171 |
| Carimbos já vistos (três rodadas) | `07595fb` | verdes | 271, 267, 262 | | |
| idem, 4ª rodada | `07595fb` | vermelha: três "Tentar de novo" na tela, corrigida em `bb7a2f8` | 273 | | |
| "Tentar de novo" dentro do alerta | `c2741d5` | verde | 265 | | |
| Espera da tela inteira hidratada | `5220be1` | vermelha: a espera nova não cabia em `detalhe-falha`, corrigida em `888226d` | 287 | | |
| **Código final**, 1ª rodada | `01bd706` | verde | 293 | 267 | 140 |
| idem, 2ª rodada | `01bd706` | verde | 277 | 254 | 155 |
| idem, 3ª rodada | `01bd706` | verde | 276 | 242 | 195 |
| idem, 4ª rodada | `01bd706` | verde | 271 | 247 | 218 |
| idem, 5ª rodada | `01bd706` | verde | 284 | 260 | 126 |

**Código final: mediana de 277 s (4 min 37 s) e máximo de 293 s (4 min 53 s); antes, mediana de 466 s e máximo de 533 s.**

Na 4ª rodada de `f68e3b6`, as gravações das duas filas de uma máquina pararam juntas por uns 10 s, em bancos diferentes do mesmo Postgres, sem erro
nem checkpoint no log e com o Garage respondendo. Causa mais provável, não provada: pausa do disco da máquina do GitHub. O Postgres
do CI passou a guardar os dados em memória, como o `compose.yaml` já fazia, e a registrar comando acima de 1 s.

C-03, com prova real: nas sete rodadas vermelhas, um único teste falho numa fila reprovou o grupo e o job `e2e`.

## Tempo dos testes acelerados (T08)

| Arquivo | Antes (s) | Depois (s) |
|---|---|---|
| `praticar-fila` | 77,6 | 57 |
| `dominar` | 79,6 | 72 (sem o R10) |
| `dominar-fechamento` | 40,2 | 36 |
| `apagar-escuta` | 30,2 | 26 |
| `detalhe-praticar` | 26,4 | 22 |
| `storage` | 11,3 | 8,5 |

## Mutações

Cada linha de R1 a R10 e J1 foi quebrada no app antes da retirada, e o substituto falhou pela asserção certa; o verificador repetiu com
mutações próprias em R4 a R10 e J1. R5 e R6 tiveram o teste DOM completado antes. Os três testes da T06 falham sem o anúncio de
progresso, sem a volta ao começo ao sair da marcação e com o áudio da variante apagada ainda tocando.

## Defeito achado: exceção do React na primeira carga das telas de cards

`Cannot read properties of null (reading 'parentNode') at $RS`, na primeira carga de `/cards`, `/cards/revisar` ou `/cards/estudo-livre`
depois de o servidor subir. O esqueleto dessas rotas (`ssr: false`) está num pedaço que o TanStack Router não carrega antes de
renderizar no servidor; o HTML sai em partes, e se o navegador faz uma pausa entre duas delas o script do React procura um nó que
ele mesmo já tirou (react/react#35056, aberta). Reproduzido cortando o HTML nesse ponto. Nada falta na tela e ela responde. Não
apareceu em 40 cargas a frio sem forçar. Já existia na `main`; só reprova o e2e porque o guarda não aceita erro de console.

Corrigido com o "sim" do dono em 30/12/2026: o `pendingComponent` saiu do `codeSplitGroupings` das três rotas, e o esqueleto vai
no pedaço de entrada (mais 13 B em gzip no que toda tela logada baixa). Regressão em `src/routes/ssr-false-pending.test.ts`.

## Defeito achado: passo do texto novo sem resposta logo depois do primeiro Salvar

Entre o "Salvo" e a chegada da edição, a tela ainda era a de `/textos/novo`, sem o id do texto, e o clique num passo não fazia nada.
Corrigido com o "sim" do dono em 30/12/2026, em `text-editor-page.tsx`. O teste em `editor-loading.dom.test.tsx` falha sem a correção.

## Despachos

- Lote 1 (T01 a T05): implementer (Sonnet), 09:19 a 09:28. Commits `7e1db0d`, `9e63d48`, `b91f0e5`, `61e09e3`, `a4e5825`.
- Lote 2 (T06 a T08 e a corrida do `ajustes`): implementer (Sonnet). Commits `50b9199`, `ea9ac40`, `b89081d`, `c09c36d`, `a78dda5`.
- Corridas antigas que as filas expuseram: implementer (Sonnet). Commits `f2236cc`, `cf66d3c` e `8c3dcd5`.
- Conformance (Haiku) e verifier (Sonnet, completa, sobre `cf66d3c`): C-02 a C-07 passam, nada bloqueia.
- Investigação do `$RS` em `/cards`: implementer (Sonnet), sem commit.
- T09: orquestrador (documentos e durações).
- Análise de concorrência: leitores (Haiku) e a suíte com atraso na rede; correções em `bb7a2f8` (implementer), `4230140`, `5220be1`,
  `0e0fb46` e `888226d` (orquestrador).
- Reverificação (verifier, Sonnet), só de `cf66d3c..01bd706`: passa, nada bloqueia; três mutações derrubaram o teste certo.

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
| Lote 1 (T01 a T05) | 09:19 | 09:28 | 9 |
| Lote 2 (T06 a T08) | 09:28 | 10:01 | 33 |
| Correções das rodadas vermelhas e do `/cards` | 10:01 | 11:45 | 104 |
| Análise de concorrência e correções | 11:45 | 13:35 | 110 |
| Cinco rodadas finais e reverificação | 13:35 | 14:07 | 32 |
| **Total da fase 2** | 09:19 | 14:07 | 288 |

Acima da referência de 75 min: as filas em paralelo expuseram corridas antigas, uma por rodada, até a causa comum aparecer.
