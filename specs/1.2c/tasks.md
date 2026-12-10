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

- [x] **T03** Passos: rota, barra, "Próximo", documento único e erro no outro passo.
  · feito quando: C-06, C-07, C-09 · prova: C-06, C-07, C-09
- [x] **T04** Tela do passo 2: frases, notas, contagens, variantes e teclado.
  · feito quando: C-10, C-14, C-15 · prova: C-10, C-14, C-15
- [x] **T05** "Distribuir", marcas, aviso e "Desfazer".
  · feito quando: C-11 · prova: C-11
- [x] **T06** Passo 1 e lista: confirmação, cópia, idioma, aviso de conflito e menu "⋯".
  · feito quando: C-12 · prova: C-12
- [x] **T07** E2E, axe, capturas, medição e ajustes visuais.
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
| C-06 | `translation-step.dom.test.tsx` (trocar de passo não salva nem pergunta, um Salvar grava os dois, erro no outro passo leva a ele) e `e2e/traducoes.e2e.ts` (barra, voltar/avançar, sair pelo link pergunta, "Próximo" em texto novo vai a `?passo=2`); mutações: salvar ao trocar de passo, avançar antes de gravar (rede e conflito), tirar a troca de passo do foco: todas caíram | ok |
| C-07 | `translation-step.dom.test.tsx` (barra, contagens, "salve antes"; passo 2 bloqueado sem salvar ou sem dividir) | ok |
| C-08 | `e2e/traducoes.e2e.ts` (`?passo=2` abre direto e recarrega; `3`, `abc` e vazio abrem o passo 1; menu "⋯" da lista e dos arquivados) | ok |
| C-09 | `translation-step.dom.test.tsx` (Salvar com erro de campo do passo 2 leva ao campo; histórico para o passo 2 com texto não dividido fica no 1) | ok |
| C-10 | `translation-step.dom.test.tsx` (lista, nota, Enter, `lang`, quebra colada, auto-grow) | ok |
| C-11 | `translation-step.dom.test.tsx` (distribuir, marcas, aviso, Desfazer só nas marcadas, falha mantém marcas); mutações: Desfazer esvazia tudo, limpar marcas ao enviar, editar sem tirar a marca: caíram | ok |
| C-12 | `translation-step.dom.test.tsx`, `tags-variants.dom.test.tsx`, `text-actions.dom.test.tsx` (Dividir de novo só pergunta com tradução/nota, cópia de variante com notas, textos do diálogo, menu); mutações: não perguntar, cópia sem nota: caíram | ok |
| C-13 | `e2e/traducoes.e2e.ts` "duas abas, uma em cada passo" (conflito com a linha "inclusive traduções e notas", "Carregar a versão salva", "Salvar a minha", texto apagado desliga o Salvar do passo 2) | ok |
| C-14 | `translation-step.dom.test.tsx` (variantes, sem frases, tudo traduzido, foco nunca perdido) | ok |
| C-15 | DOM: `translation-step.dom.test.tsx` (digitar numa frase não redesenha as outras; sem o `memo` da linha o teste cai). Build, 500 frases, tecla até a tela (2 quadros): `e2e/traducoes.e2e.ts`, 45 teclas por rodada; rodada 1: mediana 14,0 ms, pior 22,0 ms; rodada 2: mediana 10,3 ms, pior 25,4 ms (limite 100 ms) | ok |
| C-16 | `e2e/traducoes.e2e.ts` (axe no passo 2, no aviso e no diálogo "Dividir de novo?", claro e escuro; 390 px sem rolagem horizontal e alvos de 44 px) e axe DOM do passo 2 | ok |
| C-17 | `pnpm captures` do passo 1, passo 2 (com variantes, sem frases, tudo traduzido) e protótipo, 1280 e 390, claro e escuro, conferidas | ok |
| C-18 | `pnpm gate:all` verde (gate 11,9 s) e `pnpm e2e` 81 de 81 | ok |

## Despachos

- 2026-12-10: lote A (T01 e T02) ao implementador (Sonnet): entregue; os dois commits viraram um, porque o da T01 sozinho
  não passava no typecheck
- 2026-12-10: lote B (T03 a T07) ao implementador (Sonnet)
