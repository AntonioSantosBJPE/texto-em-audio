# 1.4: Motor do player e mini-player

Porte: grande · Cumpre: arquitetura.md §3 (Reprodução), §4 (Estado no cliente, Player), §6 (Storage) ·
Protótipos: `design/telas/cadastro.html` (Passo 3, "Ouvir") e `design/telas/ouvir.html` ("Mini-player (1.4)")

## Objetivo

Ouvir o áudio no passo 3 do cadastro e continuar ouvindo ao navegar, com controles no mini-player, na tela bloqueada e no
fone. O motor é o que as telas de estudo e a playlist vão usar depois.

## Fora

- Montar fila, embaralhar, repetir e player em tela cheia (1.10). O motor já toca uma fila, mas nenhuma tela cria uma.
- Tocar só um trecho, com parada em `end_ms` (1.5), repetir frase, karaokê e velocidade (1.7). Cada um entra no motor com a
  tela que o usa, porque antes disso só daria para provar com áudio simulado.
- Contagem de escutas (1.7). Atalhos de teclado gerais (opcionais no MVP).

## Decisões

### Endereço do áudio

- **Uma consulta no servidor** recebe variantes (até 500) e devolve, só das que são do usuário e têm áudio pronto: texto,
  título, nome da variante, áudio, duração, URL e vencimento. Alheia, inexistente ou sem áudio não volta, sem dizer por quê.
- **Janela de 6 h:** a URL vale 12 h a partir do começo da janela. Ela é a mesma durante a janela e sempre chega com mais de
  6 h de validade. O tipo e o cache privado vão na assinatura, se o Garage aceitar (provado na T01).
- A URL fica só na memória: nunca em log, no aparelho nem no HTML enviado pelo servidor.

### Motor (`src/shared/audio`)

- **Um `HTMLAudioElement` no app**, criado só no navegador. No servidor, os hooks leem "nada tocando".
- O motor não conhece servidor nem telas: recebe por fora a função que busca as URLs.
- **Estados:** vazio, carregando, tocando, pausado, com falha e áudio que não existe mais. O laço `requestAnimationFrame` só roda tocando, com a página
  visível. Quem lê o estado não redesenha a cada quadro: a posição é uma leitura à parte.
- **Tocar sai do próprio toque:** a URL é buscada quando o botão aparece, porque o Safari recusa tocar depois de uma espera.
  Se o navegador recusar, o player fica pausado, sem mensagem de erro.
- **Fila:** lista de variantes e posição. A URL da próxima é buscada antes de a atual acabar. "Anterior" volta ao começo se já
  passaram 3 s. No fim da fila, para. Item que não existe mais é pulado.
- **Falha:** URL vencida ou recusada é renovada uma vez e continua do mesmo ponto. Se ainda falhar, ou sem rede, mostra
  "Falha ao tocar" e "Tentar de novo", que volta ao mesmo ponto.
- **Corridas:** só vale o último pedido. Resposta atrasada de um áudio trocado, fechado ou de outro usuário é ignorada.

### Guardado no aparelho

- `localStorage` guarda usuário, variantes, posição na fila e segundo atual, conferidos com Zod na leitura. Grava ao pausar,
  pular, trocar e sair, e a cada 5 s tocando. Dado inválido ou armazenamento bloqueado é ignorado, e o player funciona.
- **Ao recarregar, o player volta pausado** no mesmo ponto, com título e URL buscados de novo.
- Sair da conta ou entrar com outra para o áudio e apaga o que foi guardado. Sessão vencida para o áudio e mantém o guardado
  para o mesmo usuário.

### Telas

- **Cartão do passo 3:** tocar/pausar, ±5 s e onda. A onda é um controle de posição: clique, arraste e teclado (setas 5 s,
  Home e End). A posição é anunciada em tempo ("0:14 de 0:36").
- O cartão mostra o player só quando o áudio dele é o atual; tocar outro troca o áudio.
- **Mini-player** aparece enquanto há áudio carregado, inclusive pausado ou no fim. O "x" para e fecha. O título leva ao
  passo 3 do texto. Com fila, ganha "Próximo" e "Fila · 3/12".
  O tempo vem antes do nome da variante, para não sumir quando o nome é comprido.
  - **Celular:** acima da barra inferior e, no cadastro, acima do Salvar. Não aparece se o cartão do mesmo áudio está na tela.
  - **Computador:** no pé do menu lateral; recolhido, só tocar/pausar, com o título na dica.
