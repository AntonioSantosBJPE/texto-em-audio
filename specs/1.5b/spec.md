# 1.5b: e2e mais rápido

Porte: médio · Cumpre: arquitetura.md §1 (Testes) e §8 (CI)

## Objetivo

O check `e2e` do CI cai de 10,5 para até 4 minutos, sem perder nenhuma prova. No computador do dono, a entrega roda só os arquivos
de e2e afetados.

## Medida de partida (CI do PR #20, 191 testes)

| Parte | Tempo |
|---|---|
| Preparar a máquina (dependências, Chromium, Postgres, Garage) | 75 s |
| Banco, seed, build e subida do app | 8 s |
| Testes, um de cada vez | 535 s |

Os 12 arquivos de marcação somam 304 s. Os testes mais longos esperam áudio de verdade: 200 frases (38 s), fila até o fim (24 s),
falha com foco (15 s) e anúncios (15 s). O axe da marcação repete o mesmo percurso quatro vezes (47 s).

## Fora

- Paralelo no computador do dono: gastaria mais CPU, e com só os arquivos afetados ele não faz falta.
- Trocar o e2e por testes de DOM ou apagar critério.

## Decisões

- **Quatro máquinas no CI.** Cada uma sobe o próprio Postgres, Garage, banco e app, como hoje. O isolamento vem da máquina, então o app e
  os testes não mudam por causa disso. Conta: 535 s ÷ 4 + 83 s ≈ 3,6 min.
- **Grupos por duração, não por quantidade.** O `--shard` do Playwright divide pelo número de testes em ordem alfabética e deixaria quase
  toda a marcação no mesmo grupo. Um script divide os arquivos pelos tempos medidos, guardados no repositório. Arquivo novo entra com o
  tempo médio.
- **O check continua se chamando `e2e`.** É o nome que a proteção da `main` exige. Um job final com esse nome só passa se os quatro
  grupos passarem; grupo cancelado ou pulado reprova.
- **Menos espera de áudio** onde o tempo real não é o que se prova. Precisão do toque, parada do trecho e 200 frases tocando continuam
  com áudio de verdade.
- **Na entrega, só os arquivos afetados.** Mudança no motor do áudio ou na casca do app roda os arquivos das áreas que dependem
  deles; no apoio do e2e, o PR em rascunho roda tudo no CI. A suíte inteira roda no CI do PR, que continua obrigatório para o merge.

## Mudanças na arquitetura

Autorizadas pelo dono em 2026-12-11:

1. §1, Testes: "rodando no CI e no fechamento de cada entrega" passa a "a suíte inteira roda no CI, em quatro grupos; na entrega, só os
   arquivos afetados".
2. §8, CI: "e2e (Postgres e Garage como serviços)" passa a "e2e em quatro grupos (Postgres e Garage em cada um)".

## Limites aceitos (registrados na verificação)

- O `0-seed` confere o seed antes de qualquer teste mexer no banco, então roda primeiro. É a única dependência de ordem.
- Quebra fora da área mexida só aparece no CI do PR.
- O axe da marcação troca o tema na página já aberta. O HTML que o servidor entrega já no tema escuro é conferido em
  `ajustes.e2e.ts`, sem axe.

## Critérios

- **C-01** No PR, do início do primeiro grupo ao fim do check `e2e`, até 4 min em três execuções seguidas. Prova: tempos do GitHub.
- **C-02** Os grupos, somados, rodam todos os testes uma vez só: nenhum fora, nenhum repetido. Prova: teste unitário da divisão e a
  contagem do CI contra `playwright test --list`.
- **C-03** Arquivo de e2e novo entra num grupo sem ninguém editar lista. Prova: teste unitário.
- **C-04** Um teste vermelho em qualquer grupo, ou um grupo cancelado, reprova o `e2e`. Prova: PR descartável com um teste quebrado.
- **C-05** Nenhum arquivo depende de outro ter rodado antes. Prova: os quatro grupos verdes, cada um com o banco próprio, e os arquivos
  em ordem invertida uma vez no CI.
- **C-06** Os testes encurtados continuam provando o mesmo: a mutação que derrubava cada um ainda derruba. Prova: lista teste → mutação.
- **C-07** `pnpm e2e <arquivo>` roda só aquele arquivo na máquina, e a regra de testes diz como escolher os afetados.
