# 3.1: Progresso geral e por tag

Porte: grande, duas fases · Cumpre: ideia.md §6 (tela de progresso geral, progresso por tag), arquitetura.md §2 (números
calculados a partir dos eventos) e §5 (tempo de estudo, dia da sessão) · Protótipo: `design/telas/progresso.html`

Situação: em 24/12/2026 o dono autorizou a 3.1 com as decisões delegadas ao orquestrador, parando ao fim da T00 para ver o
prazo. As regras abaixo valem como aprovadas e vão no relatório final.

## Objetivo

Uma tela mostra quanto estudei, em que dias, quantas palavras conheço, como vão os textos e os cards, no geral ou por tag.

## Fora

- Meta e ofensiva na Hoje, aviso de meta batida, lembrete, conquistas e carimbos: 3.2, que reaproveita as contas de dia, meta e
  ofensiva criadas aqui.
- Exportar dados, comparar períodos, metas por tag, XP e níveis.
- Contador gravado: todo número sai dos eventos (arquitetura §2).

## Regras

| # | Tema | Regra |
|---|---|---|
| D1 | Onde fica | `/progresso`. No computador, item "Progresso" no menu, depois de Ouvir. No celular a barra segue com cinco abas: abre por um ícone no topo da Hoje, ao lado de Ajustes, com voltar |
| D2 | Período | 7d, 30d (padrão), 90d e Tudo, contando hoje. Vale para a tela inteira, menos o que D6 e D10 dizem. Fica na URL, como a tag e o agrupamento |
| D3 | Dia | Dia no fuso de Ajustes, com a sessão inteira no dia em que começou (arquitetura §5). Trocar o fuso refaz os dias passados |
| D4 | Tempo de estudo | Soma das sessões de todos os modos, com playlist e cards. A média divide pelos dias do período, a partir do primeiro dia com estudo (da tag, quando há uma) |
| D5 | Escutas e horas de áudio | Escutas: áudio completo, de qualquer origem. Horas de áudio: a duração do áudio de cada escuta; se a variante foi apagada, usa a duração do áudio atual do texto. Abaixo de 1 h mostra minutos |
| D6 | Dias estudados | Mapa das últimas 13 semanas, de segunda a domingo, em qualquer período. Cinco tons: sem estudo, até 1/3 da meta do dia, até 2/3, abaixo da meta e meta batida (cor cheia, com marca além do tom). Ao lado: dias com estudo e dias com meta (nas 13 semanas), ofensiva atual e maior (em todo o histórico) |
| D7 | Meta de um dia passado | A que valia no fim daquele dia, pelo histórico de mudanças; antes da primeira mudança, a meta de origem dela; sem mudança, a atual |
| D8 | Ofensiva | Dias seguidos com a meta batida. Hoje soma quando bate e não quebra enquanto não acaba. Estudo feito sem rede entra no dia certo quando chega, e a ofensiva se refaz |
| D9 | Gráfico de tempo | Dia ou semana (começa na segunda). 7d e 30d abrem em dia, 90d em semana, Tudo só em semana; com mais de 53 semanas, em mês. Em dia há a linha da meta, que acompanha as mudanças; dia abaixo da meta fica cinza. Em semana e mês não há linha nem cinza |
| D10 | Textos por fase e concluídos | Situação de hoje, não do período. Texto arquivado só conta se estiver concluído: arquivar o que terminei não apaga a conquista, e arquivar o que larguei não pesa |
| D11 | Palavras conhecidas | Todas as línguas somadas; grupo conta como uma; ignorada não conta. O número é o de agora; "+N no período" compara com o começo dele e pode ser negativo. Em Tudo, no lugar dele, "desde 24 dez 2026" (o primeiro dia do histórico) |
| D12 | Curva de palavras | Refeita pelas mudanças de status e de grupo, um ponto por dia. O histórico começa na 2.2 (24/12/2026): antes disso não há curva, e a tela não inventa: se o período começa antes, o eixo começa no primeiro dia com histórico, com "histórico desde …" |
| D13 | Cards | Respostas sem o estudo livre: por dia em 7d e 30d, por semana em 90d, e em Tudo como o gráfico de tempo. Acerto pela regra da 2.1c, no período. Maduros (intervalo de 21 dias ou mais) sobre o total, na situação de hoje |
| D14 | Textos mais ouvidos | Por escutas no período, até sete no computador e cinco no celular; empate pelo mais recente. Levam ao Detalhe. Arquivado entra |
| D15 | Por tag | Uma tag por vez, mais "Geral". Vale para os textos que têm a tag hoje. Faixa "12/80 textos concluídos · 68% das palavras conhecidas" (conta da D12 da 2.2). As tags aparecem da que tem mais textos para a que tem menos: quatro à vista e o resto em "Mais tags"; a escolhida está sempre à vista. No celular rolam de lado. Escolher tag que não existe mais volta ao Geral |
| D16 | Meta com tag | A meta é do dia todo, não da tag. Com tag somem a linha da meta, os dias com meta e a ofensiva; os dias com estudo ficam; o mapa usa a mesma escala, sem o ponto e sem dizer "meta batida" |
| D17 | Cards com tag | As respostas contam pelo texto da frase. O tempo de revisão mistura textos e não entra: a tela diz "sem o tempo de revisão de cards" |
| D18 | Ler sem mouse | Cada gráfico tem valor por dia ao passar o mouse, tocar ou andar com as setas, e uma tabela equivalente para leitor de tela. Cor nunca é a única pista |
| D19 | Sem dados | Conta sem nenhuma sessão, escuta ou resposta vê "Seu progresso aparece aqui depois do primeiro estudo." e o caminho para Textos. Cada gráfico vazio diz o que falta, sem eixo solto |
| D20 | Falha | A tela se mantém com os últimos dados e o aviso com "Tentar de novo", como nas outras. Trocar período ou tag não apaga o que estava na tela enquanto carrega: a tag escolhida marca na hora e, passados 300 ms, os números antigos ficam esmaecidos. O aviso de falha fica no rodapé e não move a página |
| D21 | Sem biblioteca de gráficos | SVG próprio, pelos tokens do tema, sem `style` no HTML do servidor |

