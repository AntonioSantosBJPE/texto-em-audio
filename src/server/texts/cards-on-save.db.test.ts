import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { divideText, mergeWithPrevious, splitSentence } from '@/domain/sentences';
import type { TextDocument, TextInput, VariantDraft } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { uploadAudio } from '../audio/audio.fixtures';
import { addAllCards, addCards } from '../cards/cards';
import { card, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { createMemoryStorage } from '../storage/memory-storage';
import { deleteText, readText, saveText } from './texts';
import { asInput, draft } from './texts.fixtures';

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

describe('cards no salvamento e no apagar do texto (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'eu');
  });

  async function save(input: TextInput) {
    const result = await saveText(getDb(), me, input);
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result.text;
  }

  const sentenceIds = (doc: TextDocument, variant = 0) => doc.variants[variant]?.sentences.map((item) => item.id) ?? [];

  // Texto de três frases com cards em todas.
  async function withCards() {
    const text = await save(draft());
    await addAllCards(getDb(), me, text.variants[0]?.id ?? '');
    return text;
  }

  // As frases que têm card, na ordem do texto; todo card tem de estar numa delas.
  async function carded() {
    const rows = await getDb().select().from(card).where(eq(card.userId, me));
    return { sentences: [...new Set(rows.map((row) => row.sentenceId))].sort(), ids: rows.map((row) => row.id).sort() };
  }

  function edited(doc: TextDocument, change: (sentences: VariantDraft['sentences']) => VariantDraft['sentences']) {
    const input = asInput(doc);
    const [variant] = input.variants;
    if (!variant) throw new Error('sem variante');
    variant.sentences = change(variant.sentences);
    return input;
  }

  // Sem aceite: o Salvar pergunta pelas frases esperadas e não grava nada; com o aceite, grava.
  async function saveAccepting(input: TextInput, expected: string[]) {
    const before = await readText(getDb(), me, input.id);
    const cards = await carded();
    const asked = await saveText(getDb(), me, input);
    expect(asked).toEqual({ status: 'cards-at-risk', sentenceIds: expect.arrayContaining(expected) });
    expect(asked.status === 'cards-at-risk' ? asked.sentenceIds : []).toHaveLength(expected.length);
    expect(await readText(getDb(), me, input.id)).toEqual(before);
    expect(await carded()).toEqual(cards);
    return await save({ ...input, cardsAcknowledged: expected });
  }

  it('C-04: corrigir texto, tradução e nota mantém os mesmos cards, sem perguntar', async () => {
    const text = await withCards();
    const before = await carded();
    await save(
      edited(text, (sentences) =>
        sentences.map((item) => ({ ...item, original: `${item.original} Now.`, translation: 'Um.', note: 'n' })),
      ),
    );
    expect(await carded()).toEqual(before);
  });

  it('C-04: marcar, remarcar e trocar o áudio mantêm os cards', async () => {
    const created = await withCards();
    const variantId = created.variants[0]?.id ?? '';
    const storage = createMemoryStorage();
    const before = await carded();
    const { audioFileId } = await uploadAudio(getDb(), storage, me, variantId);
    const withAudio = await readText(getDb(), me, created.id);
    if (!withAudio) throw new Error('texto sumiu');
    const marked = edited(withAudio, (sentences) =>
      sentences.map((item, index) => ({ ...item, startMs: index * 1000, endMs: (index + 1) * 1000 })),
    );
    const [variant] = marked.variants;
    if (variant) variant.audioFileId = audioFileId;
    await save(marked);
    expect(await carded()).toEqual(before);
    await uploadAudio(getDb(), storage, me, variantId);
    expect(await carded()).toEqual(before);
  });

  it('C-04: dividir a frase deixa o card na primeira parte, sem perguntar', async () => {
    const text = await withCards();
    const before = await carded();
    const saved = await save(edited(text, (sentences) => splitSentence(sentences, 0, 2)));
    expect(sentenceIds(saved)).toHaveLength(4);
    expect(sentenceIds(saved)[0]).toBe(sentenceIds(text)[0]);
    expect(await carded()).toEqual(before);
  });

  it('C-04: juntar pergunta pela frase que sumiu; o card da anterior fica', async () => {
    const text = await withCards();
    const [one, two, three] = sentenceIds(text);
    await saveAccepting(
      edited(text, (sentences) => mergeWithPrevious(sentences, 1)),
      [two ?? ''],
    );
    expect((await carded()).sentences).toEqual([one, three].sort());
  });

  it('C-04: apagar a frase pergunta e leva só o card dela', async () => {
    const text = await withCards();
    const [one, two, three] = sentenceIds(text);
    await saveAccepting(
      edited(text, (sentences) => sentences.filter((item) => item.id !== one)),
      [one ?? ''],
    );
    expect((await carded()).sentences).toEqual([two, three].sort());
  });

  it('C-04: dividir o texto de novo pergunta por todas e leva todos os cards', async () => {
    const text = await withCards();
    await saveAccepting(
      edited(text, () => divideText('One. Two. Three.')),
      sentenceIds(text),
    );
    expect((await carded()).sentences).toEqual([]);
  });

  it('C-04: apagar uma variante pergunta só pelas frases dela que têm card', async () => {
    const [base] = draft().variants;
    if (!base) throw new Error('fixture sem variante');
    const text = await save(
      draft({
        variants: [
          { ...base, label: 'Britânico' },
          { ...base, label: 'Americano' },
        ],
      }),
    );
    const [kept, gone] = [sentenceIds(text, 0), sentenceIds(text, 1)];
    await addCards(getDb(), me, kept[0] ?? '');
    await addCards(getDb(), me, gone[2] ?? '');
    const input = asInput(text);
    input.variants = input.variants.slice(0, 1);
    await saveAccepting(input, [gone[2] ?? '']);
    expect((await carded()).sentences).toEqual([kept[0]]);
  });

  it('C-04: card adicionado depois da pergunta faz o Salvar perguntar de novo, com todas', async () => {
    const text = await save(draft());
    const [one, two] = sentenceIds(text);
    await addCards(getDb(), me, one ?? '');
    const input = edited(text, (sentences) => sentences.slice(2));
    expect(await saveText(getDb(), me, input)).toEqual({ status: 'cards-at-risk', sentenceIds: [one] });
    await addCards(getDb(), me, two ?? '');
    const again = await saveText(getDb(), me, { ...input, cardsAcknowledged: [one ?? ''] });
    expect(again.status === 'cards-at-risk' ? [...again.sentenceIds].sort() : again.status).toEqual([one, two].sort());
    expect((await carded()).sentences).toEqual([one, two].sort());
  });

  it('C-04: apagar frase sem card não pergunta', async () => {
    const text = await save(draft());
    const [one] = sentenceIds(text);
    await addCards(getDb(), me, one ?? '');
    await save(edited(text, (sentences) => sentences.slice(0, 2)));
    expect((await carded()).sentences).toEqual([one]);
  });

  it('C-04: versão velha é conflito antes de qualquer pergunta sobre cards', async () => {
    const text = await withCards();
    await save(asInput(text, { title: 'Outra aba' }));
    const stale = edited(text, (sentences) => sentences.slice(1));
    expect((await saveText(getDb(), me, stale)).status).toBe('conflict');
  });

  it('C-05: aceitar IDs de outro usuário não apaga nem revela os cards dele', async () => {
    const other = await createUser(getDb(), 'outro');
    const theirs = await saveText(getDb(), other, draft());
    if (theirs.status !== 'saved') throw new Error('criação falhou');
    await addAllCards(getDb(), other, theirs.text.variants[0]?.id ?? '');
    const text = await withCards();
    const input = edited(text, (sentences) => sentences.slice(1));
    expect(await saveText(getDb(), me, { ...input, cardsAcknowledged: sentenceIds(theirs.text) })).toEqual({
      status: 'cards-at-risk',
      sentenceIds: [sentenceIds(text)[0]],
    });
    expect(await getDb().select().from(card).where(eq(card.userId, other))).toHaveLength(6);
  });

  it('C-06: apagar o texto com cards sem resposta funciona e leva os cards', async () => {
    const text = await withCards();
    expect(await deleteText(getDb(), me, text.id)).toEqual({ status: 'ok' });
    expect(await readText(getDb(), me, text.id)).toBeNull();
    expect(await getDb().select().from(card).where(eq(card.userId, me))).toEqual([]);
  });
});
