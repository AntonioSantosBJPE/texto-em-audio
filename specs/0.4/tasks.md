# 0.4: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [ ] **T01** `compose.yaml` (Postgres dev e teste, Garage com `infra/garage/garage.toml`),
  healthchecks, scripts `db:up` e `db:down`.
  · feito quando: os três serviços sobem saudáveis e o teste volta vazio · prova: C-01
- [ ] **T02** `src/server/env.ts` (Zod), `.env.example`, `.env` no `.gitignore`, carga do `.env`
  no `dev`; `newId()` em `src/shared/lib/id.ts` com teste.
  · feito quando: env faltando derruba a subida com o nome da variável · prova: C-02, C-04
- [ ] **T03** Drizzle: `drizzle.config.ts`, cliente em `src/server/db/`, configuração mínima do
  Better Auth, schema gerado pelo CLI, migração inicial, scripts `db:generate` e `db:migrate`.
  · feito quando: a migração aplica e é idempotente · prova: C-03
- [ ] **T04** `useTestDb()` e `globalSetup` do projeto `db`; teste de banco de prova.
  · feito quando: isolamento por transação e mensagem com banco parado · prova: C-05
- [ ] **T05** `pnpm storage:init` (idempotente) com CORS.
  · feito quando: put/get e preflight se comportam como no critério · prova: C-06, C-07

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `pnpm db:up`; `docker compose ps`; reinício dos bancos | pendente |
| C-02 | `pnpm dev` sem `DATABASE_URL` | pendente |
| C-03 | `pnpm db:migrate` duas vezes; `\d user` | pendente |
| C-04 | `pnpm test:unit` (id) | pendente |
| C-05 | `pnpm test:db`; com o teste parado | pendente |
| C-06 | `storage:init` duas vezes; put/get; `curl -X OPTIONS` | pendente |
| C-07 | `pnpm gate` e `pnpm gate:all` | pendente |

## Despachos

- 2026-12-09: T01–T05 ao implementador (Sonnet)
