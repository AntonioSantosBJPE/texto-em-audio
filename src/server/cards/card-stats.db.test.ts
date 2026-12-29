import { and, eq, inArray } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildReviewQueue, scheduledToday } from '@/domain/review-queue';
import { newId } from '@/shared/lib/id';
import { card, cardReview, sentence } from '../db/schema';
import { useTestDb } from '../db/test-db';
import { saveSettings } from '../settings/settings';
import { archiveText } from '../texts/texts';
import { readCardStats } from './card-stats';
import { removeCards } from './cards';
import { createCardsUser, seedCards } from './cards.fixtures';
import { readReviewDeck } from './review';

// Meio-dia de 10/01/2027 em Recife (UTC-3).
const NOW = new Date('2027-01-10T15:00:00.000Z');

describe('2.1c: números dos cards (banco)', () => {
  const getDb = useTestDb();
  let me: string;
  beforeEach(async () => {
    me = await createCardsUser(getDb());
    await saveSettings(getDb(), me, { timezone: 'America/Recife' });
  });

  const seed = (userId = me) => seedCards(getDb(), userId, { audio: true });
  const stats = (userId = me) => readCardStats(getDb(), userId, NOW);
  const cards = (userId = me) => getDb().select().from(card).where(eq(card.userId, userId)).orderBy(card.id);
  const schedule = (id: string | string[], dueAt: string, scheduledDays = 1) =>
    getDb()
      .update(card)
      .set({ reps: 1, state: 2, dueAt: new Date(dueAt), scheduledDays, lastReviewAt: NOW, stability: 1, difficulty: 5 })
      .where(inArray(card.id, [id].flat()));

  async function answer(
    cardId: string,
    rating: number,
    at: string,
    round: number | null = 1,
    userId = me,
    undoneAt?: Date,
  ) {
    const [found] = await getDb()
      .select({ kind: card.kind })
      .from(card)
      .where(and(eq(card.id, cardId), eq(card.userId, userId)));
    await getDb()
      .insert(cardReview)
      .values({
        id: newId(),
        userId,
        cardId,
        textId: textOfSeed,
        kind: found?.kind ?? 'reading',
        rating,
        round,
        reviewedAt: new Date(at),
        undoneAt,
      });
  }
  let textOfSeed: string;
  async function six() {
    textOfSeed = (await seed()).textId;
    const ids = (await cards()).map((item) => item.id);
    expect(ids).toHaveLength(6);
    return ids as [string, string, string, string, string, string];
  }

  it('C-07: sem resposta o acerto fica vazio, e maduro é a partir de 21 dias', async () => {
    const [a, b] = await six();
    await schedule(a, '2027-01-11T12:00:00.000Z', 21);
    await schedule(b, '2027-01-11T12:00:00.000Z', 20);
    expect(await stats()).toMatchObject({ total: 6, mature: 1, retention: null });
  });

  it('C-07: vale a primeira resposta do dia no fuso, sem card novo nem estudo livre; Difícil, Bom e Fácil acertam', async () => {
    const [a, b, c, d, e, f] = await six();
    // Os três acertos possíveis e um erro que o "Bom" do mesmo dia não apaga.
    await answer(a, 2, '2027-01-09T12:00:00.000Z');
    await answer(b, 3, '2027-01-09T12:00:00.000Z');
    await answer(c, 4, '2027-01-09T12:00:00.000Z');
    await answer(d, 1, '2027-01-09T12:00:00.000Z');
    await answer(d, 3, '2027-01-09T13:00:00.000Z', 2);
    // Card novo: nem a primeira resposta nem os passos do mesmo dia contam.
    await answer(e, 1, '2027-01-09T12:00:00.000Z', 0);
    await answer(e, 1, '2027-01-09T12:10:00.000Z', 1);
    await answer(f, 1, '2027-01-09T12:00:00.000Z', null);
    expect((await stats()).retention).toBe(75);
  });

  it('C-07: o dia vira no fuso do usuário', async () => {
    const [a] = await six();
    // 23h30 e 00h30 em Recife: dois dias, e o mesmo dia em Noronha.
    await answer(a, 1, '2027-01-10T02:30:00.000Z');
    await answer(a, 3, '2027-01-10T03:30:00.000Z', 2);
    expect((await stats()).retention).toBe(50);
    await saveSettings(getDb(), me, { timezone: 'America/Noronha' });
    expect((await stats()).retention).toBe(0);
  });

  it('C-07: a janela é de 30 dias com hoje', async () => {
    const [a, b] = await six();
    await answer(a, 1, '2026-12-12T02:59:00.000Z');
    await answer(b, 3, '2026-12-12T03:00:00.000Z');
    expect((await stats()).retention).toBe(100);
  });

  it('C-07: próximos dias de amanhã a daqui a 6, só os agendados; hoje e atrasado saem do baralho', async () => {
    const [a, b, c, d, e] = await six();
    await schedule(a, '2027-01-01T12:00:00.000Z');
    await schedule(b, '2027-01-11T03:00:00.000Z');
    await schedule(c, '2027-01-12T02:59:00.000Z');
    await schedule(d, '2027-01-17T02:59:00.000Z');
    await schedule(e, '2027-01-17T03:00:00.000Z');
    expect((await stats()).nextDays).toEqual([2, 0, 0, 0, 0, 1]);
  });

  it('4.6 C-11: Escuta e Leitura da mesma frase no mesmo dia contam uma vez; em dias diferentes, uma em cada', async () => {
    await six();
    const all = await cards();
    const bySentence = [...new Set(all.map((item) => item.sentenceId))].map((sentenceId) =>
      all.filter((item) => item.sentenceId === sentenceId).map((item) => item.id),
    );
    const [first, second, third] = bySentence as [string[], string[], string[]];
    // Amanhã: as duas faces da primeira e as duas da segunda. A terceira se divide entre depois de amanhã e o dia seguinte.
    await schedule([...first, ...second], '2027-01-11T12:00:00.000Z');
    await schedule(third[0] ?? '', '2027-01-12T12:00:00.000Z');
    await schedule(third[1] ?? '', '2027-01-13T12:00:00.000Z');
    expect((await stats()).nextDays).toEqual([2, 1, 1, 0, 0, 0]);
  });

  it('D20: hoje conta uma por frase, como o "Revisar", com o irmão já respondido', async () => {
    const all = await six();
    await schedule(all, '2027-01-10T12:00:00.000Z');
    const today = async () => {
      const { pool, facts, dayStartIso, dayEndIso, day, limits } = await readReviewDeck(getDb(), me, NOW);
      const window = { day, startMs: Date.parse(dayStartIso), endMs: Date.parse(dayEndIso) };
      const queue = buildReviewQueue(pool, facts, window, { limits });
      return [scheduledToday(pool, facts, window), queue.cards.length, queue.leftReviews];
    };
    expect(await today()).toEqual([3, 3, 0]);
    // Respondida uma das duas, o card sai para outro dia e o irmão dela não entra na barra.
    const [first] = await cards();
    await answer(first?.id ?? '', 3, '2027-01-10T14:00:00.000Z');
    await schedule(first?.id ?? '', '2027-01-20T12:00:00.000Z');
    expect(await today()).toEqual([2, 2, 0]);
  });

  it('C-07: card agendado sem o que mostrar conta no total e fica fora dos próximos dias', async () => {
    await six();
    const marked = await cards();
    await seedCards(getDb(), me);
    const silent = (await cards()).filter((item) => !marked.some((other) => other.id === item.id));
    const [first] = marked;
    const untranslated = marked.filter((item) => item.sentenceId === first?.sentenceId);
    const unmarked = marked.filter((item) => item.sentenceId !== first?.sentenceId).slice(0, 2);
    const at = '2027-01-11T12:00:00.000Z';
    const hidden = [...untranslated, ...unmarked, ...silent.filter((other) => other.kind === 'listening')];
    await schedule(
      hidden.map((item) => item.id),
      at,
    );
    await getDb()
      .update(sentence)
      .set({ translation: '' })
      .where(eq(sentence.id, first?.sentenceId ?? ''));
    await getDb()
      .update(sentence)
      .set({ startMs: null, endMs: null })
      .where(eq(sentence.id, unmarked[0]?.sentenceId ?? ''));
    // Só a Leitura da frase sem marcação tem o que mostrar: a sem tradução, a Escuta sem marcação e a sem áudio, não.
    expect(unmarked.map((item) => item.kind).sort()).toEqual(['listening', 'reading']);
    expect(await stats()).toMatchObject({ total: 12, nextDays: [1, 0, 0, 0, 0, 0] });
  });

  it('C-07: tipo desligado, arquivado e card tirado ficam fora de tudo', async () => {
    const [a] = await six();
    const [first] = await cards();
    await schedule(a, '2027-01-11T12:00:00.000Z', 30);
    await answer(a, 1, '2027-01-09T12:00:00.000Z');
    await saveSettings(getDb(), me, first?.kind === 'listening' ? { listeningCards: false } : { readingCards: false });
    expect(await stats()).toMatchObject({ total: 3, mature: 0, retention: null, nextDays: [0, 0, 0, 0, 0, 0] });
    await saveSettings(getDb(), me, { listeningCards: true, readingCards: true });
    expect((await stats()).retention).toBe(0);
    await removeCards(getDb(), me, first?.sentenceId ?? '', true);
    expect(await stats()).toMatchObject({ total: 4, retention: null });
    await archiveText(getDb(), me, textOfSeed);
    expect(await stats()).toMatchObject({ total: 0, retention: null });
  });

  it('C-08: uma conta não soma card nem resposta de outra', async () => {
    const [a] = await six();
    await answer(a, 1, '2027-01-09T12:00:00.000Z');
    const other = await createCardsUser(getDb());
    await seed(other);
    expect(await stats(other)).toMatchObject({ total: 6, mature: 0, retention: null });
    expect((await stats()).total).toBe(6);
  });

  it('4.5 C-02: a resposta desfeita não entra no acerto, e a nova nota vale como a primeira do dia', async () => {
    const [a] = await six();
    await answer(a, 1, '2027-01-09T12:00:00.000Z', 1, me, NOW);
    expect((await stats()).retention).toBeNull();
    await answer(a, 3, '2027-01-09T12:01:00.000Z');
    expect((await stats()).retention).toBe(100);
  });
});
