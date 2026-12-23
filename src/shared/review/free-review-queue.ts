import { z } from 'zod';
import type { FreeReviewAnswer } from '@/domain/review-queue';
import { DeviceQueue, type DeviceQueueDeps, type SendResult } from '../listen/device-queue';
import { type BrowserQueueDeps, createQueueSingleton } from '../listen/queue-singleton';

// Fila das respostas do estudo livre (spec 2.1c, C-06): as mesmas garantias da fila da revisão, em chave própria. Assim o
// guardado antes dela segue como está, uma não trava a outra e uma aba com o código antigo não descarta o item livre.
export type QueuedFreeReview = Omit<FreeReviewAnswer, 'userId'>;

export type SendFreeReview = (answer: FreeReviewAnswer) => Promise<SendResult>;

export const FREE_REVIEW_QUEUE_KEY_PREFIX = 'tea.free-review-queue.v1.';

const itemSchema = z.strictObject({
  id: z.uuid({ version: 'v7' }),
  cardId: z.uuid(),
  textId: z.uuid(),
  kind: z.enum(['listening', 'reading']),
  rating: z.literal([1, 3]),
  reviewedAt: z.iso.datetime({ offset: true }),
});

export type FreeReviewQueueDeps = Omit<
  DeviceQueueDeps<QueuedFreeReview>,
  'keyPrefix' | 'itemSchema' | 'send' | 'merge' | 'ageOf' | 'drop'
> & {
  send: SendFreeReview;
};

export class FreeReviewQueue extends DeviceQueue<QueuedFreeReview> {
  constructor({ send, ...deps }: FreeReviewQueueDeps) {
    super({
      ...deps,
      keyPrefix: FREE_REVIEW_QUEUE_KEY_PREFIX,
      itemSchema,
      send: (item, userId) => send({ ...item, userId }),
      merge: (existing) => existing,
      ageOf: (item) => Date.parse(item.reviewedAt),
    });
  }
}

let sender: SendFreeReview = () => Promise.reject(new Error('fila do estudo livre sem envio'));

const singleton = createQueueSingleton((deps: BrowserQueueDeps<SendFreeReview>) => new FreeReviewQueue(deps));
const forward: SendFreeReview = (answer) => sender(answer);
singleton.configure(forward);

export function configureFreeReviewQueue(send: SendFreeReview): void {
  sender = send;
}

export const getFreeReviewQueue = singleton.get;
