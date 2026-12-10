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

- [ ] **T05** Passo 3 na rota e na barra, "Próximo: áudio" e "Concluir".
  · feito quando: C-12, C-13 · prova: C-12, C-13
- [ ] **T06** Envio: leitura do arquivo, progresso, cancelar, trocar, estados e saída do texto.
  · feito quando: C-09 a C-11, C-14 · prova: C-09 a C-11, C-14
- [ ] **T07** Lista, menu "⋯" e diálogos de apagar e de variante.
  · feito quando: "falta áudio" e textos do protótipo · prova: C-08, testes DOM da lista
- [ ] **T08** E2E, axe, capturas, medição e ajustes visuais.
  · feito quando: C-08, C-15 a C-18 · prova: C-08, C-15 a C-18

## Fechamento

- [ ] **T09** Verificador, conformance e percurso no navegador do harness sobre o build (orquestrador).
  · feito quando: achados corrigidos ou em "Limites aceitos" · prova: registro abaixo

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 arquivo (extensão, tamanho exato e +1 byte, nome longo, vazio) | `src/domain/audio.test.ts`: "C-01: arquivo de áudio aceito" | feito |
| C-01 pontos da onda (silêncio, canais, arquivo curto) | `src/domain/audio.test.ts`: "C-01: pontos da onda" | feito |
| C-01 motivo do incompleto | `src/domain/text-list.test.ts`: "C-01: motivo do incompleto" | feito |
| C-02 envio assinado grava; tamanho, tipo, URL vencida e leitura sem assinatura recusados (Garage real) | `e2e/storage.e2e.ts` (6 testes, mais "o seed enviou os áudios") | feito |
| C-03 confirmar grava, liga e solta o antigo; tamanho, tipo e ausente não gravam; repetir igual | `src/server/audio/audio.db.test.ts`: "C-03: confirmar" | feito |
| C-04 dono, limites de duração, onda, nome, tamanho e tipo | `src/server/audio/audio.db.test.ts`: "C-04: dono e limites"; 401: `src/server/auth/middleware.db.test.ts` e `scripts/check-server-fns.ts` (authed + Zod) | feito |
| C-05 remover só depois do commit; storage fora; salvar mantém o áudio | `src/server/audio/audio.db.test.ts`: "C-05: arquivos que perdem o dono"; `src/server/audio/audio.concurrency.db.test.ts`: "C-05: o arquivo só sai depois do commit" | feito |
| C-06 limpeza | `src/server/audio/audio.db.test.ts`: "C-06: limpeza" | feito |
| C-07 confirmações simultâneas e confirmar com apagar | `src/server/audio/audio.concurrency.db.test.ts`: "C-07: ..." (4 testes) | feito |
| Seed com áudios, idempotente, completa banco já semeado, não troca o do usuário | `src/server/db/seed.db.test.ts`: "áudios do seed"; `scripts/generate-audio.test.ts` (manifest com onda) | feito |
| C-08 a C-18 | lote B e fechamento | pendente |

## Despachos

- 2026-12-10: dono aprovou protótipo, spec, plano e os ajustes em `arquitetura.md` e `design/README.md`
- 2026-12-10: lote A (T01 a T04) ao implementador (Sonnet): entregue; o Garage recusa tamanho e tipo diferentes dos assinados
- 2026-12-10: lote B (T05 a T08) ao implementador (Sonnet)
