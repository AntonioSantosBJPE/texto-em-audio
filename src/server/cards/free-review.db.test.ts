import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildReviewQueue, type DeckCard, type FreeRating, type FreeReviewAnswer } from '@/domain/review-queue';
import { newId } from '@/shared/lib/id';
import { card, cardReview, textTable } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { saveSettings } from '../settings/settings';
import { archiveText, deleteText, listTexts } from '../texts/texts';
import { removeCards } from './cards';
import { createCardsUser, seedCards } from './cards.fixtures';
import { readFreeDeck, recordFreeReview } from './free-review';
import { readReviewDeck, recordReview } from './review';

const NOW = new Date('2027-01-10T15:00:00.000Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe('2.1c: estudo livre (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createCardsUser(getDb());
  });

  const seed = (userId = me) => seedCards(getDb(), userId, { audio: true });
  const free = async (numbers: number[] = [1], userId = me) => (await readFreeDeck(getDb(), userId, numbers)).cards;
  async function firstFree(userId = me): Promise<DeckCard> {
    const [first] = await free([1], userId);
    if (!first) throw new Error('sem card');
    return first;
  }
  async function queue() {
    const read = await readReviewDeck(getDb(), me, NOW);
    const window = { day: read.day, startMs: Date.parse(read.dayStartIso), endMs: Date.parse(read.dayEndIso) };
    return { ...read, ...buildReviewQueue(read.pool, read.facts, window, { limits: read.limits }) };
  }
  const answerOf = (shown: DeckCard, rating: FreeRating = 1, userId = me): FreeReviewAnswer => ({
    id: newId(),
    userId,
    cardId: shown.cardId,
    textId: shown.textId,
    kind: shown.kind,
    rating,
    reviewedAt: NOW.toISOString(),
  });
  const send = (answer: FreeReviewAnswer, userId = me) => recordFreeReview(getDb(), userId, answer, NOW);
  const stored = () => getDb().select().from(cardReview);
  const columns = () => getDb().select().from(card).orderBy(card.id);
  // Uma resposta da revisão do dia, para o card ter agendamento.
  async function review(shown: DeckCard) {
    const { cardId, textId, kind } = shown;
    const answer = { id: newId(), userId: me, cardId, textId, kind, rating: 4 as const, round: shown.reps };
    const at = { reviewedAt: NOW.toISOString(), previousReviewAt: shown.lastReviewAt };
    expect(await recordReview(getDb(), me, { ...answer, ...at }, NOW)).toEqual({ status: 'recorded' });
  }

  it('C-05: entram os prontos dos textos pedidos, vencidos ou não, e de tipo ligado', async () => {
    await seed();
    await seed();
    const [reviewed] = (await queue()).cards;
    if (!reviewed) throw new Error('fila vazia');
    await review(reviewed);
    // O card revisado só vence daqui a dias, o irmão dele está bloqueado hoje: os dois entram no livre.
    const all = await free([1, 2, 99]);
    expect(all).toHaveLength(12);
    expect(all.map((item) => item.cardId)).toContain(reviewed.cardId);
    expect((await free([2])).every((item) => item.textNumber === 2)).toBe(true);
    await saveSettings(getDb(), me, { newCardsPerDay: 0, listeningCards: false });
    expect((await free([1])).map((item) => item.kind)).toEqual(['reading', 'reading', 'reading']);
  });

  it('C-05: texto arquivado e card sem tradução não entram', async () => {
    const { textId } = await seed();
    await seedCards(getDb(), me);
    // Sem áudio, só a Leitura está pronta.
    expect((await free([2])).map((item) => item.kind)).toEqual(['reading', 'reading', 'reading']);
    await archiveText(getDb(), me, textId);
    expect(await free([1])).toEqual([]);
  });

  it('C-05: responder não muda coluna nenhuma do card, nem o limite, nem segura o irmão', async () => {
    await seed();
    const [reviewed] = (await queue()).cards;
    if (!reviewed) throw new Error('fila vazia');
    await review(reviewed);
    const before = await columns();
    const day = await queue();
    const cards = await free();
    for (const [at, shown] of cards.entries()) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      expect(await send(answerOf(shown, at % 2 === 0 ? 1 : 3))).toEqual({ status: 'recorded' });
    }
    expect(await columns()).toEqual(before);
    const after = await queue();
    expect(after.facts).toEqual(day.facts);
    expect(after.cards.map((item) => item.cardId)).toEqual(day.cards.map((item) => item.cardId));
    expect([after.newCount, after.reviewCount, after.leftNew]).toEqual([day.newCount, day.reviewCount, day.leftNew]);
    const rows = (await stored()).filter((row) => row.round === null);
    expect(rows).toHaveLength(cards.length);
    expect(rows.map((row) => row.cardId).sort()).toEqual(cards.map((item) => item.cardId).sort());
  });

  it('C-05: a revisão do dia agenda como se o estudo livre não existisse', async () => {
    await seed();
    const [shown] = (await queue()).cards;
    if (!shown) throw new Error('fila vazia');
    await send(answerOf(shown));
    await send(answerOf(shown, 3));
    await review(shown);
    const [row] = await getDb().select().from(card).where(eq(card.id, shown.cardId));
    expect(row?.reps).toBe(1);
  });

  it('D7 e D17: texto com estudo livre só arquiva, e o card sai sem perguntar, deixando a resposta', async () => {
    const { textId, sentenceId } = await seed();
    const shown = (await free()).find((item) => item.sentenceId === sentenceId);
    if (!shown) throw new Error('sem a frase');
    await send(answerOf(shown));
    expect((await listTexts(getDb(), me))[0]).toMatchObject({ hasHistory: true });
    expect(await deleteText(getDb(), me, textId)).toEqual({ status: 'has_history' });
    expect(await removeCards(getDb(), me, sentenceId)).toEqual({ status: 'ok' });
    expect(await stored()).toMatchObject([{ cardId: null, textId, round: null }]);
  });

  it('C-06: reenvio não duplica e horário mais de 5 min à frente é recusado', async () => {
    await seed();
    const answer = answerOf(await firstFree(), 3);
    expect(await send({ ...answer, reviewedAt: later(6).toISOString() })).toEqual({ status: 'rejected' });
    expect(await stored()).toEqual([]);
    const inTime = { ...answer, reviewedAt: later(4).toISOString() };
    expect(await send(inTime)).toEqual({ status: 'recorded' });
    expect(await send({ ...inTime, rating: 1 })).toEqual({ status: 'recorded' });
    expect(await stored()).toMatchObject([{ id: answer.id, rating: 3, round: null, reviewedAt: later(4) }]);
  });

  it('C-06: card que saiu deixa a resposta no texto; texto que sumiu, nada', async () => {
    const { textId, sentenceId } = await seed();
    const shown = (await free()).find((item) => item.sentenceId === sentenceId);
    if (!shown) throw new Error('sem a frase');
    await removeCards(getDb(), me, sentenceId);
    expect(await send(answerOf(shown))).toEqual({ status: 'recorded' });
    expect(await stored()).toMatchObject([{ cardId: null, textId, round: null, rating: 1 }]);

    const other = await seed();
    const gone = (await free([2]))[0];
    if (!gone) throw new Error('sem card');
    expect(await deleteText(getDb(), me, other.textId)).toEqual({ status: 'ok' });
    expect(await getDb().select().from(textTable).where(eq(textTable.id, other.textId))).toEqual([]);
    expect(await send(answerOf(gone))).toEqual({ status: 'recorded' });
    expect(await stored()).toHaveLength(1);
  });

  it('C-08: outra conta não lê os meus cards, não responde por mim nem grava no meu texto', async () => {
    const { textId } = await seed();
    const other = await createCardsUser(getDb());
    const mine = await firstFree();
    expect(await free([1], other)).toEqual([]);
    await seed(other);
    const theirs = await free([1], other);
    expect(theirs).toHaveLength(6);
    expect(theirs.every((item) => item.textId !== textId)).toBe(true);
    expect(await send(answerOf(mine), other)).toEqual({ status: 'wrong_account' });
    // Card e texto meus, sessão dela: descartada, sem dizer que existem.
    expect(await send(answerOf(mine, 1, other), other)).toEqual({ status: 'recorded' });
    expect(await stored()).toEqual([]);
    // ID que já é de outra conta não grava nem fica preso na fila dela.
    const answer = answerOf(mine);
    await send(answer);
    const [first] = theirs;
    if (!first) throw new Error('sem card');
    expect(await send({ ...answerOf(first, 1, other), id: answer.id }, other)).toEqual({ status: 'recorded' });
    expect(await stored()).toMatchObject([{ userId: me }]);
  });
});
