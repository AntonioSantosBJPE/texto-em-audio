import { and, asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildReviewQueue, type QueueCandidate } from '@/domain/review-queue';
import type { Settings } from '@/domain/settings';
import { newId } from '@/shared/lib/id';
import { createCardsUser, seedCards } from '../cards/cards.fixtures';
import { readReviewDeck, readTodayCandidates } from '../cards/review';
import { card, cardReview, sentence, textTable, textVariant, userSettings } from '../db/schema';
import { type TestDb, useTestDb } from '../db/test-db';
import { readToday } from './today';

// Meio-dia no Recife (UTC-3), o fuso padrão dos Ajustes; o dia 10/01 termina às 03:00Z do dia 11.
const NOW = new Date('2027-01-10T15:00:00.000Z');

describe('4.1 C-01 e C-03: os cards de hoje na leitura da Hoje', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createCardsUser(getDb());
  });

  const settings = (values: Partial<Settings>, userId = me) =>
    getDb()
      .insert(userSettings)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: userSettings.userId, set: values });
  const today = async (now = NOW) => (await readToday(getDb(), me, now)).cards;
  // A conta da aba Cards em "Todos": o baralho lido, cortado pela tela.
  async function tab(now = NOW) {
    const read = await readReviewDeck(getDb(), me, now);
    const window = { day: read.day, startMs: Date.parse(read.dayStartIso), endMs: Date.parse(read.dayEndIso) };
    const { newCount, reviewCount } = buildReviewQueue(read.pool, read.facts, window, { limits: read.limits });
    return newCount + reviewCount === 0 ? null : { newCount, reviewCount };
  }
  const both = async (now = NOW) => {
    const cards = await today(now);
    expect(cards).toEqual(await tab(now));
    return cards;
  };

  // Os cards de Leitura e de Escuta de cada frase do texto, na ordem das frases.
  async function cardsOf(db: TestDb, textId: string) {
    return await db
      .select({ id: card.id, kind: card.kind, position: sentence.position })
      .from(card)
      .innerJoin(sentence, eq(sentence.id, card.sentenceId))
      .innerJoin(textVariant, eq(textVariant.id, sentence.variantId))
      .where(eq(textVariant.textId, textId))
      .orderBy(asc(sentence.position), asc(card.kind));
  }
  const review = (id: string, dueAt: string, state = 2) =>
    getDb()
      .update(card)
      .set({ reps: 2, state, dueAt: new Date(dueAt), lastReviewAt: new Date('2027-01-01T12:00:00Z') })
      .where(eq(card.id, id));
  const answered = (textId: string, cardId: string | null, round: number, at = NOW, userId = me) =>
    getDb()
      .insert(cardReview)
      .values({ id: newId(), userId, cardId, textId, kind: 'reading', rating: 3, round, reviewedAt: at });
  const seed = (userId = me) => seedCards(getDb(), userId, { audio: true });

  it('uma vez por frase, sem arquivado nem card de outro usuário', async () => {
    const first = await seed();
    const second = await seed();
    await getDb().update(textTable).set({ archivedAt: NOW }).where(eq(textTable.id, second.textId));
    await seed(await createCardsUser(getDb()));
    expect(await both()).toEqual({ newCount: 3, reviewCount: 0 });
    expect(first.textId).not.toBe(second.textId);
  });

  it('limite de novos, revisões vencidas até o fim do dia e a virada no fuso de Ajustes', async () => {
    const one = await seed();
    const two = await seed();
    const [a, , b, , c] = await cardsOf(getDb(), one.textId);
    // Vence 23h30 no Recife: hoje. 00h30 do dia 11: amanhã. Ontem: hoje.
    await review(a?.id ?? '', '2027-01-11T02:30:00Z');
    await review(b?.id ?? '', '2027-01-11T03:30:00Z');
    await review(c?.id ?? '', '2027-01-09T12:00:00Z');
    await settings({ newCardsPerDay: 5 });
    const read = await both();
    // Novos: as três frases do segundo texto (nas do primeiro, uma frase com card vencido não traz o novo irmão).
    expect(read?.reviewCount).toBe(2);
    expect(read?.newCount).toBe(4);
    expect(two.textId).not.toBe(one.textId);
    // Em Noronha (UTC-2) o dia 10 acaba às 02:00Z: o das 02:30Z fica para amanhã.
    await settings({ timezone: 'America/Noronha' });
    expect((await both())?.reviewCount).toBe(1);
  });

  it('o respondido hoje gasta o limite, o passo volta e o irmão espera', async () => {
    const one = await seed();
    const [a, listening, b] = await cardsOf(getDb(), one.textId);
    await settings({ newCardsPerDay: 5 });
    await answered(one.textId, a?.id ?? '', 0);
    // Passo curto: o card respondido volta; o irmão da mesma frase (`listening`) não entra.
    await getDb()
      .update(card)
      .set({ reps: 1, state: 1, dueAt: new Date(NOW.getTime() + 600_000), lastReviewAt: NOW })
      .where(eq(card.id, a?.id ?? ''));
    expect(listening?.position).toBe(a?.position);
    expect(b?.position).not.toBe(a?.position);
    expect(await both()).toEqual({ newCount: 2, reviewCount: 1 });
    // O de ontem não gasta o limite de hoje.
    await answered(one.textId, b?.id ?? '', 0, new Date('2027-01-10T02:00:00Z'));
    expect(await both()).toEqual({ newCount: 2, reviewCount: 1 });
  });

  it('as respostas de hoje de outro usuário não gastam o meu limite nem mudam o meu número', async () => {
    const mine = await seed();
    const [a] = await cardsOf(getDb(), mine.textId);
    await review(a?.id ?? '', '2027-01-09T12:00:00Z');
    await settings({ newCardsPerDay: 5, reviewsPerDay: 25 });
    const other = await createCardsUser(getDb());
    const theirs = await seed(other);
    for (let at = 0; at < 25; at += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: conexão única no teste
      await answered(theirs.textId, null, 0, NOW, other);
      await answered(theirs.textId, null, 1, NOW, other);
    }
    expect(await today()).toEqual({ newCount: 2, reviewCount: 1 });
  });

  // O `db.execute` só declara o tipo da linha: aqui ela é conferida no banco.
  it('a leitura enxuta traz os campos que a regra usa, com os tipos certos', async () => {
    const { textId } = await seed();
    const [a] = await cardsOf(getDb(), textId);
    await review(a?.id ?? '', '2027-01-09T12:00:00Z');
    const rows = await readTodayCandidates(getDb(), me, Date.parse('2027-01-11T03:00:00Z'));
    const row = rows.find((item) => item.cardId === a?.id);
    const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)$/);
    expect(row).toEqual({
      cardId: expect.any(String),
      sentenceId: expect.any(String),
      textId,
      kind: expect.stringMatching(/^(listening|reading)$/),
      createdAt: iso,
      dueAt: iso,
      lastReviewAt: iso,
      state: 2,
      reps: 2,
      sentencePosition: expect.any(Number),
      translation: expect.any(String),
      startMs: expect.any(Number),
      endMs: expect.any(Number),
      hasAudio: true,
      archived: false,
    } satisfies Record<keyof QueueCandidate, unknown>);
    expect(Date.parse(row?.dueAt ?? '')).toBe(Date.parse('2027-01-09T12:00:00Z'));
  });

  it('tipo desligado em Ajustes não conta', async () => {
    const one = await seed();
    const rows = await cardsOf(getDb(), one.textId);
    await review(rows.find((item) => item.kind === 'listening')?.id ?? '', '2027-01-09T12:00:00Z');
    expect(await both()).toEqual({ newCount: 2, reviewCount: 1 });
    await settings({ listeningCards: false });
    expect(await both()).toEqual({ newCount: 3, reviewCount: 0 });
  });

  it('C-03: sem card, com o limite de revisões gasto ou com tudo respondido, não há o que mostrar', async () => {
    expect(await both()).toBeNull();
    const one = await seed();
    await settings({ newCardsPerDay: 0, reviewsPerDay: 25 });
    const [a] = await cardsOf(getDb(), one.textId);
    await review(a?.id ?? '', '2027-01-09T12:00:00Z');
    expect(await both()).toEqual({ newCount: 0, reviewCount: 1 });
    for (let at = 0; at < 25; at += 1)
      // biome-ignore lint/performance/noAwaitInLoops: conexão única no teste
      await answered(one.textId, null, 1);
    expect(await both()).toBeNull();
    await getDb()
      .delete(cardReview)
      .where(and(eq(cardReview.userId, me), eq(cardReview.round, 1)));
    await settings({ newCardsPerDay: 0, reviewsPerDay: 25 });
    // Respondido e agendado para depois: some.
    await review(a?.id ?? '', '2027-01-20T12:00:00Z');
    await answered(one.textId, a?.id ?? '', 1);
    expect(await both()).toBeNull();
  });
});
