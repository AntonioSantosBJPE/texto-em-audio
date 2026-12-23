import { beforeEach, describe, expect, it } from 'vitest';
import type { ReviewAnswer } from '@/domain/review-queue';
import { NEW_CARD_STATE } from '@/domain/review-schedule';
import { newId } from '@/shared/lib/id';
import type { SendResult } from '../listen/device-queue';
import { type QueuedReview, REVIEW_QUEUE_KEY_PREFIX, ReviewQueue, type SendReview } from './review-queue';

const ME = newId();
const OTHER = newId();
const TEXT = newId();
const NOW = '2026-12-23T12:00:00.000Z';

let table: Map<string, string>;
const storage = {
  getItem: (key: string) => table.get(key) ?? null,
  setItem: (key: string, value: string) => void table.set(key, value),
};

const answer = (): QueuedReview => ({
  id: newId(),
  cardId: newId(),
  sentenceId: newId(),
  textId: TEXT,
  kind: 'reading',
  rating: 3,
  round: 0,
  reviewedAt: NOW,
  previousReviewAt: null,
  next: { ...NEW_CARD_STATE, dueAt: NOW, lastReviewAt: NOW, state: 1, reps: 1 },
});

// Servidor falso: recusa a conta que não é a da sessão, como o `recordReview`.
function server() {
  const state = { online: true, account: ME };
  const received: ReviewAnswer[] = [];
  const send = async (item: ReviewAnswer) => {
    if (!state.online) throw new Error('rede fora');
    if (item.userId !== state.account) return { status: 'wrong_account' as const };
    received.push(item);
    return { status: 'recorded' as const };
  };
  return { state, received, send };
}

const queueOf = (send: SendReview) =>
  new ReviewQueue({
    storage,
    send,
    now: () => Date.parse(NOW),
    setInterval: () => 1,
    clearInterval: () => undefined,
    page: null,
  });

const stored = (userId: string) => JSON.parse(table.get(`${REVIEW_QUEUE_KEY_PREFIX}${userId}`) ?? '[]');

describe('2.1b C-05 e C-04: respostas na fila do aparelho', () => {
  beforeEach(() => {
    table = new Map();
  });

  it('sem rede a resposta fica guardada, sobrevive a recarregar e vai uma vez, sem o que é só do aparelho', async () => {
    const api = server();
    api.state.online = false;
    const item = answer();
    const before = queueOf(api.send);
    before.signIn(ME);
    before.put(item);
    before.put({ ...item, rating: 1 });
    await before.flush();
    expect(stored(ME)).toEqual([item]);
    expect(before.getSnapshot()).toMatchObject({ pending: 1, pendingByText: { [TEXT]: 1 } });

    api.state.online = true;
    const reloaded = queueOf(api.send);
    reloaded.signIn(ME);
    await reloaded.flush();
    await reloaded.flush();
    const { sentenceId: _sentence, next: _next, ...sent } = item;
    expect(api.received).toEqual([{ ...sent, userId: ME }]);
    expect(stored(ME)).toEqual([]);
  });

  it('trocar de conta não leva a resposta: a outra conta não a envia, e a dona envia depois', async () => {
    const api = server();
    api.state.online = false;
    const queue = queueOf(api.send);
    queue.signIn(ME);
    queue.put(answer());
    await queue.flush();

    api.state.online = true;
    api.state.account = OTHER;
    queue.signIn(OTHER);
    await queue.flush();
    expect(api.received).toEqual([]);
    expect(queue.getSnapshot().pending).toBe(0);
    expect(stored(ME)).toHaveLength(1);

    api.state.account = ME;
    queue.signIn(ME);
    await queue.flush();
    expect(api.received.map((item) => item.userId)).toEqual([ME]);
  });

  it('a sessão do servidor já é de outra conta: a resposta não vai e não se perde', async () => {
    const api = server();
    api.state.account = OTHER;
    const queue = queueOf(api.send);
    queue.signIn(ME);
    queue.put(answer());
    await queue.flush();
    expect(api.received).toEqual([]);
    expect(stored(ME)).toHaveLength(1);
  });
});

describe('2.1b C-04: corrente de respostas que o servidor não grava', () => {
  beforeEach(() => {
    table = new Map();
  });

  // Três respostas em corrente do mesmo card e uma de outro.
  function chain() {
    const first = answer();
    const link = (from: QueuedReview, minute: number): QueuedReview => ({
      ...from,
      id: newId(),
      round: from.round + 1,
      previousReviewAt: from.reviewedAt,
      reviewedAt: `2026-12-23T12:0${minute}:00.000Z`,
    });
    const second = link(first, 1);
    return [first, second, link(second, 2), answer()] as const;
  }

  // Grava na `queue` sem rede e devolve a fila religada a um servidor que responde o que `reply` disser.
  async function drain(items: readonly QueuedReview[], reply: (answer: ReviewAnswer) => SendResult['status']) {
    const off = server();
    off.state.online = false;
    const writer = queueOf(off.send);
    writer.signIn(ME);
    for (const item of items) writer.put(item);
    await writer.flush();
    const sent: string[] = [];
    const queue = queueOf(async (item) => {
      sent.push(item.id);
      return { status: reply(item) };
    });
    queue.signIn(ME);
    await queue.flush();
    return { sent, left: stored(ME).map((item: QueuedReview) => item.id) };
  }

  it('descartada a primeira, as que nasceram dela saem sem envio; a de outro card segue', async () => {
    const items = chain();
    const [first, , , other] = items;
    const { sent, left } = await drain(items, (item) => (item.id === first.id ? 'discarded' : 'recorded'));
    expect(sent).toEqual([first.id, other.id]);
    expect(left).toEqual([]);
  });

  it('a resposta dada sobre o baralho já atualizado não é da corrente perdida', async () => {
    const [first] = chain();
    const fresh = { ...first, id: newId(), round: 1, previousReviewAt: '2026-12-23T11:00:00.000Z' };
    const { sent } = await drain([first, fresh], (item) => (item.id === first.id ? 'discarded' : 'recorded'));
    expect(sent).toEqual([first.id, fresh.id]);
  });

  it('rodada adiantada sem a anterior na fila é solta, com as sucessoras', async () => {
    const [, second, third] = chain();
    const { sent, left } = await drain([second, third], () => 'ahead');
    expect(sent).toEqual([second.id]);
    expect(left).toEqual([]);
  });

  it('com a anterior ainda na fila (relógio adiantado, outra aba), nada se perde', async () => {
    const [first, second, third] = chain();
    const { left } = await drain([first, second, third], (item) => (item.id === first.id ? 'rejected' : 'ahead'));
    expect(left).toEqual([first.id, second.id, third.id]);
  });

  it('erro de rede não descarta nada', async () => {
    const items = chain();
    const { left } = await drain(items, () => {
      throw new Error('rede');
    });
    expect(left).toHaveLength(4);
  });
});
