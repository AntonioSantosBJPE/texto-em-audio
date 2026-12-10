---
paths:
  - "**/*.test.ts"
  - "**/*.dom.test.tsx"
  - "**/*.db.test.ts"
  - "**/*.e2e.ts"
---

# Testes

O porquê está em `arquitetura.md` §1 (Testes) e §7 (Verificação).

- Pergunta de todo teste: "este teste falharia se o comportamento estivesse errado?" Se passa com o
  código quebrado, não prova nada. Escreva a asserção sobre o resultado, não sobre a chamada.
- Três camadas: `*.test.ts` (unitário, `domain`), `*.dom.test.tsx` (happy-dom: componentes e telas, axe
  nas principais), `*.db.test.ts` (Postgres real, cada teste numa transação desfeita no fim).
  E2E (Playwright) fica fora do gate rápido.
- Teste lento é defeito: o gate tem 60 s no total. Conserte o teste, não o orçamento.
- Não faça mock do que é nosso no banco; use o Postgres de teste. Mock só nas bordas (relógio, rede, storage).
- Sem `@testing-library/jest-dom`: asserções com Testing Library e `expect` puro.
- Sem meta de cobertura em %. Mutação (Stryker) em `src/domain` no fechamento de cada fase.
- Não pule (`skip`, `only`) nem afrouxe asserção para o gate passar.
- Teste de corrida (clique duplo, resposta atrasada, duas abas, trava) deixa a primeira chamada pendente até a
  segunda acontecer. Confirme por mutação: tire a proteção, veja o teste cair, desfaça. O relatório diz qual foi.
- Erro que aparece uma vez (teste instável, erro no console, espera extra para passar) é reproduzido e explicado
  antes de mexer no teste. Guarde a saída; se não reproduzir, relate, não contorne.
