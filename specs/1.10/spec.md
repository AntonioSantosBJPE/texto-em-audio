# 1.10: Ouvir/playlist

Porte: médio · Cumpre: arquitetura.md §2 (Playlist, `listen.source`, `study_session.mode`), §3 (Motor único, Media Session
com próxima/anterior, Escuta), §4 (critério da playlist na URL, fila no aparelho), §5 (Sessão: cada faixa é uma sessão em
modo `playlist`) e ideia.md §Playlist · Protótipo: `design/telas/ouvir.html` (montar a fila, tocando, mini-player com fila)

Situação: protótipo e recomendações D1 a D14 aprovados pelo dono em 16/12/2026 ("ok").

## Objetivo

A tela Ouvir passa a montar uma fila com os áudios de vários textos (por fase, por tags ou escolhendo os textos, com
playlists rápidas no topo) e tocá-la em sequência, embaralhada por padrão e com opção de repetir. A fila continua tocando
ao navegar, pelo mini-player, e sobrevive a um recarregamento. Cada áudio que chega ao fim (regra dos 80%) conta +1 escuta
do texto, com origem `playlist`, e o tempo ouvido conta como tempo de estudo, em sessões de modo `playlist`.

## Fora

- Playlist salva com nome: não entra no MVP (§2).
- Mostrar tempo de estudo e escutas da playlist em outra tela: Hoje (1.11) e Progresso (3.1).
- Karaokê, loop de frase e velocidade na tela Ouvir: são do Praticar.

## Dúvidas e recomendações (decididas pelo dono em 16/12/2026: todas as recomendações)

| # | Dúvida | Recomendação |
|---|---|---|
| D1 | Porte | Médio, uma fase: migração do `mode` `playlist`, escuta com origem `playlist`, montagem da fila (regra pura), tela Ouvir, mini-player e Media Session com a fila |
| D2 | Qual áudio de cada texto | Um por texto: a primeira variante, por posição, com áudio pronto. Não precisa de marcação (a tela não mostra frases) |
| D3 | Quais textos entram | Os não arquivados com algum áudio pronto, de qualquer fase. Os sem áudio não aparecem na montagem nem nas contagens |
| D4 | Playlists rápidas | Fixas por fase, "Concluídos" e "Dominando", mais as duas tags com mais textos tocáveis, como no protótipo. Rápida sem texto não aparece |
| D5 | Combinar fases e tags | Várias fases ou várias tags juntam (um texto entra se tiver qualquer uma delas), como no protótipo. Fase e tags não se misturam: é um critério por vez (Por fase, Por tags ou Escolher textos) |
| D6 | Onde fica o estado | Critério (modo, fases, tags, textos escolhidos), embaralhar e repetir na URL (§4). A fila em reprodução (ordem, posição, repetir) fica no aparelho, no armazenamento do motor que já existe |
| D7 | Editar a fila | Tirar da fila (×) e arrastar para reordenar, como no protótipo, com alternativa pelo teclado (Alt+↑/↓). No celular, "editar" liga esses controles. A edição vale para a fila montada, não muda o critério. Mudar o critério refaz a fila |
| D8 | Embaralhar | Ligado por padrão (design/README). Cada "Tocar fila" sorteia uma ordem nova; ligar ou desligar durante a reprodução mantém a faixa atual e reordena só as seguintes |
| D9 | Repetir | No fim da fila, volta à primeira faixa na mesma ordem. Desligado: para no fim e mostra "Fim da fila" |
| D10 | Escuta | +1 escuta quando a faixa termina com 80% tocado (§3), gravada com origem `playlist` e a fase atual do texto, pela fila de reenvio do aparelho que já existe. Trava o "Apagar" como as outras escutas |
| D11 | Tempo de estudo | Cada faixa é uma sessão do texto, modo `playlist` (§5). Conta enquanto a fila toca, em qualquer tela do app (inclusive com a tela do celular apagada), porque ouvir navegando é o uso principal. Pausado, conta até 3 min depois da última interação só na tela Ouvir. Diferente do Dominar, que fecha a sessão ao sair da tela (D7 da 1.9) |
| D12 | Velocidade | Toca na velocidade padrão de Ajustes, sem controle na tela, como no protótipo |
| D13 | Áudio que falha | Áudio apagado ou sumido: pula para a próxima e avisa no rodapé. Falha de rede: para na faixa com "Tentar de novo" e volta do mesmo ponto (estados do mini-player da 1.4) |
| D14 | Tocando no celular | "Tocar" abre a vista "Tocando" em tela cheia dentro de Ouvir (protótipo); voltar mostra a montagem. Entrar em Ouvir com a playlist na fila do motor já abre a vista "Tocando" (ajuste do dono, 16/12/2026). O mini-player, como hoje, abre o Detalhe do texto que toca |

