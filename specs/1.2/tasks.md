# 1.2: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Ao fim de cada fase: verificação (Sonnet, contexto novo) e correções antes da fase seguinte.
Conformance (Haiku) nas fases B e C.

## Fase A: regras, banco e servidor

- [x] **T01** Regras em `src/domain`: divisão, operações nas frases, texto completo, tags e limites.
  · feito quando: C-01 a C-04 · prova: C-01 a C-04
- [x] **T02** Cinco tabelas com migração; gravar, ler e listar em `src/server/texts`, com número, versão e transação.
  · feito quando: C-05, C-07, C-08, C-10 · prova: C-05, C-07, C-08, C-10
- [x] **T03** Server functions (listar, ler, dados para texto novo, salvar) com `authed` e Zod; seed com 3 textos.
  · feito quando: C-06, C-09 e seed idempotente · prova: C-06, C-09, teste do seed

## Fase B: cadastro

- [x] **T04** Rotas e formulário com dados, idiomas, notas e Salvar, com os estados do rodapé.
  · feito quando: C-15, C-16 · prova: C-15, C-16
- [x] **T05** Dividir em frases, ajustes por frase e "Editar texto completo".
  · feito quando: C-11, C-12 · prova: C-11, C-12
- [x] **T06** Tags e variantes.
  · feito quando: C-13, C-14 · prova: C-13, C-14
- [x] **T07** Aviso de outra aba e de saída sem salvar.
  · feito quando: C-17, C-18 · prova: C-17, C-18

## Fase C: lista e fechamento

- [ ] **T08** Lista de Textos com cartões, primeiro uso, carregando, erro e texto não encontrado.
  · feito quando: C-20 · prova: C-20
- [ ] **T09** E2E do fluxo completo, axe, capturas e ajustes visuais.
  · feito quando: C-19, C-21 a C-23 · prova: C-19, C-21 a C-23
- [ ] **T10** Percurso no navegador do harness sobre o build (orquestrador): 1280/390, claro/escuro, teclado, falha de
  rede, duas abas e console.
  · feito quando: achados corrigidos ou em "Limites aceitos" · prova: registro abaixo

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-04 | `pnpm test:unit` | pendente |
| C-05 a C-10 | `pnpm test:db` | pendente |
| C-11 a C-16 | `pnpm test:dom` | pendente |
| C-17 a C-20 | `pnpm e2e` e `pnpm test:dom` | pendente |
| C-21 | axe e e2e em 390 px | pendente |
| C-22 | `pnpm captures` comparado com o protótipo | pendente |
| C-23 | `pnpm gate:all` e `pnpm e2e` | pendente |

## Despachos

- 2026-12-10: fase A (T01 a T03) ao implementador (Sonnet)
- 2026-12-10: verificação da fase A (Sonnet): 1 bloqueio (teste de C-08 por campo) e 1 correção (aspas « »)
- 2026-12-10: correções da fase A e fase B (T04 a T07) ao implementador (Sonnet)
- 2026-12-10: verificação (Sonnet) e conformance (Haiku) da fase B: sem bloqueio; correções de visual e de cache
- 2026-12-10: correções da fase B e fase C (T08 e T09) ao implementador (Sonnet)
