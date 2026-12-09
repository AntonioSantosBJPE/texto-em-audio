import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { user } from './schema';
import { useTestDb } from './test-db';

const email = 'a@example.com';

describe('useTestDb', () => {
  const getDb = useTestDb();

  it('insere um usuário e o vê dentro do teste', async () => {
    const db = getDb();
    await db.insert(user).values({ id: newId(), name: 'A', email });
    const rows = await db.select().from(user);
    expect(rows.map((row) => row.email)).toEqual([email]);
  });

  it('não vê o usuário do teste anterior', async () => {
    const rows = await getDb().select().from(user);
    expect(rows).toEqual([]);
  });

  it('rejeita insert sem id: o banco não tem default', async () => {
    const insert = getDb().execute(sql`insert into "user" (name, email) values ('B', 'b@example.com')`);
    // 23502 = not_null_violation; o erro do pg vem em `cause`.
    await expect(insert).rejects.toMatchObject({ cause: { code: '23502', column: 'id' } });
  });
});
