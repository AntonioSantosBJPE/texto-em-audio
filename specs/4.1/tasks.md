# 4.1: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa. Sem T00: usa a regra da fila que já existe.
Verificação: completa, porque muda a leitura do servidor e números do usuário.

- [x] **T01** Contagem dos cards de hoje na leitura da Hoje, com `buildReviewQueue`, e medida com 16.000 cards.
  · feito quando: bate com a aba Cards e cabe em 200 ms · prova: C-01, C-07. Se não couber, parar e relatar
- [x] **T02** Escolha do texto novo no domínio e na leitura.
  · feito quando: segue D4 a D7 · prova: C-05
- [x] **T03** Seções "Revisar cards" e "Começar", ordem e títulos; releitura quando a resposta chega.
  · feito quando: iguais ao protótipo · prova: C-02, C-03, C-04, C-06
- [x] **T04** Capturas (também com falha e textos longos), axe e tamanhos.
  · feito quando: conferidas com o protótipo · prova: C-08

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 número igual ao da aba Cards | `today-cards.db.test.ts`; e2e `hoje-cards` | passou |
| C-02 revisar, voltar, seção some | e2e `hoje-cards` (sem recarregar; também antes de a resposta chegar) | passou |
| C-03 sem card, sem seção | `today-cards.db.test.ts`; `today-page.dom.test.tsx` | passou |
| C-04 texto novo vira "Continuar" | `today.db.test.ts`; e2e `hoje-cards` | passou |
| C-05 escolha do texto novo | `today.test.ts`; `today.db.test.ts` | passou |
| C-06 só concluídos, nenhum estudado, nenhum texto | `today-page.dom.test.tsx` | passou |
| C-07 até 200 ms com 16.000 cards | medida no banco de teste: de 72–79 ms para 159–173 ms (uma rodada com a máquina carregada: 237 ms) | passou |
| C-08 telas, axe, alvos e tamanho | 36 capturas (6 estados, 3 larguras, 2 temas): axe limpo, sem estouro; rota Hoje de 244,6 para 245,7 KB, 15 arquivos | passou |

No fim: `pnpm e2e:lanes` (20 arquivos, 113 testes) e `pnpm gate:all` verdes.

## Despachos

- Dono aprovou protótipo, plano e as três escolhas em 28/12.
- Lote 1 (T01 a T04): implementador Sonnet, 28/12 16:25. Fez T01 e T02: `8edc531`, `30f71b3`. Hoje com 16.000 cards: de 79 para cerca de 160 ms.
- Lote 2 (T03 e T04): mesmo implementador, 28/12 16:41.
- Verificação completa (muda leitura do servidor): aprovada no `eb1614c`, 5 mutações pegas, 60 cenários iguais à aba Cards. Conformance: sem bloqueio.
- Lote 3 (acabamentos): `391452f`, `241247b`, `d1954fe`, `c0754fa`, `d080a91`; diff revisto pelo orquestrador.

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
| Spec e protótipo | 16:15 | 16:25 | 10 |
| Lotes 1 e 2 | 16:25 | 17:02 | 37 |
| Verificação e conformance | 17:03 | 17:15 | 12 |
| Acabamentos | 17:15 | 17:24 | 9 |
| Fechamento e CI | 17:24 | | |
| **Total até o PR verde** | 16:15 | | cerca de 1h20 (referência: 75 min) |

Horários de 28/12; as divisas entre verificação e acabamentos são aproximadas.
