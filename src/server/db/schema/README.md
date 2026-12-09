`auth.ts` vem de `pnpm db:auth-schema`: o CLI gera com `generateId: "uuid"` e o script remove os `default(gen_random_uuid())`
(o id é sempre do app, UUID v7), troca `timestamp` por `timestamptz` e põe os índices em `snake_case`. Não edite à mão.
