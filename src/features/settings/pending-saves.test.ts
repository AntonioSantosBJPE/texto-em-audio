import { afterEach, expect, it, vi } from 'vitest';
import { registerSaver, SAVE_WAIT_MS, waitForPendingSaves } from './pending-saves';
import { SaveQueue } from './save-queue';

afterEach(() => vi.useRealTimers());

const saver = (flush: () => Promise<void> = async () => undefined) => ({ flush: vi.fn(flush), revision: () => 0 });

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

// Diz quando a espera acabou, sem depender de relógio de verdade.
function watchWait() {
  const state = { done: false };
  void waitForPendingSaves().then(() => {
    state.done = true;
  });
  return state;
}
const isImmediate = async () => {
  const wait = watchWait();
  await vi.advanceTimersByTimeAsync(0);
  return wait.done;
};

// Fila de verdade com o envio pendurado: cada chamada fica aberta até o teste responder.
function hungQueue() {
  const calls: { resolve: () => void; reject: () => void }[] = [];
  const queue = new SaveQueue<{ goal?: number }, void>({
    send: () =>
      new Promise<void>((resolve, reject) => {
        calls.push({ resolve: () => resolve(), reject: () => reject(new Error('rede')) });
      }),
  });
  return { queue, calls, leave: registerSaver(queue) };
}

// Solta o registro e o envio, para nada passar para o teste seguinte.
async function drop({ calls, leave }: ReturnType<typeof hungQueue>) {
  leave();
  for (let at = 0; at < calls.length; at++) {
    calls[at]?.resolve();
    // biome-ignore lint/performance/noAwaitInLoops: um envio só começa quando o anterior responde
    await vi.advanceTimersByTimeAsync(0);
  }
}

it('2.1c C-03: envio pendurado é esperado uma vez só até o limite', async () => {
  vi.useFakeTimers();
  const hung = hungQueue();
  hung.queue.push({ goal: 1 });
  const first = watchWait();
  // Outra troca no meio da espera divide o mesmo prazo.
  await vi.advanceTimersByTimeAsync(1_000);
  const second = watchWait();
  await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 1_000);
  expect([first.done, second.done]).toEqual([true, true]);
  expect(await isImmediate()).toBe(true);
  expect(await isImmediate()).toBe(true);
  await drop(hung);
});

it('2.1c C-03: mudança nova depois do limite volta a ser esperada', async () => {
  vi.useFakeTimers();
  const hung = hungQueue();
  hung.queue.push({ goal: 1 });
  watchWait();
  await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS);
  hung.queue.push({ goal: 2 });
  const wait = watchWait();
  await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 1);
  expect(wait.done).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(wait.done).toBe(true);
  expect(await isImmediate()).toBe(true);
  await drop(hung);
});

it('2.1c C-03: envio que falha depois do limite é tentado de novo na troca seguinte', async () => {
  vi.useFakeTimers();
  const hung = hungQueue();
  hung.queue.push({ goal: 1 });
  watchWait();
  await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS);
  // O navegador desistiu do pedido.
  hung.calls[0]?.reject();
  await vi.advanceTimersByTimeAsync(0);
  const sent = hung.calls.length;
  const wait = watchWait();
  await vi.advanceTimersByTimeAsync(0);
  expect(hung.calls.length).toBe(sent + 1);
  expect(wait.done).toBe(false);
  await drop(hung);
});
