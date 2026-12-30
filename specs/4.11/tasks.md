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
- [ ] **T09** Durações finais, `.claude/rules/testing.md`, `arquitetura.md` (linhas 59 e 373, texto aprovado), `backlog.md`, lições e tempos.

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-07 | ver a spec | pendente |

## Medições no CI

| Mudança | Commit | Rodada | Total (s) | Grupo mais lento (s) | `verificar` (s) |
|---|---|---|---|---|---|
| Antes (mediana de 28 a 30/12) | `377f436` | 42 rodadas | 466 | 454 (29 e 30/12) | 178 (29 e 30/12) |
| Durações, portas e `ffmpeg` (T01 a T03), seis máquinas | `b91f0e5` | verde | 457 | 434 | 200 |
| Duas filas por máquina (T04), seis máquinas | `61e09e3` | vermelha: corrida antiga em `ajustes`, corrigida em `a78dda5` | 321 | 299 | 140 |
| Oito máquinas (T05) | `a4e5825` | verde | 273 | 247 | 134 |

## Despachos

- Lote 1 (T01 a T05): implementer (Sonnet), 09:19 a 09:28. Commits `7e1db0d`, `9e63d48`, `b91f0e5`, `61e09e3`, `a4e5825`.
- Lote 2 (T06 a T08 e a corrida do `ajustes`): implementer (Sonnet). Commits `50b9199`, `ea9ac40`, `b89081d`, `c09c36d`, `a78dda5`.
- T09: orquestrador (documentos e durações).

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
