# 1.7: Praticar

Porte: grande (o backlog dizia médio) · Cumpre: arquitetura.md §2 (`listen`, `default_playback_rate`, apagar só sem eventos),
§3 (Reprodução, Escuta), §4 (Estado, otimista no contador), §5 (Gravação) e ideia.md §3 (Praticar, Contagem) · Protótipos:
`design/telas/hoje-praticar.html`, `design/telas/detalhe-texto.html` e `design/telas/textos-login-ajustes.html`, blocos "Entrega 1.7"

Situação: aprovada pelo dono em 14/12/2026 (protótipos, spec, plano e as recomendações D1 a D18; "Praticar" abaixo da ação principal no celular).

## Objetivo

Ler o texto inteiro enquanto o áudio toca, com a frase atual destacada, pulando, repetindo uma frase e mudando a velocidade. Cada
passada completa vira uma escuta guardada no servidor, que aparece no Praticar, no Detalhe e na lista, e trava o "Apagar" do texto.

**Por que grande:** quatro telas mudam (Praticar nova, Detalhe, lista de Textos e Ajustes), entra a primeira tabela de eventos
(`listen`) com uma migração, e a regra dos 80% precisa sobreviver a tela bloqueada, rede caindo e duas abas.

## Fora

- Dominar, mudar de fase e autoavaliação (1.8). Tempo de estudo, sessão e meta, incluindo o rodapé "sessão 08:12 · meta" do protótipo
  antigo (1.9). Playlist e escuta de origem `playlist` (1.10). Hoje (1.11).
- Ouvir o texto ao sair do Praticar (ver D9).

## Dúvidas e recomendações

| # | Dúvida | Recomendação |
|---|---|---|
| D1 | Porte | **Grande, em duas fases.** Fase 1: escuta (regra, tabela, envio) e a tela Praticar. Fase 2: o que lê as escutas (Detalhe, lista, apagar) e a velocidade em Ajustes |
| D2 | Como medir os 80% | **Pelo áudio coberto, não pelo relógio:** soma dos trechos do áudio que de fato tocaram nesta passada, cada trecho contado uma vez. A 0,75× também conta; pular para a frente deixa buraco; voltar e repetir não soma de novo. Com isso "laço não conta" sai de graça: repetir uma frase nunca passa de cobrir aquela frase |
| D3 | O que é "uma passada" | Começa quando o áudio sai do ponto zero ou do fim, e termina quando chega ao fim. Ao terminar, conta (se cobriu 80%), para e volta ao começo; a próxima passada começa do zero. Clicar numa frase ou pular não reinicia a passada |
| D4 | Fase gravada na escuta | A **fase do texto no momento**. Como a fase só muda na 1.8, até lá toda escuta é gravada como "Novo" |
| D5 | Quem conta | Só o **Praticar**. O passo 3 do cadastro (marcação) e o "ouvir a frase" do Detalhe e do Desvendar não contam |
| D6 | Escuta sem rede | Fica numa fila no aparelho (localStorage) e é reenviada em segundo plano: ao voltar a rede, ao abrir o app e a cada 30 s. O ID vem do aparelho, então reenviar nunca duplica (§5). O contador sobe na hora (otimista, §4) e não desce se o envio falhar; o aviso discreto só aparece se a fila tiver mais de 1 h |
| D7 | Contador nas telas | No Praticar e na lista: o **total** do texto ("23 escutas"), somando variantes (ideia §2). No Detalhe: o total e, quando houver mais de uma fase, a divisão ("Praticar: 23 · Dominar: 41"). Antes da 1.8 só existe a fase "Novo", e a divisão não aparece |
| D8 | Seletor de modos (Desvendar · Praticar · Dominar) | **Desvendar e Praticar.** Dominar entra na 1.8, como na D1 da 1.6 (nada de botão desligado sem data). O seletor fica no topo das duas telas, troca de modo e mantém a variante |
| D9 | Sair do Praticar tocando | **Para o áudio**, como no Desvendar. Ouvir sem ler é o Dominar e a playlist. Na tela bloqueada do celular o áudio continua tocando e a escuta conta, porque o Praticar segue aberto |
| D10 | Velocidades | **0,5 · 0,75 · 0,9 · 1 · 1,25**, com o tom preservado. No Praticar, um botão "1×" abre a lista; no computador, `-` e `+` trocam. A velocidade escolhida vale até sair da tela; ao entrar, vale a de Ajustes (padrão 1×). Mudar no Praticar não muda Ajustes |
| D11 | Texto incompleto no Praticar | **Sem áudio:** "Praticar" desligado no Detalhe com o motivo, e a URL direta mostra o aviso com "Enviar áudio". **Marcação parcial:** toca e conta escuta; frase sem tempo não acende nem é clicável (como a D4 da 1.6), e o aviso de marcação parcial fica no topo |
| D12 | Tradução no Praticar (pendência da 1.6) | **Nenhuma.** Praticar é ler e ouvir (ideia §3). A tradução por frase está no Desvendar. A tradução completa continua sem tela; se fizer falta, entra no Detalhe numa entrega de praticidade |
| D13 | "Estudados recentemente" | Ordena pela **última escuta** do texto. Textos sem escuta vão para o fim, na ordem de "Recentes". Na 1.9 a sessão de estudo passa a contar também |
| D15 | Passada que não chega a 80% | **Termina em silêncio:** para e volta ao começo, sem aviso. Um "não contou" a cada passada incompleta vira ruído |
| D16 | Laço ligado no meio da passada | **Conta o que foi coberto** (D2). Repetir uma frase no meio e seguir até o fim conta; só o laço do começo ao fim não chega a 80% |
| D17 | Zero escutas | O Detalhe mostra "0 escutas" (é o lugar do número); a lista não mostra nada, para o cartão não encher de zeros |
| D18 | Detalhe até a 1.8 | Fica "Novo", com a trilha vazia e "Começar a desvendar", ao lado de "23 escutas". Parece contraditório, mas é o que a D4 da 1.6 decidiu: a fase só muda a mão, na 1.8 |
| D14 | "Apagar" com escuta | O item do menu fica **desligado com o motivo** ("Tem escutas. Dá para arquivar.") e o servidor recusa também, na mesma transação que confere as escutas. Escuta que chega para um texto já apagado é descartada sem erro e sai da fila |

