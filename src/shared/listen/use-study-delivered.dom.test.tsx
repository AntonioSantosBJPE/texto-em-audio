import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newId } from '@/shared/lib/id';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from './study-queue';
import type { QueuedStudySession, SendStudySession } from './study-session-queue';
import { useOnStudySessionDelivered } from './use-listen-queue';

const ME = newId();
const beat = (activeSeconds: number): QueuedStudySession => ({
  id: newId(),
  textId: newId(),
  variantId: newId(),
  mode: 'practice',
  startedAt: '2026-12-16T12:00:00.000Z',
  endedAt: new Date(Date.parse('2026-12-16T12:00:00.000Z') + activeSeconds * 1000).toISOString(),
  activeSeconds,
});

function queueWith(send: SendStudySession) {
  configureStudyQueue(send);
  const queue = getStudyQueue();
  if (!queue) throw new Error('fila ausente');
  queue.signIn(ME);
  return queue;
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  resetStudyQueue();
});

it('avisa depois que o servidor confirma a sessão, não ao entrar na fila', async () => {
  const queue = queueWith(async () => ({ status: 'recorded' }));
  const delivered = vi.fn();
  renderHook(() => useOnStudySessionDelivered(delivered));
  const item = beat(30);
  queue.put(item);
  expect(delivered).not.toHaveBeenCalled();
  await queue.flush();
  expect(delivered).toHaveBeenCalledTimes(1);
  expect(delivered).toHaveBeenCalledWith(item);
});

it('sem entrega (envio falhou) não avisa', async () => {
  const queue = queueWith(async () => {
    throw new Error('rede fora');
  });
  const delivered = vi.fn();
  renderHook(() => useOnStudySessionDelivered(delivered));
  queue.put(beat(30));
  await queue.flush();
  expect(delivered).not.toHaveBeenCalled();
});

it('chama o aviso mais novo e para de ouvir ao desmontar', async () => {
  const queue = queueWith(async () => ({ status: 'recorded' }));
  const first = vi.fn();
  const second = vi.fn();
  const { rerender, unmount } = renderHook(({ fn }) => useOnStudySessionDelivered(fn), { initialProps: { fn: first } });
  rerender({ fn: second });
  queue.put(beat(30));
  await queue.flush();
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledTimes(1);
  unmount();
  queue.put(beat(60));
  await queue.flush();
  expect(second).toHaveBeenCalledTimes(1);
});
