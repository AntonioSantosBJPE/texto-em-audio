# 1.3: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação (Sonnet, contexto novo) e conformance (Haiku) ao final.

## Lote A: storage, regras e servidor

- [x] **T01** `StorageAdapter` com o Garage e o e2e usando o Garage, na máquina e no CI. Começa provando que o Garage recusa
  tamanho e tipo diferentes dos assinados; se não recusar, parar e relatar.
  · feito quando: C-02 · prova: C-02
- [x] **T02** Regras em `src/domain`: arquivo aceito, pontos da onda e motivo do incompleto.
  · feito quando: C-01 · prova: C-01
- [x] **T03** Migração, iniciar e confirmar envio, leitura dos áudios do texto.
  · feito quando: C-03, C-04, C-07 · prova: C-03, C-04, C-07
- [x] **T04** Remoção ao trocar, apagar variante e apagar texto; limpeza; seed com áudios.
  · feito quando: C-05, C-06 e seed idempotente · prova: C-05, C-06, teste do seed

## Lote B: tela

- [x] **T05** Passo 3 na rota e na barra, "Próximo: áudio" e "Concluir".
  · feito quando: C-12, C-13 · prova: C-12, C-13
- [x] **T06** Envio: leitura do arquivo, progresso, cancelar, trocar, estados e saída do texto.
  · feito quando: C-09 a C-11, C-14 · prova: C-09 a C-11, C-14
- [x] **T07** Lista, menu "⋯" e diálogos de apagar e de variante.
  · feito quando: "falta áudio" e textos do protótipo · prova: C-08, testes DOM da lista
- [x] **T08** E2E, axe, capturas, medição e ajustes visuais.
  · feito quando: C-08, C-15 a C-18 · prova: C-08, C-15 a C-18

## Fechamento

- [x] **T09** Verificador, conformance e percurso no navegador do harness sobre o build (orquestrador).
  · feito quando: achados corrigidos ou em "Limites aceitos" · prova: registro abaixo

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 arquivo (extensão, tamanho exato e +1 byte, nome longo, vazio) | `src/domain/audio.test.ts`: "C-01: arquivo de áudio aceito" | feito |
| C-01 pontos da onda (silêncio, canais, arquivo curto) | `src/domain/audio.test.ts`: "C-01: pontos da onda" | feito |
| C-01 motivo do incompleto | `src/domain/text-list.test.ts`: "C-01: motivo do incompleto" | feito |
| C-02 envio assinado grava; tamanho, tipo, URL vencida e leitura sem assinatura recusados (Garage real) | `e2e/storage.e2e.ts` (6 testes) e `e2e/0-seed.e2e.ts` ("o seed enviou os áudios") | feito |
| C-03 confirmar grava, liga e solta o antigo; tamanho, tipo e ausente não gravam; repetir igual | `src/server/audio/audio.db.test.ts`: "C-03: confirmar" | feito |
| C-04 dono, limites de duração, onda, nome, tamanho e tipo | `src/server/audio/audio.db.test.ts`: "C-04: dono e limites"; 401: `src/server/auth/middleware.db.test.ts` e `scripts/check-server-fns.ts` (authed + Zod) | feito |
| C-05 remover só depois do commit; storage fora; salvar mantém o áudio | `src/server/audio/audio.db.test.ts`: "C-05: arquivos que perdem o dono"; `src/server/audio/audio.concurrency.db.test.ts`: "C-05: o arquivo só sai depois do commit" | feito |
| C-06 limpeza | `src/server/audio/audio.db.test.ts`: "C-06: limpeza" | feito |
| C-07 confirmações simultâneas e confirmar com apagar | `src/server/audio/audio.concurrency.db.test.ts`: "C-07: ..." (4 testes) | feito |
| Seed com áudios, idempotente, completa banco já semeado, não troca o do usuário | `src/server/db/seed.db.test.ts`: "áudios do seed"; `scripts/generate-audio.test.ts` (manifest com onda) | feito |
| C-08 enviar, recarregar, ver nome, duração, tamanho e onda; lista sem "falta áudio" | `e2e/audio-upload.e2e.ts`: "C-08: ..." (2 testes); lista: `src/features/texts/text-list.dom.test.tsx` | feito |
| C-09 estados lendo, enviando, conferindo, rede, formato, tamanho, ilegível, trocando | `src/features/texts/audio-upload.dom.test.tsx` ("C-09: ...") | feito |
| C-10 cancelar/falhar mantém o antigo; resposta atrasada não liga | `src/features/texts/audio-upload.dom.test.tsx` ("C-10: ..."); mutações M1 a M4 | feito |
| C-11 troca de passo e de variante, Salvar no meio, sair pergunta | `audio-upload.dom.test.tsx` ("C-11: ..."), `leave-guard.dom.test.tsx` (4), `e2e/audio-upload.e2e.ts` ("C-11: sair ...") | feito |
| C-12 "Próximo: áudio" e "Concluir" | `src/features/texts/audio-step.dom.test.tsx`, `text-editor.dom.test.tsx`, `e2e/audio.e2e.ts` ("C-12") | feito |
| C-13 `?passo=3` abre direto, recarrega; texto novo sem passo 3 | `e2e/audio.e2e.ts` ("C-13"), `editor-model.test.ts` | feito |
| C-14 teclado, foco, anúncios sem repetir a cada 1% | `audio-upload.dom.test.tsx` ("C-14: ..."; mutação M5), `e2e/audio-upload.e2e.ts` ("C-14: ..." com `toBeFocused`) | feito |
| C-15 CSP do build lê e envia MP3 e M4A; 50 MB medido | `e2e/audio-upload.e2e.ts` ("C-15: MP3"), `e2e/audio-m4a.e2e.ts` (Chrome); medição abaixo | feito |
| C-16 axe claro e escuro, sem rolagem horizontal, toque de 44 px | `e2e/audio-upload.e2e.ts` ("C-16: ..." em light e dark, 1280 e 390, com e sem áudio e durante o envio) | feito |
| C-17 capturas 1280 e 390, claro e escuro | `pnpm captures` (pasta `captures/2026-12-10`, fora do git): passo 3 sem áudio (A Quiet Harbor), com áudio (The Lost Key), duas variantes (A Rainy Saturday); barra nos passos 1 e 2 | feito |
| C-18 `pnpm gate:all` e `pnpm e2e` | gate:all verde (gate 13,7 s de 60 s); e2e verde (ver relatório) | feito |

