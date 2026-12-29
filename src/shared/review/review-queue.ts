import { useEffect, useRef, useSyncExternalStore } from 'react';
import { z } from 'zod';
import type { PendingReview, PendingUndo, ReviewAnswer } from '@/domain/review-queue';
import {
  DeviceQueue,
  type DeviceQueueDeps,
  type DeviceQueueState,
  EMPTY_DEVICE_QUEUE_STATE,
} from '../listen/device-queue';
import { type BrowserQueueDeps, createQueueSingleton } from '../listen/queue-singleton';
import { getFreeReviewQueue } from './free-review-queue';

// Fila das respostas de card no aparelho (spec 2.1b, D8): a mecânica é a `DeviceQueue`, das escutas e das sessões. A
// conta não vai no item: cada uma tem a sua chave, e o envio leva a dona da fila.
export type QueuedReview = Omit<ReviewAnswer, 'userId'> &
  // `sentenceId` e `next` (o estado agendado) são só do aparelho: a tela desconta a fila do baralho lido (`withPending`).
  PendingReview;

// O desfazer (spec 4.5) entra na mesma fila, atrás da resposta: assim a nova resposta só sai depois dele. `undo` é o ID
// da resposta; `previous`, o card de antes, para a tela descontar o que o servidor ainda conta.
export type QueuedReviewUndo = Omit<PendingUndo, 'answerId'> &
  Pick<QueuedReview, 'id' | 'sentenceId' | 'textId' | 'kind' | 'rating'> & { undo: string; undoneAt: string };

export type ReviewQueueItem = QueuedReview | QueuedReviewUndo;

// `.v2`: o código antigo descartaria o desfazer ao regravar a chave dele.
export const REVIEW_QUEUE_KEY_PREFIX = 'tea.review-queue.v2.';

const date = z.iso.datetime({ offset: true });

const cardStateSchema = z.strictObject({
  dueAt: date.nullable(),
  lastReviewAt: date.nullable(),
  stability: z.number(),
  difficulty: z.number(),
  state: z.literal([0, 1, 2, 3]),
  learningStep: z.int(),
  scheduledDays: z.int(),
  reps: z.int(),
  lapses: z.int(),
});

const baseSchema = z.strictObject({
  // v7 como as outras filas (o servidor deduplica por ele).
  id: z.uuid({ version: 'v7' }),
  cardId: z.uuid(),
  sentenceId: z.uuid(),
  textId: z.uuid(),
  kind: z.enum(['listening', 'reading']),
  rating: z.literal([1, 2, 3, 4]),
  round: z.int().min(0),
  reviewedAt: date,
});

const answerSchema = baseSchema.extend({ previousReviewAt: date.nullable(), next: cardStateSchema });

const undoSchema = baseSchema.extend({
  undo: z.uuid({ version: 'v7' }),
  undoneAt: date,
  previous: cardStateSchema,
});

const itemSchema = z.union([answerSchema, undoSchema]);

export const isAnswer = (item: ReviewQueueItem): item is QueuedReview => !('undo' in item);

// Como o item vai ao servidor e o que sai junto de uma recusa. Vem de `review-send.ts`, que só carrega depois da
// primeira tela: sem ele nada é enviado.
export type ReviewWire = Pick<DeviceQueueDeps<ReviewQueueItem>, 'send' | 'drop' | 'beforeRead'>;

export type ReviewQueueDeps = Omit<DeviceQueueDeps<ReviewQueueItem>, 'keyPrefix' | 'itemSchema' | 'merge' | 'ageOf'>;

export class ReviewQueue extends DeviceQueue<ReviewQueueItem> {
  constructor(deps: ReviewQueueDeps) {
    super({
      ...deps,
      keyPrefix: REVIEW_QUEUE_KEY_PREFIX,
      itemSchema,
      // A resposta não muda depois de dada: o mesmo ID de novo é a mesma.
      merge: (existing) => existing,
      ageOf: (item) => Date.parse('undo' in item ? item.undoneAt : item.reviewedAt),
    });
  }
}

// A fila existe antes de haver quem envie: a casca do app carrega o envio depois da primeira tela, e quem só lê a fila
// (o menu "Apagar") já a acompanha. Sem envio, o item fica guardado.
let wire: ReviewWire = { send: () => Promise.reject(new Error('fila sem envio')) };
const singleton = createQueueSingleton(
  (deps: BrowserQueueDeps<ReviewWire['send']>) =>
    new ReviewQueue({
      ...deps,
      drop: (...args) => wire.drop?.(...args) ?? new Set(),
      beforeRead: (userId) => wire.beforeRead?.(userId),
    }),
);
singleton.configure((item, userId) => wire.send(item, userId));

export function configureReviewQueue(next: ReviewWire): void {
  wire = next;
}

export const getReviewQueue = singleton.get;

const noopSubscribe = () => () => undefined;
const emptyState = () => EMPTY_DEVICE_QUEUE_STATE;

type ReadableQueue = Pick<DeviceQueue<ReviewQueueItem>, 'subscribe' | 'getSnapshot'>;

function useQueueState(queue: ReadableQueue | null): DeviceQueueState {
  return useSyncExternalStore(queue?.subscribe ?? noopSubscribe, queue?.getSnapshot ?? emptyState, emptyState);
}

function sumStates(a: DeviceQueueState, b: DeviceQueueState): DeviceQueueState {
  const pendingByText = { ...a.pendingByText };
  for (const [textId, count] of Object.entries(b.pendingByText))
    pendingByText[textId] = (pendingByText[textId] ?? 0) + count;
  return {
    pending: a.pending + b.pending,
    pendingByText,
    stale: a.stale || b.stale,
    unsaved: a.unsaved + b.unsaved,
  };
}

// Quantas respostas esperam, da revisão e do estudo livre (no total e por texto: resposta a caminho também trava o
// "Apagar").
export function useReviewQueueState(): DeviceQueueState {
  return sumStates(useQueueState(getReviewQueue()), useQueueState(getFreeReviewQueue()));
}

// Lê o que depende das respostas de card levando junto as que esperavam envio antes de ler: saindo da fila, a leitura
// pode já estar velha.
export async function readWithPendingReviews<T>(read: () => Promise<T>) {
  const pendingAtRead: readonly ReviewQueueItem[] = getReviewQueue()?.items() ?? [];
  return { ...(await read()), pendingAtRead };
}

// O servidor confirmou uma resposta: o baralho dele mudou, quem o mostra relê.
export function useOnReviewDelivered(onDelivered: () => void): void {
  const latest = useRef(onDelivered);
  useEffect(() => {
    latest.current = onDelivered;
  });
  useEffect(() => getReviewQueue()?.onDelivered(() => latest.current()), []);
}
