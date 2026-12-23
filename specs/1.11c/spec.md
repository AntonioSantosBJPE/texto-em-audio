# 1.11c: acabamento antes do deploy

Porte: médio · Cumpre: arquitetura.md §1 (estrutura), §4 (estado no cliente, SSR), design/README.md (princípios, mini-player)

Situação: escopo aprovado pelo dono em 22/12/2026 ("seguir com a entrega B"), a partir da revisão geral do sistema. Nenhuma
tela nova. O que muda à vista: as animações que os componentes já declaram passam a acontecer, e o mini-player do computador
volta a caber no menu, como no protótipo (`design/telas/ouvir.html`).

## Objetivo

O celular baixa bem menos código para abrir cada tela, o teclado não perde o lugar, diálogos e menus animam como foram
escritos, e o código repetido que a revisão achou fica num lugar só.

## Fora

- Preload de fontes, `preconnect` do storage, `zod/mini`: medir depois do deploy.
- Compressão e cache HTTP: 1.12.
- Dividir `player-engine.ts` e `server/texts/texts.ts`: quando uma entrega mexer neles.
- Regras da arquitetura que não batem com o código (Stryker, `shared/ui`): decisão do dono, fora do código.

## Decisões

- **D1:** cada tela baixa só o que usa. O editor (com formulário e seletor de idioma) só vai para quem cadastra ou edita; o
  Markdown, só quando há nota para mostrar; o login não leva as telas do app.
- **D2:** o ganho não pode custar o que a 1.11b garantiu: com a rede ou o servidor fora nenhuma troca de tela sai do app, a
  troca pelo menu não espera a sessão, e nenhuma tela remonta sozinha nem perde o digitado ou o foco.
- **D3:** muitos arquivos pequenos não são ganho: a primeira visita a qualquer tela não passa de 30 arquivos de JavaScript.
- **D4:** animações com os tempos que os componentes já declaram, sem inventar outras; com "reduzir movimento" ligado, nenhuma.
- **D5:** ao sumir o controle que tinha o foco, ele vai para o vizinho que faz sentido, nunca para o começo da página.
- **D6:** limpeza sem mudança de comportamento, só do que está nos critérios.

## Design técnico (médio e grande)

Em [design.md](design.md), escrito na T00 e revisado antes da T01.

## Critérios

Medidas em gzip -9, somando o JavaScript da primeira visita à rota, no build da entrega. Referência da revisão: login 276 KB,
Hoje 263, Ouvir 259, Textos 321, Detalhe 365, Praticar 333.

- **C-01** Login até 220 KB, Hoje até 245, Ouvir até 255, Textos até 275, Detalhe até 260, Praticar até 280. Prova: script de medida sobre o
  build, com a tabela antes e depois, e a contagem de arquivos (D3).
- **C-02** O limite fica guardado: o build reprova se uma rota passar do teto. Prova: o script reprova com o import antigo do
  editor de volta.
- **C-03** Editor, notas e telas continuam certos: SSR sem aviso de hidratação, sem salto visível ao chegar o código tardio,
  esqueleto enquanto carrega. Prova: e2e das áreas e testes de tela.
- **C-04** D2 mantido. Prova: e2e `rede-fora`, `login`, `cadastro`, `*-falha`, com o caso do código tardio (editor, Markdown)
  que não chega: a tela mostra falha com "Tentar de novo" ou a nota em texto simples, sem recarregar.
- **C-05** Diálogo, menu, seletor e dica animam ao abrir e fechar; com "reduzir movimento", não. Prova: e2e que lê a animação
  computada nos dois casos.
- **C-06** Tirar um texto da fila pelo teclado leva o foco ao "tirar" do seguinte (ou do anterior, se era o último; ou ao título
  da fila, se esvaziou). Prova: teste de tela.
- **C-07** Adicionar uma tag sugerida mantém o rascunho digitado e leva o foco ao campo. Prova: teste de tela.
- **C-08** Em Ajustes, chegar ao limite do seletor numérico não tira o foco do botão, e "Tentar de novo" deixa o foco num
  elemento que continua na tela. Prova: teste de tela e axe.
- **C-09** No computador, com título longo, o mini-player cabe no menu: título com reticências e os botões inteiros e clicáveis.
  Prova: e2e que compara as caixas em 1280 px, e captura.
- **C-10** A URL canônica das telas de estudo e o `ScreenAudio` existem uma vez só; os 12 exports sem uso saem; as cinco esperas
  fixas apontadas nos e2e viram espera de condição, ou ganham o motivo escrito quando só o tempo prova. Prova: diff, gate e e2e.

## Limites aceitos

- "Novo texto" e "Editar" não têm teto no script: hoje cerca de 300 KB com o editor, abaixo do que a lista de Textos tinha antes.
- Na troca para o editor pela primeira vez, a tela anterior fica à vista até o código chegar, sem esqueleto. Difere do texto do C-03;
  essas rotas já não tinham esqueleto antes. Levado ao dono no fechamento.
- Num campo de várias linhas que já tinha texto, perde-se o que for digitado entre o primeiro desenho e o fim da hidratação.
- Se um deploy tirar o arquivo do editor ou do Markdown, só recarregar a página resolve.
- Não verificado: Firefox, Safari, aba descartada e restauração de sessão do navegador.
