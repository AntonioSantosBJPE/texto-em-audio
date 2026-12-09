# 0.1: Projeto base

Porte: médio · Cumpre: arquitetura.md §1 (forma, pastas, testes), §6 (dependências), §8 (versões fixas)

## Objetivo

Esqueleto do app TanStack Start rodando com TypeScript estrito, Biome, Vitest em 3 camadas,
pnpm protegido contra pacote recém-publicado e as pastas da seção 1. Sem tela de produto.

## Fora

Gate e scripts de fronteira (0.2), CLAUDE.md e regras (0.3), docker compose, Drizzle e env (0.4),
Tailwind, shadcn e tema (0.6), TanStack Query e Form (1.1), Playwright (0.8).

## Decisões

- Formatação do Biome: 2 espaços, aspas simples, ponto e vírgula, linha de 120 colunas.
- `routeTree.gen.ts` versionado e fora do Biome.
- Node: `.nvmrc` = `24`, `engines.node` = `>=24 <25`; a versão exata vem da imagem `node:24-slim`.
- Sem `@testing-library/jest-dom`: asserções com Testing Library e `expect` puro.
- O projeto `db` do Vitest fica configurado sem testes; a prova real vem na 0.4 (`useTestDb`).
- Testes iniciais reais: `formatDuration(ms)` em `shared/lib` (unitário) e página inicial provisória (DOM).
- Skills de agente que vêm dentro dos pacotes (`@tanstack/react-router`, `@tanstack/react-start`) ficam negadas
  (`permissions.<pacote>.skills: false` no `pnpm-workspace.yaml`); regras e skills dos agentes vivem só em `.claude/`.
- `start` é `vite preview` nesta entrega; o servidor de produção é decidido na 1.12 (favorito: preset Node do Nitro).

## Versões (exatas, todas com ≥ 7 dias em 09/12/2026)

| Pacote | Versão |
|---|---|
| pnpm (`packageManager`) | 12.25.1 |
| @tanstack/react-start | 1.170.0 |
| @tanstack/react-router | 1.170.46 |
| react, react-dom | 19.3.1 |
| vite | 8.4.0 |
| @vitejs/plugin-react | 6.3.0 |
| typescript | 7.0.2 |
| @biomejs/biome | 2.6.9 |
| vitest | 5.1.2 |
| happy-dom | 21.0.4 |
| @testing-library/react | 16.3.3 |
| @testing-library/dom | 10.4.2 |
| @types/react | 19.3.3 |
| @types/react-dom | 19.3.0 |
| @types/node | 24.19.4 |

## Critérios

- **C-01** `pnpm install --frozen-lockfile` passa com Node 24 e pnpm 12.25.1; nenhuma versão
  no `package.json` usa `^`, `~` ou intervalo. `.nvmrc` = `24`, `engines.node` = `>=24 <25`.
- **C-02** `pnpm-workspace.yaml` tem `minimumReleaseAge: 10080`, `strictDepBuilds: true` e
  `allowBuilds` explícito (cada pacote com script de build listado como permitido ou negado).
  Prova: `pnpm add -D vite@8.4.2` é recusado por idade.
- **C-03** `pnpm dev` serve `/` com HTML do servidor (SSR) contendo "Texto em Áudio" e
  `<html lang="pt-BR">`; `pnpm build` passa e `pnpm start` responde 200 em `/`.
- **C-04** `pnpm typecheck` passa com `strict`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch` e
  `verbatimModuleSyntax`. Prova: acesso `lista[0].campo` sem checagem falha no typecheck.
- **C-05** `pnpm lint` (`biome check --error-on-warnings`) passa; a11y recomendada,
  `noConsole` e `noAwaitInLoops` como erro; `routeTree.gen.ts` e `design/` fora.
  Prova: um `console.log` temporário faz o lint falhar.
- **C-06** Vitest com 3 projetos: `unit` (node, `src/**/*.test.ts`), `dom` (happy-dom,
  `src/**/*.dom.test.tsx`), `db` (node, `src/**/*.db.test.ts`, vazio até a 0.4).
  Scripts `test`, `test:unit`, `test:dom`, `test:db`. Prova: `vitest list --project <p>`
  mostra só os arquivos daquela camada.
- **C-07** As pastas da seção 1 existem (`routes`, `features`, `domain`, `server`,
  `shared/ui`, `shared/components`, `shared/audio`, `shared/lib`); o alias `@/` aponta
  para `src/` no Vite, no TypeScript e no Vitest e é usado em pelo menos um teste.

## Hipóteses a confirmar na implementação

- Nomes `allowBuilds` e `strictDepBuilds` no pnpm 12 (o task-door já usa `allowBuilds`).
- Comando de `start` gerado pelo build do Start 1.170.
