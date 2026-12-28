import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { addCards } from '../cards/cards';
import { sentence as sentenceTable, user, word } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { readTriage } from './triage';

const sentence = (original: string, translation = '') => ({
  original,
  endsParagraph: false,
  translation,
  note: '',
  startMs: null,
  endMs: null,
});
const variant = (label: string, ...sentences: ReturnType<typeof sentence>[]) => ({
  audioFileId: null,
  label,
  fullTranslation: '',
  sentences,
});

describe('itens da triagem (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  beforeEach(async () => {
    [me, other] = [newId(), newId()];
    for (const id of [me, other]) {
      // biome-ignore lint/performance/noAwaitInLoops: um cliente só
      await getDb()
        .insert(user)
        .values({ id, name: id, email: `${id}@exemplo.com` });
    }
  });

  async function save(userId: string, overrides: Partial<TextInput>) {
    const result = await saveText(getDb(), userId, draft(overrides));
    if (result.status !== 'saved') throw new Error(result.status);
    return result.text;
  }
  async function items(userId: string, textId: string) {
    const result = await readTriage(getDb(), userId, textId);
    if (result.status !== 'found') throw new Error(result.status);
    return result.items;
  }
  const idOf = async (term: string) =>
    (
      await getDb()
        .select({ id: word.id })
        .from(word)
        .where(and(eq(word.userId, me), eq(word.term, term)))
    )[0]?.id ?? '';

  it('um item por palavra, na ordem da primeira aparição, com a frase, o trecho e as vezes sem repetir frase', async () => {
    const text = await save(me, {
      title: 'Grant',
      variants: [
        variant('a', sentence('I am Oliver.', 'Eu sou o Oliver.'), sentence('Am I?')),
        variant('b', sentence('I am Oliver.'), sentence('He met Oliver.')),
      ],
    });
    const found = await readTriage(getDb(), me, text.id);
    expect(found).toMatchObject({ status: 'found', title: 'Grant', language: 'en', translationLanguage: 'pt-BR' });
    const list = await items(me, text.id);
    expect(list.map((item) => [item.term, item.times])).toEqual([
      ['i', 2],
      ['am', 2],
      ['oliver', 2],
      ['he', 1],
      ['met', 1],
    ]);
    const am = list[1];
    expect(am?.sentence.original).toBe('I am Oliver.');
    expect(am?.sentence.translation).toBe('Eu sou o Oliver.');
    expect(am?.sentence.hasAudio).toBe(false);
    expect(am?.sentence.original.slice(am.start, am.end)).toBe('am');
    // D17 e D18.
    expect(am?.suggestBase).toBe('be');
    expect(list[2]?.suggestIgnore).toBe(true);
    expect(list[0]?.suggestIgnore).toBe(false);
  });

  it('diz quais frases do texto já estão nos cards, também as que nenhum item mostra (spec 4.7, D4)', async () => {
    const text = await save(me, { variants: [variant('', sentence('Nurse here.'), sentence('Here nurse.'))] });
    const read = async () => {
      const result = await readTriage(getDb(), me, text.id);
      if (result.status !== 'found') throw new Error('sem triagem');
      return result;
    };
    expect((await read()).cardedSentenceIds).toEqual([]);
    const rows = await getDb()
      .select({ id: sentenceTable.id })
      .from(sentenceTable)
      .where(eq(sentenceTable.original, 'Here nurse.'));
    const second = rows[0]?.id ?? '';
    await addCards(getDb(), me, second);
    const after = await read();
    expect(after.cardedSentenceIds).toEqual([second]);
    expect(after.items.map((item) => item.sentence.id)).not.toContain(second);
  });

  it('a forma agrupada entra como a base, com a frase em que a forma apareceu', async () => {
    const text = await save(me, { variants: [variant('', sentence('I am here.'), sentence('To be.'))] });
    await getDb()
      .update(word)
      .set({ baseWordId: await idOf('be') })
      .where(eq(word.id, await idOf('am')));
    const list = await items(me, text.id);
    expect(list.map((item) => item.term)).toEqual(['i', 'be', 'here', 'to']);
    const be = list[1];
    expect(be?.times).toBe(2);
    expect(be?.sentence.original.slice(be.start, be.end)).toBe('am');
  });

  it('texto alheio, inexistente e id malformado não dão nada', async () => {
    const text = await save(me, {});
    expect(await readTriage(getDb(), other, text.id)).toEqual({ status: 'not-found' });
    expect(await readTriage(getDb(), me, newId())).toEqual({ status: 'not-found' });
    expect(await readTriage(getDb(), me, 'x')).toEqual({ status: 'not-found' });
  });
});