## Decisões

### Praticar (`/textos/$textId/praticar?variante=`)

- Modo foco, como o Desvendar: sem menu, barra inferior nem mini-player. "Voltar" leva ao Detalhe na mesma variante. Entrar com outro
  áudio tocando pausa e guarda o ponto (D10 da 1.6).
- Topo: voltar, número, variante e título, contador de escutas e o seletor de modos (D8).
- Texto completo em parágrafos (`ends_paragraph`), na fonte de leitura. A frase que toca fica destacada; a tela rola para mantê-la
  visível, sem brigar com a rolagem da mão (para de seguir por 4 s depois que a pessoa rola).
- **Clicar numa frase** pula para o início dela e toca.
- **Barra de frases** (a trilha do protótipo): um segmento por frase, mostra o progresso e também pula.
- Controles: repetir a frase, anterior, tocar/pausar, próxima e velocidade. Tempo atual e total, e "frase 3/20".
- **Repetir a frase:** ao chegar ao fim dela, volta ao início. Anterior e próxima levam o laço junto. Clicar em outra frase também.
- **Fim do áudio:** conta a escuta se for o caso (D2, D3), o contador pulsa, para e volta ao começo.
- **Teclado** (mesmas guardas da 1.6: não vale com diálogo aberto nem com Ctrl, Alt ou Meta): espaço toca e pausa; `←` e `→`
  anterior e próxima; `R` repete a frase; `-` e `+` mudam a velocidade.
- Media Session: título, tocar/pausar e ±5 s (o que a 1.4 já faz).
- A escuta é medida pelo que o elemento de áudio diz que tocou, não pelo laço `requestAnimationFrame`, que para na tela bloqueada.

### Escuta

- Regra pura em `src/domain`: dados os trechos tocados e a duração, a passada conta ou não (D2, D3). Vale com 80% exatos.
- `listen` como na §2, com `variant_id`, `phase` (D4) e `source = 'study'`. Server function com `authed` e Zod; `ON CONFLICT DO
  NOTHING`; horário do aparelho, recusado se passar de 5 min no futuro; `received_at` do servidor. Texto de outra conta ou apagado: não
  grava e responde como gravado, para a fila não insistir (D14).
- Fila no aparelho (D6), por conta: outra conta no mesmo aparelho não envia a escuta da anterior.

### Detalhe

- Ganha "Praticar" ao lado da ação principal no computador e abaixo dela no celular (desligado sem áudio, com o motivo) e o contador de escutas (D7). A ação principal não
  muda: a fase continua "Novo" até a 1.8.

### Lista de Textos

- O cartão mostra "23 escutas" (sem escuta, nada). A ordenação ganha "Estudados recentemente" (D13), também na URL.
- "Apagar" segue a D14. Apagar texto sem escuta continua como hoje.

### Ajustes

- "Velocidade padrão" com as cinco opções (D10), salva sozinha como os outros ajustes. Coluna `default_playback_rate`, padrão 1.

### Dados

- Migração só acrescenta: tabela `listen` e a coluna `default_playback_rate`.
- A leitura do Detalhe e do Praticar traz as escutas junto (nenhuma segunda consulta). A lista traz total e última escuta por texto.
- Seed: escutas em dois textos, para a lista e a ordenação terem o que mostrar.

