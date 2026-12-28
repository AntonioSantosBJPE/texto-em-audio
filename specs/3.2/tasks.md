# 3.2: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa. Um PR por fase.
Verificação: completa nas duas fases, porque são contas sobre o progresso do usuário e a segunda grava dado novo.

- [x] **T00** Design técnico das duas fases, sem código.
  · feito quando: o orquestrador revisou · prova: `design.md`
- [x] **T00b** Protótipo: seção "Entrega 3.2" em `gamificacao.html`, sobre a Hoje como ela é agora.
  · feito quando: o orquestrador aprovou as capturas · prova: capturas

## Fase 1: meta e ofensiva na Hoje

- [x] **T01** Servidor e domínio: ofensiva, recorde, onda, semana e risco na leitura da Hoje (D1 a D4, D6 a D8).
  · feito quando: banco e unidade verdes, com mutação · prova: C-01, C-04, C-11
- [x] **T02** Tela: card da meta, faixa e aviso de risco (D2 a D5, D7, D9).
  · feito quando: capturas iguais ao protótipo · prova: C-02, C-03, C-04, C-09, C-12

## Fase 2: conquistas

- [x] **T03** Domínio e servidor: marcos, gravação e leitura (D10 a D13, D16).
  · feito quando: banco verde e medida de volume · prova: C-05, C-06, C-11
- [x] **T04** Tela Conquistas (D15, D16, D19).
  · feito quando: capturas iguais ao protótipo · prova: C-08, C-09, C-12
- [x] **T05** Hoje: último carimbo, próximo, ícone e janela do carimbo novo (D14, D17, D18).
  · feito quando: verdes · prova: C-07, C-10
- [x] **T06** E2E, capturas e fechamento.
  · feito quando: verdes e comparadas com o protótipo · prova: C-07 a C-10

## Despachos

- 28/12/2026, 09:09: início. T00 e T00b em paralelo.
- Regras, design e protótipo aprovados por delegação do dono. Valem os quadros da seção "Entrega 3.2" do protótipo.
- Fase 1 (T01, T02; `c572a9e` a `77ecbf5`, PR 50): verificação completa e duas reverificações do diff, 5 de 5 mutações pegas. Corrigidos: botão
  de ouvir atrás do mini-player, faixa gasta com a aba escondida, foco do aviso, card da meta quebrado a partir de 1100 px e rolagem
  lateral em larguras médias.
- Fase 2 (T03 a T06; `ec18728` a `ac56943`, PR 51): verificação completa em `8b6edc7`, 5 de 5 mutações pegas e um bloqueio (foco ao fechar
  a janela do carimbo), corrigido em `588d964`; data do marco de palavras, recarga das Conquistas e nome da janela em `277888e` a `294c180`.
- CI da Fase 2: um e2e vermelho em `ac56943`, porque a espera de hidratação estourava com a página ainda sem `<body>`; corrigido em `04a0d84`.
- Reverificação do diff `8b6edc7..04a0d84`: sem bloqueio, 3 de 3 mutações pegas; o caso que sobrou no marco de palavras está nos limites da spec.

## Tempo por etapa (28/12/2026)

| Etapa | Horário |
|---|---|
| Spec, design e protótipo | 09:09 a 09:12 |
| Fase 1: lotes | 09:12 a 09:27 |
| Fase 1: verificação, correções e CI | 09:27 a 10:12 |
| Fase 2: lotes (em paralelo) | 09:12 a 10:25 |
| Fase 2: verificação, correções e CI | desde 10:02 |

As fases correram em paralelo, por isso os horários se cruzam.
