# 3.1: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa. Um PR por fase.
Verificação: completa nas duas fases, porque são contas sobre o progresso do usuário.

- [x] **T00** Design técnico das duas fases, sem código.
  · feito quando: o orquestrador revisou · prova: `design.md`
- [x] **T00b** Protótipo: seção "Entrega 3.1" em `progresso.html`, com tag, vazios, falha e detalhe do gráfico.
  · feito quando: o orquestrador aprovou as capturas · prova: capturas

## Fase 1: tempo, dias e textos

- [x] **T01** Regras puras: dias, meta de cada dia, ofensiva, agrupamento por dia, semana e mês (D3, D4, D6 a D9).
  · feito quando: mutação pega as regras · prova: C-01
- [x] **T02** Servidor: leitura de tempo, escutas, horas, textos por fase e tag (D4, D5, D10, D15, D16).
  · feito quando: banco verde e medida de 3 anos · prova: C-02, C-10
- [x] **T03** Tela, menu, período, tag, números do topo, mapa, tempo e fases (D1, D2, D18 a D21).
  · feito quando: capturas iguais ao protótipo · prova: C-03, C-04, C-08, C-09, C-11
  · feita com `progress.server.ts` provisório (o da T02 o substitui); os e2e de C-03, C-08 e C-09 ficam na T06

## Fase 2: palavras, cards e mais ouvidos

- [x] **T04** Servidor: curva de palavras, cards e textos mais ouvidos (D11 a D14, D17).
  · feito quando: banco verde e medida de 3 anos · prova: C-05, C-06, C-10
- [x] **T05** Os três blocos na tela, no geral e com tag.
  · feito quando: capturas iguais ao protótipo · prova: C-06, C-07, C-08
  · tela feita antes da junção da T04; os e2e destes blocos ficam na T06
- [ ] **T06** E2E, capturas e fechamento.
  · feito quando: verdes e comparadas com o protótipo · prova: C-03, C-08, C-09

## Despachos

- 24/12/2026, 15:23: início. T00 e T00b em paralelo.
- 24/12/2026, 15:31: design e protótipo aprovados por delegação do dono. Valem os quadros da seção "Entrega 3.1"; o rascunho v0.1,
  abaixo dela, é só referência. Parado aqui, a pedido do dono, até ele decidir quando continuar.
- Lotes: T01 sozinha; depois T02, T03 (com dados fixos) e T04 em pastas separadas; T05 depois da T03; T06 no fim.
