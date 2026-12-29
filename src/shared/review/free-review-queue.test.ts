import { beforeEach, describe, expect, it } from 'vitest';
import type { FreeReviewAnswer, ReviewAnswer } from '@/domain/review-queue';
import { NEW_CARD_STATE } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import { FREE_REVIEW_QUEUE_KEY_PREFIX, FreeReviewQueue, type QueuedFreeReview } from './free-review-queue';
import { REVIEW_QUEUE_KEY_PREFIX, ReviewQueue } from './review-queue';
import {
  freeReviewWire,
  LEGACY_REVIEW_QUEUE_KEY_PREFIX,
  reviewWire,
  type SendFreeReview,
  type SendReview,
  type SendUndo,
} from './review-send';

const ME = newId();
const OTHER = newId();
const TEXT = newId();
const NOW = '2026-12-23T12:00:00.000Z';

let table: Map<string, string>;
const deps = {
  storage: {
    getItem: (key: string) => table.get(key) ?? null,
    setItem: (key: string, value: string) => void table.set(key, value),
  },
  now: () => Date.parse(NOW),
  setInterval: () => 1,
  clearInterval: () => undefined,
  page: null,
};
const freeQueue = (send: SendFreeReview, sendUndo: SendUndo = send as never) =>
  new FreeReviewQueue({ ...deps, ...freeReviewWire(send, sendUndo, deps.storage) });
const reviewQueue = (send: SendReview) =>
  new ReviewQueue({ ...deps, ...reviewWire(send, send as never, deps.storage) });

const answer = (): QueuedFreeReview => ({
  id: newId(),
  cardId: newId(),
  textId: TEXT,
  kind: 'reading',
  rating: 1,
  reviewedAt: NOW,
});
// O item como a 2.1b o guarda, escrito à mão no storage.
const reviewItem = () => ({
  ...answer(),
  rating: 3,
  sentenceId: newId(),
  round: 0,
  previousReviewAt: null,
  next: { ...NEW_CARD_STATE, dueAt: NOW, lastReviewAt: NOW, state: 1, reps: 1 },
});

function server() {
  const state = { online: true, account: ME };
  const received: (FreeReviewAnswer | ReviewAnswer)[] = [];
  const send = async (item: FreeReviewAnswer | ReviewAnswer) => {
    if (!state.online) throw new Error('rede fora');
    if (item.userId !== state.account) return { status: 'wrong_account' as const };
    received.push(item);
    return { status: 'recorded' as const };
  };
  return { state, received, send };
}

const stored = (prefix: string, userId = ME) => JSON.parse(table.get(`${prefix}${userId}`) ?? '[]');
const offline = () => Promise.reject(new Error('rede'));

describe('2.1c C-06: fila do estudo livre', () => {
  beforeEach(() => {
    table = new Map();
  });

  it('sem rede fica guardada, sobrevive a recarregar e vai uma vez, com a conta dona', async () => {
    const api = server();
    api.state.online = false;
    const item = answer();
    const before = freeQueue(api.send);
    before.signIn(ME);
    before.put(item);
    before.put({ ...item, rating: 3 });
    await before.flush();
    expect(stored(FREE_REVIEW_QUEUE_KEY_PREFIX)).toEqual([item]);
    expect(before.getSnapshot()).toMatchObject({ pending: 1, pendingByText: { [TEXT]: 1 } });

    api.state.online = true;
    const reloaded = freeQueue(api.send);
    reloaded.signIn(ME);
    await reloaded.flush();
    await reloaded.flush();
    expect(api.received).toEqual([{ ...item, userId: ME }]);
    expect(stored(FREE_REVIEW_QUEUE_KEY_PREFIX)).toEqual([]);
  });

  it('trocar de conta não leva a resposta, e a sessão de outra conta não a perde', async () => {
    const api = server();
    api.state.account = OTHER;
    const queue = freeQueue(api.send);
    queue.signIn(ME);
    queue.put(answer());
    await queue.flush();
    queue.signIn(OTHER);
    await queue.flush();
    expect(api.received).toEqual([]);
    expect(queue.getSnapshot().pending).toBe(0);
    expect(stored(FREE_REVIEW_QUEUE_KEY_PREFIX)).toHaveLength(1);

    api.state.account = ME;
    queue.signIn(ME);
    await queue.flush();
    expect(api.received.map((item) => item.userId)).toEqual([ME]);
  });

  it('o guardado pela 2.1b antes da atualização ainda é entregue, com a fila livre ao lado', async () => {
    const old = reviewItem();
    table.set(`${LEGACY_REVIEW_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([old]));
    const api = server();
    const free = freeQueue(api.send);
    free.signIn(ME);
    free.put(answer());
    await free.flush();
    const review = reviewQueue(api.send);
    review.signIn(ME);
    await review.flush();
    expect(api.received.map((item) => item.id)).toContain(old.id);
    expect(api.received).toHaveLength(2);
    expect(stored(REVIEW_QUEUE_KEY_PREFIX)).toEqual([]);
  });

  it('uma fila travada não segura nem descarta a outra', async () => {
    const api = server();
    table.set(`${REVIEW_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([reviewItem()]));
    table.set(`${FREE_REVIEW_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([answer()]));
    const stuckReview = reviewQueue(offline);
    const free = freeQueue(api.send);
    stuckReview.signIn(ME);
    free.signIn(ME);
    await Promise.all([stuckReview.flush(), free.flush()]);
    expect(stored(FREE_REVIEW_QUEUE_KEY_PREFIX)).toEqual([]);
    expect(stored(REVIEW_QUEUE_KEY_PREFIX)).toHaveLength(1);

    table.set(`${FREE_REVIEW_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([answer()]));
    const stuckFree = freeQueue(offline);
    const review = reviewQueue(api.send);
    stuckFree.signIn(ME);
    review.signIn(ME);
    await Promise.all([stuckFree.flush(), review.flush()]);
    expect(stored(REVIEW_QUEUE_KEY_PREFIX)).toEqual([]);
    expect(stored(FREE_REVIEW_QUEUE_KEY_PREFIX)).toHaveLength(1);
  });
});

describe('4.5 C-03 e C-04: o desfazer na fila do estudo livre', () => {
  beforeEach(() => {
    table = new Map();
  });

  it('sem rede: resposta, desfazer e a nova nota vão nessa ordem depois de recarregar, e só a nova conta', async () => {
    const a = answer();
    const other = answer();
    const undo = { ...a, id: newId(), undo: a.id, undoneAt: NOW };
    const b = { ...a, id: newId(), rating: 3 as const };
    const writer = freeQueue(offline, offline);
    writer.signIn(ME);
    for (const item of [other, a, undo, b]) writer.put(item);
    await writer.flush();
    expect(writer.getSnapshot()).toMatchObject({ pending: 2, pendingByText: { [TEXT]: 4 } });

    const log: unknown[] = [];
    const queue = freeQueue(
      async (item) => {
        log.push(item.id);
        return { status: 'recorded' };
      },
      async (item) => {
        log.push(item);
        return { status: 'recorded' };
      },
    );
    queue.signIn(ME);
    await queue.flush();
    const { id, ...rest } = a;
    expect(log).toEqual([other.id, id, { ...rest, id, userId: ME, round: null }, b.id]);
    expect(stored(FREE_REVIEW_QUEUE_KEY_PREFIX)).toEqual([]);
  });
});
