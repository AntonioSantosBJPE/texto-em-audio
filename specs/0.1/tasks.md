# 0.1: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [x] **T01** Ambiente fixo: `package.json` (privado, `type: module`, `engines`,
  `packageManager`), `.nvmrc`, `pnpm-workspace.yaml`, `.gitignore`.
  · feito quando: install congelado passa e pacote novo é recusado · prova: C-01, C-02
- [x] **T02** TanStack Start mínimo: `vite.config.ts`, `src/router.tsx`,
  `src/routes/__root.tsx` (`lang="pt-BR"`), `src/routes/index.tsx` (título provisório),
  `routeTree.gen.ts` versionado; scripts `dev`, `build`, `start`.
  · feito quando: SSR e build respondem · prova: C-03 (`curl` no dev e no start)
- [x] **T03** TypeScript estrito: `tsconfig.json` com as flags de C-04, script `typecheck`.
  · feito quando: typecheck passa e a prova negativa falha · prova: C-04
- [x] **T04** Biome: `biome.json` (2 espaços, aspas simples, 120 col.), scripts `lint` e `format`.
  · feito quando: lint passa e a prova negativa falha · prova: C-05
- [x] **T05** Pastas e alias: pastas da seção 1 com `.gitkeep`, alias `@/`.
  · feito quando: `ls` mostra as pastas e o alias resolve em Vite, TS e Vitest · prova: C-07
- [x] **T06** Vitest em 3 camadas: `vitest.config.ts` com os projetos; `formatDuration(ms)`
  em `shared/lib` com teste unitário (0, 65000 → "1:05", horas); teste DOM da página inicial.
  · feito quando: `pnpm test` passa e cada projeto lista só sua camada · prova: C-06

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `pnpm install --frozen-lockfile` + busca por `^`/`~` no package.json | ok |
| C-02 | `pnpm add -D vite@8.4.2` recusado | ok |
| C-03 | `curl -s localhost:<porta>/` contém o título (dev e start) | ok |
| C-04 | `pnpm typecheck` verde; prova negativa vermelha | ok |
| C-05 | `pnpm lint` verde; prova negativa vermelha | ok |
| C-06 | `pnpm test`; `vitest list --project unit/dom/db` | ok |
| C-07 | `ls src/...`; teste importando via `@/` | ok |

## Despachos

- 2026-12-09: T01–T06 ao implementador (Sonnet)
