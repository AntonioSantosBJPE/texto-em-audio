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
4. **Design técnico** só quando há decisão a tomar: estado novo ou que muda de lugar, concorrência, contrato de servidor, peça
   compartilhada nova. Sem isso, a tarefa diz onde mexer e a T00 não existe. Até 150 linhas; quem o escreve implementa o
   primeiro lote (continue o mesmo agente, com SendMessage, depois da revisão). Depois do ok de produto, a T00 vai ao `implementer`, que lê o código das
   áreas tocadas e escreve `specs/<entrega>/design.md` (modelo em `templates/design.md`: estado, peças e API, contrato do
   servidor, concorrência, testes), sem código. A spec só aponta para ele. Revise contra a arquitetura: peça copiada em vez de compartilhada, estado em dois lugares, flag que muda
   dois comportamentos, chave nova para entidade que já tem chave. Decisão de arquitetura vai ao dono. Só depois, T01.
5. **Tarefas** em `specs/<entrega>/tasks.md` (modelo em `templates/tasks.md`): cada uma com "feito
   quando", a prova e a seção do `design.md` que a guia. Portão do dono: plano (médio) ou regras e plano (grande). Sem o ok, pare.
6. **Despacho** ao `implementer` (Sonnet): caminho da spec, do `design.md`, do `tasks.md` e IDs do lote. Registre
   em Despachos, com a hora. Tarefa mecânica de instrução fechada pode ir ao Haiku. Junte tarefas pequenas num lote só. Peça que o
   agente devolva o que tem perto dos 25 min.
   Depois do primeiro lote, rode `gitleaks git --redact`, faça push e abra o PR em rascunho: o CI roda a suíte inteira de e2e
   enquanto o próximo lote anda. Push a cada lote.
7. **Conferência.** Leia o relatório: commits, tabela de critérios, desvios. Rode `pnpm gate:all`
   no fim. Confira o que o relatório afirma (`git log`, `git status`), não confie só no texto.
   O `tasks.md` tem de bater com o `git log` (cada tarefa feita marcada `[x]` no próprio commit); registre os
   commits do lote em Despachos.
8. **Verificação** no tamanho do risco, com o CI do PR verde no mesmo commit:
   - **Completa** (sessão, dados, corrida, texto digitado, progresso do usuário, servidor): critérios, percurso e até 5 mutações.
   - **Leve** (visual, limpeza, documentação, ferramenta de teste ou CI que a própria rodada prova): `conformance`, CI e, com tela, o percurso. Sem `verifier`.
   Na dúvida, completa. Diga no despacho qual é e o motivo, e registre em Despachos.
   Na completa: `verifier` (Sonnet, contexto novo) ao fim da entrega (grande: de cada fase). Nas duas:
   `conformance` (Haiku) sobre o diff e, quando houver tela,
   comparação das capturas do Playwright com o protótipo.
   Quando houver tela, o orquestrador percorre o fluxo no navegador do harness (T3 Code ou Claude
   Desktop), sobre o build: 1280 e 390 px, claro e escuro, teclado, falha de rede e console sem erros.
   Sem navegador no harness, o verificador (ou, na leve, o implementador) faz o mesmo percurso com Playwright. O relatório diz qual
   foi usado e traz as capturas.
9. **Correções.** Achados "bloqueia" e "deveria corrigir" voltam ao implementador na mesma entrega.
   Toda correção é reverificada, só no diff dela e no que ela pode quebrar; não se repete a verificação inteira.
   O que não for corrigido entra na spec, em "Limites aceitos", com o motivo. "Observação": você decide e,
   se for lição, anota em `LESSONS.md`. Mesma tarefa vermelha em duas
   rodadas, ou dúvida técnica que o plano não resolve: peça ao dono autorização para escalar a Opus.
   Teste errado (o app está certo) segue a rotina de `.claude/rules/testing.md` e é consertado na mesma entrega, sem esperar o
   dono; defeito do app vai a ele antes.
10. **Lições e tempo.** Registre em `specs/LESSONS.md` o que deu errado ou custou caro e, no `tasks.md`, a tabela de tempo por
    etapa (design, lotes, verificação, correções, CI) com o total do início ao PR verde.
    Referência em observação, sem valer como regra até o dono decidir: pequeno 20 min, médio 75 min, grande 2 h por fase.
    Ao passar de 1,5 vez a referência, avise o dono com a causa e as opções, e siga.
11. **PR.** Rode `gitleaks git --redact` (o repositório é público), faça push da branch de entrega e
    tire o PR do rascunho (contra a `main`), com resumo, tabela de critérios e provas. Acompanhe o CI (`gh pr checks`):
    `verificar`, `e2e` e `seguranca` verdes.
12. **Merge** no GitHub só com o "sim" explícito do dono e os três checks verdes. Nunca antes, nunca
    por conta própria. Push direto na `main` é recusado pela proteção; push só das branches de entrega.

## Regras

- Gate verde em todo commit; nunca `--no-verify`. Regra nova no gate só por lição repetida.
- Commits em Conventional Commits, em português, com `Co-Authored-By` do modelo que escreveu.
- Contradição na `arquitetura.md` ou `ideia.md`: não resolva; leve ao dono.
- Fechamento: `pnpm gate:all` e, no e2e, só os arquivos das áreas mexidas, uma vez por lote (`pnpm e2e:lanes <arquivo> <arquivo>`, ver `.claude/rules/testing.md`; a suíte inteira roda no CI do PR); capturas 1280/390 px claro/escuro comparadas com o protótipo
  quando houver tela; mutação manual em `src/domain` quando ele muda.
