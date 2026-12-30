import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextDocument, TextInput } from '@/domain/texts';
import { countFromTotals, countVocabulary, vocabularyOf } from '@/domain/words/count';
import { newId } from '@/shared/lib/id';
import type { ApplyWordOpInput } from '@/shared/words/schemas';
import { textTable, user, word, wordOccurrence } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { recordWordOp } from './apply';
import { readTextWords } from './read';
import { readVocabularyByText } from './vocabulary';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

// A transação do teste é uma conexão só: as leituras vão em fila.
const inSequence = <T>(tasks: (() => Promise<T>)[]) =>
  tasks.reduce<Promise<T[]>>(async (done, task) => [...(await done), await task()], Promise.resolve([]));

// Uma variante por lista de frases.
const textOf = (...variants: string[][]): TextInput =>
  draft({
    language: 'en',
    variants: variants.map((originals, index) => ({
      label: variants.length === 1 ? '' : `v${index}`,
      fullTranslation: '',
      audioFileId: null,
      sentences: originals.map((original) => ({
        original,
        endsParagraph: false,
        translation: '',
        note: '',
        startMs: null,
        endMs: null,
      })),
    })),
  });

describe('C-01: vocabulário por texto (banco)', () => {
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

  async function choose(body: object, userId = me) {
    const op = { ...body, id: newId(), at: new Date().toISOString(), source: 'words', language: 'en', userId };
    const result = await recordWordOp(getDb(), userId, op as ApplyWordOpInput);
    expect(result.status).toBe('applied');
  }
  const status = (terms: string[], value: string) => choose({ kind: 'status', terms, status: value });
  const group = (term: string, baseTerm: string) => choose({ kind: 'group', term, baseTerm });

  const read = async (userId = me) =>
    new Map((await readVocabularyByText(getDb(), userId)).map(({ textId, ...totals }) => [textId, totals] as const));

  // O que o Detalhe mostra para o texto, pelas palavras dele.
  async function detailCount(textId: string) {
    const result = await readTextWords(getDb(), me, textId);
    if (result.status !== 'found') throw new Error(result.status);
    return countVocabulary(vocabularyOf(result.words));
  }

  it('conta como o Detalhe: grupo uma vez, base fora do texto, ignoradas fora e todas as variantes', async () => {
    const both = await save(textOf(['Go went cat.']));
    const onlyForm = await save(textOf(['Gone dog dog.']));
    const variants = await save(textOf(['Sun moon.'], ['Moon star sea.']));
    const onlyIgnored = await save(textOf(['Um uh.']));
    const empty = await save(textOf([]));
    await group('went', 'go');
    await group('gone', 'go');
    await status(['go'], 'known');
    await status(['moon'], 'known');
    await status(['star'], 'learning');
    await status(['sea', 'um', 'uh'], 'ignored');

    const totals = await read();

    expect(totals.get(both.id)).toEqual({ known: 1, learning: 0, new: 1 });
    expect(totals.get(onlyForm.id)).toEqual({ known: 1, learning: 0, new: 1 });
    expect(totals.get(variants.id)).toEqual({ known: 1, learning: 1, new: 1 });
    expect(totals.has(onlyIgnored.id)).toBe(false);
    expect(totals.has(empty.id)).toBe(false);
    const texts = [both, onlyForm, variants, onlyIgnored, empty];
    const details = await inSequence(texts.map((text) => () => detailCount(text.id)));
    for (const [index, { known, learning, new: fresh, total, percent }] of details.entries()) {
      const row = totals.get(texts[index]?.id ?? '');
      const shown = row === undefined ? null : countFromTotals(row);
      expect(shown === null ? 0 : shown.total).toBe(total);
      expect(shown === null ? null : shown.percent).toBe(percent);
      if (row !== undefined) expect(row).toEqual({ known, learning, new: fresh });
    }
  });

  it('palavra de outra conta ligada a um texto meu não entra na conta', async () => {
    const other = await createUser(getDb(), 'other');
    const mine = await save(textOf(['Dog.']));
    await save(textOf(['Cat.']), other);
    const [occurrence] = await getDb().select().from(wordOccurrence).where(eq(wordOccurrence.textId, mine.id));
    const [theirs] = await getDb().select().from(word).where(eq(word.userId, other));
    if (occurrence === undefined || theirs === undefined) throw new Error('sem massa');
    await getDb()
      .insert(wordOccurrence)
      .values({ ...occurrence, wordId: theirs.id });

    expect((await read()).get(mine.id)).toEqual({ known: 0, learning: 0, new: 1 });
  });

  it('arquivado fica fora', async () => {
    const kept = await save(textOf(['Dog.']));
    const archived = await save(textOf(['Cat.']));
    await getDb().update(textTable).set({ archivedAt: new Date() }).where(eq(textTable.id, archived.id));

    expect([...(await read()).keys()]).toEqual([kept.id]);
  });

  it('cada conta vê só os próprios textos, com o próprio status', async () => {
    const other = await createUser(getDb(), 'other');
    const mine = await save(textOf(['Dog.']));
    const theirs = await save(textOf(['Dog cat.']), other);
    await status(['dog'], 'known');

    expect([...(await read())]).toEqual([[mine.id, { known: 1, learning: 0, new: 0 }]]);
    expect([...(await read(other))]).toEqual([[theirs.id, { known: 0, learning: 0, new: 2 }]]);
  });
});
