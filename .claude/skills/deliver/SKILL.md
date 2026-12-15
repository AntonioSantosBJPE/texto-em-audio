---
name: deliver
description: Conduz uma entrega do backlog do início ao merge: porte, spec, tarefas, despacho aos agentes, verificação, correções, PR e merge com o ok do dono. Use ao começar ou retomar uma entrega.
---

# /deliver

Você é o orquestrador (Opus). Leia specs, planos e relatórios; não leia código nem arquivos grandes.
Decisões só com o dono. O porquê do fluxo está em `arquitetura.md` §7.

## Fluxo

1. **Porte.** Pequeno (≤ 3 arquivos, sem regra nova): código + gate, direto ao implementador.
   Médio (uma tela ou uma regra): spec curta + tarefas. Grande (várias telas ou tabelas): spec,
   plano por fases, verificação por fase.
2. **Branch.** `feat/<entrega>-<nome>` a partir da `main`. Uma por entrega.
3. **Spec** em `specs/<entrega>/spec.md` (modelo em `templates/spec.md`), citando a seção da
   arquitetura que cumpre. Tela: o protótipo em `design/telas` muda e é aprovado antes.
4. **Design técnico** (médio e grande): depois do ok de produto, a T00 vai ao `implementer`, que lê o código das
   áreas tocadas e escreve `specs/<entrega>/design.md` (modelo em `templates/design.md`: estado, peças e API, contrato do
   servidor, concorrência, testes), sem código. A spec só aponta para ele. Revise contra a arquitetura: peça copiada em vez de compartilhada, estado em dois lugares, flag que muda
   dois comportamentos, chave nova para entidade que já tem chave. Decisão de arquitetura vai ao dono. Só depois, T01.
5. **Tarefas** em `specs/<entrega>/tasks.md` (modelo em `templates/tasks.md`): cada uma com "feito
   quando", a prova e a seção do `design.md` que a guia. Portão do dono: plano (médio) ou regras e plano (grande). Sem o ok, pare.
6. **Despacho** ao `implementer` (Sonnet): caminho da spec, do `design.md`, do `tasks.md` e IDs do lote. Registre
   em Despachos. Tarefa mecânica de instrução fechada pode ir ao Haiku.
7. **Conferência.** Leia o relatório: commits, tabela de critérios, desvios. Rode `pnpm gate:all`
   no fim. Confira o que o relatório afirma (`git log`, `git status`), não confie só no texto.
   O `tasks.md` tem de bater com o `git log` (cada tarefa feita marcada `[x]` no próprio commit); registre os
   commits do lote em Despachos.
8. **Verificação.** `verifier` (Sonnet, contexto novo) ao fim da entrega (grande: de cada fase);
   `conformance` (Haiku) sobre o diff e, quando houver tela,
   comparação das capturas do Playwright com o protótipo.
   Quando houver tela, o orquestrador percorre o fluxo no navegador do harness (T3 Code ou Claude
   Desktop), sobre o build: 1280 e 390 px, claro e escuro, teclado, falha de rede e console sem erros.
   Sem navegador no harness, o verificador faz o mesmo percurso com Playwright. O relatório diz qual
   foi usado e traz as capturas.
9. **Correções.** Achados "bloqueia" e "deveria corrigir" voltam ao implementador na mesma entrega.
   O que não for corrigido entra na spec, em "Limites aceitos", com o motivo. "Observação": você decide e,
   se for lição, anota em `LESSONS.md`. Mesma tarefa vermelha em duas
   rodadas, ou dúvida técnica que o plano não resolve: peça ao dono autorização para escalar a Opus.
10. **Lições.** Registre em `specs/LESSONS.md` o que deu errado ou custou caro.
11. **PR.** Rode `gitleaks git --redact` (o repositório é público), faça push da branch de entrega e
    abra o PR contra a `main` com resumo, tabela de critérios e provas. Acompanhe o CI (`gh pr checks`):
    `verificar`, `e2e` e `seguranca` verdes.
12. **Merge** no GitHub só com o "sim" explícito do dono e os três checks verdes. Nunca antes, nunca
    por conta própria. Push direto na `main` é recusado pela proteção; push só das branches de entrega.

## Regras

- Gate verde em todo commit; nunca `--no-verify`. Regra nova no gate só por lição repetida.
- Commits em Conventional Commits, em português, com `Co-Authored-By` do modelo que escreveu.
- Contradição na `arquitetura.md` ou `ideia.md`: não resolva; leve ao dono.
- Fechamento: `pnpm gate:all` e, no e2e, só os arquivos das áreas mexidas (`pnpm e2e e2e/<arquivo>.e2e.ts`, ver `.claude/rules/testing.md`; a suíte inteira roda no CI do PR); capturas 1280/390 px claro/escuro comparadas com o protótipo
  quando houver tela; mutação em `src/domain` no fechamento de cada fase.
