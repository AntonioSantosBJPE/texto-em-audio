# 1.9: tarefas

Spec: [spec.md](spec.md) · Design: [design.md](design.md). Implementador: Sonnet, um commit por tarefa, gate verde em cada um.
Verificação: Sonnet em contexto novo, ao fim (fase única, D1).

Para todos os agentes: testes com `VITEST_MAX_WORKERS=6 nice -n 19`, uma suíte por vez, sem carga artificial. E2E na máquina só
dos arquivos das áreas mexidas (`.claude/rules/testing.md`), com o `workers: 1` do `playwright.config.ts`. Nunca `git checkout`
sobre trabalho não commitado; antes de mutar, commit ou cópia do arquivo. Teste que precisa de espera extra para passar é
defeito: reproduza e relate. Limite aceito entra em "Limites aceitos" da spec no mesmo commit do teste que o documenta.

Situação: protótipo e D1 a D12 aprovados em 16/12/2026. T00 feita e revisada; decisões 1 a 4 do design respondidas pelo dono no
mesmo dia (revisão do orquestrador no `design.md`). Plano aprovado pelo dono em 16/12/2026.

- [x] **T00** Design técnico: ler o código das áreas tocadas e escrever `design.md`, sem código.
  · feito quando: o orquestrador revisou; decisão de arquitetura levada ao dono · prova: `design.md`
- [x] **T01** `src/domain/study-clock.ts` (design 3.1): constantes, `createClock`, `advanceClock`, `applyClockEvent`, `readClock`,
  `isRecordableSession`, `isConsistentSession`, `studySessionMode`.
  · feito quando: unitários verdes (cada regra de C-01 e o limiar de C-05) e mutação do arquivo sem sobrevivente relevante · prova: C-01
- [x] **T02** Sessão no servidor (design 2.1, 2.3, 2.4): tabela e migração 0011, `recordStudySession` com trava e `ON CONFLICT` que
  só sobe, Zod, server function, `deleteText` e `listTexts` com a sessão, `textHasEvents`, apoio de e2e (`resetTexts`, `addStudySession`).
  · feito quando: testes de banco verdes, inclusive duas conexões (batida × apagar), ordem inversa das batidas e mutação do filtro de
  dono e do `greatest` · prova: C-02, C-03, C-05, C-07 (banco), C-08
- [x] **T03** Fuso: dado e domínio (design 2.2, 2.5, 3.4): `domain/timezones.ts` com os quatro fusos do Brasil, `timezone` em
  `Settings`, schema, migração 0012 com CHECK, Zod, `toSettings`, `StudyText.timezone`, `PhaseHistory` e `formatHistoryDate` com o fuso.
  · feito quando: unitários, banco e o teste do Detalhe verdes · prova: C-06 (dado, servidor e histórico)
- [x] **T04** Extração da fila (design 3.2) sem mudar comportamento: `DeviceQueue<T>`, `ListenQueue` como subclasse; commit próprio.
  · feito quando: o teste da fila de escutas e os do Praticar e do Dominar passam sem alterar asserção · prova: suíte DOM existente
- [x] **T05** Fila de sessões (design 3.2, 4.1): `put` com `merge`, item que mudou em voo, `StudySessionQueue`, `configureStudyQueue`
  com `keepalive` na raiz, `useStudyQueueState`.
  · feito quando: testes de fila verdes, inclusive corrida (envio pendente) com mutação · prova: C-02, C-04 (fila)
- [x] **T06** Rastreio nas três telas (design 3.3): `useStudyTime` e uma chamada em cada `Session`.
  · feito quando: DOM do hook e um caso por tela verdes, sem regressão no Desvendar, Praticar e Dominar · prova: C-02, C-04, C-05 (DOM)
- [x] **T07** Apagar no cliente (design 2.4): o menu considera a fila de sessões.
  · feito quando: DOM do menu verde · prova: C-07 (DOM)
- [x] **T08** Fuso em Ajustes (design 3.4, protótipo "Entrega 1.9 · Fuso horário"): `TimezoneSelect` no molde do `LanguageSelect`,
  a linha em "Estudo".
  · feito quando: DOM e axe verdes e capturas 1280/390 claro/escuro iguais ao protótipo, fechado e aberto (com e sem "Usar o do
  aparelho") · prova: C-06 (DOM e capturas)
- [x] **T09** E2E (design 5): `tempo-estudo.e2e.ts` (fechar aba, rede fora), `ajustes-fuso.e2e.ts`, apagar com sessão, e os e2e
  existentes das áreas mexidas atualizados.
  · feito quando: os arquivos da lista do design 5 verdes na máquina · prova: C-03, C-04, C-06, C-07
- [x] **T10** Verificação (verifier) e conformance; percurso no navegador sobre o build (1280 e 390, claro e escuro, rede fora,
  teclado no seletor); limites aceitos na spec; lição, backlog e a linha do Dominar e do tempo de estudo no `testing.md`.
  · feito quando: C-01 a C-08 verdes · prova: relatório do verifier

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | unitários de `study-clock.ts` + mutação | verde |
| C-02 | banco (`recordStudySession`), fila e DOM do hook | verde |
| C-03 | banco e e2e `tempo-estudo` (fechar a aba) | verde |
| C-04 | fila, DOM e e2e `tempo-estudo` (rede fora) | verde |
| C-05 | unitário do limiar, banco e DOM | verde |
| C-06 | unitários, banco, DOM, e2e `ajustes-fuso`, capturas | verde |
| C-07 | banco (duas conexões) e DOM do menu | verde |
| C-08 | banco (outra conta, texto apagado) | verde |

## Despachos

- 16/12/2026 · T00 · implementer (Sonnet) · `2632254`
- 16/12/2026 · T01–T03 · implementer (Sonnet) · `9d18a05`, `9427d5b`, `089bed7`
- 16/12/2026 · T04–T07 · implementer (Sonnet) · `a3ee6ea`, `d5628e6`, `18f264b`, `33dfd43`
- 16/12/2026 · T08–T09 · implementer (Sonnet) · T08 `6e2ce17`, T09 neste commit
- 16/12/2026 · T08–T09 · implementer (Sonnet) · `6e2ce17`, `1d1e9de`
- 16/12/2026 · T10 · verifier (Sonnet) + conformance (Haiku), sem achado que bloqueie; correções: implementer (Sonnet) · `1ca9ad7`; percurso do orquestrador no navegador do T3 Code sobre o build (Ajustes 1280 escuro e 390 claro, teclado no seletor, salvar e recarregar, console sem erro do app)