- O aviso ("Texto arquivado") e o fim da lista sobem para não ficar atrás do mini-player.
- **Trocar o áudio, apagar a variante ou apagar o texto** para e fecha, se for o que está tocando, só depois que a ação
  vale no servidor. Durante o envio de um novo, o atual continua. Arquivar não para.
- **Media Session:** título, nome da variante, posição, tocar, pausar e ±5 s; com fila, também próxima e anterior. Sem
  suporte no navegador, o resto funciona.

## Critérios

### Servidor

- **C-01** Com relógio fixo, a URL é igual dentro da janela e muda na virada, com mais de 6 h de validade logo antes dela
  (unitário).
- **C-02** No Garage: a URL toca, aceita `Range`, devolve tipo e cache assinados e é recusada depois de vencer (e2e).
- **C-03** A consulta só devolve áudio pronto do usuário; alheia, inexistente, pendente e sem áudio somem. Sem sessão, 401.
  Mais de 500, recusado (banco).

### Motor

- **C-04** Cada transição de estado, ±5 s nos limites, laço parado quando não toca, e leitura no servidor vazia (unitário).
- **C-05** Fila: avança, volta, regra dos 3 s, fim, item que sumiu e todos sumidos (unitário).
- **C-06** URL vencida renova uma vez e volta ao ponto; segunda falha mostra erro; "Tentar de novo" volta ao ponto
  (unitário). No navegador, a rede cai e volta (e2e).
- **C-07** Com resposta pendente: tocar A e B, fechar e trocar de usuário não deixam o antigo tocar (unitário, por mutação).
- **C-08** Guardar e recuperar; dado inválido, de outro usuário e armazenamento bloqueado são ignorados (unitário).
- **C-09** Media Session: dados, posição e ações, com e sem fila e sem suporte (unitário).

### Telas

- **C-10** Enviar, tocar, ver o tempo andar, clicar na onda e ±5 s, com a CSP do build, MP3 e M4A (e2e).
- **C-11** Navegar entre Textos, Ajustes e cadastro não interrompe: o tempo segue e o elemento é o mesmo (e2e).
- **C-12** Recarregar volta pausado no ponto. Fila de 3 guardada no aparelho toca até o fim e pula a apagada (e2e).
- **C-13** Trocar, apagar variante e apagar texto param o áudio certo; com a ação falhando, ele continua (DOM e e2e).
- **C-14** Sair da conta para e apaga o guardado. Sessão vencida e outra conta em outra aba param o áudio (e2e).
- **C-15** Cada estado do protótipo no cartão e no mini-player, com e sem fila (DOM).
- **C-16** Onda e mini-player por teclado, foco não se perde ao fechar nem ao tentar de novo, e o tempo não é anunciado
  sozinho (DOM e e2e).
- **C-17** Em 390 px, mini-player, barra, Salvar, aviso e fim da lista não se cobrem; título longo não quebra (e2e).

### Fechamento

- **C-18** Axe sem violações, claro e escuro, com toque de 44 px no celular. Capturas em 1280 e 390 px conferem com o
  protótipo.
- **C-19** `pnpm gate:all` e `pnpm e2e` verdes, com o gate dentro de 60 s, na máquina e no CI.

## Limites conhecidos

- Duas abas abertas tocam cada uma o seu áudio, e o aparelho guarda a última que gravou.
- Áudio apagado em outra aba segue tocando o que já foi baixado; o aviso vem na próxima busca.
- O e2e roda no Chromium. Safari no iPhone e tela bloqueada só com aparelho de verdade, no teste do fim do MVP.
- Sessão encerrada ou conta trocada em outra aba só param o áudio desta na próxima navegação, que é quando a sessão é conferida.
- A queda de rede no meio de um arquivo grande foi provada com erro simulado no elemento: o Chromium continua tocando o que já
  baixou.
