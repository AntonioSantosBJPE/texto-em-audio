# 1.4: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Cada fase termina com o verificador (Sonnet, contexto novo). A fase seguinte só começa com os achados resolvidos.

## Fase 1: endereço e motor

- [x] **T01** Assinatura de leitura no `StorageAdapter`, com janela de 6 h e relógio injetado. Começa provando no Garage a data
  de assinatura escolhida, `Range`, tipo e cache assinados; se a data não funcionar, parar e relatar.
  · feito quando: C-01, C-02 · prova: C-01, C-02
- [x] **T02** Consulta dos áudios para tocar, com dono e limite.
  · feito quando: C-03 · prova: C-03
- [x] **T03** Motor com um áudio: estados, laço, posição, falha, renovação, corridas e hooks.
  · feito quando: C-04, C-06 e C-07 no unitário · prova: C-04, C-06, C-07
- [x] **T04** Fila, dados guardados no aparelho e Media Session.
  · feito quando: C-05, C-08, C-09 · prova: C-05, C-08, C-09
- [x] **T05** Verificação da fase 1.

## Fase 2: telas

- [x] **T06** Cartão do passo 3 com tocar, ±5 s e onda.
  · feito quando: C-10 e o cartão em C-15 e C-16 · prova: C-10, C-15, C-16
- [x] **T07** Mini-player no casco, no celular e no computador, sem cobrir barra, Salvar, aviso e lista.
  · feito quando: C-11, C-17 e o mini-player em C-15 e C-16 · prova: C-11, C-15 a C-17
- [x] **T08** Recarregar, trocar, apagar, sair da conta e troca de usuário.
  · feito quando: C-12 a C-14 · prova: C-12 a C-14
- [x] **T09** Rede caindo no e2e, axe, capturas e ajustes visuais.
  · feito quando: C-06, C-18, C-19 · prova: C-06, C-18, C-19

## Fechamento

