import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

// Roda uma vez antes do projeto `db`: confere o banco de teste e aplica as migrações (idempotente).
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL: faltando (veja .env.example)');
  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 3000 });
  try {
    await pool.query('select 1');
  } catch (cause) {
    await pool.end().catch(() => undefined);
    throw new Error('Banco de teste fora do ar: rode `pnpm db:up`.', { cause });
  }
  await migrate(drizzle(pool), { migrationsFolder: 'src/server/db/migrations' });
  await pool.end();
}
