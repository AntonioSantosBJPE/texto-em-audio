# 0.4: Infra local

Porte: médio · Cumpre: arquitetura.md §2 (convenções), §3 (Storage), §6 (Segredos), §8 (Local)

## Objetivo

Ambiente local com Postgres (dev e teste) e Garage no `docker compose`, variáveis de ambiente
validadas na subida, Drizzle com a primeira migração e o `useTestDb` para os testes de banco.

## Fora

Login, sessão e middleware `authed` (0.7); upload e URLs assinadas (1.3); seed (0.8);
`drizzle-kit check` no gate (0.5); tabelas de produto (cada uma na sua entrega).

## Decisões

- Imagens: `postgres:18.7-alpine` e `dxflrs/garage:v2.6.0`, com tag fixa.
- Portas no host fora das comuns: Postgres dev `55440`, teste `55441`, Garage S3 `39000`.
  Dev com volume nomeado; teste em `tmpfs`.
- Driver `pg` (node-postgres) com `drizzle-orm/node-postgres`; `casing: 'snake_case'`.
  Schema em `src/server/db/schema/`, migrações SQL versionadas em `src/server/db/migrations/`.
- Primeira migração: as quatro tabelas do Better Auth (`user`, `session`, `account`,
  `verification`), geradas pelo CLI oficial (`auth generate`, pacote `auth`) a partir de uma
  configuração mínima do Better Auth (e-mail e senha, `disableSignUp`). A 0.7 completa a
  configuração sem recriar tabela. IDs: coluna `uuid`, valor UUID v7 gerado no app. O CLI só emite `uuid` com
  `generateId: "uuid"` (e põe `default gen_random_uuid()`); com função emite `text`. Decisão do dono: gerar
  o schema com `"uuid"`, remover os defaults (o id é sempre informado pelo app) e, em execução, usar
  `generateId: () => newId()`. `pnpm db:auth-schema` faz isso (também `timestamptz` e índices em `snake_case`).
- UUID v7 por `newId()` em `src/shared/lib/id.ts` (pacote `uuid`), usado no servidor e no
  cliente (eventos têm ID do cliente, §5).
- Env: `src/server/env.ts` valida com Zod na primeira importação; faltando ou inválida, o
  processo cai com a lista das variáveis. `.env.example` versionado, `.env` ignorado.
  Nesta entrega: `DATABASE_URL`, `TEST_DATABASE_URL`, `S3_ENDPOINT`, `S3_REGION`,
  `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `APP_URL`.
- `useTestDb()`: o projeto `db` do Vitest aplica as migrações uma vez no banco de teste
  (`globalSetup`); cada teste roda numa transação desfeita no fim. Banco de teste fora do ar
  → falha com "rode `pnpm db:up`".
- `pnpm storage:init` (idempotente): layout do nó, bucket, chave de acesso e CORS do bucket
  só para `APP_URL`; imprime as variáveis `S3_*` para o `.env` na primeira vez.

## Limites aceitos (registrados na verificação)

- O env só é validado no `vite serve` e na primeira importação de `env.ts`; o `start` atual
  (`vite preview`) não valida na subida. Resolver junto com o servidor de produção na 1.12.
- O Garage devolve `access-control-allow-origin: *` nas respostas de erro (sem dado); respostas
  com dado só trazem o header para `APP_URL`.
- `useTestDb` isola por transação: um `COMMIT` explícito ou uma segunda conexão escapam.
- `storage:init` imprime a chave secreta no terminal quando ela é nova ou não confere com o `.env`
  (uso local; não rodar com saída gravada).

## Versões (exatas, ≥ 7 dias em 09/12/2026)

| Pacote | Versão |
|---|---|
| drizzle-orm | 0.45.4 |
| drizzle-kit | 0.31.11 |
| pg | 8.23.1 |
| @types/pg | 8.23.1 |
| zod | 4.6.7 |
| uuid | 14.0.3 |
| better-auth | 1.7.29 |
| auth (CLI do Better Auth) | 1.7.29 |
| @aws-sdk/client-s3 | 3.1183.0 |

## Critérios

- **C-01** `pnpm db:up` sobe os três serviços saudáveis (healthcheck no compose);
  `pnpm db:down` derruba. Reiniciar o Postgres dev mantém os dados; o de teste volta vazio.
- **C-02** Sem `DATABASE_URL` (ou com URL inválida), `pnpm dev` e qualquer importação de
  `env.ts` falham com mensagem que nomeia a variável. Com `.env` copiado do exemplo e
  preenchido, `pnpm dev` sobe.
- **C-03** `pnpm db:migrate` aplica a migração no banco dev; rodar de novo não faz nada.
  As tabelas usam `snake_case` e `id uuid`.
- **C-04** `newId()` devolve UUID v7 válido e ordenável pelo tempo (teste unitário).
- **C-05** `useTestDb`: um teste insere um usuário e o vê; outro teste, depois, não o vê.
  Com o banco de teste parado, o teste falha com "rode `pnpm db:up`".
- **C-06** `pnpm storage:init` duas vezes seguidas termina sem erro. Depois dele: `PutObject`
  e `GetObject` com as credenciais funcionam, e um preflight `OPTIONS` com
  `Origin: <APP_URL>` recebe `Access-Control-Allow-Origin`, enquanto o de outra origem é recusado (403).
- **C-07** `pnpm gate` e `pnpm gate:all` verdes com o compose no ar, dentro do orçamento.
