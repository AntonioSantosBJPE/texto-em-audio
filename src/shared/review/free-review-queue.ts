import { z } from 'zod';
import type { FreeReviewAnswer } from '@/domain/review-queue';
import { DeviceQueue, type DeviceQueueDeps } from '../listen/device-queue';
import { type BrowserQueueDeps, createQueueSingleton } from '../listen/queue-singleton';

// Fila das respostas do estudo livre (spec 2.1c, C-06): as mesmas garantias da fila da revisão, em chave própria. Assim o
// guardado antes dela segue como está, uma não trava a outra e uma aba com o código antigo não descarta o item livre.
export type QueuedFreeReview = Omit<FreeReviewAnswer, 'userId'>;

// O desfazer (spec 4.5), atrás da resposta na mesma fila; `undo` é o ID dela.
export type QueuedFreeReviewUndo = QueuedFreeReview & { undo: string; undoneAt: string };

export type FreeReviewQueueItem = QueuedFreeReview | QueuedFreeReviewUndo;

// `.v2`: o código antigo descartaria o desfazer ao regravar a chave dele.
export const FREE_REVIEW_QUEUE_KEY_PREFIX = 'tea.free-review-queue.v2.';

const answerSchema = z.strictObject({
  id: z.uuid({ version: 'v7' }),
  cardId: z.uuid(),
  textId: z.uuid(),
  kind: z.enum(['listening', 'reading']),
  rating: z.literal([1, 3]),
  reviewedAt: z.iso.datetime({ offset: true }),
});

const undoSchema = answerSchema.extend({
  undo: z.uuid({ version: 'v7' }),
  undoneAt: z.iso.datetime({ offset: true }),
});

const itemSchema = z.union([answerSchema, undoSchema]);

export const isUndo = (item: FreeReviewQueueItem): item is QueuedFreeReviewUndo => 'undo' in item;

export type FreeReviewWire = Pick<DeviceQueueDeps<FreeReviewQueueItem>, 'send' | 'beforeRead'>;

type FreeReviewQueueDeps = Omit<
  DeviceQueueDeps<FreeReviewQueueItem>,
  'keyPrefix' | 'itemSchema' | 'merge' | 'ageOf' | 'drop'
>;

export class FreeReviewQueue extends DeviceQueue<FreeReviewQueueItem> {
  constructor(deps: FreeReviewQueueDeps) {
    super({
      ...deps,
      keyPrefix: FREE_REVIEW_QUEUE_KEY_PREFIX,
      itemSchema,
      merge: (existing) => existing,
      ageOf: (item) => Date.parse('undo' in item ? item.undoneAt : item.reviewedAt),
    });
  }
}

let wire: FreeReviewWire = { send: () => Promise.reject(new Error('fila sem envio')) };
const singleton = createQueueSingleton(
  (deps: BrowserQueueDeps<FreeReviewWire['send']>) =>
    new FreeReviewQueue({ ...deps, beforeRead: (userId) => wire.beforeRead?.(userId) }),
);
singleton.configure((item, userId) => wire.send(item, userId));

export function configureFreeReviewQueue(next: FreeReviewWire): void {
  wire = next;
}

export const getFreeReviewQueue = singleton.get;