## Limites aceitos

- Trocar o áudio de um texto muda as horas de áudio passadas: a escuta não guarda a duração.
- Trocar o fuso refaz os dias passados: não há histórico de fuso.
- Renomear a tag com a tela aberta volta ao Geral.

## Critérios

- **C-01** Contas por dia (tempo, meta do dia, ofensiva atual e maior) corretas na virada do dia, em cada fuso, com meta que mudou, hoje
  sem estudo e dia que chega atrasado. Prova: unit no domínio, com mutação.
- **C-02** Números do topo, D4, D5, D10, D11 e D13, no geral e com tag, batem com eventos conhecidos; nada de outro usuário entra.
  Prova: banco.
- **C-03** Período, tag e agrupamento na URL: recarregar, voltar e avançar mantêm a tela; valor inválido cai no padrão. Prova: DOM e e2e.
- **C-04** Mapa, tempo e textos por fase iguais ao protótipo, com os vazios da D19. Prova: DOM e capturas.
- **C-05** Curva de palavras refeita pelos eventos dá, no último dia, o mesmo número da situação atual, com agrupar, separar, ignorar e
  voltar atrás. Prova: banco, com sequência de mudanças.
- **C-06** Cards e textos mais ouvidos no período e com tag. Prova: banco e DOM.
- **C-07** Com tag valem D15 a D17. Prova: banco e DOM.
- **C-08** Gráficos por teclado e toque, tabela equivalente, axe, 320, 390 e 1280 px, claro e escuro. Prova: DOM, e2e e capturas.
- **C-09** Rede fora ou lenta: D20, sem mover a página. Prova: e2e.
- **C-10** Com 3 anos de histórico (3.000 sessões, 10.000 escutas, 30.000 respostas e 10.000 mudanças de palavra), a leitura leva até
  500 ms no servidor em qualquer período. Prova: medida em banco.
- **C-11** Rota com teto de tamanho próprio; nenhum teto atual aumenta. Prova: `check-bundle-size`.
