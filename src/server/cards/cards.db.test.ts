import { and, eq, inArray } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TextDocument, TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { card, cardReview, user } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { readStudyText } from '../study/study';
import { saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { addAllCards, addCards, removeCards } from './cards';

function variantDraft(overrides: Partial<TextInput['variants'][number]> = {}) {
  const [variant] = draft().variants;
  if (!variant) throw new Error('fixture sem variante');
  return { ...variant, ...overrides };
}

async function createUser(db: TestDb, name: string) {
  const id = newId();
  await db.insert(user).values({ id, name, email: `${name}-${id}@exemplo.com` });
  return id;
}

describe('cards da frase (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let other: string;
  beforeEach(async () => {
    me = await createUser(getDb(), 'eu');
    other = await createUser(getDb(), 'outro');
  });

  async function save(userId: string) {
    const result = await saveText(getDb(), userId, draft());
    if (result.status !== 'saved') throw new Error(`esperava salvo, veio ${result.status}`);
    return result.text;
  }
  const variantOf = (text: TextDocument) => {
    const variant = text.variants[0];
    if (!variant) throw new Error('sem variante');
    return variant;
  };
  const idsOf = (text: TextDocument) => variantOf(text).sentences.map((item) => item.id);
  const first = (text: TextDocument) => idsOf(text)[0] ?? '';

  async function cardsOf(sentenceIds: string[]) {
    const rows = await getDb()
      .select({ sentenceId: card.sentenceId, kind: card.kind, userId: card.userId, id: card.id })
      .from(card)
      .where(inArray(card.sentenceId, sentenceIds));
    return rows.sort((a, b) => `${a.sentenceId}${a.kind}`.localeCompare(`${b.sentenceId}${b.kind}`));
  }
  const inCards = async (userId: string, textId: string) => {
    const result = await readStudyText(getDb(), userId, textId);
    if (result.status !== 'found') throw new Error('não achou');
    return result.text.variants[0]?.sentences.map((item) => item.inCards);
  };

  it('C-01: adicionar cria Escuta e Leitura da frase; a leitura do estudo a mostra nos cards; tirar apaga os dois', async () => {
    const text = await save(me);
    expect(await inCards(me, text.id)).toEqual([false, false, false]);
    expect(await addCards(getDb(), me, first(text))).toEqual({ status: 'ok' });
    expect((await cardsOf(idsOf(text))).map((row) => [row.sentenceId, row.kind, row.userId])).toEqual([
      [first(text), 'listening', me],
      [first(text), 'reading', me],
    ]);
    expect(await inCards(me, text.id)).toEqual([true, false, false]);
    expect(await removeCards(getDb(), me, first(text))).toEqual({ status: 'ok' });
    expect(await cardsOf(idsOf(text))).toEqual([]);
    expect(await inCards(me, text.id)).toEqual([false, false, false]);
  });

  it('C-03: adicionar e tirar de novo dá ok, sem duplicar nem trocar o card que existe', async () => {
    const text = await save(me);
    await addCards(getDb(), me, first(text));
    const before = await cardsOf(idsOf(text));
    expect(await addCards(getDb(), me, first(text))).toEqual({ status: 'ok' });
    expect(await cardsOf(idsOf(text))).toEqual(before);
    await removeCards(getDb(), me, first(text));
    expect(await removeCards(getDb(), me, first(text))).toEqual({ status: 'ok' });
    expect(await removeCards(getDb(), me, newId())).toEqual({ status: 'ok' });
  });

  it('C-02: "adicionar todas" cria só o que falta, só na variante pedida, e repetir não muda nada', async () => {
    const result = await saveText(
      getDb(),
      me,
      draft({
        variants: [variantDraft({ label: 'Britânico' }), variantDraft({ label: 'Americano' })],
      }),
    );
    if (result.status !== 'saved') throw new Error('criação falhou');
    const [open, closed] = result.text.variants;
    if (!open || !closed) throw new Error('sem variante');
    const openIds = open.sentences.map((item) => item.id);
    await addCards(getDb(), me, openIds[1] ?? '');
    const kept = await cardsOf(openIds);
    expect(await addAllCards(getDb(), me, open.id)).toEqual({ status: 'ok', sentenceIds: openIds });
    const all = await cardsOf(openIds);
    expect(all).toHaveLength(6);
    expect(all.filter((row) => row.sentenceId === openIds[1])).toEqual(kept);
    expect(await cardsOf(closed.sentences.map((item) => item.id))).toEqual([]);
    await addAllCards(getDb(), me, open.id);
    expect(await cardsOf(openIds)).toEqual(all);
  });

  it('C-02: variante sem frase responde com a lista vazia', async () => {
    const result = await saveText(getDb(), me, draft({ variants: [variantDraft({ sentences: [] })] }));
    if (result.status !== 'saved') throw new Error('criação falhou');
    expect(await addAllCards(getDb(), me, variantOf(result.text).id)).toEqual({ status: 'ok', sentenceIds: [] });
  });

  it('C-05: outro usuário não adiciona, não tira e não vê cards meus', async () => {
    const text = await save(me);
    await addCards(getDb(), me, first(text));
    const mine = await cardsOf(idsOf(text));

    expect(await addCards(getDb(), other, idsOf(text)[1] ?? '')).toEqual({ status: 'not-found' });
    expect(await addCards(getDb(), other, newId())).toEqual({ status: 'not-found' });
    expect(await addAllCards(getDb(), other, variantOf(text).id)).toEqual({ status: 'not-found' });
    expect(await removeCards(getDb(), other, first(text))).toEqual({ status: 'ok' });
    expect(await cardsOf(idsOf(text))).toEqual(mine);
    expect(await readStudyText(getDb(), other, text.id)).toEqual({ status: 'not-found' });
  });

  it('C-05: card com outro dono numa frase minha não aparece como meu', async () => {
    const text = await save(me);
    await getDb()
      .insert(card)
      .values({ id: newId(), userId: other, sentenceId: first(text), kind: 'reading' });
    expect(await inCards(me, text.id)).toEqual([false, false, false]);
    await removeCards(getDb(), me, first(text));
    expect(
      await getDb()
        .select()
        .from(card)
        .where(and(eq(card.sentenceId, first(text)), eq(card.userId, other))),
    ).toHaveLength(1);
  });

  it('4.5 C-02: com a única resposta desfeita, o card sai sem perguntar', async () => {
    const text = await save(me);
    const sentenceId = first(text);
    await addCards(getDb(), me, sentenceId);
    const [row] = await cardsOf([sentenceId]);
    if (!row) throw new Error('sem card');
    await getDb().insert(cardReview).values({
      id: newId(),
      userId: me,
      cardId: row.id,
      textId: text.id,
      kind: row.kind,
      rating: 3,
      round: 0,
      reviewedAt: new Date(),
      undoneAt: new Date(),
    });
    expect(await removeCards(getDb(), me, sentenceId)).toEqual({ status: 'ok' });
  });

  it('2.1c D17: só com estudo livre, o card sai sem perguntar; com revisão, pergunta', async () => {
    const text = await save(me);
    const sentenceId = first(text);
    const answer = async (round: number | null) => {
      const [row] = await cardsOf([sentenceId]);
      if (!row) throw new Error('sem card');
      await getDb().insert(cardReview).values({
        id: newId(),
        userId: me,
        cardId: row.id,
        textId: text.id,
        kind: row.kind,
        rating: 3,
        round,
        reviewedAt: new Date(),
      });
    };
    await addCards(getDb(), me, sentenceId);
    await answer(null);
    expect(await removeCards(getDb(), me, sentenceId)).toEqual({ status: 'ok' });
    await addCards(getDb(), me, sentenceId);
    await answer(0);
    await answer(null);
    expect(await removeCards(getDb(), me, sentenceId)).toEqual({ status: 'has_reviews' });
  });
});
