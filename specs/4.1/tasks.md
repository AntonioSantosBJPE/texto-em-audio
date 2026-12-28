# 4.1: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa. Sem T00: usa a regra da fila que já existe.
Verificação: completa, porque muda a leitura do servidor e números do usuário.

- [x] **T01** Contagem dos cards de hoje na leitura da Hoje, com `buildReviewQueue`, e medida com 16.000 cards.
  · feito quando: bate com a aba Cards e cabe em 200 ms · prova: C-01, C-07. Se não couber, parar e relatar
- [x] **T02** Escolha do texto novo no domínio e na leitura.
  · feito quando: segue D4 a D7 · prova: C-05
- [x] **T03** Seções "Revisar cards" e "Começar", ordem e títulos; releitura quando a resposta chega.
  · feito quando: iguais ao protótipo · prova: C-02, C-03, C-04, C-06
- [ ] **T04** Capturas (também com falha e textos longos), axe e tamanhos.
  · feito quando: conferidas com o protótipo · prova: C-08

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-08 | ver spec | pendente |

## Despachos

- Dono aprovou protótipo, plano e as três escolhas em 28/12.
- Lote 1 (T01 a T04): implementador Sonnet, 28/12 16:25. Fez T01 e T02: `8edc531`, `30f71b3`. Hoje com 16.000 cards: de 79 para cerca de 160 ms.
- Lote 2 (T03 e T04): mesmo implementador, 28/12 16:41.

## Tempo

| Etapa | Início | Fim | Minutos |
|---|---|---|---|
| Spec e protótipo | 16:15 | 16:25 | 10 |
| **Total até o PR verde** | | | |
