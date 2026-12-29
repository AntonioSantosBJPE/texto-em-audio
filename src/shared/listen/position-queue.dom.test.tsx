import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@/shared/lib/id';
import { POSITION_QUEUE_KEY_PREFIX, PositionQueue, type QueuedPosition, type SendPosition } from './position-queue';

const ME = newId();
const OTHER = newId();
const TEXT = newId();
const VARIANT = newId();
const [ONE, TWO, THREE] = [newId(), newId(), newId()];

function makeQueue(send: SendPosition) {
  return new PositionQueue({
    storage: window.localStorage,
    send,
    now: () => Date.parse('2026-12-29T12:00:00.000Z'),
    setInterval: () => 1,
    clearInterval: () => undefined,
    page: null,
  });
}

const item = (sentenceId: string | null, minute: number): QueuedPosition => ({
  id: VARIANT,
  textId: TEXT,
  sentenceId,
  seenAt: `2026-12-29T12:0${minute}:00.000Z`,
});
const stored = (userId = ME): QueuedPosition[] =>
  JSON.parse(window.localStorage.getItem(`${POSITION_QUEUE_KEY_PREFIX}${userId}`) ?? '[]');
const offline: SendPosition = async () => {
  throw new Error('rede fora');
};

beforeEach(() => window.localStorage.clear());

describe('fila da posição do Desvendar', () => {
  it('uma por variante: a escrita mais nova substitui, mesmo com o relógio do aparelho atrasado', async () => {
    const queue = makeQueue(offline);
    queue.signIn(ME);
    queue.put(item(ONE, 3));
    queue.put(item(TWO, 2));
    await queue.flush();
    expect(stored()).toEqual([item(TWO, 2)]);
  });

  it('com um envio em voo, avançar leva no próximo só a mais nova', async () => {
    const sent: (string | null)[] = [];
    let release: () => void = () => undefined;
    const queue = makeQueue(async (next) => {
      sent.push(next.sentenceId);
      if (sent.length === 1) await new Promise<void>((resolve) => (release = resolve));
      return { status: 'recorded' };
    });
    queue.signIn(ME);
    queue.put(item(ONE, 1));
    queue.put(item(TWO, 2));
    queue.put(item(THREE, 3));
    release();
    await queue.flush();
    expect(sent).toEqual([ONE, THREE]);
    expect(stored()).toEqual([]);
  });

  it('o que o servidor descarta sai da fila', async () => {
    const send = vi.fn<SendPosition>(async () => ({ status: 'recorded' }));
    const queue = makeQueue(send);
    queue.signIn(ME);
    queue.put(item(null, 1));
    await queue.flush();
    expect(send).toHaveBeenCalledWith(item(null, 1), ME);
    expect(stored()).toEqual([]);
  });

  it('depois de entregue a aba ainda sabe a última; outra conta não a vê nem a envia', async () => {
    const send = vi.fn<SendPosition>(async () => ({ status: 'recorded' }));
    const queue = makeQueue(send);
    expect(queue.put(item(ONE, 1))).toBe(false);
    queue.signIn(ME);
    queue.put(item(TWO, 2));
    await queue.flush();
    expect(queue.latest(VARIANT)).toEqual({ id: VARIANT, textId: TEXT, sentenceId: TWO, seenAt: item(TWO, 2).seenAt });
    queue.signOut();
    expect(queue.latest(VARIANT)).toBeNull();
    send.mockClear();
    queue.signIn(OTHER);
    expect(queue.latest(VARIANT)).toBeNull();
    await queue.flush();
    expect(send).not.toHaveBeenCalled();
    queue.signIn(ME);
    expect(queue.latest(VARIANT)?.sentenceId).toBe(TWO);
  });

  it('o item de outra aba, se mais novo, vale sobre o que esta lembra', async () => {
    const mine = makeQueue(offline);
    mine.signIn(ME);
    mine.put(item(ONE, 1));
    await mine.flush();
    window.localStorage.setItem(`${POSITION_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([item(THREE, 3)]));
    mine.signIn(OTHER);
    mine.signIn(ME);
    expect(mine.latest(VARIANT)?.sentenceId).toBe(THREE);
  });
});