## Critérios

### Fase 1: escuta e Praticar

- **C-01** Regra dos 80%: 79,9% não conta e 80% conta; trechos sobrepostos contam uma vez; laço numa frase não chega a 80%; pular para
  a frente deixa buraco; passada que começa no meio (unitário, com mutação).
- **C-02** Gravar escuta: duplicada pelo mesmo ID não duplica; outra conta, texto apagado e id inválido não gravam; horário além de
  5 min no futuro é recusado; `received_at` do servidor (banco, com mutação do filtro de dono).
- **C-03** Fila: escuta com a rede fora aparece no contador, é enviada quando a rede volta e uma vez só; recarregar com a fila cheia
  envia; outra conta não envia a fila da anterior (DOM e e2e).
- **C-04** Praticar de ponta a ponta: tocar até o fim conta uma escuta no banco e no topo; a 0,75× também; com a maior parte pulada, não
  conta; com o laço ligado o tempo todo, não conta; laço ligado só no meio, conta (D16) (e2e com o áudio curto do seed).
- **C-05** Karaokê: a frase que toca fica destacada e acompanha o áudio com folga de 100 ms; clicar numa frase e na barra pula e toca;
  frase sem tempo não acende nem é clicável (e2e).
- **C-06** Laço: repete a frase; anterior, próxima e clique levam o laço; desligar segue o texto (e2e).
- **C-07** Velocidade: entra com a de Ajustes; trocar no Praticar não grava em Ajustes; `-` e `+` nos limites (DOM e e2e).
- **C-08** Teclado: espaço, setas, `R`, `-`, `+` com o foco em vários botões, com a lista de velocidade aberta e com teclas
  modificadoras (DOM e e2e).
- **C-09** Tela bloqueada: com o laço de animação parado (aba escondida), a passada continua sendo medida e conta (e2e, escondendo a
  aba de verdade).
- **C-10** Entrar pausa outro áudio; sair tocando para o som; seletor de modos troca para o Desvendar e volta na mesma variante (e2e).
- **C-11** Sem áudio, marcação parcial, texto de uma frase, texto não encontrado e outra conta (DOM e e2e com dois usuários de verdade).
- **C-12** Falha e demora do texto e do áudio: aviso, "Tentar de novo" que funciona, nunca tela vazia (DOM e e2e).

### Fase 2: o que lê as escutas e Ajustes

- **C-13** Contador no Detalhe e na lista, somando variantes; a divisão por fase aparece com duas fases (banco e DOM).
- **C-14** "Estudados recentemente": ordem pela última escuta, sem escuta no fim; fica na URL (DOM e e2e).
- **C-15** Apagar: desligado com o motivo quando há escuta; o servidor recusa mesmo assim; escuta gravada em outra aba enquanto o diálogo
  de apagar está aberto faz o servidor recusar (banco e e2e com duas abas de verdade).
- **C-16** Velocidade padrão em Ajustes salva sozinha, também com duas abas, e vale no próximo Praticar (DOM e e2e).
- **C-17** Detalhe: "Praticar" abre a variante certa; desligado sem áudio com o motivo (e2e).

### Fechamento

- **C-18** Foco e anúncios: o contador novo é anunciado; trocar de frase pelo teclado não perde o foco; cada texto leva o seu idioma (e2e).
- **C-19** Axe sem violações, claro e escuro; toque de 44 px; sem rolagem horizontal em 390 px; capturas conferem com o protótipo. Com
  200 frases, o karaokê continua fluido (medido, sem carga artificial).
- **C-20** Gate dentro de 60 s, `gate:all` verde, CI do PR verde e console sem erros no percurso sobre o build.

## Limites conhecidos

- **C-09 é provado com a aba escondida simulada:** o Chromium sem janela não muda `visibilityState`. O e2e marca a página como
  escondida e congela os quadros de animação; a passada conta, e cai se o motor pausar ao esconder ou se a medição depender dos quadros.
  A tela bloqueada de verdade fica para o percurso no celular do dono, no fim do MVP.
- Um intervalo de mais de 2,5 s entre dois `timeupdate` é descartado da passada (protege contra salto). Se um navegador espaçar tanto os
  eventos com a tela bloqueada, a passada pode não contar.
- Se o Praticar tocou, ao sair o áudio do texto fica pausado no mini-player, no lugar do que tocava antes (provado em
  `player-practice.test.ts` e no e2e `praticar-audio`). O D9 só pede que o áudio pare; fechar o player ao sair seria outra decisão.
- Se outra aba troca de conta e depois volta à dona da fila, esta aba só volta a enviar ao recarregar ou entrar de novo. A escuta
  fica guardada e sai no próximo carregamento.
