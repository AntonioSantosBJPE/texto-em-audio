# 1.5: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Cada fase termina com o verificador (Sonnet, contexto novo, em primeiro plano, com tudo commitado). A fase seguinte só começa com
os achados resolvidos. Testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial.

Situação: aprovado pelo dono em 2026-12-11.

## Fase 1: regras e servidor

- [x] **T01** Regras puras em `src/domain`: marcar, fechar, buracos, desfazer, recomeçar e ajustar.
  · feito quando: C-01 · prova: C-01
- [x] **T02** Tempos nas operações das frases: corrigir, juntar, dividir, apagar, dividir de novo e copiar.
  · feito quando: C-02 · prova: C-02
- [x] **T03** Migração, salvar e ler com tempos, validação, conflito e seed.
  · feito quando: C-03, C-04 · prova: C-03, C-04
- [x] **T04** Áudio trocado: apagar os tempos na confirmação e descartar os do áudio antigo no Salvar.
  · feito quando: C-05, C-06 · prova: C-05, C-06
- [x] **T05** "Falta marcação" na consulta da lista e `mark_offset_ms` no servidor.
  · feito quando: C-07 · prova: C-07
- [x] **T06** Verificação da fase 1, com mutação em `src/domain`.

## Fase 2: motor

- [x] **T07** Trecho com parada em `end_ms`, com a aba à vista e escondida.
  · feito quando: C-08 · prova: C-08
- [x] **T08** Velocidade e ponto guardado congelado.
  · feito quando: C-09 e C-10 no unitário · prova: C-09, C-10
- [x] **T09** Verificação da fase 2.

## Fase 3: telas

- [x] **T10** Passo 3: nome, contagens, bloco "Marcação", lista, ajuste fino, "Ouvir trecho" e avisos (trocar, conflito, áudio trocado).
  · feito quando: C-18 e o passo 3 em C-20 · prova: C-18, C-20
- [x] **T11** Marcação no computador: botão, atalhos, velocidade, desfazer, recomeçar, fim, falta e falha.
  · feito quando: C-11 a C-13, C-15, C-17 · prova: C-11 a C-13, C-15, C-17
- [x] **T12** Marcação no celular, `modo` na URL, mini-player e ponto guardado.
  · feito quando: C-10 no e2e, C-14, C-19 · prova: C-10, C-14, C-19
- [x] **T13** Lista e Ajustes; sair sem salvar e duas abas de verdade.
  · feito quando: C-16 e o resto de C-20 · prova: C-16, C-20
- [x] **T14** Foco, anúncios, axe, capturas e medida com 200 frases.
  · feito quando: C-21 a C-23 · prova: C-21 a C-23
- [x] **T15** Verificação da fase 3.

## Fechamento

- [x] **T16** Conformance (Haiku) e percurso no navegador sobre o build, em `http://localhost:45173` (orquestrador).
  · feito quando: achados corrigidos ou em "Limites conhecidos" · prova: registro abaixo
