# 1.2b: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação (Sonnet, contexto novo) e conformance (Haiku) ao final.

## Lote A: regras e servidor

- [ ] **T01** Regras em `src/domain`: incompleto, filtros, ordem e URL.
  · feito quando: C-01 · prova: C-01
- [ ] **T02** Migração (`archived_at`, colunas e índices da busca) e busca no servidor.
  · feito quando: C-02 a C-04 · prova: C-02 a C-04
- [ ] **T03** Arquivar, desarquivar e apagar no servidor.
  · feito quando: C-05 a C-07 · prova: C-05 a C-07

## Lote B: tela

- [ ] **T04** Busca, filtros, ordem e URL, com os estados da lista.
  · feito quando: C-08 a C-10 e C-13 · prova: C-08 a C-10 e C-13
- [ ] **T05** Menu "⋯", tela de arquivados, confirmação e avisos.
  · feito quando: C-11 a C-13 · prova: C-11 a C-13
- [ ] **T06** Cadastro com texto apagado em outra aba.
  · feito quando: C-14 · prova: C-14
- [ ] **T07** E2E, axe, capturas e ajustes visuais.
  · feito quando: C-08, C-09 e C-14 a C-17 · prova: C-08, C-09 e C-14 a C-17

## Fechamento

- [ ] **T08** Verificador, conformance e percurso no navegador do harness sobre o build (orquestrador).
  · feito quando: achados corrigidos ou em "Limites aceitos" · prova: registro abaixo

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 a C-17 | | pendente |

## Despachos

- 2026-12-10: lote A (T01 a T03) ao implementador (Sonnet)
