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

  it('transaction do app roda dentro do teste: o que confirma continua desfeito no fim, a falha desfaz só o seu trecho', async () => {
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.insert(user).values({ id: newId(), name: 'C', email: 'c@example.com' });
    });
    await expect(
      db.transaction(async (tx) => {
        await tx.insert(user).values({ id: newId(), name: 'D', email: 'd@example.com' });
        throw new Error('falha');
      }),
    ).rejects.toThrow('falha');
    const rows = await db.select().from(user);
    expect(rows.map((row) => row.email)).toEqual(['c@example.com']);
  });

  it('o que um transaction do teste anterior confirmou não vaza', async () => {
    expect(await getDb().select().from(user)).toEqual([]);
  });
});
