import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildReviewQueue, type DeckCard, type ReviewAnswer } from '@/domain/review-queue';
import { previewReview, type ReviewRating } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import { type QueuedReview, ReviewQueue } from '@/shared/review/review-queue';
import { audioFile, card, cardReview, sentence, tag, textTag, textVariant, user } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { saveSettings } from '../settings/settings';
import { archiveText, deleteText, listTexts, saveText } from '../texts/texts';
import { draft } from '../texts/texts.fixtures';
import { addAllCards, removeCards } from './cards';
import { readReviewDeck, recordReview } from './review';

// Meio-dia no Recife (UTC-3), o fuso padrão dos Ajustes.
const NOW = new Date('2027-01-10T15:00:00.000Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe('2.1b: fila de revisão e respostas (banco)', () => {
  const getDb = useTestDb();
  let me: string;

  async function createUser() {
    const id = newId();
    await getDb()
      .insert(user)
      .values({ id, name: 'eu', email: `${id}@exemplo.com` });
    return id;
  }
  beforeEach(async () => {
    me = await createUser();
  });

  // Três frases nos cards, com tradução; `audio` deixa a Escuta pronta.
  async function seed(userId: string, { audio = false } = {}) {
    const input = draft();
    for (const variant of input.variants) for (const item of variant.sentences) item.translation = 'tradução';
    const saved = await saveText(getDb(), userId, input);
    if (saved.status !== 'saved') throw new Error('salvar falhou');
    const variantId = saved.text.variants[0]?.id ?? '';
    if (audio) {
      const audioFileId = newId();
      await getDb()
        .insert(audioFile)
        .values({
          id: audioFileId,
          userId,
          storageKey: `audio/${userId}/${audioFileId}.mp3`,
          fileName: 'a.mp3',
          mimeType: 'audio/mpeg',
          sizeBytes: 1,
          durationMs: 9000,
          peaks: [1],
          status: 'ready',
        });
      await getDb().update(textVariant).set({ audioFileId }).where(eq(textVariant.id, variantId));
      await getDb().update(sentence).set({ startMs: 0, endMs: 1000 }).where(eq(sentence.variantId, variantId));
    }
    await addAllCards(getDb(), userId, variantId);
    return { textId: saved.text.id, sentenceId: saved.text.variants[0]?.sentences[0]?.id ?? '' };
  }

  const deck = (userId = me, now = NOW) => readReviewDeck(getDb(), userId, now);
  // A fila como a tela a corta, sobre o que o servidor leu.
  async function queueOf(userId = me, now = NOW, textIds: string[] | null = null) {
    const read = await deck(userId, now);
    const window = { day: read.day, startMs: Date.parse(read.dayStartIso), endMs: Date.parse(read.dayEndIso) };
    const queue = buildReviewQueue(read.pool, read.facts, window, { limits: read.limits, textIds });
    return { ...read, ...queue };
  }
  async function firstCard(): Promise<DeckCard> {
    const [first] = (await queueOf()).cards;
    if (!first) throw new Error('fila vazia');
    return first;
  }
  const answerOf = (shown: DeckCard, rating: ReviewRating = 3, at = NOW, userId = me): ReviewAnswer => ({
    id: newId(),
    userId,
    cardId: shown.cardId,
    textId: shown.textId,
    kind: shown.kind,
    rating,
    round: shown.reps,
    reviewedAt: at.toISOString(),
    previousReviewAt: shown.lastReviewAt,
  });
  const send = (answer: ReviewAnswer, userId = me, now = NOW) => recordReview(getDb(), userId, answer, now);
  const stored = () => getDb().select().from(cardReview);
  const storedCard = async (id: string) => (await getDb().select().from(card).where(eq(card.id, id)))[0];

  it('C-02: o gravado é o que a prévia do card mostrado calculou, também na segunda resposta', async () => {
    await seed(me);
    const answerAs = async (shown: DeckCard, rating: ReviewRating, at: Date): Promise<DeckCard> => {
      const preview = (await previewReview(shown, at.toISOString()))[rating];
      expect(await send(answerOf(shown, rating, at), me, at)).toEqual({ status: 'recorded' });
      const row = await storedCard(shown.cardId);
      expect(row?.dueAt?.toISOString()).toBe(preview.next.dueAt);
      const { reps, state, stability } = preview.next;
      expect(row).toMatchObject({ reps, state, stability });
      return { ...shown, ...preview.next };
    };
    const once = await answerAs(await firstCard(), 3, NOW);
    await answerAs(once, 4, later(11));
    expect((await stored()).map((row) => [row.rating, row.round])).toEqual([
      [3, 0],
      [4, 1],
    ]);
  });

  it('C-04: reenvio, outra resposta da mesma rodada e corrente que perdeu não agendam de novo', async () => {
    await seed(me);
    const shown = await firstCard();
    const answer = answerOf(shown);
    await send(answer);
    const scheduled = await storedCard(shown.cardId);
    expect(await send(answer)).toEqual({ status: 'recorded' });
    expect(await send(answerOf(shown, 4))).toEqual({ status: 'discarded' });
    // A segunda resposta de quem viu outro primeiro estado (a outra aba perdeu a rodada 0).
    const lost = { ...answerOf(shown, 4, later(20)), round: 1, previousReviewAt: later(1).toISOString() };
    expect(await send(lost, me, later(20))).toEqual({ status: 'discarded' });
    expect(await stored()).toHaveLength(1);
    expect(await storedCard(shown.cardId)).toEqual(scheduled);
  });

  it('rodada adiantada e relógio adiantado são recusados; dentro de 5 min vale', async () => {
    await seed(me);
    const shown = await firstCard();
    expect(await send({ ...answerOf(shown), round: 1 })).toEqual({ status: 'ahead' });
    expect(await send(answerOf(shown, 3, later(6)))).toEqual({ status: 'rejected' });
    expect(await stored()).toEqual([]);
    expect(await send(answerOf(shown, 3, later(4)))).toEqual({ status: 'recorded' });
    expect(await stored()).toHaveLength(1);
  });

  // O que o aparelho guarda ao responder: o agendamento calculado sobre o card mostrado.
  async function queued(shown: DeckCard, at: Date): Promise<[QueuedReview, DeckCard]> {
    const { next } = (await previewReview(shown, at.toISOString()))[3];
    const { userId: _user, ...answer } = answerOf(shown, 3, at);
    return [
      { ...answer, id: newId(), sentenceId: shown.sentenceId, reviewedAt: at.toISOString(), next },
      { ...shown, ...next },
    ];
  }

  it('2.1b C-04: a corrente sem rede que perde para outro aparelho sai inteira e não trava a fila', async () => {
    await seed(me);
    const shown = await firstCard();
    let online = false;
    const table = new Map<string, string>();
    const queue = new ReviewQueue({
      storage: { getItem: (key) => table.get(key) ?? null, setItem: (key, value) => void table.set(key, value) },
      send: (answer) => (online ? send(answer, me, later(10)) : Promise.reject(new Error('rede'))),
      now: () => NOW.getTime(),
      setInterval: () => 1,
      clearInterval: () => undefined,
      page: null,
    });
    queue.signIn(me);
    let card = shown;
    for (const minutes of [1, 2, 3]) {
      // biome-ignore lint/performance/noAwaitInLoops: cada resposta parte do card que a anterior deixou
      const [item, after] = await queued(card, later(minutes));
      queue.put(item);
      card = after;
    }
    expect(queue.items()).toHaveLength(3);
    // O outro aparelho responde o card antes.
    expect(await send(answerOf(shown, 4, later(5)), me, later(5))).toEqual({ status: 'recorded' });
    online = true;
    await queue.flush();
    expect(queue.items()).toEqual([]);
    expect(await stored()).toHaveLength(1);

    const fresh = (await queueOf(me, later(10))).cards.find((item) => item.cardId === shown.cardId) ?? {
      ...shown,
      ...(await storedCard(shown.cardId)),
    };
    const row = await storedCard(shown.cardId);
    const current = { ...fresh, reps: 1, lastReviewAt: row?.lastReviewAt?.toISOString() ?? null };
    const [next] = await queued(current as DeckCard, later(9));
    queue.put(next);
    await queue.flush();
    expect(queue.items()).toEqual([]);
    expect(await stored()).toHaveLength(2);
  });

  it('um ID de resposta que já é de outra conta não conta como gravada nem fica na fila', async () => {
    await seed(me);
    const mine = answerOf(await firstCard());
    await send(mine);
    const other = await createUser();
    await seed(other);
    const [theirs] = (await queueOf(other)).cards;
    if (!theirs) throw new Error('fila vazia');
    const answer = { ...answerOf(theirs, 3, NOW, other), id: mine.id };
    expect(await send(answer, other)).toEqual({ status: 'discarded' });
    expect((await storedCard(theirs.cardId))?.reps).toBe(0);
    expect(await stored()).toHaveLength(1);
  });

  it('C-09: outra conta não vê, não responde e não tira os meus cards', async () => {
    const { sentenceId } = await seed(me);
    const other = await createUser();
    const shown = await firstCard();
    expect(await deck(other)).toMatchObject({ totalCards: 0, pool: [], facts: [], texts: [] });
    expect(await send(answerOf(shown), other)).toEqual({ status: 'wrong_account' });
    expect(await send(answerOf(shown, 3, NOW, other), other)).toEqual({ status: 'recorded' });
    expect(await removeCards(getDb(), other, sentenceId, true)).toEqual({ status: 'ok' });
    expect(await stored()).toEqual([]);
    expect(await storedCard(shown.cardId)).toMatchObject({ reps: 0 });
  });

  it('D3: respondido um tipo, o outro da frase espera até o dia seguinte', async () => {
    await seed(me, { audio: true });
    const before = await queueOf();
    expect(before).toMatchObject({ totalCards: 6, newCount: 3 });
    const shown = before.cards[0];
    if (!shown) throw new Error('fila vazia');
    await send(answerOf(shown, 4));
    const today = await queueOf();
    expect(today.cards.map((item) => item.sentenceId)).not.toContain(shown.sentenceId);
    expect(today.newCount).toBe(2);
    const tomorrow = await queueOf(me, later(24 * 60));
    expect(tomorrow.cards.filter((item) => item.sentenceId === shown.sentenceId).map((item) => item.kind)).toEqual([
      shown.kind === 'listening' ? 'reading' : 'listening',
    ]);
  });

  it('D1 e D2: o limite de novos conta o dia do fuso do usuário', async () => {
    const { textId } = await seed(me);
    // 20 novos gastos às 23:30 de 09/01 no Recife, que já é dia 10 em UTC.
    const lastNight = new Date('2027-01-10T02:30:00.000Z');
    await getDb()
      .insert(cardReview)
      .values(
        Array.from({ length: 20 }, () => ({
          id: newId(),
          userId: me,
          cardId: null,
          textId,
          kind: 'reading',
          rating: 3,
          round: 0,
          reviewedAt: lastNight,
        })),
      );
    expect((await queueOf()).newCount).toBe(3);
    await saveSettings(getDb(), me, { timezone: 'America/Noronha' });
    expect((await queueOf()).newCount).toBe(0);
  });

  it('D6 e C-08: texto arquivado sai da fila; com resposta, não se apaga, e o card só sai confirmado', async () => {
    const { textId, sentenceId } = await seed(me);
    const shown = (await queueOf()).cards.find((item) => item.sentenceId === sentenceId);
    if (!shown) throw new Error('sem a frase');
    await send(answerOf(shown));
    expect((await listTexts(getDb(), me))[0]).toMatchObject({ hasHistory: true });
    expect(await deleteText(getDb(), me, textId)).toEqual({ status: 'has_history' });
    expect(await removeCards(getDb(), me, sentenceId)).toEqual({ status: 'has_reviews' });
    expect(await removeCards(getDb(), me, sentenceId, true)).toEqual({ status: 'ok' });
    expect(await stored()).toMatchObject([{ cardId: null, textId }]);
    // Resposta que chega depois do card sair fica no texto, sem card.
    expect(await send(answerOf(shown, 1, later(1)))).toEqual({ status: 'recorded' });
    expect(await stored()).toHaveLength(2);
    await archiveText(getDb(), me, textId);
    expect(await deck()).toMatchObject({ totalCards: 4, pool: [], texts: [] });
  });

  const tagged = async (userId: string, textId: string, names: string[]) => {
    for (const [position, name] of names.entries()) {
      const id = newId();
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      await getDb().insert(tag).values({ id, userId, name });
      await getDb().insert(textTag).values({ textId, tagId: id, position });
    }
  };
  const columns = () => getDb().select().from(card).orderBy(card.id);

  it('2.1c C-01: o escopo corta a fila e a contagem com um limite só para o dia', async () => {
    const a = await seed(me);
    const b = await seed(me);
    await tagged(me, b.textId, ['viagem', 'aula']);
    await saveSettings(getDb(), me, { newCardsPerDay: 5 });
    const all = await queueOf();
    expect(all.texts).toMatchObject([
      { textId: a.textId, number: 1, tags: [], free: 3 },
      { textId: b.textId, number: 2, tags: ['viagem', 'aula'], free: 3 },
    ]);
    expect(all.pool).toHaveLength(6);
    expect([all.newCount, all.leftNew]).toEqual([5, 1]);
    const scoped = await queueOf(me, NOW, [b.textId]);
    expect([scoped.newCount, scoped.leftNew]).toEqual([3, 0]);
    expect(scoped.cards.every((item) => item.textId === b.textId)).toBe(true);
    for (const shown of scoped.cards) {
      // biome-ignore lint/performance/noAwaitInLoops: no teste a conexão é uma só
      await send(answerOf(shown, 4));
    }
    // O gasto no escopo é o mesmo de Todos.
    expect((await queueOf()).newCount).toBe(2);
  });

  it('2.1c C-03: limites e ordem valem na leitura seguinte, descontando o respondido', async () => {
    await seed(me);
    await send(answerOf(await firstCard(), 4));
    await saveSettings(getDb(), me, { newCardsPerDay: 5, reviewsPerDay: 25, newCardOrder: 'last' });
    const read = await queueOf();
    expect(read.limits).toEqual({ newPerDay: 5, reviewsPerDay: 25, newOrder: 'last' });
    expect(read.newCount).toBe(2);
    await saveSettings(getDb(), me, { newCardsPerDay: 0 });
    expect(await queueOf()).toMatchObject({ newCount: 0, leftNew: 0 });
  });

  it('2.1c C-04: tipo desligado sai do baralho e da próxima; religado, o agendamento é o mesmo', async () => {
    await seed(me, { audio: true });
    const shown = (await queueOf()).cards.find((item) => item.kind === 'listening');
    if (!shown) throw new Error('sem Escuta');
    await send(answerOf(shown, 4));
    const before = await columns();
    await saveSettings(getDb(), me, { listeningCards: false });
    const off = await deck();
    expect(off.pool.map((item) => item.kind)).toEqual(['reading', 'reading', 'reading']);
    expect(off.texts).toMatchObject([{ free: 3 }]);
    expect(off.totalCards).toBe(6);
    // A resposta de Escuta de hoje segue gastando o limite e segurando a Leitura da frase.
    expect(off.facts).toHaveLength(1);
    expect((await queueOf()).newCount).toBe(2);
    // Desligado, o card não volta nem quando vence.
    expect((await deck(me, later(30 * 24 * 60))).pool.some((item) => item.cardId === shown.cardId)).toBe(false);
    expect(await columns()).toEqual(before);
    await saveSettings(getDb(), me, { listeningCards: true });
    expect(await columns()).toEqual(before);
    expect((await deck(me, later(30 * 24 * 60))).pool.map((item) => item.cardId)).toContain(shown.cardId);
  });

  it('2.1c C-08: textos, tags, respostas e ajustes de outra conta não entram', async () => {
    const mine = await seed(me);
    const other = await createUser();
    const theirs = await seed(other);
    await tagged(other, theirs.textId, ['deles']);
    await tagged(me, mine.textId, ['minha']);
    const [first] = (await queueOf(other)).cards;
    if (!first) throw new Error('fila vazia');
    await send(answerOf(first, 4, NOW, other), other);
    await saveSettings(getDb(), other, { newCardsPerDay: 0, readingCards: true, listeningCards: false });
    const read = await queueOf();
    expect(read.texts).toMatchObject([{ textId: mine.textId, tags: ['minha'] }]);
    expect(read.pool.every((item) => item.textId === mine.textId)).toBe(true);
    expect(read.facts).toEqual([]);
    expect(read).toMatchObject({ newCount: 3, totalCards: 6, limits: { newPerDay: 20 } });
  });

  it('2.1c C-04: arquivado e tipo desligado não entram no baralho nem nos textos', async () => {
    const { textId } = await seed(me);
    expect((await deck()).pool).toHaveLength(3);
    await saveSettings(getDb(), me, { readingCards: false });
    // Sem áudio, a Escuta não está pronta: o texto fica com 0 para o estudo livre.
    expect(await deck()).toMatchObject({ pool: [], totalCards: 6, next: null });
    await saveSettings(getDb(), me, { readingCards: true });
    await archiveText(getDb(), me, textId);
    expect(await deck()).toMatchObject({ pool: [], texts: [], next: null, totalCards: 6 });
  });

  it('2.1c: resposta sem rodada (estudo livre) não gasta limite nem segura o irmão', async () => {
    const { textId } = await seed(me, { audio: true });
    const before = await queueOf();
    const shown = before.cards[0];
    if (!shown) throw new Error('fila vazia');
    await getDb().insert(cardReview).values({
      id: newId(),
      userId: me,
      cardId: shown.cardId,
      textId,
      kind: shown.kind,
      rating: 1,
      round: null,
      reviewedAt: NOW,
    });
    const after = await queueOf();
    expect(after.facts).toEqual([]);
    expect(after.cards.map((item) => item.cardId)).toEqual(before.cards.map((item) => item.cardId));
  });
});
