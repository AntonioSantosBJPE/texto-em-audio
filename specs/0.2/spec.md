# 0.2: Gate

Porte: médio · Cumpre: arquitetura.md §1 (Fronteiras, Gates)

## Objetivo

Um comando que diz se o código está pronto para commit (`pnpm gate`), a versão completa para
fechamento e CI (`pnpm gate:all`), fronteiras de import no Biome e um pre-commit que barra
segredos e gate vermelho.

## Fora

Scripts de componentes, tokens, chaves de consulta, tamanho e comentários (só com lição, §7);
`drizzle-kit check` e script do `authed` (0.5); CI (0.9).

## Decisões

- `scripts/gate.ts`, executado com `node` (type stripping do Node 24), sem dependência nova;
  entra no typecheck e no Biome.
- Base dos testes afetados: `git merge-base HEAD main` (na `main`, vira o próprio HEAD; vale o
  que não foi commitado). Arquivos que disparam a suíte inteira: `package.json`,
  `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`, `biome.json`, `vite.config.ts`,
  `vitest.config.ts`, `src/server/db/**`.
- Orçamento só no total (60 s, `GATE_BUDGET_MS` para a prova); o tempo de cada etapa é impresso.
  `gate:all` não tem orçamento.
- Fronteiras com `noRestrictedImports` em `overrides` do `biome.json`. Limite aceito: o Biome
  compara o texto do import, então um relativo `../outra-feature` não é pego; o padrão `@/` fora
  do módulo é o que a regra protege.
- Hook em `.githooks/pre-commit`, ligado por `git config core.hooksPath .githooks` no script
  `prepare`. gitleaks 8.30.1 local; versão diferente ou ausente bloqueia com a instrução.

## Limites aceitos (registrados na verificação)

- O hook roda o gate na árvore de trabalho, não só no que está no stage; os agentes commitam a
  tarefa inteira, e isolar o stage exigiria `git stash`, arriscado demais para o ganho.
- `noRestrictedImports` não soma opções entre `overrides` no Biome 2.6.9: o `biome.json` tem um
  override por combinação de pastas, com mensagens repetidas.
- A isenção de `@/server` vale para `*.server.ts` (não `*.server.tsx`) e para `*.db.test.ts`.
- Sem `main` nem `origin/main` (checkout raso de CI), o gate roda a suíte inteira e diz o motivo.

## Critérios

- **C-01** `pnpm gate` roda Biome, typecheck e testes afetados em paralelo, imprime o tempo de
  cada etapa e sai com 0 só se todas passarem. Prova: erro de tipo temporário → sai com 1 e
  mostra a saída do typecheck.
- **C-02** Com só `src/shared/lib/format-duration.ts` alterado, o gate roda só o teste dele;
  com `vitest.config.ts` alterado, roda a suíte inteira.
- **C-03** Total acima do orçamento reprova mesmo com tudo verde: `GATE_BUDGET_MS=1 pnpm gate`
  → sai com 1 e mensagem "gate lento".
- **C-04** `pnpm gate:all` roda Biome, typecheck, a suíte inteira e `pnpm build`, e sai com 0.
- **C-05** O Biome reprova, cada um com um arquivo temporário:
  - em `src/domain/`: import de `react`, `drizzle-orm`, `@tanstack/react-router` e `@/shared/lib/...`;
  - fora de `*.server.ts` e de `src/server/`: import de `@/server/...`;
  - em `src/features/a/`: import de `@/features/b/...`;
  - em `src/routes/`: import de `@/routes/...`.
  E aceita `@/server/...` dentro de um `x.server.ts`.
- **C-06** Depois de `pnpm install`, `git config core.hooksPath` = `.githooks`. Commit com um
  segredo falso no stage é barrado pelo gitleaks; commit com erro de tipo é barrado pelo gate;
  commit limpo passa. Com gitleaks fora do PATH, o hook falha dizendo como instalar a 8.30.1.