- [x] **T10** Verificador, conformance e percurso no navegador do harness sobre o build (orquestrador).
  · feito quando: achados corrigidos ou em "Limites conhecidos" · prova: registro abaixo

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `src/server/storage/s3-storage.test.ts` (4 testes, relógio fixo, mutação da data de assinatura derruba 2) | ok |
| C-02 | `e2e/storage.e2e.ts`, bloco "URL de leitura" no Garage: GET 200, Range 206, tipo e cache assinados, MP3 tocando no Chromium, adulterar o tipo dá 403, vencida dá 400 | ok |
| C-03 | `src/server/audio/playback.db.test.ts` (dono, pendente, sem áudio, 500/501) e `src/features/player/player.server.db.test.ts` (401, 500, entrada inválida) | ok |
| C-04 | `src/shared/audio/player-engine.test.ts` (estados, ±5 s, laço, servidor vazio em `use-player.server.test.ts`, hooks em `use-player.dom.test.tsx`) | ok |
| C-05 | `src/shared/audio/player-queue.test.ts` e `player-missing.test.ts` (fila grande: 2 consultas) | ok |
| C-06 | `src/shared/audio/player-engine.test.ts`, bloco C-06, `player-abort.test.ts` e `player-missing.test.ts` (áudio que não existe mais); e2e da rede em `e2e/player-network.e2e.ts` (áudio bloqueado no storage com o app de pé: erro no cartão e no mini, "Tentar de novo" volta ao ponto guardado, foco no botão de tocar; mutação de `retry` para 0 e do resgate do foco derruba o teste) | ok |
| C-07 | `player-engine.test.ts`, `player-queue.test.ts` e `player-forget.test.ts` (resposta a caminho de `forget`), confirmados por mutação | ok |
| C-08 | `player-store.test.ts`, `player-persistence.test.ts`, `player-lifecycle.test.ts` | ok |
| C-09 | `src/shared/audio/media-session.test.ts` | ok |
| C-10 | `player-card.dom.test.tsx` (seek, ±5 s) e `e2e/player.e2e.ts` (MP3 e M4A no build com CSP: tocar, pausar, clique na onda, ±5 s; no-op do `onChange` da onda derruba o e2e) | ok |
| C-11 | `e2e/player-shell.e2e.ts`: navegar Textos, Ajustes, Ouvir e Novo mantém o mesmo elemento de áudio, sem pausa, com o tempo andando; o título do mini leva ao passo 3 | ok |
| C-12 | `e2e/player-lifecycle.e2e.ts`: fila de 3 escrita no formato do aparelho, volta pausada no ponto com título, toca até o fim; item apagado é pulado; tirar o `signIn` da raiz derruba o teste | ok |
| C-13 | `player-wiring.dom.test.tsx` (trocar, apagar variante, Salvar com falha, título), `text-actions.dom.test.tsx` (apagar texto) e `player-forget.test.ts` (`forgetText`), cada um confirmado por mutação; e2e em `player-lifecycle.e2e.ts` (trocar com envio falho, variante, texto com falha do servidor) | ok |
| C-14 | `e2e/player-lifecycle.e2e.ts`: Sair apaga o guardado, sessão vencida para o áudio na navegação e a mesma conta volta pausada, guardado de outra conta não volta; outra conta entra por outra aba (segunda conta criada por `scripts/user-create.ts` e removida no fim): a aba que tocava para, sem `src`, sem mini-player, guardado apagado, título ausente; tirar `signOut`, `sessionExpired` ou trocar `[user.id]` por `[]` no `signIn` derruba o teste | ok |
| C-15 | `player-card.dom.test.tsx` e `mini-player.dom.test.tsx` (cada estado: vazio, carregando, tocando, pausado, falha, não existe mais, fila) e capturas em 1280 e 390, claro e escuro, conferidas com o protótipo, incluindo carregando, menu recolhido, fim do áudio, "não existe mais", fila e mini-player acima do Salvar (`pnpm captures` com os passos `~lento`, `~fim`, `~apagar-audio`, `~guardado`, `~fila`; na lateral o aviso "não existe mais" quebra linha em vez de cortar) | ok |
| C-16 | `player-card.dom.test.tsx`, `mini-player.dom.test.tsx` (teclado, `aria-valuetext`, só carregando e falha anunciam) e2e do foco ao fechar e ao tentar de novo; a falha com o foco no controle que sai de cena leva o foco a "Tentar de novo" ou "Fechar" (`use-focus-rescue.ts`; DOM no cartão e no mini, e2e `player-network.e2e.ts`; desligar o resgate derruba os dois) | ok |
| C-17 | `e2e/player-shell.e2e.ts` a 390 px: mini acima da barra e do Salvar, aviso e fim da lista livres, título longo sem quebra, alvos de 44 px; `pb-48` e `bottom-[172px]` confirmados por mutação | ok |
| C-18 | `e2e/player-network.e2e.ts`: axe com o player parado, tocando, no mini e em falha, claro e escuro, 1280 e 390, alvos de 44 px (achou e corrigiu `label-content-name-mismatch` nos botões ±5 s) | ok |
| C-19 | `pnpm gate:all` (15,6 s, build incluído) e `pnpm e2e` inteiros, 139 testes; gate dos commits em ~12 s de 60 s | ok |

## Despachos

- 2026-12-10: dono aprovou protótipo, spec, plano, fila só no motor, trecho na 1.5 e mini-player no pé do menu.
- Fase 1: implementador (Sonnet) em T01 a T04; verificador achou 1 bloqueio (pausa rápida sem teste) e 3 correções (áudio que não existe
  mais, cache depois da troca, fila toda apagada em série), resolvidos em `96555d5` e `fd106c6`.
- Fase 2: implementador novo (Sonnet) em T06 a T09.
- Verificador da fase 2 (contexto novo): 1 bloqueio (troca de conta em outra aba sem teste; o comportamento já estava certo) e 1
  correção (foco perdido quando a falha chega), mais duas brechas lidas no código. Resolvidos em `5cfaba4` a `6dfe3e3`, por
  implementador novo (Sonnet).
- Conformance (Haiku): sem divergência grave. O nome acessível dos botões é "−5 s, voltar 5 segundos", porque o axe cobra que ele
  contenha o texto visível.
- Teste instável da 1.3 (`scripts/generate-audio.test.ts`) ganhou limite de 30 s.

## Percurso do orquestrador

Sobre o build, em 2026-12-11. No navegador do T3 Code, a 1280: trocar o áudio, tocar, navegar e pular, com um só elemento de áudio.
A janela estava escondida e não desenhava nem mudava de tamanho, então o resto foi com Playwright: 390 claro e escuro e 1280 escuro.
Conferidos: onda por clique e seta, renomear tocando, recarregar, falha de rede e retomada pelo teclado, foco ao fechar, rodapé e
console sem erro além do da rede derrubada de propósito.
