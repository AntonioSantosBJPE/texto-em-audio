# 1.6: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Cada fase termina com o verificador (Sonnet, contexto novo, em primeiro plano, com tudo commitado). A fase seguinte só começa com os
achados resolvidos e reverificados.

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só dos
arquivos afetados (`.claude/rules/testing.md`). Antes de mutar, commit ou cópia do arquivo; nunca `git checkout` sobre trabalho não
commitado. Nenhum texto de terceiros nem dado pessoal.

Situação: plano aprovado pelo dono em 11/12/2026; fase 1 em andamento.

## Fase 1: Detalhe

- [x] **T01** Regras puras em `src/domain`: o que falta por variante, variante e frase da URL.
  · feito quando: casos de borda cobertos e mutação manual derruba os testes · prova: C-01
- [x] **T02** Feature `study`: leitura do texto no servidor, consulta e seed com Markdown.
  · feito quando: banco cobre arquivado, outro usuário e id inválido · prova: C-02, C-03
- [x] **T03** Fase e barras em `shared`; `react-markdown` e o componente de notas.
  · feito quando: lista igual à de antes e notas seguras · prova: C-05
- [x] **T04** Tela Detalhe: estados, variante na URL, ouvir frase, falha e demora.
  · feito quando: confere com o protótipo · prova: C-04, C-06, C-07, C-20
- [x] **T05** Caminhos: cartão, arquivados, mini-player, "Concluir", `variante` na edição e volta com filtros. Ajustar os e2e que abriam a
  edição pelo cartão.
  · feito quando: e2e afetados verdes · prova: C-08, C-09, C-10
- [x] **T06** E2E do Detalhe (`detalhe*.e2e.ts`), dois usuários, e a tabela de `.claude/rules/testing.md`. Abrir o PR em rascunho.
  · feito quando: CI do rascunho verde · prova: C-05 a C-10, C-20, C-23
- [x] **T07** Verificação da fase 1, com mutação.

## Fase 2: Desvendar

- [x] **T08** Modo foco na casca: rota que esconde menu, barra e mini-player, pronta para a 1.7 e a 1.8.
  · feito quando: o cadastro e a marcação continuam iguais · prova: C-19
- [x] **T09** Tela Desvendar: frase, tradução, nota, lista, fim, URL e atalhos.
  · feito quando: confere com o protótipo · prova: C-11, C-12, C-16, C-17, C-18
- [x] **T10** Áudio: ouvir a frase, parar ao trocar e ao sair, pausar ao entrar, corridas, falha e demora.
  · feito quando: mutações derrubam os testes de corrida · prova: C-13, C-14, C-15, C-21
- [x] **T11** E2E do Desvendar (`desvendar*.e2e.ts`): duas abas, dois usuários, foco, axe, 200 frases; tabela dos e2e e capturas.
  · feito quando: CI do PR verde · prova: C-20, C-22 a C-25
- [x] **T12** Verificação da fase 2, com mutação.

## Fechamento

- [x] **T13** Conformance (Haiku) e percurso no navegador sobre o build, em `http://localhost:45173` (orquestrador): 1280 e 390 px, claro
  e escuro, teclado, falha de rede e console.
  · feito quando: achados corrigidos e reverificados, ou em "Limites" · prova: C-26
- [x] **T14** Lições, backlog, `pnpm gate:all`, `gitleaks git --redact` e PR com CI verde. Merge só com o "sim" do dono; depois, apagar a
  branch local e a remota.

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-10 | DOM, banco e `e2e/detalhe-*.e2e.ts`; verificação da fase 1 com mutação | ok |
| C-11 a C-25 | DOM, `e2e/desvendar*.e2e.ts` (200 frases: mediana 43 ms, p95 54 ms); verificação da fase 2 com mutação | ok |
| C-26 | gate em cada commit; `gate:all`; CI do PR; percurso no build sem erro de console fora da rede cortada de propósito | ver PR |

## Despachos

- 11/12: T01 a T03 ao implementer (Sonnet): `e638cd4`, `285bc27`, `4271ceb`
- 11/12: T04 e T05 ao implementer (Sonnet): `1b8142c`, `6358b43`
- 14/12: T06 ao implementer (Sonnet): `688dbaa`, `0271c7b`. PR #23 em rascunho
- 14/12: T07 ao verifier (Sonnet)
- 14/12: T07: verifier sem bloqueio; 2 "deveria corrigir" e observações corrigidos em `f3eb019`, reverificados sem achados. CI do rascunho verde
- 14/12: T08 a T10 ao implementer (Sonnet): `d617835`, `43b2a31`, `16c36ba`, `0e7190f`
- 14/12: T11 ao implementer (Sonnet), com a origem "veio da lista" através do Desvendar: `55911a2` a `64d58d3`
- 14/12: T12 ao verifier (Sonnet): 2 bloqueios (e2e instável; sessão conferida em toda troca de frase) e 1 "deveria corrigir".
  Corrigidos em `1298670`, `f80a557`, `9b8cbb4`, `039740d`; reverificados sem bloqueio. CI verde
- 14/12: T13 à conformance (Haiku) e percurso no navegador (orquestrador)
- 14/12: T13: percurso no build (1280 escuro, 390 claro, teclado, rede cortada, "Textos" com filtro, lista e fim no celular) achou a
  ordem dos títulos das notas e o separador solto no cabeçalho do celular; a conformance, o ícone da tradução. Corrigidos em `c493cb9`,
  reverificados. Textos fora do protótipo mantidos e levados ao dono: "Você chegou ao fim da única frase" e o aviso de áudio apagado
  (o mesmo da marcação)
- 14/12: T14: lições, `gate:all`, PR #23 com CI verde; regra nova de animação em `testing.md` com o ok do dono; merge com o "sim" do dono
