# 3.2: Meta diária, ofensiva e conquistas

Porte: grande, duas fases · Cumpre: ideia.md §6 (gamificação), design/README.md §Gamificação, arquitetura.md §2 (números
calculados a partir dos eventos) e §5 (dia da sessão) · Protótipo: `design/telas/gamificacao.html`

Situação: em 28/12/2026 o dono autorizou a 3.2 "seguindo as mesmas diretrizes" da 3.1: decisões delegadas ao orquestrador e
merge com o CI todo verde. As regras abaixo valem como aprovadas e vão no relatório final.

## Objetivo

A Hoje mostra a meta do dia junto da ofensiva, avisa com calma quando ela é batida ou está em risco, e marcos de estudo viram
carimbos que não se perdem.

## Fora

- XP, níveis, pontos, ranking e compartilhar.
- Notificação do sistema, e-mail ou aviso com o app fechado: o lembrete só aparece na Hoje.
- Metas por tag ou por semana, dia de folga e "congelar" a ofensiva.
- Carimbo por tag ("Coleção completa" do rascunho): a lista de textos de uma tag muda, e o carimbo perderia o sentido. No lugar, "Cem textos".
- Som.

## Regras

### Fase 1: meta e ofensiva na Hoje

| # | Tema | Regra |
|---|---|---|
| D1 | Uma conta só | Dia, meta de cada dia, ofensiva atual e maior são as da 3.1 (D3, D7 e D8 dela). A Hoje e o Progresso nunca mostram números diferentes |
| D2 | Card da meta | O card atual ganha a ofensiva ao lado dos minutos ("12 dias seguidos batendo a meta"; "1 dia"; sem ofensiva, "0 dias" e "Bata a meta hoje para começar."), o recorde, a onda dos últimos dias e a semana |
| D3 | Onda | Uma barra por dia, com hoje no fim: 30 dias no computador, 14 no celular. Meta batida em cor cheia, abaixo em cinza, linha da meta de hoje. A cor de cada barra segue a meta que valia no dia. O conjunto leva um texto equivalente para leitor de tela |
| D4 | Semana | Sete quadrados, de segunda a domingo da semana atual: batida, não batida, hoje e dias por vir, com diferença além da cor |
| D5 | Meta batida | Na primeira vez no dia em que a Hoje mostra a meta batida, a faixa "Meta de hoje batida · 20 min · ofensiva: 13 dias" desce do topo e some em 4 s, sem mover a página nem tomar o foco, e é anunciada ao leitor de tela. Uma vez por dia em cada aparelho. Não aparece em outras telas: o estudo não é interrompido |
| D6 | Mudar a meta | Baixar a meta em Ajustes pode bater a de hoje; vale, porque é a meta do fim do dia. Os dias passados não mudam |
| D7 | Ofensiva em risco | A partir das 20h no fuso de Ajustes, com ofensiva de 2 dias ou mais e a meta de hoje por bater: aviso no topo da Hoje com "Faltam 8 minutos para manter a sequência.". "Ouvir 8 min" toca a revisão dos concluídos, como o card "Revisar ouvindo"; sem concluídos com áudio, o botão é o do texto em destaque; sem nenhum dos dois, só o texto. "Hoje não" esconde até o dia seguinte naquele aparelho. Some ao bater a meta. Aparece também com a tela aberta quando dá 20h, sem esperar releitura |
| D8 | Atualizar | As mesmas releituras da Hoje (abrir, foco, batida da playlist). Sessão que chega atrasada refaz a ofensiva |
| D9 | Falha | Vale o que a Hoje já faz: mantém os últimos dados com aviso; nada novo pode derrubar o resto da tela |

### Fase 2: conquistas