- [ ] **T17** Lições, backlog, `gitleaks git --redact`, push e PR com CI verde. Merge só com o "sim" do dono.

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `src/domain/marking.test.ts` (marcar, desconto a 0,75× e 1×, mínimo, fechar, buracos, desfazer, recomeçar, ajuste nos limites); 6 mutações derrubam o teste | verificado |
| C-02 | `src/domain/sentences.test.ts` ("C-02: tempos nas operações") e `src/features/texts/editor-model.test.ts` ("C-02: tempos no editor") | verificado |
| C-03 | `src/server/texts/timings.db.test.ts` ("C-03: salvar e ler") | verificado |
| C-04 | `src/server/texts/timings.db.test.ts` ("C-04"), `src/features/texts/schemas.test.ts`, `src/domain/marking.test.ts` ("C-04") | verificado |
| C-05 | `src/server/audio/audio.db.test.ts` ("C-05 (1.5)"); tirar o apagar da confirmação derruba 2 testes, apagar também ao repetir derruba 1 | verificado |
| C-06 | `src/server/audio/audio.concurrency.db.test.ts` ("C-06", conexões reais, as duas ordens); sem o apagar na confirmação cai a ordem "Salvar primeiro", sem o descarte no Salvar cai a ordem "confirmação primeiro" | verificado |
| C-07 | `src/domain/text-list.test.ts`, `src/server/texts/timings.db.test.ts` ("C-07"), `src/server/settings/settings.db.test.ts`, `src/features/settings/settings.server.db.test.ts`, `src/domain/settings.test.ts` | verificado |
| C-08 | `src/shared/audio/player-clip.test.ts` (aba à vista e escondida, velocidade, cancelamentos, corrida com a primeira chamada pendente, falha de rede) e `player-marking.test.ts` (limite da sessão); 30 mutações manuais no motor e na Media Session, todas derrubam teste; medido no Chromium (estouro do fim do trecho: -0,4 a 3,3 ms) | verificado |
| C-09 | `player-marking.test.ts` ("C-09: velocidade") e `media-session.test.ts` ("C-09: Media Session na sessão de marcação") | verificado |
| C-10 | unitário: `player-marking.test.ts` e `player-clip.test.ts` ("C-10"); o e2e é da T12 | fase 2 feita (unitário); e2e na fase 3: `e2e/marcacao-url.e2e.ts` ("C-10": `tea.player.v1` intacto ao marcar, ouvir trecho e recarregar no modo) | verificado |
| C-11 | `e2e/marcacao-desktop.e2e.ts` (fluxo inteiro com Espaço a 1×, fins dentro de 300 ms dos blocos) e DOM em `marking-step.dom.test.tsx` | verificado |
| C-12 | `e2e/marcacao-desktop.e2e.ts` (desvio medido 0,9, 0,7 e 0,5 ms em 0,75× tecla, 0,75× clique e 1× tecla); mutação: tirar a leitura no `pointerdown` derruba 2 testes DOM | verificado |
| C-13 | DOM e e2e (Espaço em "Pausar" focado, repetição e toque duplo contam uma vez, diálogo aberto bloqueia Espaço e Z, abre pausado); 6 mutações (pointerdown, ignorar clique, preventDefault, repeat, diálogo, Ctrl/Meta) derrubam teste | verificado |
| C-14 | `e2e/marcacao-celular.e2e.ts` (toque real por CDP, 390x844; desvio 0,6 e 0,1 ms; botão >= 80 px, alvos >= 44 px, sem rolagem horizontal, sem barra inferior) | verificado |
| C-15 | `e2e/marcacao-desktop.e2e.ts` (continuar da frase N, falta ao fim do áudio, buraco no meio, desfazer após completar) e DOM | verificado |
| C-17 | `e2e/marcacao-desktop.e2e.ts` (rede cortada: alerta, "Tentar de novo", marcas e "Mudanças não salvas" mantidas) e DOM | verificado |
| C-18 | `e2e/marcacao.e2e.ts` ("Ouvir trecho" para no fim, máximo medido 3,898 s para fim 3,9 s; ajuste fino move a vizinha e Salvar persiste) | verificado |
| C-19 | `e2e/marcacao-url.e2e.ts` e `e2e/marcacao-celular.e2e.ts` (mini-player some marcando e volta pausado em "Tocar"); mutação: tirar `state.marking` do mini-player derruba o e2e | verificado |
| C-20 | passo 3 e marcação: `marking-step.dom.test.tsx`, `e2e/marcacao-url.e2e.ts` (URL, Voltar, recarregar, retorno ao passo 3); axe e capturas ficam para a verificação | T10 a T13: Ajustes (`settings-page.dom.test.tsx`, `e2e/marcacao-ajustes.e2e.ts`: o desconto novo vale na marca seguinte, as antigas ficam, ida a Ajustes e volta sem recarregar), lista após salvar (`marking-step.dom.test.tsx`, `marcacao-ajustes.e2e.ts`); axe e capturas em C-22. Mutação: tirar o desconto do editor, `staleTime` de 60 s no loader e a invalidação da lista derrubam as provas | verificado |
| C-16 | `e2e/marcacao-abas.e2e.ts` (duas abas reais: conflito com cada escolha; áudio trocado em outra aba, texto salvo e tempos descartados no banco; sair por menu, Voltar e beforeunload; trocar na mesma aba pergunta e não avisa "outra aba"). Mutação: `loadSaved`/`saveMine` vazios, trava de saída desligada e descarte do servidor desligado derrubam os testes | verificado |
| C-21 | `e2e/marcacao-foco.e2e.ts` (foco por teclado ao entrar, sair, desfazer com o botão desabilitado, concluir, recomeçar com confirmar e cancelar, falha; marcas não anunciadas, fim, falta e falha anunciados). Mutação: tirar `focusableWhenDisabled`, o foco do diálogo, o foco de saída, `role=status` na contagem e `role=alert` da falha derrubam os testes | verificado |
| C-22 | `e2e/marcacao-axe.e2e.ts` (axe no passo 3 e na marcação em pausa, tocando, completa, faltando e falha, claro e escuro, 1280 e 390; alvos de 44 px; sem rolagem horizontal; frase de 300 caracteres e janela 390x640 com o botão à vista). Mutação: tirar `min-h-0 overflow-auto` do celular derruba o teste de 640 px. Capturas em `captures/` comparadas com o protótipo | verificado |
| C-23 | `e2e/marcacao-200.e2e.ts` (200 frases, marcando tocando no Chromium, sem carga artificial: 0 tarefas acima de 50 ms, 2 quadros longos de no máx. 60 ms sem bloqueio, maior intervalo entre quadros 33 ms, toque até o desenho no máx. 48 ms); `marcacao-abertura.e2e.ts` (resposta lenta do servidor, da lista e direto na URL: nada remonta nem perde marcas). Mutação: 80 ms de laço em `write` derruba o teste de 200. Os de resposta lenta não têm mutação que os derrube (a tela só monta com os dados) e valem como regressão | verificado |
| Fase 3, correções | Enter segurado, ponteiro (marcar na descida, Salvar e Começar no clique, clique que sobra não salva, mouse e toque reais), duas variantes, mini-player com outro texto, desfazer tocando, recomeçar, falha e conflito ao salvar, envio de áudio com `?modo=marcar`, título sem rótulo e passo 3 sem lampejo na abertura pela URL: `marking-step.dom.test.tsx`, `e2e/marcacao-ponteiro.e2e.ts`, `e2e/marcacao-variantes.e2e.ts`. Cada um com mutação que derruba | verificado |

