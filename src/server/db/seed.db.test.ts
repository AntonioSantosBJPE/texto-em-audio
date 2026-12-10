import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { type Auth, createAuth } from '../auth/create-auth';
import { listTexts } from '../texts/texts';
import { account, sentence, textTable, textVariant, user } from './schema';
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

  it('cria 5 textos fictícios (um incompleto e um arquivado), um com duas variantes, e não duplica na segunda rodada', async () => {
    expect(await seedTexts(getDb(), userId)).toEqual({ created: 5, existing: 0 });
    expect(await seedTexts(getDb(), userId)).toEqual({ created: 0, existing: 5 });
    const texts = await listTexts(getDb(), userId);
    expect(texts.map((text) => [text.number, text.phase]).sort()).toEqual([
      [1, 'new'],
      [2, 'practicing'],
      [3, 'mastering'],
      [4, 'new'],
      [5, 'mastering'],
    ]);
    expect(texts.every((text) => text.tags.includes('exemplo'))).toBe(true);
    expect(texts.filter((text) => text.incompleteReason === 'sentences').map((text) => text.title)).toEqual([
      'The Night Market',
    ]);
    expect(texts.filter((text) => text.archived).map((text) => text.title)).toEqual(['A Quiet Harbor']);
    const variants = await getDb().select().from(textVariant);
    expect(variants.filter((variant) => variant.label !== '').map((variant) => variant.label)).toEqual([
      'Sem contrações',
      'Com contrações',
    ]);
    expect(await getDb().select().from(textVariant)).toHaveLength(6);
  });

  it('traz um texto totalmente traduzido, um pela metade e um sem nada, e a segunda rodada não muda isso', async () => {
    await seedTexts(getDb(), userId);
    await seedTexts(getDb(), userId);
    const rows = await getDb()
      .select({
        title: textTable.title,
        full: textVariant.fullTranslation,
        translation: sentence.translation,
        note: sentence.note,
      })
      .from(sentence)
      .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
      .innerJoin(textTable, eq(textTable.id, textVariant.textId));
    const of = (title: string) => rows.filter((row) => row.title === title);
    expect(of('The Corner Bakery')).toHaveLength(4);
    expect(of('The Corner Bakery').every((row) => row.translation !== '' && row.full !== '')).toBe(true);
    expect(of('The Corner Bakery').some((row) => row.note.includes('\n'))).toBe(true);
    const half = of('A Rainy Saturday').filter((row) => row.full !== '');
    expect(half.filter((row) => row.translation !== '')).toHaveLength(2);
    expect(half.filter((row) => row.translation === '')).toHaveLength(2);
    expect(of('The Lost Key').every((row) => row.translation === '' && row.note === '' && row.full === '')).toBe(true);
  });

  it('um texto já presente é pulado e os outros entram', async () => {
    await seedTexts(getDb(), userId);
    await getDb().delete(textTable).where(eq(textTable.title, 'The Lost Key'));
    expect(await seedTexts(getDb(), userId)).toEqual({ created: 1, existing: 4 });
    expect(await listTexts(getDb(), userId)).toHaveLength(5);
  });
});
