# 1.2c: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação (Sonnet, contexto novo) e conformance (Haiku) ao final.

## Lote A: regras e servidor

- [x] **T01** Regras em `src/domain`: ajustes com tradução e nota, distribuição e limites.
  · feito quando: C-01, C-02 · prova: C-01, C-02
- [x] **T02** Migração, gravação, leitura, validação e seed com traduções fictícias (um texto completo, um pela metade,
  um sem nada).
  · feito quando: C-03 a C-05 e seed idempotente · prova: C-03 a C-05, teste do seed

## Lote B: tela

- [ ] **T03** Passos: rota, barra, "Próximo", documento único e erro no outro passo.
  · feito quando: C-06, C-07, C-09 · prova: C-06, C-07, C-09
- [ ] **T04** Tela do passo 2: frases, notas, contagens, variantes e teclado.
  · feito quando: C-10, C-14, C-15 · prova: C-10, C-14, C-15
- [ ] **T05** "Distribuir", marcas, aviso e "Desfazer".
  · feito quando: C-11 · prova: C-11
- [ ] **T06** Passo 1 e lista: confirmação, cópia, idioma, aviso de conflito e menu "⋯".
  · feito quando: C-12 · prova: C-12
- [ ] **T07** E2E, axe, capturas, medição e ajustes visuais.
  · feito quando: C-06, C-08, C-13, C-15 a C-18 · prova: C-06, C-08, C-13, C-15 a C-18

## Fechamento

- [ ] **T08** Verificador, conformance e percurso no navegador do harness sobre o build (orquestrador).
  · feito quando: achados corrigidos ou em "Limites aceitos" · prova: registro abaixo

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `src/domain/sentences.test.ts` "C-01: tradução e nota nos ajustes" (7 casos, com lado vazio); 8 mutações caíram | ok |
| C-02 | `src/domain/sentences.test.ts` "C-02: distribuir a tradução completa" (9 casos) | ok |
| C-03 | `src/server/texts/texts.db.test.ts` "traduções e notas" (salvar/ler, texto anterior à migração, padrão das colunas); seed em `seed.db.test.ts` | ok |
| C-04 | `texts.db.test.ts` (três campos sobem a revisão; versão antiga recusada ou salva se igual; `it.each` de quase igual com os três campos); 6 mutações caíram | ok |
| C-05 | `src/features/texts/texts.server.db.test.ts` (limites 2001/2001/30001, sem campos novos, nada gravado; limites exatos passam; normalização) | ok |
| C-06 a C-18 | a preencher por quem implementa | pendente |

## Despachos

- 2026-12-10: lote A (T01 e T02) ao implementador (Sonnet): entregue; os dois commits viraram um, porque o da T01 sozinho
  não passava no typecheck
- 2026-12-10: lote B (T03 a T07) ao implementador (Sonnet)