## Decisões

- Regra pura em `src/domain`: dado o critério e a lista de textos tocáveis, devolve a fila; embaralhar com semente, para
  testar. As contagens das fases e tags da montagem vêm da mesma regra.
- `study_session.mode` ganha `playlist` por migração; `listen.source = 'playlist'` já existe no schema e passa a ser gravado.
- A fila usa o motor único da 1.4 (`play`, `next`, `previous`, fila no aparelho, Media Session com próxima/anterior), sem
  um segundo player.
- Server functions com `authed` e Zod, resultado em `{ status }` (1.7b).

## Design técnico (médio e grande)

Em [design.md](design.md), escrito na T00 e revisado antes da T01.

## Limites aceitos (registrados na verificação)

- Fila cortada em 500 textos, depois do sorteio, com a linha "Fila limitada a 500 textos" (decisão 5 do design, aprovada pelo dono em 16/12/2026).
- No celular, a barra "n min · n textos · Tocar" fica logo depois das opções, não fixa no pé (aceito pelo dono em 16/12/2026: a navegação e o mini-player já ficam fixos; protótipo ajustado).
- O contador "sessão n" zera quando a playlist muda de origem, não em cada "Tocar fila" com a mesma origem (decorativo; decisão do orquestrador).
- No celular não há alça de arrastar: o modo "editar" mostra subir, descer e × (decisão 6 do design, aprovada pelo dono). Motivo: arrastar por toque conflita com a rolagem e não tem equivalente acessível melhor que os botões.
- "Escolher textos" usa `<input type="checkbox">` nativo. Motivo: o `Checkbox` do Base UI põe `style` inline no HTML do servidor e a CSP (`style-src 'self'`) o bloqueia (lição em `specs/LESSONS.md`).
- O `NoticeRegion` do layout ganhou a opção `layout` (com `aria-live`, sem `role="status"`). Motivo: não haver dois `status` na página.
- Com todos os valores de `fases` inválidos na URL, a montagem fica sem fase: o valor inválido é ignorado, não volta ao padrão (só a ausência de `fases` dá o padrão).
- Recarregar a página no celular abre na montagem, não na vista "Tocando": a vista abre ao entrar na aba Ouvir com a playlist na fila.
- Um texto só na URL sai como `textos=2` (número, sem aspas); a leitura da forma antiga `textos=%222%22` continua valendo.

## Critérios

- **C-01** Montagem: por fase, por tags e escolhendo textos, a fila tem só textos não arquivados com áudio pronto, um áudio
  por texto (D2, D3, D5); contagens das fases, tags e playlists rápidas batem com a fila. Prova: unidade da regra e banco.
- **C-02** Embaralhar e repetir (D8, D9): ordem nova a cada "Tocar fila", faixa atual mantida ao alternar, volta ao início
  com repetir, para no fim sem. Prova: unidade e DOM.
- **C-03** Tirar da fila e reordenar, com mouse e teclado (D7). Prova: DOM e e2e.
- **C-04** Critério, embaralhar e repetir na URL: recarregar ou abrir o link refaz a montagem; a fila em reprodução volta
  da mesma faixa e posição depois de recarregar. Prova: e2e.
- **C-05** A fila toca em sequência, continua ao navegar (mini-player com "Fila · n/total") e responde a próxima/anterior
  pela tela, pelo mini-player e pela Media Session. Prova: DOM e e2e.
- **C-06** Escuta: faixa que termina com 80% tocado grava +1 escuta com origem `playlist`; pular antes não conta; sem rede,
  chega uma vez só quando a rede volta. Prova: unidade, banco e e2e.
- **C-07** Tempo de estudo: cada faixa grava uma sessão `playlist` do texto, contando com o áudio tocando em qualquer tela
  (D11). Prova: unidade, DOM e banco.
- **C-08** Falhas (D13): áudio sumido pula para a próxima com aviso; rede fora para com "Tentar de novo". Prova: DOM e e2e.
- **C-09** Tela conforme o protótipo: 1280 e 390 px, claro e escuro, teclado, vazio ("Nenhum texto nessa seleção"),
  "Tocando" no celular (D14). Prova: capturas comparadas com `design/telas/ouvir.html`.
