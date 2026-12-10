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

- [ ] **T06** Cartão do passo 3 com tocar, ±5 s e onda.
  · feito quando: C-10 e o cartão em C-15 e C-16 · prova: C-10, C-15, C-16
- [ ] **T07** Mini-player no casco, no celular e no computador, sem cobrir barra, Salvar, aviso e lista.
  · feito quando: C-11, C-17 e o mini-player em C-15 e C-16 · prova: C-11, C-15 a C-17
- [ ] **T08** Recarregar, trocar, apagar, sair da conta e troca de usuário.
  · feito quando: C-12 a C-14 · prova: C-12 a C-14
- [ ] **T09** Rede caindo no e2e, axe, capturas e ajustes visuais.
  · feito quando: C-06, C-18, C-19 · prova: C-06, C-18, C-19

## Fechamento

- [ ] **T10** Verificador, conformance e percurso no navegador do harness sobre o build (orquestrador).
  · feito quando: achados corrigidos ou em "Limites conhecidos" · prova: registro abaixo

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `src/server/storage/s3-storage.test.ts` (4 testes, relógio fixo, mutação da data de assinatura derruba 2) | ok |
| C-02 | `e2e/storage.e2e.ts`, bloco "URL de leitura" no Garage: GET 200, Range 206, tipo e cache assinados, MP3 tocando no Chromium, adulterar o tipo dá 403, vencida dá 400 | ok |
| C-03 | `src/server/audio/playback.db.test.ts` (dono, pendente, sem áudio, 500/501) e `src/features/player/player.server.db.test.ts` (401, 500, entrada inválida) | ok |
| C-04 | `src/shared/audio/player-engine.test.ts` (estados, ±5 s, laço, servidor vazio em `use-player.server.test.ts`, hooks em `use-player.dom.test.tsx`) | ok |
| C-05 | `src/shared/audio/player-queue.test.ts` e `player-missing.test.ts` (fila grande: 2 consultas) | ok |
| C-06 | `src/shared/audio/player-engine.test.ts`, bloco C-06, `player-abort.test.ts` e `player-missing.test.ts` (áudio que não existe mais); e2e da rede fica para a T09 | ok (unitário) |
| C-07 | `player-engine.test.ts`, `player-queue.test.ts` e `player-forget.test.ts` (resposta a caminho de `forget`), confirmados por mutação | ok |
| C-08 | `player-store.test.ts`, `player-persistence.test.ts`, `player-lifecycle.test.ts` | ok |
| C-09 | `src/shared/audio/media-session.test.ts` | ok |
| C-10 a C-19 | | pendente |

## Despachos

- 2026-12-10: dono aprovou protótipo, spec, plano, fila só no motor, trecho na 1.5 e mini-player no pé do menu.
- Fase 1: implementador (Sonnet) em T01 a T04; verificador achou 1 bloqueio (pausa rápida sem teste) e 3 correções (áudio que não existe
  mais, cache depois da troca, fila toda apagada em série), resolvidos em `96555d5` e `fd106c6`.
- Fase 2: implementador novo (Sonnet) em T06 a T09.
