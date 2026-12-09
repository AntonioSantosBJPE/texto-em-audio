import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import * as schema from './schema';

type Connected = ReturnType<typeof drizzle<typeof schema, PoolClient>>;

// O `transaction` do Drizzle sobre uma conexão dá BEGIN/COMMIT e confirmaria a transação do teste. Aqui ele vira
// SAVEPOINT: o código do app (que usa `db.transaction`) roda igual, falha desfaz só o que ele fez e o teste
// continua desfeito no fim.
function connect(client: PoolClient): Connected {
  const db = drizzle(client, { schema, casing: 'snake_case' });
  let depth = 0;
  const savepointTransaction = async <T>(run: (tx: Connected) => Promise<T>): Promise<T> => {
    const name = `test_sp_${depth++}`;
    await client.query(`savepoint ${name}`);
    try {
      const result = await run(db);
      await client.query(`release savepoint ${name}`);
      return result;
    } catch (error) {
      await client.query(`rollback to savepoint ${name}`);
      throw error;
    } finally {
      depth--;
    }
  };
  db.transaction = savepointTransaction as unknown as Connected['transaction'];
  return db;
}
export type TestDb = Connected;

// Cada teste roda numa transação desfeita no fim: nada vaza para o teste seguinte.
export function useTestDb(): () => TestDb {
  let pool: Pool;
  let client: PoolClient;
  let db: TestDb;

  beforeAll(() => {
    pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
  });
  beforeEach(async () => {
    client = await pool.connect();
    await client.query('begin');
    db = connect(client);
  });
  afterEach(async () => {
    try {
      await client.query('rollback');
    } finally {
      client.release();
    }
  });
  afterAll(async () => {
    await pool.end();
  });

  return () => db;
}
