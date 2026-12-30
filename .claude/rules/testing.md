---
paths:
  - "**/*.test.ts"
  - "**/*.dom.test.tsx"
  - "**/*.db.test.ts"
  - "**/*.e2e.ts"
---

# Testes

O porquê está em `arquitetura.md` §1 (Testes) e §7 (Verificação).

- Pergunta de todo teste: "este teste falharia se o comportamento estivesse errado?" Se passa com o
  código quebrado, não prova nada. Escreva a asserção sobre o resultado, não sobre a chamada.
- Três camadas: `*.test.ts` (unitário, `domain`), `*.dom.test.tsx` (happy-dom: componentes e telas, axe
  nas principais), `*.db.test.ts` (Postgres real, cada teste numa transação desfeita no fim).
  E2E (Playwright) fica fora do gate rápido.
- Teste lento é defeito: o gate tem 120 s no total. Conserte o teste, não o orçamento.
- Não faça mock do que é nosso no banco; use o Postgres de teste. Mock só nas bordas (relógio, rede, storage).
- Sem `@testing-library/jest-dom`: asserções com Testing Library e `expect` puro.
- Sem meta de cobertura em %. Mutação manual nos pontos de maior risco e em `src/domain` quando ele muda.
- Não pule (`skip`, `only`) nem afrouxe asserção para o gate passar.
- Teste de corrida (clique duplo, resposta atrasada, duas abas, trava) deixa a primeira chamada pendente até a
  segunda acontecer. Confirme por mutação: tire a proteção, veja o teste cair, desfaça. O relatório diz qual foi.
- Tela com estado de falha de leitura tem um e2e com a rede toda fora (`context.setOffline(true)`), além da rota
  abortada (que pode ficar no teste DOM): sem rede de verdade o Query pausava a consulta e a tela ficava no esqueleto para sempre (lições 1.2 e 1.11).
  Abra a tela antes (os arquivos vêm do cache) e derrube a rede antes do clique: a troca de tela não espera a sessão
  (1.11b); modelo em `e2e/hoje-falha.e2e.ts`. O `pnpm lint` cobra isso em todo `*-falha.e2e.ts` (`scripts/check-offline-e2e.ts`).
- Teste que falha sem o app estar errado (corrida, localizador largo, espera que falta) é consertado na hora, na mesma entrega, sem
  perguntar ao dono. A rotina, para falha no CI, na máquina ou achada em leitura:
  1. Guarde a saída e o trace, e explique a causa. Rodar de novo não é conserto. Se não reproduzir, relate; não contorne.
  2. Decida de quem é o erro. App errado: não mexa no teste; registre e leve ao dono.
  3. Force a causa (resposta segurada, rede caída, atraso) e veja o teste atual falhar.
  4. Conserte a causa: esperar o estado certo, localizador dentro do bloco, rota depois de a tela abrir. Nunca repetição
     automática, `.first()` para calar, espera fixa, limite maior ou asserção mais fraca.
  5. Com a causa forçada, o teste novo passa; com o comportamento quebrado, ele ainda falha.
  6. Procure o mesmo padrão nos outros arquivos e conserte onde puder mesmo acontecer.
  7. Commit próprio, com a causa e a prova. Padrão que se repete vai para `specs/LESSONS.md`.
- Nenhum teste depende da duração de uma animação ou transição. Depois de cada ação, afirme o estado esperado (o diálogo
  segue aberto e focado, a cor final); a medição espera as animações terminarem (`animationsSettled`), sem espera fixa.
  Lições da 1.2c e da 1.6: na máquina rápida passou, no CI caiu.
