import { and, asc, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextDocument, TextInput, VariantDraft } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { textTable, user, word, wordOccurrence, wordStatusChange } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { deleteText, saveText } from '../texts/texts';
import { asInput, draft } from '../texts/texts.fixtures';
import { backfillWords } from './backfill';
import { linkedWordIds, readSentenceSources } from './sync';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

const sentence = (original: string, translation = '') => ({
  original,
  endsParagraph: false,
  translation,
  note: '',
  startMs: null,
  endMs: null,
});

const variant = (originals: string[], label = ''): VariantDraft => ({
  label,
  fullTranslation: '',
  audioFileId: null,
  sentences: originals.map((original) => sentence(original)),
});

const textOf = (originals: string[], overrides: Partial<TextInput> = {}) =>
  draft({ variants: [variant(originals)], ...overrides });

describe('palavras do texto (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'me');
  });

  async function save(input: TextInput, userId = me): Promise<TextDocument> {
    const result = await saveText(getDb(), userId, input);
    if (result.status !== 'saved') throw new Error(result.status);
    return result.text;
  }

  // Termo -> [vezes, frases] das ocorrências do usuário; palavra sem ocorrência vem com zeros.
  async function words(userId = me) {
    const rows = await getDb()
      .select({
        language: word.language,
        term: word.term,
        times: sql<number>`coalesce(sum(${wordOccurrence.times}), 0)::int`,
        sentences: sql<number>`count(${wordOccurrence.sentenceId})::int`,
      })
      .from(word)
      .leftJoin(wordOccurrence, eq(wordOccurrence.wordId, word.id))
      .where(eq(word.userId, userId))
      .groupBy(word.id)
      .orderBy(asc(word.language), asc(word.term));
    return Object.fromEntries(rows.map((row) => [`${row.language}:${row.term}`, [row.times, row.sentences]]));
  }

  async function wordId(term: string, userId = me) {
    const [row] = await getDb()
      .select({ id: word.id })
      .from(word)
      .where(and(eq(word.userId, userId), eq(word.term, term)));
    if (!row) throw new Error(`sem a palavra ${term}`);
    return row.id;
  }

  it('as frases e as palavras de um texto só se leem pela conta dona', async () => {
    const other = await createUser(getDb(), 'outra');
    const { id } = await save(textOf(['The dog.']));
    expect(await readSentenceSources(getDb(), me, id)).toHaveLength(1);
    expect(await linkedWordIds(getDb(), me, id)).toHaveLength(2);
    expect(await readSentenceSources(getDb(), other, id)).toEqual([]);
    expect(await linkedWordIds(getDb(), other, id)).toEqual([]);
  });

  it('grava as palavras ao salvar, com as repetições e uma vez as frases iguais', async () => {
    await save(
      draft({
        language: 'en',
        variants: [
          variant(['The dog saw the cat.', 'A dog’s day.'], 'um'),
          // A primeira é a mesma frase (D6): não conta de novo. A segunda difere na maiúscula e conta.
          variant(['The  dog saw the cat. ', 'the dog saw the cat.'], 'dois'),
        ],
      }),
    );

    expect(await words()).toEqual({
      'en:a': [1, 1],
      'en:cat': [2, 2],
      'en:day': [1, 1],
      'en:dog': [2, 2],
      "en:dog's": [1, 1],
      'en:saw': [2, 2],
      'en:the': [4, 2],
    });
  });

  it('a mesma palavra em dois textos é uma só, e é de cada usuário', async () => {
    await save(textOf(['Dog.'], { language: 'en' }));
    await save(textOf(['A dog.'], { language: 'en' }));
    const other = await createUser(getDb(), 'other');
    await save(textOf(['Dog.'], { language: 'en' }), other);

    expect(await words()).toEqual({ 'en:a': [1, 1], 'en:dog': [2, 2] });
    expect(await words(other)).toEqual({ 'en:dog': [1, 1] });
  });

  it('editar e apagar frases acerta as contas e remove só a palavra nunca mexida', async () => {
    const doc = await save(textOf(['Alpha beta beta.', 'Gamma delta.'], { language: 'en' }));
    const kept = await wordId('gamma');
    await getDb().update(word).set({ status: 'learning' }).where(eq(word.id, kept));

    const input = asInput(doc);
    const first = input.variants[0];
    const [sentenceOne] = first?.sentences ?? [];
    if (!first || !sentenceOne) throw new Error('sem frase');
    await save({ ...input, variants: [{ ...first, sentences: [{ ...sentenceOne, original: 'Alpha beta.' }] }] });

    // gamma fica sem texto, com o status; delta some.
    expect(await words()).toEqual({ 'en:alpha': [1, 1], 'en:beta': [1, 1], 'en:gamma': [0, 0] });
  });

  it('apagar um texto não leva a palavra que está em outro', async () => {
    const doc = await save(textOf(['Dog and cat.'], { language: 'en' }));
    await save(textOf(['A dog.'], { language: 'en' }));

    await deleteText(getDb(), me, doc.id);

    expect(await words()).toEqual({ 'en:a': [1, 1], 'en:dog': [1, 1] });
  });

  it('D4: fica quem tem status, significado, nota, base, formas ou histórico', async () => {
    const doc = await save(textOf(['one two three four five six seven eight nine.'], { language: 'en' }));
    const set = async (term: string, values: Partial<typeof word.$inferInsert>) =>
      getDb()
        .update(word)
        .set(values)
        .where(eq(word.id, await wordId(term)));
    await set('two', { status: 'ignored' });
    await set('three', { meaning: 'três' });
    await set('four', { note: 'nota' });
    await set('five', { baseWordId: await wordId('six') });
    const history = async (term: string, extra: Partial<typeof wordStatusChange.$inferInsert> = {}) =>
      getDb()
        .insert(wordStatusChange)
        .values({
          id: newId(),
          userId: me,
          wordId: await wordId(term),
          kind: 'status',
          fromStatus: 'known',
          toStatus: 'new',
          source: 'words',
          changedAt: new Date(),
          ...extra,
        });
    await history('seven');
    // `nine` aparece no histórico só como base de outra.
    await history('seven', { kind: 'ungroup', baseWordId: await wordId('nine') });

    expect(await deleteText(getDb(), me, doc.id)).toEqual({ status: 'ok' });

    expect(Object.keys(await words())).toEqual([
      'en:five',
      'en:four',
      'en:nine',
      'en:seven',
      'en:six',
      'en:three',
      'en:two',
    ]);
  });

  it('trocar o idioma troca as palavras, sem levar o status', async () => {
    const doc = await save(textOf(['Real taxi.'], { language: 'en' }));
    await getDb()
      .update(word)
      .set({ status: 'known' })
      .where(eq(word.id, await wordId('taxi')));

    await save(asInput(doc, { language: 'es' }));

    expect(await words()).toEqual({ 'en:taxi': [0, 0], 'es:real': [1, 1], 'es:taxi': [1, 1] });
    const rows = await getDb().select({ language: word.language, status: word.status }).from(word);
    expect(rows).toContainEqual({ language: 'es', status: 'new' });
    expect(rows).toContainEqual({ language: 'en', status: 'known' });
  });

  it('mudar só a tradução não relê as palavras', async () => {
    const doc = await save(textOf(['Dog.'], { language: 'en' }));
    // Marca: se as palavras fossem relidas, voltaria a 1.
    await getDb().update(wordOccurrence).set({ times: 9 }).where(eq(wordOccurrence.textId, doc.id));

    const input = asInput(doc);
    const [first] = input.variants;
    const [only] = first?.sentences ?? [];
    if (!first || !only) throw new Error('sem frase');
    await save({ ...input, variants: [{ ...first, sentences: [{ ...only, translation: 'cão' }] }] });

    expect(await words()).toEqual({ 'en:dog': [9, 1] });
  });

  it('carrega os textos de antes uma vez, sem mexer no texto', async () => {
    const doc = await save(textOf(['Dog and cat.'], { language: 'en' }));
    // Como um texto gravado antes do dicionário.
    await getDb().delete(wordOccurrence).where(eq(wordOccurrence.textId, doc.id));
    await getDb().delete(word).where(eq(word.userId, me));
    const before = new Date('2026-01-01T00:00:00Z');
    await getDb().update(textTable).set({ wordsSyncedAt: null, updatedAt: before }).where(eq(textTable.id, doc.id));

    expect(await backfillWords(getDb())).toBe(1);

    expect(await words()).toEqual({ 'en:and': [1, 1], 'en:cat': [1, 1], 'en:dog': [1, 1] });
    const [row] = await getDb().select().from(textTable).where(eq(textTable.id, doc.id));
    expect([row?.updatedAt, row?.revision]).toEqual([before, doc.revision]);
    expect(await backfillWords(getDb())).toBe(0);
  });

  describe('restrições', () => {
    const add = async (term: string, values: Partial<typeof word.$inferInsert> = {}, userId = me) => {
      const id = newId();
      await getDb()
        .insert(word)
        .values({ id, userId, language: 'en', term, ...values });
      return id;
    };
    // Cada recusa num savepoint: a transação do teste continua valendo depois dela.
    const refused = (run: (db: TestDb) => Promise<unknown>, constraint: string) =>
      expect(getDb().transaction((tx) => run(tx as unknown as TestDb))).rejects.toMatchObject({
        cause: { constraint },
      });

    it('uma palavra por usuário, idioma e termo', async () => {
      await add('dog');
      await add('dog', { language: 'es' });
      await add('dog', {}, await createUser(getDb(), 'other'));

      await refused(
        (db) => db.insert(word).values({ id: newId(), userId: me, language: 'en', term: 'dog' }),
        'word_user_id_language_term_unique',
      );
    });

    it('a base é do mesmo usuário e idioma, não é ela mesma nem uma forma, e não se apaga com formas', async () => {
      const base = await add('go');
      const form = await add('went', { baseWordId: base });
      const spanish = await add('ir', { language: 'es' });
      const foreign = await add('go', {}, await createUser(getDb(), 'other'));
      const under =
        (baseWordId: string, id = newId()) =>
        (db: TestDb) =>
          db.insert(word).values({ id, userId: me, language: 'en', term: 'gone', baseWordId });

      await refused(under(spanish), 'word_base_fk');
      await refused(under(foreign), 'word_base_fk');
      await refused(under(form), 'word_base_fk');
      const self = newId();
      await refused(under(self, self), 'word_base_not_self_check');
      // A base não pode virar forma enquanto tem formas.
      const other = await add('walk');
      await refused((db) => db.update(word).set({ baseWordId: other }).where(eq(word.id, base)), 'word_base_fk');
      await refused((db) => db.delete(word).where(eq(word.id, base)), 'word_base_fk');
    });

    it('palavra com histórico não se apaga; apagar o usuário leva tudo', async () => {
      const id = await add('dog');
      await getDb().insert(wordStatusChange).values({
        id: newId(),
        userId: me,
        wordId: id,
        kind: 'status',
        fromStatus: 'new',
        toStatus: 'known',
        source: 'words',
        changedAt: new Date(),
      });
      await refused((db) => db.delete(word).where(eq(word.id, id)), 'word_status_change_word_id_word_id_fk');

      await getDb().delete(user).where(eq(user.id, me));

      expect(await getDb().select().from(word).where(eq(word.userId, me))).toEqual([]);
    });
  });
});