### Medição do arquivo de 50 MB (C-15)

MP3 de 49,6 MB (47,3 MiB, 51:40, estéreo 44,1 kHz, 128 kbps, ruído rosa), gerado com ffmpeg fora do repositório, no Chromium
do Playwright, build de produção, máquina local, envio ao Garage local:

- Leitura (decodificação a 8 kHz e onda em fatias) até o início do envio: 6,5 s. Fim a fim com envio e confirmação: 6,6 s.
- Tela respondendo: maior intervalo entre quadros 150 a 166 ms; 1 tarefa longa de 171 a 177 ms (a decodificação). O resto em
  fatias, sem congelar.
- Memória: pico de heap JS 26 MB; pico de RSS do processo da página 2,4 GB (base 0,5 GB). O custo está na decodificação do
  navegador, que expande o arquivo para PCM antes de reamostrar (51 min x 44,1 kHz x 2 canais x 4 bytes = 1,1 GB). Em celular
  isso pode falhar e cai em "Não foi possível ler este áudio" (limite já aceito na spec).
- M4A decodificou no Chromium do Playwright e no Chrome instalado.

### Correções da verificação

| Achado | Prova | Resultado |
|---|---|---|
| Confirmação repetida depois da troca, e de áudio de outra variante | `audio.db.test.ts` (C-03, 2 testes novos); mutação: `alreadyReady` ignorando o vínculo derruba os dois | feito |
| Confirmar invalida lista e buscas | `audio-upload.dom.test.tsx` "confirmar deixa a lista e as buscas para refazer"; mutações: sem `list()` e sem `searches()` derrubam. A invalidação da consulta de áudios era redundante com o `setQueryData`: ficou só o `setQueryData` | feito |
| Salvar e "Carregar a versão salva" invalidam a consulta de áudios | `audio-upload.dom.test.tsx` (Salvar) e `conflict.dom.test.tsx` (carregar); mutações: tirar cada invalidação derruba o teste | feito |
| Aba da variante diz "enviando" (também ao trocar) | `audio-upload.dom.test.tsx` "a aba da variante com envio em andamento..." (duas variantes); mutação | feito |
| Falha ao trocar: "O áudio atual continua valendo.", Cancelar, foco em Trocar; sem áudio fica como estava | `audio-upload.dom.test.tsx` (2 testes); mutação no botão | feito |
| Diálogo de apagar variante só cita o áudio quando há | `audio-upload.dom.test.tsx` "apagar variante com e sem áudio"; `tags-variants.dom.test.tsx`; mutação (`hasAudio` fixo) | feito |
| Ícone do arquivo com nota musical | `FileMusic` do lucide em `audio-panel.tsx`; captura | feito |
| M4A no CI | o canal `chrome` saiu: o Chromium do Playwright decodifica (o teste exige a duração 0:07 ou 0:08, que só existe depois de decodificar); passou com `pnpm e2e e2e/audio-m4a.e2e.ts` | feito |
| Capturas `cadastro-1280-*` com 338x588 | são recortes do elemento do protótipo (alvo com `@seletor`), não defeito; passo 3 e menu "⋯" refeitos em `captures/2026-12-10` | feito |

## Despachos

- 2026-12-10: dono aprovou protótipo, spec, plano e os ajustes em `arquitetura.md` e `design/README.md`
- 2026-12-10: lote A (T01 a T04) ao implementador (Sonnet): entregue; o Garage recusa tamanho e tipo diferentes dos assinados
- 2026-12-10: lote B (T05 a T08) ao implementador (Sonnet): entregue
- 2026-12-10: verificação (Sonnet) e conformance (Haiku): nada bloqueia; faltava provar a confirmação repetida depois da
  troca e a invalidação das consultas; a aba da variante não dizia "enviando"
- 2026-12-10: percurso do orquestrador no navegador do T3 Code sobre o build (menu "⋯", arquivo inválido, envio de 24 MB
  segurado no meio, troca de passo, diálogo de saída, falha ao trocar, "Tentar de novo", "Concluir", lista; 1280 escuro e
  390 claro); achado: falha ao trocar não tinha como voltar ao áudio atual
- 2026-12-10: lote de correções ao implementador (Sonnet)
