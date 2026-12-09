import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import * as schema from './schema';

const connect = (client: PoolClient) => drizzle(client, { schema, casing: 'snake_case' });
export type TestDb = ReturnType<typeof connect>;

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
