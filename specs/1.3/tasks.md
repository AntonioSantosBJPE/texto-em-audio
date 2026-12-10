# 1.3: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação (Sonnet, contexto novo) e conformance (Haiku) ao final.

## Lote A: storage, regras e servidor

- [ ] **T01** `StorageAdapter` com o Garage e o e2e usando o Garage, na máquina e no CI. Começa provando que o Garage recusa
  tamanho e tipo diferentes dos assinados; se não recusar, parar e relatar.
  · feito quando: C-02 · prova: C-02
- [ ] **T02** Regras em `src/domain`: arquivo aceito, pontos da onda e motivo do incompleto.
  · feito quando: C-01 · prova: C-01
- [ ] **T03** Migração, iniciar e confirmar envio, leitura dos áudios do texto.
  · feito quando: C-03, C-04, C-07 · prova: C-03, C-04, C-07
- [ ] **T04** Remoção ao trocar, apagar variante e apagar texto; limpeza; seed com áudios.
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
| C-01 a C-18 | a preencher na execução | pendente |

## Despachos

- 2026-12-10: dono aprovou protótipo, spec, plano e os ajustes em `arquitetura.md` e `design/README.md`
- 2026-12-10: lote A (T01 a T04) ao implementador (Sonnet)
