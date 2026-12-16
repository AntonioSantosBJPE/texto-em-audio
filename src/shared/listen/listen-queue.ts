import { z } from 'zod';
import {
  DEVICE_QUEUE_FLUSH_INTERVAL_MS,
  DEVICE_QUEUE_STALE_AFTER_MS,
  DeviceQueue,
  type DeviceQueueDeps,
  type DeviceQueueState,
  EMPTY_DEVICE_QUEUE_STATE,
  type SendResult,
  type StorageLike,
} from './device-queue';

// Fila de escutas no aparelho (spec 1.7, D6; arquitetura §4 e §5): a escuta nasce aqui, com ID e horário do aparelho, e a
// mecânica da fila (guardar, reenviar, esperar a rede) é a `DeviceQueue`, a mesma das sessões de estudo.

export type ListenSource = 'study' | 'playlist';

export type QueuedListen = { id: string; textId: string; variantId: string; source: ListenSource; listenedAt: string };

export type SendListen = (item: QueuedListen, userId: string) => Promise<SendResult>;

export const LISTEN_FLUSH_INTERVAL_MS = DEVICE_QUEUE_FLUSH_INTERVAL_MS;
export const LISTEN_STALE_AFTER_MS = DEVICE_QUEUE_STALE_AFTER_MS;
export const LISTEN_QUEUE_KEY_PREFIX = 'tea.listen-queue.v1.';

export type ListenQueueState = DeviceQueueState;
export const EMPTY_LISTEN_QUEUE_STATE = EMPTY_DEVICE_QUEUE_STATE;
export type { StorageLike };

export type ListenQueueDeps = {
  storage: StorageLike | null;
  send: SendListen;
  now: () => number;
  newId: () => string;
  setInterval: DeviceQueueDeps<QueuedListen>['setInterval'];
  clearInterval: DeviceQueueDeps<QueuedListen>['clearInterval'];
  page: DeviceQueueDeps<QueuedListen>['page'];
};

const itemSchema = z.strictObject({
  // v7 como o servidor exige: item com outro ID seria recusado para sempre e travaria a fila.
  id: z.uuid({ version: 'v7' }),
  textId: z.uuid(),
  variantId: z.uuid(),
  // Item gravado antes da 1.10 não tem origem: vale `study`.
  source: z.enum(['study', 'playlist']).default('study'),
  listenedAt: z.iso.datetime({ offset: true }),
});

export class ListenQueue extends DeviceQueue<QueuedListen> {
  readonly #listenDeps: ListenQueueDeps;

  constructor(deps: ListenQueueDeps) {
    super({
      storage: deps.storage,
      keyPrefix: LISTEN_QUEUE_KEY_PREFIX,
      itemSchema,
      send: deps.send,
      // Cada escuta tem ID novo: nunca há o que fundir.
      merge: (_existing, incoming) => incoming,
      ageOf: (item) => Date.parse(item.listenedAt),
      now: deps.now,
      setInterval: deps.setInterval,
      clearInterval: deps.clearInterval,
      page: deps.page,
    });
    this.#listenDeps = deps;
  }

  // O contador sobe na hora (otimista); o envio vem em seguida. `null` sem conta no app.
  enqueue(input: { textId: string; variantId: string; source?: ListenSource }): string | null {
    const item: QueuedListen = {
      id: this.#listenDeps.newId(),
      textId: input.textId,
      variantId: input.variantId,
      source: input.source ?? 'study',
      listenedAt: new Date(this.#listenDeps.now()).toISOString(),
    };
    return this.put(item) ? item.id : null;
  }
}
