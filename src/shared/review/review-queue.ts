import { useEffect, useRef, useSyncExternalStore } from 'react';
import { z } from 'zod';
import type { PendingReview, ReviewAnswer } from '@/domain/review-queue';
import {
  DeviceQueue,
  type DeviceQueueDeps,
  type DeviceQueueState,
  EMPTY_DEVICE_QUEUE_STATE,
  type SendResult,
} from '../listen/device-queue';
import { type BrowserQueueDeps, createQueueSingleton } from '../listen/queue-singleton';
import { getFreeReviewQueue } from './free-review-queue';

// Fila das respostas de card no aparelho (spec 2.1b, D8): a mecânica é a `DeviceQueue`, das escutas e das sessões. A
// conta não vai no item: cada uma tem a sua chave, e o envio leva a dona da fila.
export type QueuedReview = Omit<ReviewAnswer, 'userId'> &
  // `sentenceId` e `next` (o estado agendado) são só do aparelho: a tela desconta a fila do baralho lido (`withPending`).
  PendingReview;

export type SendReview = (answer: ReviewAnswer) => Promise<SendResult>;

export const REVIEW_QUEUE_KEY_PREFIX = 'tea.review-queue.v1.';

const date = z.iso.datetime({ offset: true });

const itemSchema = z.strictObject({
  // v7 como as outras filas (o servidor deduplica por ele).
  id: z.uuid({ version: 'v7' }),
  cardId: z.uuid(),
  sentenceId: z.uuid(),
  textId: z.uuid(),
  kind: z.enum(['listening', 'reading']),
  rating: z.literal([1, 2, 3, 4]),
  round: z.int().min(0),
  reviewedAt: date,
  previousReviewAt: date.nullable(),
  next: z.strictObject({
    dueAt: date.nullable(),
    lastReviewAt: date.nullable(),
    stability: z.number(),
    difficulty: z.number(),
    state: z.literal([0, 1, 2, 3]),
    learningStep: z.int(),
    scheduledDays: z.int(),
    reps: z.int(),
    lapses: z.int(),
  }),
});

export type ReviewQueueDeps = Omit<
  DeviceQueueDeps<QueuedReview>,
  'keyPrefix' | 'itemSchema' | 'send' | 'merge' | 'ageOf'
> & {
  send: SendReview;
};

// A corrente que perdeu sai inteira: a resposta recusada e as que nasceram dela (cada uma parte do horário da anterior).
function lostChain(
  sent: QueuedReview,
  status: 'discarded' | 'ahead',
  before: readonly QueuedReview[],
  now: readonly QueuedReview[],
): ReadonlySet<string> {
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

export class ReviewQueue extends DeviceQueue<QueuedReview> {
  constructor({ send, ...deps }: ReviewQueueDeps) {
    super({
      ...deps,
      keyPrefix: REVIEW_QUEUE_KEY_PREFIX,
      itemSchema,
      send: ({ sentenceId: _sentence, next: _next, ...answer }, userId) => send({ ...answer, userId }),
      drop: lostChain,
      // A resposta não muda depois de dada: o mesmo ID de novo é a mesma.
      merge: (existing) => existing,
      ageOf: (item) => Date.parse(item.reviewedAt),
    });
  }
}

// A fila existe antes de haver quem envie: a casca do app carrega o envio depois da primeira tela, e quem só lê a fila
// (o menu "Apagar") já a acompanha. Sem envio, o item fica guardado.
let sender: SendReview = () => Promise.reject(new Error('fila de respostas sem envio'));

const singleton = createQueueSingleton((deps: BrowserQueueDeps<SendReview>) => new ReviewQueue(deps));
const forward: SendReview = (answer) => sender(answer);
singleton.configure(forward);

export function configureReviewQueue(send: SendReview): void {
  sender = send;
}

export const getReviewQueue = singleton.get;

const noopSubscribe = () => () => undefined;
const emptyState = () => EMPTY_DEVICE_QUEUE_STATE;

type ReadableQueue = Pick<DeviceQueue<QueuedReview>, 'subscribe' | 'getSnapshot'>;

function useQueueState(queue: ReadableQueue | null): DeviceQueueState {
  return useSyncExternalStore(queue?.subscribe ?? noopSubscribe, queue?.getSnapshot ?? emptyState, emptyState);
}

function sumStates(a: DeviceQueueState, b: DeviceQueueState): DeviceQueueState {
  if (b.pending === 0) return a;
  if (a.pending === 0) return b;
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
  const pendingAtRead: readonly QueuedReview[] = getReviewQueue()?.items() ?? [];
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
