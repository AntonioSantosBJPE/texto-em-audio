# 4.3: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Verificação: completa (tempos do usuário, corrida e texto digitado).

- [x] **T00** `design.md`: estado da sugestão e das marcas de conferência, obtenção do áudio, corrida, peças, testes. Feito quando: revisado pelo orquestrador.
- [ ] **T01** Regra em `src/domain` e medição com fala real. Prova: C-01, C-02, C-03. Falta o dono decidir sobre a meta do "Conferir" (C-02).
- [x] **T02** Baixar, decodificar e calcular; sugerir, descartar, cancelar e falhar no passo 3. Prova: C-05, C-06 e C-07 no DOM.
- [x] **T03** Conferir: aviso, marcas, próxima, desfazer. Prova: C-05 e C-08 no DOM.
- [x] **T04** E2E, axe, capturas, tabela de e2e da regra de testes. Prova: C-04, C-07, C-08, C-09.

## Despachos

| Hora | Quem | O quê | Resultado |
|---|---|---|---|
| 16:15 | Sonnet (protótipo) · implementer A (T01) · implementer B (T00) | em paralelo | |
| 30/12 05:40 | Orquestrador (Opus) | T00: `main` juntada, design revisto e aprovado | [x] |
| 30/12 05:40 | implementer A (T01) · implementer B (T02 e T03, em cópia separada) · Sonnet (áudios e gabarito do C-02) | em paralelo | |
