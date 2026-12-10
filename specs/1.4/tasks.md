# 1.4: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Cada fase termina com o verificador (Sonnet, contexto novo). A fase seguinte só começa com os achados resolvidos.

## Fase 1: endereço e motor

- [ ] **T01** Assinatura de leitura no `StorageAdapter`, com janela de 6 h e relógio injetado. Começa provando no Garage a data
  de assinatura escolhida, `Range`, tipo e cache assinados; se a data não funcionar, parar e relatar.
  · feito quando: C-01, C-02 · prova: C-01, C-02
- [ ] **T02** Consulta dos áudios para tocar, com dono e limite.
  · feito quando: C-03 · prova: C-03
- [ ] **T03** Motor com um áudio: estados, laço, posição, falha, renovação, corridas e hooks.
  · feito quando: C-04, C-06 e C-07 no unitário · prova: C-04, C-06, C-07
- [ ] **T04** Fila, dados guardados no aparelho e Media Session.
  · feito quando: C-05, C-08, C-09 · prova: C-05, C-08, C-09
- [ ] **T05** Verificação da fase 1.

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
| C-01 a C-19 | | pendente |

## Despachos

- 2026-12-10: dono aprovou protótipo, spec, plano, fila só no motor, trecho na 1.5 e mini-player no pé do menu.