| # | Tema | Regra |
|---|---|---|
| D10 | Lista fechada, 16 | **Textos** concluídos: 1, 10, 50, 100. **Escuta:** 100 escutas, 10 h e 100 h de áudio. **Palavras** conhecidas: 100, 500, 1.000. **Ofensiva:** 7, 30, 100 dias. **Cards:** primeira resposta, 500 respostas, 30 dias com resposta. Contas da 3.1: escuta completa, horas pela duração, grupo conta como uma palavra, estudo livre de cards não conta |
| D11 | Quando se ganha | O dia em que o marco foi alcançado pela primeira vez, pelos eventos, mesmo que o número tenha caído depois. Vale para o que já foi estudado antes da 3.2 |
| D12 | Não se perde | Carimbo ganho fica gravado, com o dia. Reabrir texto, desmarcar palavra, quebrar a ofensiva, trocar áudio, fuso ou meta não o tira nem muda a data |
| D13 | Quando confere | Ao ler a Hoje e as Conquistas. Conferir de novo, ou em dois aparelhos ao mesmo tempo, não cria repetido |
| D14 | Carimbo novo | Só na Hoje: janela com o carimbo, animação de cerca de 400 ms, "Continuar" e "Ver conquistas". Respeita "reduzir movimento". Uma vez por conta, não por aparelho. Vários de uma vez: mostra o mais recente e "e mais 3 carimbos", numa janela só. Nunca abre sobre outra janela nem com a playlist de revisão tocando: espera a próxima abertura da Hoje. Quando coincide com a faixa da meta, a faixa vem antes |
| D15 | Tela Conquistas | `/conquistas`, aberta pela Hoje e pelo Progresso, sem item no menu. "6 de 16 carimbos", categorias com cor e contagem, ganho com a data, por ganhar tracejado com o progresso ("412/1.000"). Detalhe em painel ao lado no computador e em gaveta no celular; o carimbo escolhido fica na URL |
| D16 | Progresso de quem falta | Número de hoje: concluídos, escutas, horas, conhecidas, ofensiva atual, respostas, dias com resposta |
| D17 | Na Hoje | Computador: "Último carimbo", com data e "Ver conquistas", e "Rumo ao próximo carimbo", o que está mais perto em proporção (empate: ordem da lista). Celular: ícone no topo, ao lado de Progresso e Ajustes, com ponto quando há carimbo novo. Sem nenhum carimbo, só o "Rumo ao próximo". Com os 16, só o último |
| D18 | Falha | Erro ao conferir ou ler carimbos não atrapalha a Hoje: os cards de carimbo somem ou ficam com o último dado. Na tela Conquistas, o aviso com "Tentar de novo" |
| D19 | Texto dos carimbos | Os do protótipo, com o tom dele: guardam marcos, não pontos |

## Limites aceitos

- A faixa da meta e o "Hoje não" são por aparelho: em dois aparelhos aparecem duas vezes.
- O carimbo só é conferido quando a Hoje ou as Conquistas abrem; a data é sempre a do marco.
- O marco de palavras segue a curva do Progresso no fim de cada dia. Um agrupamento feito sem internet, que chega depois de outra mudança na
  mesma palavra, pode contar a palavra e a base juntas nos dias entre as duas, e o marco sai por esse número, como na curva.
- "Estudo livre", em Cards, ainda salta cerca de 18 px ao chegar, a 621 px de largura.

## Critérios

- **C-01** Meta, ofensiva atual, recorde, onda e semana da Hoje iguais aos do Progresso, na virada do dia, em cada fuso, com meta que mudou e
  sessão atrasada. Prova: banco, com mutação, e e2e.
- **C-02** Card da meta igual ao protótipo com 0, 1 e 12 dias, meta batida e conta nova. Prova: DOM e capturas.
- **C-03** Faixa: uma vez por dia no aparelho, some em 4 s, não move a página nem o foco, anunciada. Prova: DOM e e2e.
- **C-04** Ofensiva em risco: 19h59 e 20h no fuso, ofensiva de 1 e 2, meta batida, "Hoje não", com e sem concluídos. Prova: unit, DOM e e2e.
- **C-05** Cada um dos 16 marcos: um antes, no ponto e depois; data certa; queda do número não tira. Prova: unit, com mutação, e banco.
- **C-06** Gravação: repetir e conferir em paralelo não duplica; nada de outro usuário; trocar fuso ou áudio não muda a data. Prova: banco.
- **C-07** Janela do carimbo novo: uma vez por conta, vários de uma vez, sem abrir por cima de outra, reduzir movimento, foco e Esc. Prova: DOM e e2e.
- **C-08** Conquistas igual ao protótipo, com nenhum, alguns e todos; painel, gaveta, voltar e recarregar. Prova: DOM, e2e e capturas.
- **C-09** Teclado, axe, 320, 390 e 1280 px, claro e escuro. Prova: e2e.
- **C-10** Falha de rede e de leitura dos carimbos: D9 e D18. Prova: DOM e e2e.
- **C-11** Com o volume da C-10 da 3.1 e 16.000 cards, a leitura da Hoje leva até 200 ms no servidor e a das Conquistas até 500 ms. Prova: medida em banco.
- **C-12** Nenhum teto de tamanho existente aumenta; `/conquistas` tem o seu. Prova: `check-bundle-size`.

## Decisões do protótipo (28/12/2026, por delegação)

- "Cards de hoje" do rascunho não existe na Hoje do app e fica fora. No aviso de risco sem botão de ação, "Hoje não" continua.
- Conta sem carimbo: "Rumo ao próximo" leva "Ver conquistas". Recorde zero não aparece. O número da ofensiva não pulsa.
- O ponto do ícone fica enquanto houver carimbo ainda não mostrado. Sem carimbo escolhido, o painel mostra o ganho mais recente ou, sem
  nenhum, o mais próximo. No Progresso, a entrada é um botão no topo.
