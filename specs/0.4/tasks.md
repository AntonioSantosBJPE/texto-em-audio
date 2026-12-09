# 0.4: tarefas

Spec: [spec.md](spec.md). Implementador: Sonnet, um commit por tarefa.
Verificação: Sonnet em contexto novo, ao final.

- [x] **T01** `compose.yaml` (Postgres dev e teste, Garage com `infra/garage/garage.toml`),
  healthchecks, scripts `db:up` e `db:down`.
  · feito quando: os três serviços sobem saudáveis e o teste volta vazio · prova: C-01
- [x] **T02** `src/server/env.ts` (Zod), `.env.example`, `.env` no `.gitignore`, carga do `.env`
  no `dev`; `newId()` em `src/shared/lib/id.ts` com teste.
  · feito quando: env faltando derruba a subida com o nome da variável · prova: C-02, C-04
- [x] **T03** Drizzle: `drizzle.config.ts`, cliente em `src/server/db/`, configuração mínima do
  Better Auth, schema gerado pelo CLI, migração inicial, scripts `db:generate` e `db:migrate`.
  · feito quando: a migração aplica e é idempotente · prova: C-03
- [x] **T04** `useTestDb()` e `globalSetup` do projeto `db`; teste de banco de prova.
  · feito quando: isolamento por transação e mensagem com banco parado · prova: C-05
- [x] **T05** `pnpm storage:init` (idempotente) com CORS.
  · feito quando: put/get e preflight se comportam como no critério · prova: C-06, C-07

## Checagens

| Critério | Prova | Estado |
|---|---|---|
| C-01 | `pnpm db:up`; `docker compose ps`; reinício dos bancos | ok |
| C-02 | `pnpm dev` sem `DATABASE_URL` | ok |
| C-03 | `pnpm db:migrate` duas vezes; `\d user` | ok |
| C-04 | `pnpm test:unit` (id) | ok |
| C-05 | `pnpm test:db`; com o teste parado; insert sem `id` falha (23502) | ok |
| C-06 | `storage:init` duas vezes (também do zero); put/get; `curl -X OPTIONS`. Origem não permitida recebe 403 "CORS request is not allowed" (o Garage põe `access-control-allow-origin: *` em toda resposta de erro) | ok |
| C-07 | `pnpm gate` e `pnpm gate:all` | ok |

## Despachos

- 2026-12-09: T01–T05 ao implementador (Sonnet)

## Estado

T01–T05 feitas (gate 1,6 s; gate:all 1,7 s). Contêineres no ar para a verificação.
