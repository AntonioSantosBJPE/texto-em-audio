// O lado do envio das filas de respostas. Só `review-delivery` (tardio) o importa: as filas vão na primeira visita.
import type { FreeReviewAnswer, ReviewAnswer, UndoReviewAnswer } from '@/domain/review-queue';
import { browserStorage } from '@/shared/lib/browser-storage';
import type { SendResult, StorageLike } from '@/shared/listen/device-queue';
import {
  configureFreeReviewQueue,
  FREE_REVIEW_QUEUE_KEY_PREFIX,
  type FreeReviewWire,
  isUndo,
} from './free-review-queue';
import {
  configureReviewQueue,
  isAnswer,
  REVIEW_QUEUE_KEY_PREFIX,
  type ReviewQueueItem,
  type ReviewWire,
} from './review-queue';

export type SendReview = (answer: ReviewAnswer) => Promise<SendResult>;
export type SendFreeReview = (answer: FreeReviewAnswer) => Promise<SendResult>;
export type SendUndo = (answer: UndoReviewAnswer) => Promise<SendResult>;

// A corrente que perdeu sai inteira: a resposta recusada e as que nasceram dela (cada uma parte do horário da anterior).
function lostChain(
  sent: ReviewQueueItem,
  status: 'discarded' | 'ahead',
  waiting: readonly ReviewQueueItem[],
  current: readonly ReviewQueueItem[],
): ReadonlySet<string> {
  // O servidor nunca recusa um desfazer, e ele não é elo de corrente nenhuma.
  if (!isAnswer(sent)) return new Set();
  const before = waiting.filter(isAnswer);
  const now = current.filter(isAnswer);
  // Rodada adiantada com a anterior ainda na fila ao enviar: ela só não chegou.
  if (status === 'ahead' && before.some((item) => item.cardId === sent.cardId && item.round < sent.round))
    return new Set();
  const chain = [sent];
  for (const item of now.filter((other) => other.cardId === sent.cardId).sort((a, b) => a.round - b.round)) {
    const born = chain.some((from) => item.round === from.round + 1 && item.previousReviewAt === from.reviewedAt);
    if (born) chain.push(item);
  }
  return new Set(chain.map((item) => item.id));
}

// A chave que o app usava antes do desfazer: o código antigo descartaria o desfazer ao regravar a dele.
export const LEGACY_REVIEW_QUEUE_KEY_PREFIX = 'tea.review-queue.v1.';
export const LEGACY_FREE_REVIEW_QUEUE_KEY_PREFIX = 'tea.free-review-queue.v1.';

function entries(raw: string | null): { id?: unknown }[] {
  const data: unknown = JSON.parse(raw ?? '[]');
  return Array.isArray(data) ? data : [];
}

// Passa o que está na chave anterior para o fim da atual; só esvazia a anterior depois de gravada a atual. Quem valida
// cada item é a fila, ao ler.
function adopt(storage: StorageLike | null, from: string, to: string) {
  return (userId: string) => {
    if (!storage) return;
    try {
      const old = entries(storage.getItem(from + userId));
      if (old.length === 0) return;
      const current = entries(storage.getItem(to + userId));
      const known = new Set(current.map((item) => item.id));
      storage.setItem(to + userId, JSON.stringify([...current, ...old.filter((item) => !known.has(item.id))]));
      storage.setItem(from + userId, '[]');
    } catch {
      // Cheio, bloqueado ou estragado: a anterior fica como está, para a próxima vez.
    }
  };
}

export function reviewWire(
  send: SendReview,
  sendUndo: SendUndo,
  storage: StorageLike | null = browserStorage(),
): ReviewWire {
  return {
    beforeRead: adopt(storage, LEGACY_REVIEW_QUEUE_KEY_PREFIX, REVIEW_QUEUE_KEY_PREFIX),
    send: (item, userId) => {
      if (isAnswer(item)) {
        const { sentenceId: _sentence, next: _next, ...answer } = item;
        return send({ ...answer, userId });
      }
      const { undo, cardId, textId, kind, rating, round, reviewedAt } = item;
      return sendUndo({ id: undo, userId, cardId, textId, kind, rating, round, reviewedAt });
    },
    drop: lostChain,
  };
}

export function freeReviewWire(
  send: SendFreeReview,
  sendUndo: SendUndo,
  storage: StorageLike | null = browserStorage(),
): FreeReviewWire {
  return {
    beforeRead: adopt(storage, LEGACY_FREE_REVIEW_QUEUE_KEY_PREFIX, FREE_REVIEW_QUEUE_KEY_PREFIX),
    send: (item, userId) => {
      if (!isUndo(item)) return send({ ...item, userId });
      const { undo, undoneAt: _at, id: _id, ...answer } = item;
      return sendUndo({ ...answer, id: undo, userId, round: null });
    },
  };
}

export function configureReviewSend(send: SendReview, sendUndo: SendUndo): void {
  configureReviewQueue(reviewWire(send, sendUndo));
}

export function configureFreeReviewSend(send: SendFreeReview, sendUndo: SendUndo): void {
  configureFreeReviewQueue(freeReviewWire(send, sendUndo));
}
