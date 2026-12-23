import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_CARD_STATE } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import { FREE_REVIEW_QUEUE_KEY_PREFIX, getFreeReviewQueue } from '@/shared/review/free-review-queue';
import { getReviewQueue, REVIEW_QUEUE_KEY_PREFIX, useReviewQueueState } from '@/shared/review/review-queue';
import { recordFreeReview, recordReview } from './cards.server';
import { startReviewDelivery } from './review-delivery';

vi.mock('./cards.server', () => ({
  recordReview: vi.fn(async () => ({ status: 'recorded' })),
  recordFreeReview: vi.fn(async () => ({ status: 'recorded' })),
}));

const NOW = '2026-12-23T12:00:00.000Z';

describe('2.1b C-05: o envio das respostas carregado depois', () => {
  beforeEach(() => window.localStorage.clear());

  it('quem já acompanhava a fila vê o que ficou guardado, e a entrega envia com a conta que entrou', async () => {
    const me = newId();
    const textId = newId();
    const answer = {
      id: newId(),
      cardId: newId(),
      sentenceId: newId(),
      textId,
      kind: 'reading',
      rating: 3,
      round: 0,
      reviewedAt: NOW,
      previousReviewAt: null,
      next: { ...NEW_CARD_STATE, dueAt: NOW, lastReviewAt: NOW, state: 1, reps: 1 },
    };
    window.localStorage.setItem(`${REVIEW_QUEUE_KEY_PREFIX}${me}`, JSON.stringify([answer]));
    // Antes de a entrega carregar a fila já existe, para quem só lê.
    const queue = getReviewQueue();
    const seen: number[] = [];
    queue?.subscribe(() => seen.push(queue.getSnapshot().pendingByText[textId] ?? 0));

    const stop = startReviewDelivery(me);
    await queue?.flush();
    stop();

    expect(seen.slice(0, 2)).toEqual([1, 0]);
    expect(recordReview).toHaveBeenCalledExactlyOnceWith({
      data: expect.objectContaining({ id: answer.id, userId: me }),
    });
  });

  it('2.1c C-06: o aviso e a trava somam as duas filas, e a mesma entrega envia o estudo livre', async () => {
    const me = newId();
    const textId = newId();
    const item = { id: newId(), cardId: newId(), textId, kind: 'reading', rating: 1, reviewedAt: NOW };
    const review = {
      ...item,
      id: newId(),
      sentenceId: newId(),
      round: 0,
      previousReviewAt: null,
      next: { ...NEW_CARD_STATE, dueAt: NOW, lastReviewAt: NOW, state: 1, reps: 1 },
    };
    window.localStorage.setItem(`${REVIEW_QUEUE_KEY_PREFIX}${me}`, JSON.stringify([review]));
    window.localStorage.setItem(`${FREE_REVIEW_QUEUE_KEY_PREFIX}${me}`, JSON.stringify([item]));
    vi.mocked(recordReview).mockRejectedValue(new Error('rede'));
    vi.mocked(recordFreeReview).mockRejectedValue(new Error('rede'));
    const { result, rerender } = renderHook(() => useReviewQueueState());

    const stop = startReviewDelivery(me);
    await Promise.all([getReviewQueue()?.flush(), getFreeReviewQueue()?.flush()]);
    rerender();
    expect(result.current).toMatchObject({ pending: 2, pendingByText: { [textId]: 2 } });

    vi.mocked(recordFreeReview).mockResolvedValue({ status: 'recorded' });
    await getFreeReviewQueue()?.flush();
    rerender();
    stop();
    expect(recordFreeReview).toHaveBeenLastCalledWith({ data: { ...item, userId: me } });
    expect(window.localStorage.getItem(`${FREE_REVIEW_QUEUE_KEY_PREFIX}${me}`)).toBe('[]');
  });
});
