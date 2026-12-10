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

- [x] **T08** Verificador, conformance e percurso no navegador do harness sobre o build (orquestrador).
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
| C-17 | `pnpm captures` refeitas depois da verificação (`captures/2026-12-10/`): passo 1 (Corner Bakery, Rainy Saturday), passo 2 (Rainy Saturday com variantes, Night Market sem frases, Corner Bakery tudo traduzido) e menu "⋯" aberto (`textos-A-es-do-texto-The-Corner-Bakery-*`), 1280 e 390, claro e escuro, conferidas com o protótipo | ok |
| Verificação 1 | Digitado logo ao abrir o editor pela lista não é descartado. Causa: a casca montava o editor com a localização pendente (a nova) enquanto o loader rodava e lia o ID do texto dos matches do roteador, que ainda são os da tela anterior; a tela abria como \"novo\" (ID de sessão novo) e, quando o loader respondia, o ID virava o do texto, a chave do editor mudava e ele remontava com o servidor (e, com cache de visita anterior, mostraria texto velho). Agora casca e tela usam a localização já resolvida (`resolvedPath`), e o editor só monta depois do loader. `e2e/traducoes.e2e.ts` \"abrir pela lista com a resposta do servidor atrasada\" (nada abre antes do loader, o digitado depois fica, Voltar do navegador pergunta, \"Continuar editando\" mantém URL e texto, Voltar entre passos não pergunta); mutação (voltar à localização pendente): caiu. Revisão nova chegando com o editor montado: `cadastro.e2e.ts` (\"sem mudanças, termina na versão atual\", \"com mudanças não salvas, o digitado nunca é trocado sozinho\", \"reabrir mostra a versão do servidor sem piscar a antiga\") | ok |
| Verificação 2 | `editor-model.test.ts` "marca sugerida nas operações nas frases" (juntar 7 combinações, corrigir, dividir); mutação (herdar a marca da primeira): 2 casos caíram | ok |
| Verificação 3 | `translation-step.dom.test.tsx` "sugestão feita com o envio no ar…" (primeira chamada pendente); mutação (limpar todas as marcas): caiu | ok |
| Verificação 4 e 5 | `editorSearch` (Zod, `schemas.ts`) usado pela rota e pela tela, com teste `?passo=` (6 casos; mutação: aceitar só o número, caiu); espera fixa do C-15 trocada por `waitForFunction` | ok |
| Verificação 6 | `e2e/traducoes.e2e.ts` "rodapé no celular" (passo 2 na mesma linha, passo 1 empilha); mutação (empilhar sempre): caiu | ok |
| Percurso 1 | Foco: `e2e/traducoes.e2e.ts` \"foco quando o botão se desliga\" (Chromium, por teclado): Distribuir leva a Desfazer e Desfazer a Distribuir; Salvar nos dois passos e Próximo mantêm o foco com sucesso e falha; foco movido no envio não é puxado de volta; clique duplo gera um envio. Mutações: não focar Desfazer, não restaurar o foco do envio, restaurar sempre, não refocar Distribuir: todas caíram | ok |
| Percurso 2 | Campos de tradução e nota com 44 px no celular; o e2e do C-16 mede também os campos (mutação: tirar o mínimo, 3 campos caíram) | ok |
| Percurso 3 | Aviso de idioma só com tradução escrita e idioma diferente do salvo: `translation-step.dom.test.tsx` (trocar, voltar ao original, salvar); mutações: sem a comparação, sem atualizar o salvo: caíram | ok |
| Percurso 4 | Rodapé no pé da janela com pouco conteúdo, 1280 e 390, passos 1 e 2, sem rolagem: e2e \"rodapé no pé da janela\" (mutação: tirar `mt-auto`, caiu); capturas refeitas (`textos-texto-The-Night-Market-editar-passo-2-*` entre outras) | ok |
| C-18 | `pnpm gate:all` verde (gate 11,9 s) e `pnpm e2e` 91 de 91; no CI, a primeira rodada caiu por cor em transição (lição registrada) e foi corrigida | ok |

## Despachos

- 2026-12-10: lote A (T01 e T02) ao implementador (Sonnet): entregue; os dois commits viraram um, porque o da T01 sozinho
  não passava no typecheck
- 2026-12-10: lote B (T03 a T07) ao implementador (Sonnet)
- 2026-12-10: verificação (Sonnet) e conformance (Haiku) da 1.2c; achados corrigidos no lote de correções (texto digitado
  descartado ao abrir pela lista, marca "sugerida" ao juntar, marcas durante o envio, `?passo=` com Zod, espera fixa do
  e2e, rodapé do passo 2 no celular, Voltar com mudanças, capturas)
- 2026-12-10: percurso do orquestrador no navegador do T3 Code sobre o build (login, menu "⋯", distribuir, falha de rede
  com o servidor parado, Voltar com mudanças, juntar e ver no passo 2, voltar e avançar entre passos, nota, 1280 escuro e
  390); achados: foco perdido ao desligar o botão, campo de tradução com 40 px no celular, aviso de idioma sempre
  visível, rodapé no meio da tela com pouco conteúdo
- 2026-12-10: lote de correções do percurso (implementador, Sonnet): foco, campos de 44 px, aviso de idioma e rodapé
- 2026-12-10: segunda verificação (Sonnet, contexto novo), só das correções: nenhum bloqueio nem correção; 6 mutações caíram
