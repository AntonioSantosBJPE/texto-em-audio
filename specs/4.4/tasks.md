# 4.4: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md)

- [x] **T00** `design.md`: contrato das leituras, estado da volta, origem da consulta, sessão de treino, testes. Feito quando: revisado pelo orquestrador.
- [x] **T01** Servidor: regra, lista, quantidade e baralho do treino. Prova: C-01, C-02, C-03 e a parte de banco da C-07.
- [x] **T02** Tela `/cards/dificeis`, linha em Cards, filtro, Ouvir e estados. Prova: C-04, C-05 e C-08 no DOM.
- [x] **T03** Abrir no texto e volta. Prova: C-06 no DOM.
- [x] **T04** Treinar só elas. Prova: C-07 no DOM.
- [x] **T05** E2E, axe, capturas, tetos e tabela de e2e da regra de testes. Prova: C-04 a C-09.

## Despachos

| Hora | Quem | O quê | Resultado |
|---|---|---|---|
| 14:29 | Sonnet (protótipo) e implementer (T00) | em paralelo | protótipo aprovado por delegação do dono; design aprovado com 4 ajustes |
| 14:36 | implementer A: T01 · implementer B (cópia): preparo da T02 (rota vazia medida, `ClipBar`, `useOpenInText`, origem `hard`) | em paralelo | |
| 14:46 | implementer B (cópia): T02 e T03 · implementer A: T04 | em paralelo; T01 em `c0cdc1b`; preparo junto (rota coube no `/login` com `editorSearch` fora da entrada: 217,7 KB) | |
| 15:00 | implementer A: idioma e e2e do treino · implementer B: e2e da lista | em paralelo | `d7931e3`, `2880e1f`, `bb33ed3` |
| 15:04 | verifier (completa: servidor, dados e sessão) · conformance | cópia, com percurso em Playwright próprio | nada bloqueia; 1 defeito (volta sem rede após abertura direta) e 2 testes que faltavam |
| 15:20 | implementer A: correções | cópia | `8454d71`, com mutação em cada uma |
| 15:35 | verifier: reverificação do diff | cópia | três achados resolvidos, sem regressão; e2e novo cai sem a correção |

## Provas

| Critério | Prova | Resultado |
|---|---|---|
| C-01, C-02 | `hard-sentences.db.test.ts` e cenários próprios do verificador (7 de 7), com mutação | verde |
| C-03 | código real com 16.000 cards e 362.721 respostas | pior primeira chamada: 103 ms |
| C-04, C-05 | `hard-page.dom.test`, e2e `cards-dificeis` | verde |
| C-06 | `hard-consult.dom.test`, `held-list.test`, `hard-chunk.dom.test`; e2e `cards-dificeis` e `cards-dificeis-volta-falha` | verde |
| C-07 | `hard-sentences.db.test`, `free-study.dom.test`; e2e `cards-dificeis-treino` | verde |
| C-08 | `hard-line.dom.test`; e2e `cards-dificeis-falha` e `cards-dificeis-treino-falha` | verde |
| C-09 | axe e teclado nos e2e, capturas comparadas com o protótipo, `check-bundle-size` | verde; `/login` 217,8 KB |

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
| Estudo e medição | 14:15 | 14:27 | 12 |
| Protótipo, spec e design | 14:28 | 14:33 | 5 |
| T01 e preparo da tela | 14:33 | 14:43 | 10 |
| T02, T03 e T04 | 14:44 | 14:59 | 15 |
| T05 | 15:00 | 15:32 | 32 |
| Verificação e conformance (junto com a T05) | 15:04 | 15:20 | 16 |
| Correções (junto com a T05) | 15:20 | 15:34 | 14 |
| Reverificação | 15:35 | 15:39 | 4 |
| Fechamento e CI | 15:39 | | |

Horários aproximados de 29/12. Referência do porte médio: 75 min.

## Medida da T01 (C-03)

16.000 cards e 362.721 respostas simuladas, com áudio e 10 tags, banco próprio no Postgres de teste; código real, um processo por leitura (11 chamadas),
duas rodadas, com outro implementador rodando na máquina. A primeira chamada é a de uma conexão nova, sem reiniciar o Postgres.
Tamanho: JSON do retorno (a serialização do TanStack Start não entra).

| Leitura | Primeira | Depois (mediana; máx) | Itens | KB (gzip) |
|---|---|---|---|---|
| Lista (`readHardSentences`) | 78 a 103 ms | 50 a 63 ms; 68 | 271 frases | 178,8 (35,8) |
| Quantidade (`readHardCount`) | 62 a 77 ms | 40 a 48 ms; 54 | 271 | menos de 0,1 |
| Treino (`readHardTraining`) | 81 a 88 ms | 52 a 55 ms; 65 | 36 cards | 26,1 (4,3) |
| Treino com tag | 80 a 82 ms | 50 a 52 ms; 59 | 35 cards | 25,4 (3,9) |
