import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { card, user, word, wordStatusChange } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { recordWordOp } from './apply';
import { readWordDetail, readWordSentences } from './detail';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

const sentences = (...originals: string[]) =>
  draft().variants.map((variant) => ({
    ...variant,
    sentences: originals.map((original) => ({
      original,
      endsParagraph: false,
      translation: `t ${original}`,
      note: '',
      startMs: null,
      endMs: null,
    })),
  }));

describe('detalhe da palavra (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function save(userId: string, input: TextInput) {
    const result = await saveText(getDb(), userId, input);
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result.text;
  }

  async function wordId(userId: string, term: string) {
    const [row] = await getDb()
      .select({ id: word.id })
      .from(word)
      .where(and(eq(word.userId, userId), eq(word.term, term)));
    if (!row) throw new Error(`sem a palavra ${term}`);
    return row.id;
  }

  // Põe `form` sob `base`, com o evento que o servidor gravaria.
  async function group(userId: string, form: string, base: string) {
    const [formId, baseId] = [await wordId(userId, form), await wordId(userId, base)];
    await getDb().update(word).set({ baseWordId: baseId }).where(eq(word.id, formId));
    await getDb()
      .insert(wordStatusChange)
      .values({
        id: newId(),
        userId,
        wordId: formId,
        kind: 'group',
        fromStatus: 'new',
        toStatus: 'new',
        baseWordId: baseId,
        source: 'words',
        changedAt: new Date('2026-12-03T12:00:00Z'),
      });
  }

  const found = async (userId: string, term: string) => {
    const detail = await readWordDetail(getDb(), userId, 'en', term);
    if (detail.status !== 'found') throw new Error('esperava found');
    return detail;
  };

  it('o que entrou numa só escolha fica por ordem alfabética no histórico, não na ordem da gravação', async () => {
    await save(me, draft({ variants: sentences('Cat going went gone goes.') }));
    const run = async (term: string, baseTerm: string, at: string) => {
      const op = {
        kind: 'group',
        term,
        baseTerm,
        id: newId(),
        at,
        source: 'words',
        language: 'en',
        userId: me,
      } as const;
      expect((await recordWordOp(getDb(), me, op)).status).toBe('applied');
    };
    for (const term of ['went', 'gone', 'goes']) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      await run(term, 'going', '2026-12-01T12:00:00.000Z');
    }
    // Leva a base e as três formas: quatro eventos da mesma escolha.
    await run('going', 'cat', '2026-12-02T12:00:00.000Z');

    expect((await found(me, 'cat')).history.map((event) => event.term)).toEqual(['goes', 'going', 'gone', 'went']);
  });

  it('a base soma textos e frases dela e das formas, sem contar a frase duas vezes; a forma conta só as dela', async () => {
    await save(me, draft({ title: 'Um', variants: sentences('I am here.', 'Be am.', 'You are.') }));
    await save(me, draft({ title: 'Dois', variants: sentences('Be nice.') }));
    await group(me, 'am', 'be');

    const be = await found(me, 'be');
    expect({ texts: be.texts, sentences: be.sentences }).toEqual({ texts: 2, sentences: 3 });
    expect(be.forms.map((form) => [form.term, form.baseTerm])).toEqual([['am', 'be']]);
    expect(be.history).toMatchObject([{ kind: 'group', term: 'am', baseTerm: 'be', source: 'words' }]);

    const am = await found(me, 'am');
    expect(am.word.baseTerm).toBe('be');
    expect({ texts: am.texts, sentences: am.sentences }).toEqual({ texts: 1, sentences: 2 });
    expect(am.history).toMatchObject([{ kind: 'group', term: 'am' }]);

    const page = await readWordSentences(getDb(), me, 'en', 'be', 1);
    expect(page.total).toBe(3);
    expect(page.items.map((item) => item.original)).toEqual(['I am here.', 'Be am.', 'Be nice.']);
  });

  it('5 frases por página, na ordem dos textos, com card marcado só na frase que o tem', async () => {
    const text = await save(me, draft({ variants: sentences(...[1, 2, 3, 4, 5, 6].map((n) => `Cat number ${n}.`)) }));
    const first = text.variants[0]?.sentences[0];
    if (!first?.id) throw new Error('sem frase');
    await getDb().insert(card).values({ id: newId(), userId: me, sentenceId: first.id, kind: 'listening' });

    const one = await readWordSentences(getDb(), me, 'en', 'cat', 1);
    const two = await readWordSentences(getDb(), me, 'en', 'cat', 2);
    expect(one.total).toBe(6);
    expect(one.items).toHaveLength(5);
    expect(two.items.map((item) => item.original)).toEqual(['Cat number 6.']);
    expect(one.items.map((item) => item.inCards)).toEqual([true, false, false, false, false]);
    expect(one.items[0]).toMatchObject({
      translation: 't Cat number 1.',
      translationLanguage: 'pt-BR',
      hasAudio: false,
    });
  });

  it('C-09: palavra de outra conta não existe para mim, nem as frases dela', async () => {
    await save(other, draft({ variants: sentences('Secret zebra.') }));
    expect(await readWordDetail(getDb(), me, 'en', 'zebra')).toEqual({ status: 'not-found' });
    expect(await readWordSentences(getDb(), me, 'en', 'zebra', 1)).toEqual({ total: 0, items: [] });
    // A mesma palavra nas duas contas: cada uma vê só a sua.
    await save(me, draft({ variants: sentences('My zebra.') }));
    const mine = await readWordSentences(getDb(), me, 'en', 'zebra', 1);
    expect(mine.items.map((item) => item.original)).toEqual(['My zebra.']);
    expect((await found(me, 'zebra')).sentences).toBe(1);
  });
});
