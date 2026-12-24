# 2.2: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md) (T00). Implementador: Sonnet, um commit por tarefa.
Verificação: completa ao fim de cada fase (dados, texto digitado, progresso do usuário). Um PR por fase. As fases 2 e 3 começam
quando a T03 estiver pronta, em pastas próprias.

- [x] **T00** Design técnico das três fases, sem código.
  · feito quando: o orquestrador revisou · prova: `design.md`
- [x] **T00b** Protótipo: seções "Entrega 2.2" em `triagem-leitura.html` e `palavras.html`.
  · feito quando: o orquestrador conferiu contra D13 a D29 · prova: capturas

## Fase 1: extração e triagem

- [x] **T01** Regras puras: extração, sugestões, contas (D1, D6, D12, D17, D18).
  · feito quando: mutação em cada regra derruba teste · prova: C-01, C-04
- [x] **T02** Tabelas, extração ao salvar e carga dos textos antigos (D2 a D6).
  · feito quando: editar, trocar idioma e apagar deixam só o que a D4 manda · prova: C-01, C-02, C-12
  · C-12 revista na spec ("Limites aceitos")
- [x] **T03** Servidor de status, agrupar, separar e significado, com histórico; fila otimista no navegador (D7 a D11, D28).
  · feito quando: reenvio e duas abas não duplicam nem perdem · prova: C-03, C-08, C-09
  · T03a (servidor: tabelas já na T02, `server/words`, `words.server`, `queries`) pronta: C-03 e C-09; getDictionary com 5.000 palavras em 71 ms. Integração feita (entrega ligada à dos cards, cache das palavras ao salvar e apagar texto). T03b (fila e telas otimistas no navegador) e T03c (entrega ligada ao app) prontas: C-08.
- [x] **T04** Diálogo "Agrupar com…" e triagem como passo 4 (D13 a D18).
  · feito quando: percurso inteiro por teclado · prova: C-05, C-10
- [x] **T05** Bloco de vocabulário no detalhe do texto (D29).
  · feito quando: os números batem com a triagem · prova: C-04, C-10

## Fase 2: cores na leitura

- [x] **T06** Palavras coloridas em Praticar e Desvendar, botão e legenda (D19, D20).
  · feito quando: karaokê igual ao de antes com 500 frases · prova: C-06, C-11
- [x] **T07** Quadro da palavra: popover e gaveta (D21 a D23).
  · feito quando: trocar o status recolore na hora · prova: C-06, C-08, C-10

## Fase 3: tela Palavras

- [x] **T08** Lista, busca, filtros, ordem e item de menu (D24, D25).
  · feito quando: recarregar e voltar mantêm tudo · prova: C-07, C-12
- [x] **T09** Detalhe da palavra (D26, D27) e "Ver no dicionário" no quadro da leitura.
  · feito quando: atalhos, salvar sozinho e "+ Cards" funcionam · prova: C-07, C-08, C-10
- [ ] **T10** E2E, capturas e fechamento.
  · feito quando: verdes e comparadas com o protótipo · prova: C-10, C-11

## Despachos

- Plano aprovado por delegação do dono, 24/12/2026. T00 e T00b em paralelo.