## Despachos

- 2026-12-11: dono aprovou protótipo, spec, plano, as dez recomendações e três mudanças na `arquitetura.md`.
- Fase 1: implementador (Sonnet) em T01 a T05.
- Verificador da fase 1 (contexto novo): 1 bloqueio (teste que não via `endMs` sobrando ao desfazer e recomeçar; o comportamento
  estava certo) e fronteiras de 1 ms sem teste. Corrigidos junto com a fase 2. O Stryker não está instalado no projeto: a mutação
  foi manual, com 42 trocas.
- Fase 2: implementador novo (Sonnet) em T07 e T08.
- Verificador da fase 2: 2 bloqueios (depois de um trecho, o ponto guardado não voltava a ser gravado; áudio que sumiu no trecho
  apagava o ponto de outro áudio) e 4 correções, resolvidos em `6ba3e26` e reverificados. O motor foi dividido em `f0bf4d5`.
- Fase 3: implementador novo (Sonnet) em T10 a T12; outro em T13 e T14.
- Verificador da fase 3 (contexto novo): nenhum critério falhou; 1 bloqueio (teste de foco instável, por foco inicial em
  `requestAnimationFrame`), 3 provas que faltavam e 2 comportamentos (Enter segurado marcava em série; Salvar valia na descida
  do ponteiro). Corrigidos em `61d59d3`. A reverificação achou 1 bloqueio novo, criado pela correção: passo 3 escondido para
  sempre com a consulta de áudios falhando. Corrigido em `cced978`, com teste e mutação.
- Conformance (Haiku): cor solta na onda, separador sobrando no título e página rolando no celular ao abrir pela URL, corrigidos.
- Percurso no navegador do harness (build, `http://localhost:45173`): 1280 escuro e 390 claro. Marcar com espaço, Z tocando,
  toque duplo em 143 ms ignorado, áudio que acaba com 2 frases faltando, continuar, última frase fechando sozinha, rede cortada
  ao salvar, salvar de novo, tempos contíguos no banco, Ajustes e mini-player pausado. Console sem erros.
