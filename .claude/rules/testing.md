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
- E2E na máquina e no CI: `pnpm e2e e2e/<arquivo>.e2e.ts` roda só aquele arquivo (o argumento é uma expressão regular
  sobre o caminho; com `.e2e.ts` no fim ele casa um arquivo só). Na entrega, rode só os arquivos da área mexida
  (`marcacao-*` para marcação, `player*` para o player, `lista*`, `cadastro`, `traducoes` e assim por diante). Mexeu no
  motor do áudio (`src/shared/audio`), em `e2e/support` ou na casca do app (menu, rotas, tema): rode os arquivos das
  áreas que dependem disso (player e marcação, para o áudio). Um arquivo não pode depender de outro ter rodado antes (a exceção é `0-seed`, que confere o seed antes de qualquer reset e roda primeiro por desenho).
  A suíte inteira roda no CI do PR, em quatro grupos (`scripts/e2e-groups.ts`); não a rode na máquina.
- Arquivo de e2e novo entra num grupo do CI sem ninguém editar lista (com a duração média). Depois de uma mudança grande de tempos, regrave
  `scripts/e2e-durations.json` com `node scripts/e2e-groups.ts regravar <log do CI>`.
- Espera de áudio só onde o tempo real é o que se prova (precisão da marca, parada do trecho, 200 frases). Nos outros
  testes, ponha o áudio perto do fim, use `shortMp3` ou grave as marcas no banco; nunca simule o elemento de áudio.
