import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Auth, createAuth } from '../auth/create-auth';
import { account, user } from './schema';
import { seedAccount } from './seed';
import { useTestDb } from './test-db';

const PASSWORD = 'uma frase de teste longa';

describe('seedAccount', () => {
  const getDb = useTestDb();
  let auth: Auth;
  beforeEach(() => {
    auth = createAuth({ db: getDb(), secret: 'x'.repeat(32), appUrl: 'http://localhost:5173', secureCookies: false });
  });

  it('cria a conta uma vez e não duplica na segunda rodada', async () => {
    expect(await seedAccount(auth, { email: 'Seed@Exemplo.com', password: PASSWORD })).toBe('criada');
    expect(await seedAccount(auth, { email: 'seed@exemplo.com', password: PASSWORD })).toBe('existente');
    const users = await getDb().select().from(user);
    expect(users.map((row) => row.email)).toEqual(['seed@exemplo.com']);
    expect(
      await getDb()
        .select()
        .from(account)
        .where(eq(account.userId, users[0]?.id ?? '')),
    ).toHaveLength(1);
  });

  it('a conta semeada entra com a senha dada', async () => {
    await seedAccount(auth, { email: 'seed@exemplo.com', password: PASSWORD });
    const ctx = await auth.$context;
    const found = await ctx.internalAdapter.findUserByEmail('seed@exemplo.com', { includeAccounts: true });
    const hash = found?.accounts.find((row) => row.providerId === 'credential')?.password ?? '';
    expect(await ctx.password.verify({ hash, password: PASSWORD })).toBe(true);
    expect(await ctx.password.verify({ hash, password: 'outra frase qualquer' })).toBe(false);
  });
});
