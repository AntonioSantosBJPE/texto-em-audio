import { describe, expect, it } from 'vitest';
import {
  formatInterval,
  NEW_CARD_STATE,
  previewReview,
  REVIEW_RATINGS,
  type SchedulableCard,
  scheduleReview,
} from './review-schedule';
import { effectiveReviewTime } from './review-time';

const CREATED = '2026-12-20T10:00:00.000Z';
const NOW = '2026-12-23T12:00:00.000Z';
const card: SchedulableCard = { ...NEW_CARD_STATE, cardId: 'c', createdAt: CREATED };

describe('C-02: agendamento FSRS-6', () => {
  it('card novo: os quatro intervalos do protótipo, com os passos de aprendizado', async () => {
    const preview = await previewReview(card, NOW);
    expect(REVIEW_RATINGS.map((rating) => formatInterval(preview[rating]))).toEqual(['1min', '6min', '10min', '8d']);
    expect(REVIEW_RATINGS.map((rating) => preview[rating].next.state)).toEqual([1, 1, 1, 2]);
    expect(preview[3].next).toMatchObject({ reps: 1, lapses: 0, learningStep: 1, lastReviewAt: NOW });
  });

  it('usa os pesos do FSRS-6: a estabilidade inicial de Bom é 2,3065', async () => {
    const { next } = await scheduleReview(card, 3, NOW);
    expect(next.stability).toBeCloseTo(2.3065, 4);
  });

  it('o que a prévia mostrou é o que se grava, também partindo do estado gravado', async () => {
    const first = await scheduleReview(card, 4, NOW);
    const review: SchedulableCard = { ...card, ...first.next };
    // O estado vai e volta por JSON (banco e fila do aparelho).
    const stored = JSON.parse(JSON.stringify(review)) as SchedulableCard;
    const at = '2027-01-02T09:00:00.000Z';
    const preview = await previewReview(review, at);
    for (const rating of REVIEW_RATINGS) {
      // biome-ignore lint/performance/noAwaitInLoops: cada resposta se confere sozinha
      expect(await scheduleReview(stored, rating, at)).toEqual(preview[rating]);
    }
    expect(preview[1].next).toMatchObject({ state: 3, lapses: 1, reps: 2 });
    expect(preview[3].next.state).toBe(2);
  });

  it('o piso do horário é a criação do card e a última resposta', () => {
    const fresh = { createdAt: CREATED, lastReviewAt: null };
    expect(effectiveReviewTime('2000-01-01T00:00:00.000Z', fresh)).toBe(CREATED);
    expect(effectiveReviewTime(NOW, fresh)).toBe(NOW);
    expect(effectiveReviewTime('2026-12-22T00:00:00.000Z', { createdAt: CREATED, lastReviewAt: NOW })).toBe(NOW);
  });

  it('relógio atrasado não derruba o agendamento: vale o piso', async () => {
    const first = await scheduleReview(card, 4, NOW);
    const late = await scheduleReview({ ...card, ...first.next }, 3, '2000-01-01T00:00:00.000Z');
    expect(late.at).toBe(NOW);
    expect(late.next.lastReviewAt).toBe(NOW);
    expect(Date.parse(late.next.dueAt ?? '')).toBeGreaterThan(Date.parse(NOW));
  });
});