- E2E na máquina: `pnpm e2e:lanes <arquivo> <arquivo>` (nome sem `.e2e.ts`) divide os arquivos em até quatro filas ao mesmo tempo, cada
  uma com banco, bucket e porta próprios. Durante a tarefa, só o arquivo do teste mexido; os da tabela, uma vez no fim do lote.
  `pnpm e2e e2e/<arquivo>.e2e.ts` roda só aquele arquivo (o argumento é uma expressão regular sobre o
  caminho; terminando em `.e2e.ts` ele casa um arquivo só). Na entrega, rode só os arquivos do que mudou:

  | O que mudou | Arquivos de e2e (`e2e/…`) |
  | --- | --- |
  | Marcação (tela, `src/domain/marking.ts`) | `marcacao`, `marcacao-200`, `marcacao-abas`, `marcacao-abertura`, `marcacao-ajustes`, `marcacao-axe`, `marcacao-celular`, `marcacao-desktop`, `marcacao-foco`, `marcacao-ponteiro`, `marcacao-sugerida`, `marcacao-sugerida-falha`, `marcacao-url`, `marcacao-variantes` |
  | Player, mini-player, `src/shared/audio` | `player`, `player-lifecycle`, `player-network`, `player-shell`, `desvendar-audio`, `praticar-audio`, `praticar-escuta`, e todos os de marcação, `ouvir-tocar`, `ouvir-falha`, `ouvir-celular`, `hoje-revisar` |
  | Ouvir/playlist (`src/features/playlist`, `src/domain/playlist.ts`, `src/server/playlist`, rota `ouvir`, `PlaylistTracking` no `_authed`, avisos de `notice-region`) | `ouvir-fila`, `ouvir-url`, `ouvir-tocar`, `ouvir-escuta`, `ouvir-falha`, `ouvir-axe`, `ouvir-celular`, `hoje-revisar`, `player-shell`, `shell`, `tempo-estudo`, e `cadastro` e `fluxo` (a região de avisos do layout) |
  | Envio e armazenamento de áudio (`src/server/audio`, `src/server/storage`) | `audio`, `audio-m4a`, `audio-upload`, `storage` |
  | Lista de textos e busca, vocabulário no cartão e ordem "Mais fáceis primeiro" (`src/shared/words`, `src/server/words/vocabulary.ts`) | `lista`, `lista-busca`, `lista-escutas`, `lista-faceis`, `lista-faceis-falha`, `apagar-escuta`, `fluxo` |
  | Hoje (`src/features/today`, `src/domain/today.ts`, `src/server/today`, rota `index`) | `hoje-continuar`, `hoje-revisar`, `hoje-falha`, `hoje-axe`, `hoje-celular`, `hoje-meta`, `hoje-risco`, e `lista` e `lista-escutas` (a ordem "estudados recentemente" é a mesma) |
  | Detalhe do texto (`src/features/study`, `src/server/study`, rotas `textos.$textId`), caminhos até ele (cartão, mini-player, "Concluir") | `detalhe-estados`, `detalhe-audio`, `detalhe-variantes`, `detalhe-caminhos`, `detalhe-falha`, `detalhe-praticar`, `desvendar` (o link para o Desvendar e a origem), `lista`, `player-shell` |
  | Desvendar (`src/features/study/unravel-*`, rota `textos.$textId.desvendar`, modo foco da casca) | `desvendar`, `desvendar-audio`, `desvendar-foco`, `desvendar-falha`, `desvendar-abas`, `desvendar-axe`, `desvendar-200`, `detalhe-caminhos`, `shell` |
  | Praticar (`src/features/study/practice-*`, `use-practice*`, rota `textos.$textId.praticar`, `src/shared/listen`, `src/domain/listen.ts`, `src/domain/practice.ts`) | `praticar`, `praticar-audio`, `praticar-escuta`, `praticar-falha`, `praticar-fila`, `praticar-200`, `detalhe-praticar`, `ajustes-velocidade`, `desvendar-foco`, `shell`, e todos os de player e de marcação (a sessão é a do motor) |
  | Dominar (`src/features/study/dominate-*`, rota `textos.$textId.dominar`) | `dominar`, `dominar-audio`, `dominar-escondida`, `dominar-fechamento`, `detalhe-caminhos`, `shell`, e todos os de player |
  | Tempo de estudo (sessões, fila, `src/server/study`) | `tempo-estudo`, `dominar-fechamento`, `praticar-fila`, `ajustes-fuso`, `hoje-continuar`, `hoje-revisar` (a Hoje soma as sessões) |
  | Cards e revisão (`src/features/cards`, `src/server/cards`, `src/shared/review`, `src/domain/cards.ts`, `src/domain/review-*`, rotas `cards`) | `cards`, `cards-revisao`, `revisao-escopo`, `revisao-falha`, `estudo-livre`, `estudo-livre-falha`, `cards-dificeis`, `cards-dificeis-falha`, `cards-dificeis-volta-falha`, `cards-dificeis-treino`, `cards-dificeis-treino-falha`, `cards-numeros`, `desvendar`, `desvendar-foco`, `detalhe-estados`, `tempo-estudo`, `shell` |
  | Cadastro e edição de texto, variantes | `cadastro`, `fluxo`, `traducoes`, `audio` |
  | Progresso (`src/features/progress`, `src/domain/progress`, `src/server/progress`, `src/shared/components/chart`, rota `progresso`) | `progresso`, `progresso-blocos`, `progresso-celular`, `progresso-falha`, `shell` |
  | Conquistas e carimbos (`src/features/achievements`, `src/domain/achievements.ts`, `src/server/achievements`, rota `conquistas`, os carimbos na Hoje) | `carimbos`, `conquistas`, `conquistas-falha`, `hoje-meta`, `hoje-risco`, e os de Hoje |
  | Ajustes | `ajustes`, `ajustes-velocidade`, `ajustes-fuso` (fuso horário), `fluxo` |
  | Autenticação, `_authed`, `src/server/auth` | `login`, `rede-fora`, `cadastro`, `shell`, `ouvir-escuta` (o rastreio da playlist mora no `_authed`) |
  | Casca do app (menu, rotas, tema, `__root`) | `shell`, `rede-fora`, `player-shell`, `login`, `lista`, `ajustes`, `hoje-celular` |
  | Seed (`src/server/db/seed*`) | `0-seed`, `audio`, `lista` |
  | `e2e/support`, `src/server/db` (schema, migrações) ou o que não está na tabela | na dúvida, abra o PR em rascunho: o CI roda tudo |

  Um arquivo não pode depender de outro ter rodado antes (a exceção é `0-seed`, que confere o seed antes de qualquer
  reset e roda primeiro por desenho). A suíte inteira roda no CI do PR; não a rode na máquina.
