import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { type Auth, createAuth } from '../auth/create-auth';
import { listTexts } from '../texts/texts';
import { account, textTable, textVariant, user } from './schema';
import { seedAccount } from './seed';
import { seedTexts } from './seed-texts';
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

describe('seedTexts', () => {
  const getDb = useTestDb();
  let userId: string;
  beforeEach(async () => {
    userId = newId();
    await getDb()
      .insert(user)
      .values({ id: userId, name: 'seed', email: `seed-${userId}@exemplo.com` });
  });

  it('cria 3 textos fictícios em fases diferentes, um com duas variantes, e não duplica na segunda rodada', async () => {
    expect(await seedTexts(getDb(), userId)).toEqual({ created: 3, existing: 0 });
    expect(await seedTexts(getDb(), userId)).toEqual({ created: 0, existing: 3 });
    const texts = await listTexts(getDb(), userId);
    expect(texts.map((text) => [text.number, text.phase]).sort()).toEqual([
      [1, 'new'],
      [2, 'practicing'],
      [3, 'mastering'],
    ]);
    expect(texts.every((text) => text.sentenceCount > 0 && text.tags.includes('exemplo'))).toBe(true);
    const variants = await getDb().select().from(textVariant);
    expect(variants.filter((variant) => variant.label !== '').map((variant) => variant.label)).toEqual([
      'Sem contrações',
      'Com contrações',
    ]);
    expect(await getDb().select().from(textVariant)).toHaveLength(4);
  });

  it('um texto já presente é pulado e os outros entram', async () => {
    await seedTexts(getDb(), userId);
    await getDb().delete(textTable).where(eq(textTable.title, 'The Lost Key'));
    expect(await seedTexts(getDb(), userId)).toEqual({ created: 1, existing: 2 });
    expect(await listTexts(getDb(), userId)).toHaveLength(3);
  });
});
