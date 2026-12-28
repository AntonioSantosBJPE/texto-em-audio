# 4.8 · PoC: próximo texto pelo vocabulário

Feita em 28/12/2026, fora do app. **Resultado: positivo, com ganho moderado; depende de a triagem estar em dia.**

## Pergunta

A porcentagem de palavras conhecidas separa os textos o bastante para ajudar a escolher o próximo? E quanto custa calcular?

## Como foi medido

- Uma série pública de 80 textos em inglês (1.323 palavras distintas; de 31 a 73 por texto), lida pelo extrator do app.
- Simulação: quem estudou os primeiros textos conhece todas as palavras deles. É o melhor caso.
- Consulta: banco descartável com as migrações do app, 500 textos, 5.000 palavras e 196 mil ocorrências.
- Os textos são de terceiros e não entram no repositório.

## Resultado

| Textos já estudados | Mais fácil | Mais difícil |
|---|---|---|
| 0 | 0% | 0% |
| 5 | 63% (15 novas) | 17% (34 novas) |
| 20 | 71% (15 novas) | 34% (27 novas) |
| 40 | 85% (8 novas) | 43% (23 novas) |

- A diferença entre o mais fácil e o mais difícil é grande, e a ordem da série não a segue: depois de 20 textos, o seguinte da
  série é só o 12º mais fácil.
- Escolhendo sempre o mais fácil, os 20 primeiros textos trazem em média 20,6 palavras novas, contra 25,3 na ordem da série, e o
  pico depois do 5º texto cai de 39 para 29. Os difíceis ficam para o fim (18,2 contra 8,9 nos 20 últimos).
- Consulta de todos os textos de uma vez: 0,28 s nesse volume, bem acima do uso esperado.

## O que levar para a entrega

- Sem triagem tudo fica perto de 0% e a ordem não ajuda: a tela precisa dizer isso em vez de ordenar em silêncio.
- Mostrar também a quantidade de palavras novas; ela diz mais do que a porcentagem em texto curto.
- Buscar a porcentagem à parte da lista, para não atrasar a abertura. A conta é a de `countVocabulary`, inclusive formas agrupadas
  e palavras ignoradas.