- No CI são oito máquinas (`scripts/e2e-groups.ts`): sete com duas filas (`pnpm e2e:lanes --grupo <n>/<total>`) e a última com
  uma só, para os arquivos de `SOLO_FILES`, que medem fluidez ou precisão. Teste novo que mede tempo de quadro ou precisão de
  relógio entra em `SOLO_FILES`; os outros têm de passar com outra fila ao lado.
- Portas do app nos testes, do Postgres (25440 e 25441) e do Garage (23900) ficam abaixo de 32768: acima disso o Linux as empresta a outras conexões (lição da 4.3).
- Rota ou contador de chamadas entra depois de `login` e de a tela do teste abrir: a Hoje, aberta pelo login, também envia
  `POST` (lições 1.2 e 4.11).
- O CI pula os grupos de e2e quando a mudança é só documentação (`*.md`, `specs/`, `design/`, `captures/`, `.claude/`;
  `scripts/docs-only.ts`): no PR inteiro, ou desde o push anterior se o `e2e` dele passou. Na dúvida, roda. Commit de
  fechamento só de docs não precisa esperar e2e.
- Arquivo de e2e novo entra num grupo do CI sem ninguém editar lista (com a duração média). Depois de uma mudança grande de tempos, regrave
  `scripts/e2e-durations.json` com `node scripts/e2e-groups.ts regravar <logs dos grupos de uma rodada verde>`
  (os logs são somados: use os de uma rodada só).
- Espera de áudio só onde o tempo real é o que se prova (precisão da marca, parada do trecho, 200 frases). Nos outros
  testes, ponha o áudio perto do fim, use `shortMp3` ou grave as marcas no banco; nunca simule o elemento de áudio.
