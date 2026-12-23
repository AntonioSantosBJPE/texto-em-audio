import { afterEach, expect, it, vi } from 'vitest';
import { registerSaver, SAVE_WAIT_MS, waitForPendingSaves } from './pending-saves';

afterEach(() => vi.useRealTimers());

const saver = (flush: () => Promise<void> = async () => undefined) => ({ flush: vi.fn(flush) });

it('2.1c C-03: a fila que saiu com a tela é esperada até terminar, e depois esquecida', async () => {
  let finish: () => void = () => {};
  const running = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const queue = saver(() => running);
  registerSaver(queue)();
  let waited = false;
  const waiting = waitForPendingSaves().then(() => {
    waited = true;
  });
  await Promise.resolve();
  expect(waited).toBe(false);
  finish();
  await waiting;
  queue.flush.mockClear();
  await waitForPendingSaves();
  expect(queue.flush).not.toHaveBeenCalled();
});

it('2.1c C-03: sair e registrar de novo a mesma fila mantém o registro novo', async () => {
  const queue = saver();
  registerSaver(queue)();
  const leave = registerSaver(queue);
  await new Promise((resolve) => queueMicrotask(() => resolve(undefined)));
  await waitForPendingSaves();
  queue.flush.mockClear();
  await waitForPendingSaves();
  expect(queue.flush).toHaveBeenCalledTimes(1);
  leave();
});

it('2.1c C-03: envio preso só segura a navegação até o limite', async () => {
  vi.useFakeTimers();
  const leave = registerSaver(saver(() => new Promise<void>(() => undefined)));
  let waited = false;
  void waitForPendingSaves().then(() => {
    waited = true;
  });
  await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 1);
  expect(waited).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(waited).toBe(true);
  leave();
});
