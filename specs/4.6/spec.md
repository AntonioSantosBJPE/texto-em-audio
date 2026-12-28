# 4.6, 4.7 e 4.9: três ajustes pequenos de estudo

Porte: médio (três telas, sem tabela nova) · Cumpre: ideia.md §3 (Praticar, Playlist) e §5 (frases da palavra viram cards)

## Objetivo

- **4.6** No Praticar, ver a tradução só da frase atual, quando eu pedir.
- **4.7** Ao marcar uma palavra como "Aprender", poder mandar a frase dela para os cards ali mesmo.
- **4.9** No Ouvir, uma playlist rápida com os concluídos que não ouço há mais tempo.
- **Barra dos 7 dias** (aprovada pelo dono em 28/12/2026): os seis dias seguintes passam a contar uma vez por frase, como "hoje" já conta.

## Fora

- Tradução do texto inteiro no Praticar; preferência salva de tradução; tradução no Dominar.
- Mudança em Palavras: cada frase já tem o próprio botão de cards.
- Tabela ou coluna nova.

## Decisões

| id | Tema | Decisão |
|---|---|---|
| D1 | Tradução no Praticar | Substitui a D12 da 1.7 ("nenhuma"), por pedido do dono (backlog 4.6). Começa escondida em cada abertura da tela e fica aberta até esconder ou sair. Tecla T |
| D2 | Lugar da tradução | Faixa de altura fixa (2 linhas, rola por dentro) acima da barra de frases. O texto não se move quando a frase muda |
| D3 | Frase sem tradução | "Esta frase não tem tradução.", na mesma faixa |
| D4 | Oferta de cards | Só ao escolher Aprender, e só se a frase ainda não está nos cards. Nunca adiciona sozinha |
| D5 | Triagem | A palavra seguinte entra na hora, como hoje. A oferta da palavra anterior fica numa faixa que não move o cartão nem os botões, até a próxima decisão. No celular ela vem sempre logo abaixo do cartão, sem flutuar (dono, 28/12: flutuando, cobria controles e o fim da lista). Tecla C |
| D6 | Leitura (Praticar e Desvendar) | A oferta aparece no quadro da palavra e vale para a frase em que a palavra foi tocada |
| D7 | Falha ao adicionar | A mesma mensagem e o mesmo reenvio do botão de cards que já existe |
| D8 | "Há mais tempo sem ouvir" | Os concluídos com áudio, do mais antigo ao mais recente pela última escuta de qualquer fase; nunca ouvido vem primeiro; empate pelo número |
| D9 | Ordem e embaralhar | Escolher a playlist desliga Embaralhar. Ligar Embaralhar ou mudar o filtro volta ao comportamento normal. A ordem vai na URL |
| D10 | Fila tocando | A ordem é a do momento de tocar; a escuta que entra no meio não reordena a fila |

## Critérios

- **C-01** Praticar abre sem tradução; o botão e a tecla T mostram e escondem; a faixa acompanha a frase ao tocar, ao pular e ao repetir. Prova: e2e.
- **C-02** Com a faixa aberta, a troca de frase não muda a posição do texto nem dos controles, com tradução de 1 e de 4 linhas, em 1280, 390 e 320 px. Prova: e2e que mede.
- **C-03** Frase sem tradução mostra o aviso. Prova: teste DOM.
- **C-04** Triagem: Aprender oferece a frase da palavra anterior; adicionar por clique e por C cria os cards daquela frase; outra decisão troca ou tira a oferta; frase que já está nos cards não gera oferta. Prova: e2e e DOM.
- **C-05** A faixa da triagem não move cartão nem botões e não cobre controle nem o fim da lista, também com a falha de rede, em 1280, 390 e 320 px. Prova: e2e que mede.
- **C-06** Leitura: escolher Aprendendo no quadro mostra o botão, que adiciona a frase tocada (não a que está soando). Prova: e2e.
- **C-07** Falha de rede ao adicionar: a palavra continua em Aprender e a pessoa pode tentar de novo. Prova: e2e.
- **C-08** "Há mais tempo sem ouvir" ordena por D8, sem arquivados, só do próprio usuário. Prova: banco e domínio.
- **C-09** A playlist desliga Embaralhar, resiste a recarregar pela URL e não reordena durante a escuta. Prova: e2e.
- **C-10** Telas a 1280 e 390 px, claro e escuro, iguais ao protótipo; axe limpo; alvos de 44 px; tamanho dentro do teto (300 KB, 30 arquivos). Prova: capturas e testes de tamanho.
- **C-11** Escuta e Leitura da mesma frase no mesmo dia futuro contam uma vez na barra. Prova: banco.

## Limites aceitos

- No celular pode ser preciso rolar para ver a oferta: num cartão simples ela aparece inteira a partir de uns 840 px de altura.
- O quadro da palavra guarda o lugar do botão antes de "Aprendendo", para nada se mover.
- Trocar de filtro depois de "Há mais tempo sem ouvir" volta à ordem por número, e Embaralhar continua desligado.
- O Praticar carrega 29 dos 30 arquivos do teto: o próximo pedaço de código nessa tela pede junção de arquivos.

Protótipos: `design/telas/hoje-praticar.html` (#entrega-46), `triagem-leitura.html` (#entrega-47), `ouvir.html`.
