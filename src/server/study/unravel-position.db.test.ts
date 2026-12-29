import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { LISTEN_FUTURE_TOLERANCE_MS } from '@/domain/listen';
import { mergeWithPrevious, type SentenceDraft, splitSentence } from '@/domain/sentences';
import type { TextDocument, TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { unravelPosition, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { deleteText, saveText } from '../texts/texts';
import { asInput, draft } from '../texts/texts.fixtures';
import { readStudyText } from './study';
import { type RecordUnravelPositionInput, recordUnravelPosition } from './unravel-position';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

const NOW = new Date('2026-12-29T12:00:00.000Z');
const at = (secondsAgo: number) => new Date(NOW.getTime() - secondsAgo * 1000);

describe('posição do Desvendar (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function save(input: TextInput = draft(), userId = me) {
    const result = await saveText(getDb(), userId, input);
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result.text;
  }
  const variantOf = (text: TextDocument, index = 0) => text.variants[index]?.id ?? '';
  const sentenceOf = (text: TextDocument, index: number, variant = 0) =>
    text.variants[variant]?.sentences[index]?.id ?? '';
  const input = (
    text: TextDocument,
    sentenceId: string | null,
    overrides: Partial<RecordUnravelPositionInput> = {},
  ): RecordUnravelPositionInput => ({
    userId: me,
    textId: text.id,
    variantId: variantOf(text),
    sentenceId,
    seenAt: at(60),
    ...overrides,
  });
  const record = (item: RecordUnravelPositionInput, userId = me) => recordUnravelPosition(getDb(), userId, item, NOW);
  const rows = () => getDb().select().from(unravelPosition);
  async function saved(text: TextDocument, userId = me) {
    const read = await readStudyText(getDb(), userId, text.id);
    if (read.status !== 'found') throw new Error('texto sumiu');
    return read.text.variants.map((variant) => variant.savedPosition);
  }
  // Reenvia o documento com as frases da primeira variante trocadas.
  const edit = (text: TextDocument, change: (sentences: SentenceDraft[]) => SentenceDraft[]) => {
    const next = asInput(text);
    const [variant] = next.variants;
    if (variant) variant.sentences = change(variant.sentences);
    return save(next);
  };

  describe('C-05: vale a vista por último', () => {
    it('grava e devolve na leitura; a mais nova substitui', async () => {
      const text = await save();
      expect(await saved(text)).toEqual([null]);
      expect(await record(input(text, sentenceOf(text, 1)))).toEqual({ status: 'recorded' });
      expect(await saved(text)).toEqual([{ sentenceId: sentenceOf(text, 1), seenAt: at(60).toISOString() }]);
      await record(input(text, sentenceOf(text, 2), { seenAt: at(30) }));
      expect(await saved(text)).toEqual([{ sentenceId: sentenceOf(text, 2), seenAt: at(30).toISOString() }]);
      expect(await rows()).toHaveLength(1);
    });

    it('envio atrasado não vence a mais nova; reenvio e mesmo horário não mudam nada', async () => {
      const text = await save();
      await record(input(text, sentenceOf(text, 2), { seenAt: at(30) }));
      const before = await rows();
      expect(await record(input(text, sentenceOf(text, 0), { seenAt: at(90) }))).toEqual({ status: 'recorded' });
      expect(await record(input(text, sentenceOf(text, 2), { seenAt: at(30) }))).toEqual({ status: 'recorded' });
      await record(input(text, sentenceOf(text, 1), { seenAt: at(30) }));
      expect(await rows()).toEqual(before);
    });

    it('o fim guarda o horário: envio atrasado não ressuscita a posição, e um mais novo grava', async () => {
      const text = await save();
      await record(input(text, sentenceOf(text, 2), { seenAt: at(90) }));
      await record(input(text, null, { seenAt: at(30) }));
      expect(await saved(text)).toEqual([{ sentenceId: null, seenAt: at(30).toISOString() }]);
      await record(input(text, sentenceOf(text, 1), { seenAt: at(60) }));
      expect(await saved(text)).toEqual([{ sentenceId: null, seenAt: at(30).toISOString() }]);
      await record(input(text, sentenceOf(text, 1), { seenAt: at(10) }));
      expect(await saved(text)).toEqual([{ sentenceId: sentenceOf(text, 1), seenAt: at(10).toISOString() }]);
    });

    it('o fim sem posição anterior também fica gravado', async () => {
      const text = await save();
      await record(input(text, null, { seenAt: at(30) }));
      await record(input(text, sentenceOf(text, 2), { seenAt: at(60) }));
      expect(await saved(text)).toEqual([{ sentenceId: null, seenAt: at(30).toISOString() }]);
    });

    it('horário mais de 5 min no futuro é recusado; na tolerância, vale', async () => {
      const text = await save();
      const ahead = (ms: number) => new Date(NOW.getTime() + LISTEN_FUTURE_TOLERANCE_MS + ms);
      expect(await record(input(text, sentenceOf(text, 1), { seenAt: ahead(1) }))).toEqual({ status: 'rejected' });
      expect(await rows()).toEqual([]);
      expect(await record(input(text, sentenceOf(text, 1), { seenAt: ahead(0) }))).toEqual({ status: 'recorded' });
      expect(await rows()).toHaveLength(1);
    });
  });

  describe('C-07: cada variante guarda a sua; o texto editado', () => {
    const twoVariants = () => {
      const [first, second] = [draft().variants[0], draft().variants[0]];
      if (!first || !second) throw new Error('fixture sem variante');
      return save(draft({ variants: [first, { ...second, label: 'Outra' }] }));
    };

    it('duas variantes, duas posições', async () => {
      const text = await twoVariants();
      await record(input(text, sentenceOf(text, 1)));
      await record(input(text, sentenceOf(text, 2, 1), { variantId: variantOf(text, 1) }));
      expect((await saved(text)).map((position) => position?.sentenceId)).toEqual([
        sentenceOf(text, 1),
        sentenceOf(text, 2, 1),
      ]);
    });

    it('dividir a frase mantém a posição na primeira parte, e mover a mantém na frase', async () => {
      const text = await save();
      await record(input(text, sentenceOf(text, 1)));
      const split = await edit(text, (sentences) => splitSentence(sentences, 1, 2));
      expect(split.variants[0]?.sentences).toHaveLength(4);
      expect((await saved(split))[0]?.sentenceId).toBe(sentenceOf(text, 1));
      const moved = await edit(split, (sentences) => [...sentences].reverse());
      expect((await saved(moved))[0]?.sentenceId).toBe(sentenceOf(text, 1));
    });

    it('apagar a frase (ou juntá-la à anterior) deixa a posição sem frase', async () => {
      const text = await save();
      await record(input(text, sentenceOf(text, 1)));
      const merged = await edit(text, (sentences) => mergeWithPrevious(sentences, 1));
      expect(await saved(merged)).toEqual([{ sentenceId: null, seenAt: at(60).toISOString() }]);
    });

    it('envio de frase que já foi apagada é descartado sem erro e não mexe no que está gravado', async () => {
      const text = await save();
      await record(input(text, sentenceOf(text, 0), { seenAt: at(90) }));
      await edit(text, (sentences) => sentences.filter((_, index) => index !== 2));
      expect(await record(input(text, sentenceOf(text, 2)))).toEqual({ status: 'recorded' });
      expect((await saved(text))[0]).toEqual({ sentenceId: sentenceOf(text, 0), seenAt: at(90).toISOString() });
    });

    it('frase de outra variante não grava', async () => {
      const text = await twoVariants();
      expect(await record(input(text, sentenceOf(text, 1, 1)))).toEqual({ status: 'recorded' });
      expect(await rows()).toEqual([]);
    });

    it('apagar a variante leva a linha; apagar o texto funciona e leva todas', async () => {
      const text = await twoVariants();
      await record(input(text, sentenceOf(text, 1)));
      await record(input(text, sentenceOf(text, 1, 1), { variantId: variantOf(text, 1) }));
      const next = asInput(text);
      next.variants = next.variants.slice(0, 1);
      await save(next);
      expect((await rows()).map((row) => row.variantId)).toEqual([variantOf(text)]);
      expect(await deleteText(getDb(), me, text.id)).toEqual({ status: 'ok' });
      expect(await rows()).toEqual([]);
      expect(await record(input(text, sentenceOf(text, 1)))).toEqual({ status: 'recorded' });
      expect(await rows()).toEqual([]);
    });
  });

  describe('C-08: outra conta não lê nem grava', () => {
    it('a conta da sessão manda: fila de outra conta não grava, e texto alheio é descartado', async () => {
      const text = await save();
      await record(input(text, sentenceOf(text, 1), { seenAt: at(90) }));
      const before = await rows();
      expect(await record(input(text, sentenceOf(text, 2)), other)).toEqual({ status: 'wrong_account' });
      expect(await record(input(text, sentenceOf(text, 2), { userId: other }), other)).toEqual({ status: 'recorded' });
      expect(await rows()).toEqual(before);
      expect(await readStudyText(getDb(), other, text.id)).toEqual({ status: 'not-found' });
    });

    it('com o próprio texto, a outra conta não alcança a variante nem a frase de quem é dono', async () => {
      const mine = await save();
      const theirs = await save(draft(), other);
      await record(input(mine, sentenceOf(mine, 1), { seenAt: at(90) }));
      const before = await rows();
      const attack = input(theirs, sentenceOf(mine, 2), { userId: other, variantId: variantOf(mine) });
      expect(await record(attack, other)).toEqual({ status: 'recorded' });
      expect(await record({ ...attack, variantId: variantOf(theirs) }, other)).toEqual({ status: 'recorded' });
      expect(await rows()).toEqual(before);
      expect(await saved(theirs, other)).toEqual([null]);
    });

    it('a leitura só traz a linha de quem lê', async () => {
      const text = await save();
      await record(input(text, sentenceOf(text, 1)));
      await getDb()
        .update(unravelPosition)
        .set({ userId: other })
        .where(eq(unravelPosition.variantId, variantOf(text)));
      expect(await saved(text)).toEqual([null]);
    });
  });
});
