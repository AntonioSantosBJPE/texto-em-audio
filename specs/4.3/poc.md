# 4.3 · PoC: marcação sugerida pelas pausas

Feita em 28/12/2026, fora do app, só para decidir se a ideia vale uma entrega. **Resultado: positivo para textos curtos;
áudio longo precisa de prova na entrega.**

## Pergunta

Dá para propor o tempo de cada frase só com o áudio e o texto, no navegador, sem serviço externo?

## Como foi medido

- Seis textos de uma série pública em inglês, narrados, de 28 a 45 s cada. Cada um tem o áudio inteiro e um áudio por linha.
- Gabarito: cada áudio de linha foi localizado dentro do áudio inteiro (correlação do sinal). Todas as linhas caíram em ordem.
- Acerto: o início proposto fica a até 0,3 s do início real.
- Duas divisões: a da página (linhas curtas, que às vezes cortam a frase no meio) e a de frases inteiras.
- Os áudios e textos são de terceiros e não entram no repositório.

## Resultado

| Método | Frases inteiras | Linhas da página |
|---|---|---|
| Só o tamanho do texto, sem áudio | 8 de 61 | 10 de 89 |
| As pausas mais longas | 38 de 61 | 37 de 89 |
| **Pausas + tamanho esperado de cada frase** | **59 de 61** | **64 de 89** |
| O mesmo, com parâmetros escolhidos em cinco textos e testados no sexto | 58 de 61 | 79 de 89 |

- Quando acerta, o erro é de milésimos de segundo (mediana de 6 ms nas frases inteiras).
- Pegar só as pausas mais longas não basta: o narrador também para no meio da frase.
- A terceira linha da tabela usa valores fixos (pausa a 30 dB abaixo da fala, peso 1). Nas linhas curtas da página o limiar pesa
  muito: com os valores do método abaixo, passam de 64 para até 82 de 89.
- Cálculo dos seis textos: 9 ms, sem contar a decodificação do áudio, que o app já faz no envio.

## Método

1. Volume médio a cada 10 ms, em mono a 8 kHz.
2. Pausa: trecho de 40 ms ou mais, 25 dB abaixo do nível alto da fala (percentil 90). Pausas separadas por menos de 50 ms viram uma.
3. Tamanho esperado de cada frase: proporcional às letras, sobre o tempo de fala (sem as pausas).
4. Programação dinâmica escolhe uma pausa por divisa: ganha pela duração da pausa (até 1 s) e perde pelo quadrado do
   logaritmo entre a duração obtida e a esperada, com peso 1 a 3.

## Limites

- **Áudio longo:** juntando os seis textos (4 min, 67 frases) o acerto caiu para 53 de 66, com erro máximo de 7,5 s. A junção é
  artificial (silêncios de abertura e ritmos diferentes), então falta medir com um áudio longo de verdade.
- **Custo em áudio longo:** 0,1 s com 4 min, 2,3 s com 12 min e 20 s com 24 min. A entrega precisa limitar a busca a uma
  janela em torno do ponto esperado.
- Só narração de estúdio, em inglês. Falta testar ruído, música de fundo e diálogo rápido.
- É sugestão: a tela precisa mostrar o que conferir, sobretudo onde a pausa escolhida é curta.
