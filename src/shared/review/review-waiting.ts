// Leituras da fila que só as telas dos cards fazem: fora de `review-queue.ts`, que vai na primeira visita.
import { useSyncExternalStore } from 'react';
import type { PendingUndo } from '@/domain/review-queue';
import { getReviewQueue, type QueuedReview, type ReviewQueueItem } from './review-queue';

// O que a fila guarda, separado para a tela descontar do baralho (`withPending`).
export function splitPending(items: readonly ReviewQueueItem[]): { answers: QueuedReview[]; undone: PendingUndo[] } {
  const answers: QueuedReview[] = [];
  const undone: PendingUndo[] = [];
  for (const item of items) {
    if (!('undo' in item)) answers.push(item);
    else {
      const { undo, cardId, round, reviewedAt, previous } = item;
      undone.push({ answerId: undo, cardId, round, reviewedAt, previous });
    }
  }
  return { answers, undone };
}

const noSubscribe = () => () => undefined;

// Nada espera envio, nem um desfazer: só então o que o servidor diz vale sem desconto.
export function useReviewQueueEmpty(): boolean {
  const queue = getReviewQueue();
  return useSyncExternalStore(
    queue?.subscribe ?? noSubscribe,
    () => (queue?.items().length ?? 0) === 0,
    () => true,
  );
}
