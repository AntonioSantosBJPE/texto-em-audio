# 4.4: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md)

- [x] **T00** `design.md`: contrato das leituras, estado da volta, origem da consulta, sessão de treino, testes. Feito quando: revisado pelo orquestrador.
- [x] **T01** Servidor: regra, lista, quantidade e baralho do treino. Prova: C-01, C-02, C-03 e a parte de banco da C-07.
- [x] **T02** Tela `/cards/dificeis`, linha em Cards, filtro, Ouvir e estados. Prova: C-04, C-05 e C-08 no DOM.
- [ ] **T03** Abrir no texto e volta. Prova: C-06 no DOM.
- [x] **T04** Treinar só elas. Prova: C-07 no DOM.
- [ ] **T05** E2E, axe, capturas, tetos e tabela de e2e da regra de testes. Prova: C-04 a C-09.

## Despachos

| Hora | Quem | O quê | Resultado |
|---|---|---|---|
| 14:29 | Sonnet (protótipo) e implementer (T00) | em paralelo | protótipo aprovado por delegação do dono; design aprovado com 4 ajustes |
| 14:36 | implementer A: T01 · implementer B (cópia): preparo da T02 (rota vazia medida, `ClipBar`, `useOpenInText`, origem `hard`) | em paralelo | |
| 14:46 | implementer B (cópia): T02 e T03 · implementer A: T04 | em paralelo; T01 em `c0cdc1b`; preparo junto (rota coube no `/login` com `editorSearch` fora da entrada: 217,7 KB) | |

## Tempo por etapa

| Etapa | Tempo |
|---|---|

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
