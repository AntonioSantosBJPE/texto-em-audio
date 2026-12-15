# <entrega>: <nome>

Porte: <pequeno|médio|grande> · Cumpre: arquitetura.md <seções>

## Objetivo

<O que passa a existir, em 2 a 4 linhas.>

## Fora

<O que não entra e em qual entrega entra.>

## Decisões

- <Decisão e o motivo curto; cite a seção da arquitetura quando houver.>

## Design técnico (médio e grande; escrito na T00, revisado antes da T01)

- **Estado:** <o que é novo, onde mora (servidor, Query, URL, motor, localStorage, useState) e quem é o dono.>
- **Peças:** <o que existe e será reaproveitado ou estendido, com a mudança de API; o que vira peça compartilhada.>
- **Servidor:** <server functions novas: entrada, saída `{ status }` e estados; tabela e migração.>
- **Concorrência:** <duas abas, voltar rápido, sair no meio, rede fora, resposta atrasada: o que o desenho garante.>
- **Fora do desenho:** <o que fica como está e por quê.>

## Limites aceitos (registrados na verificação)

- <Opcional: limites conhecidos que o dono aceitou.>

## Critérios

- **C-01** <Comportamento observável. Prova: comando ou cenário e o resultado esperado.>
- **C-02** <...>
