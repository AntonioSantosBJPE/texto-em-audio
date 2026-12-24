import { existsSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as schema from '../src/server/db/schema';
import { backfillWords } from '../src/server/words/backfill';

if (existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL: faltando (veja .env.example)');

const pool = new Pool({ connectionString: url });
const countApplied = async () => {
  const exists = await pool.query("select to_regclass('drizzle.__drizzle_migrations') as t");
  if (exists.rows[0]?.t === null) return 0;
  const result = await pool.query('select count(*)::int as n from drizzle.__drizzle_migrations');
  return Number(result.rows[0]?.n ?? 0);
};

const before = await countApplied();
await migrate(drizzle(pool), { migrationsFolder: 'src/server/db/migrations' });
const applied = (await countApplied()) - before;
// Textos de antes do dicionário (spec 2.2, D3): carregados uma vez, aqui, junto da implantação.
const loaded = await backfillWords(drizzle(pool, { schema, casing: 'snake_case' }));
await pool.end();
process.stdout.write(applied === 0 ? 'nenhuma migração pendente\n' : `${applied} migração(ões) aplicada(s)\n`);
if (loaded > 0) process.stdout.write(`palavras extraídas de ${loaded} texto(s)\n`);
