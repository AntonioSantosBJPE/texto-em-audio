import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DeckCard, FreeReviewAnswer, ReviewAnswer } from '@/domain/review-queue';
import { previewReview, type ReviewRating } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import { card, cardReview } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { removeCards } from './cards';
import { createCardsUser, seedCards } from './cards.fixtures';
import { recordFreeReview } from './free-review';
import { readCandidates, recordReview } from './review';
import { type UndoReviewAnswer, undoReview } from './undo';

const NOW = new Date('2027-01-10T15:00:00.000Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const DAY = 24 * 60;

describe('4.5: desfazer a resposta (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  let sentenceId: string;
  beforeEach(async () => {
    me = await createCardsUser(getDb());
    sentenceId = (await seedCards(getDb(), me)).sentenceId;
  });

  // O card como a tela o mostra, sempre o mesmo.
  async function shown(): Promise<DeckCard> {
    const found = (await readCandidates(getDb(), me)).find(
      (item) => item.sentenceId === sentenceId && item.kind === 'reading',
    );
    if (!found) throw new Error('sem card');
    return found;
  }
  const answerOf = (item: DeckCard, rating: ReviewRating = 3, at = NOW): ReviewAnswer => ({
    id: newId(),
    userId: me,
    cardId: item.cardId,
    textId: item.textId,
    kind: item.kind,
    rating,
    round: item.reps,
    reviewedAt: at.toISOString(),
    previousReviewAt: item.lastReviewAt,
  });
  const freeOf = (item: DeckCard): FreeReviewAnswer => ({
    id: newId(),
    userId: me,
    cardId: item.cardId,
    textId: item.textId,
    kind: item.kind,
    rating: 1,
    reviewedAt: NOW.toISOString(),
  });
  const undoOf = ({ previousReviewAt: _previous, ...answer }: ReviewAnswer): UndoReviewAnswer => answer;
  const send = async (answer: ReviewAnswer, now = new Date(answer.reviewedAt)) =>
    await recordReview(getDb(), me, answer, now);
  const undo = (input: UndoReviewAnswer, userId = me) => undoReview(getDb(), userId, input, later(30 * DAY));
  const row = async (id: string) => (await getDb().select().from(card).where(eq(card.id, id)))[0];
  const reviews = () => getDb().select().from(cardReview).orderBy(cardReview.reviewedAt);
  const reviewOf = async (id: string) => (await getDb().select().from(cardReview).where(eq(cardReview.id, id)))[0];

  it.each([
    { name: 'novo', prior: null, state: 0 },
    { name: 'em passo', prior: 1, state: 1 },
    { name: 'em revisão', prior: 4, state: 2 },
  ] as const)(
    'C-01: card $name volta campo a campo, e a nova nota agenda como a de quem nunca respondeu',
    async (c) => {
      if (c.prior !== null) expect(await send(answerOf(await shown(), c.prior))).toEqual({ status: 'recorded' });
      const item = await shown();
      const before = await row(item.cardId);
      expect(before?.state).toBe(c.state);
      const answer = answerOf(item, 1, later(2 * DAY));
      expect(await send(answer)).toEqual({ status: 'recorded' });
      expect(await row(item.cardId)).not.toEqual(before);

      expect(await undo(undoOf(answer))).toEqual({ status: 'recorded' });
      expect(await row(item.cardId)).toEqual(before);
      expect((await reviewOf(answer.id))?.undoneAt).toEqual(later(30 * DAY));
      expect(await shown()).toEqual(item);

      const at = later(2 * DAY + 5);
      const expected = (await previewReview(item, at.toISOString()))[4].next;
      expect(await send(answerOf(await shown(), 4, at))).toEqual({ status: 'recorded' });
      expect(await shown()).toMatchObject(expected);
    },
  );

  it('C-01: resposta com o relógio atrasado, gravada com o piso, também se desfaz', async () => {
    await send(answerOf(await shown(), 1));
    const item = await shown();
    const before = await row(item.cardId);
    const answer = answerOf(item, 3, later(-60));
    expect(await send(answer, NOW)).toEqual({ status: 'recorded' });
    expect((await reviewOf(answer.id))?.reviewedAt).toEqual(NOW);
    await undo(undoOf(answer));
    expect(await row(item.cardId)).toEqual(before);
  });

  it('C-03: repetir o desfazer e reenviar a resposta não duplica, não ressuscita nem desfaz a nova', async () => {
    const item = await shown();
    const answer = answerOf(item);
    await send(answer);
    await undo(undoOf(answer));
    expect(await send(answer)).toEqual({ status: 'recorded' });
    expect((await row(item.cardId))?.reps).toBe(0);
    const again = answerOf(item, 4, later(1));
    expect(await send(again)).toEqual({ status: 'recorded' });
    const scheduled = await row(item.cardId);
    expect(await undo(undoOf(answer))).toEqual({ status: 'recorded' });
    expect(await send(answer)).toEqual({ status: 'recorded' });
    expect(await row(item.cardId)).toEqual(scheduled);
    expect((await reviews()).map((r) => [r.id, r.undoneAt === null])).toEqual([
      [answer.id, false],
      [again.id, true],
    ]);
  });

  it('C-03: o desfazer antes da resposta a grava já desfeita, e a atrasada não volta', async () => {
    const item = await shown();
    const before = await row(item.cardId);
    const answer = answerOf(item);
    expect(await undo(undoOf(answer))).toEqual({ status: 'recorded' });
    expect(await undo(undoOf(answer))).toEqual({ status: 'recorded' });
    expect(await send(answer)).toEqual({ status: 'recorded' });
    expect(await row(item.cardId)).toEqual(before);
    expect(await reviews()).toMatchObject([{ id: answer.id, cardId: item.cardId, undoneAt: later(30 * DAY) }]);
    // A mesma rodada continua livre para a nova nota.
    expect(await send(answerOf(item, 4, later(1)))).toEqual({ status: 'recorded' });
    expect((await row(item.cardId))?.reps).toBe(1);
  });

  it('C-03: com o card fora, o desfazer marca a resposta que ficou e grava sem card a que não chegou', async () => {
    const item = await shown();
    const arrived = answerOf(item);
    await send(arrived);
    await removeCards(getDb(), me, sentenceId, true);
    const late = { ...answerOf(item, 1, later(1)), round: 1 };
    await undo(undoOf(arrived));
    await undo(undoOf(late));
    expect(await send(late)).toEqual({ status: 'recorded' });
    expect(await reviews()).toMatchObject([
      { id: arrived.id, cardId: null, undoneAt: later(30 * DAY) },
      { id: late.id, cardId: null, undoneAt: later(30 * DAY) },
    ]);
  });

  it('C-05: com resposta mais nova, ou sem o estado de antes, desfazer não muda nada', async () => {
    const item = await shown();
    const first = answerOf(item);
    await send(first);
    await send(answerOf(await shown(), 4, later(20)));
    const after = await row(item.cardId);
    expect(await undo(undoOf(first))).toEqual({ status: 'recorded' });
    expect(await row(item.cardId)).toEqual(after);
    expect((await reviewOf(first.id))?.undoneAt).toBeNull();

    // Linha de antes da migração: a última, mas sem de onde restaurar.
    const last = answerOf(await shown(), 3, later(2 * DAY));
    await send(last);
    await getDb().update(cardReview).set({ previousState: null }).where(eq(cardReview.id, last.id));
    const scheduled = await row(item.cardId);
    expect(await undo(undoOf(last))).toEqual({ status: 'recorded' });
    expect(await row(item.cardId)).toEqual(scheduled);
    expect((await reviewOf(last.id))?.undoneAt).toBeNull();
  });

  it('C-07: no estudo livre, só marca a resposta; o agendamento não muda, chegue antes ou depois', async () => {
    await send(answerOf(await shown()));
    const item = await shown();
    const before = await row(item.cardId);
    const sent = freeOf(item);
    expect(await recordFreeReview(getDb(), me, sent, NOW)).toEqual({ status: 'recorded' });
    expect(await undo({ ...sent, round: null })).toEqual({ status: 'recorded' });
    const early = freeOf(item);
    expect(await undo({ ...early, round: null })).toEqual({ status: 'recorded' });
    expect(await recordFreeReview(getDb(), me, early, NOW)).toEqual({ status: 'recorded' });
    expect(await row(item.cardId)).toEqual(before);
    for (const { id } of [sent, early]) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      expect(await reviewOf(id)).toMatchObject({ round: null, previousState: null, undoneAt: later(30 * DAY) });
    }
    expect(await reviews()).toHaveLength(3);
  });

  it('C-08: outra conta não desfaz, nem com o ID da minha resposta, nem grava no meu texto', async () => {
    const other = await createCardsUser(getDb());
    const theirText = await seedCards(getDb(), other);
    const item = await shown();
    const answer = answerOf(item);
    await send(answer);
    const scheduled = await row(item.cardId);
    const mine = undoOf(answer);
    expect(await undo(mine, other)).toEqual({ status: 'wrong_account' });
    expect(await undo({ ...mine, userId: other }, other)).toEqual({ status: 'recorded' });
    expect(await undo({ ...mine, userId: other, textId: theirText.textId }, other)).toEqual({ status: 'recorded' });
    expect(await undo({ ...mine, userId: other, id: newId() }, other)).toEqual({ status: 'recorded' });
    expect(await row(item.cardId)).toEqual(scheduled);
    expect(await reviews()).toMatchObject([{ id: answer.id, userId: me, undoneAt: null }]);
  });
});
