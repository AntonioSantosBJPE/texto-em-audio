import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveQueue } from './save-queue';

type Patch = { goal?: number; text?: string };

// Envio controlado: cada chamada fica pendente até o teste resolver ou rejeitar.
function controlledSend() {
  const calls: { patch: Patch; resolve: (value: string) => void; reject: () => void }[] = [];
  let active = 0;
  let maxActive = 0;
  const send = (patch: Patch) =>
    new Promise<string>((resolve, reject) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      calls.push({
        patch,
        resolve: (value) => {
          active -= 1;
          resolve(value);
        },
        reject: () => {
          active -= 1;
          reject(new Error('rede'));
        },
      });
    });
  return { calls, send, maxActive: () => maxActive };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('SaveQueue', () => {
  it('vários pushes em menos de 500 ms geram um envio com o valor final de cada campo', async () => {
    const { calls, send } = controlledSend();
    const queue = new SaveQueue<Patch, string>({ send });
    queue.push({ goal: 25 });
    await vi.advanceTimersByTimeAsync(300);
    queue.push({ goal: 30 });
    await vi.advanceTimersByTimeAsync(300);
    queue.push({ goal: 35, text: 'es' });
    await vi.advanceTimersByTimeAsync(499);
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.map((call) => call.patch)).toEqual([{ goal: 35, text: 'es' }]);
  });

  it('mudança durante um envio sai no seguinte, o último valor vence, e nunca há dois envios ao mesmo tempo', async () => {
    const { calls, send, maxActive } = controlledSend();
    const queue = new SaveQueue<Patch, string>({ send });
    queue.push({ goal: 25 });
    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toHaveLength(1);

    queue.push({ goal: 30 });
    await vi.advanceTimersByTimeAsync(100);
    queue.push({ goal: 40 });
    await vi.advanceTimersByTimeAsync(600); // o debounce vence com o primeiro envio ainda aberto
    expect(calls).toHaveLength(1);

    calls[0]?.resolve('ok');
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.map((call) => call.patch)).toEqual([{ goal: 25 }, { goal: 40 }]);
    calls[1]?.resolve('ok');
    await vi.advanceTimersByTimeAsync(0);
    expect(queue.getState()).toMatchObject({ status: 'idle', unsaved: undefined, savedCount: 2 });
    expect(maxActive()).toBe(1);
  });

  it('mudança durante o envio, com o debounce ainda correndo, espera o debounce', async () => {
    const { calls, send } = controlledSend();
    const queue = new SaveQueue<Patch, string>({ send });
    queue.push({ goal: 25 });
    await vi.advanceTimersByTimeAsync(500);
    queue.push({ goal: 30 });
    calls[0]?.resolve('ok');
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(400);
    expect(calls.map((call) => call.patch)).toEqual([{ goal: 25 }, { goal: 30 }]);
  });

  it('unsaved reúne o que está em envio e o pendente, e some quando o servidor confirma', async () => {
    const { calls, send } = controlledSend();
    const queue = new SaveQueue<Patch, string>({ send });
    queue.push({ goal: 25 });
    expect(queue.getState().unsaved).toEqual({ goal: 25 });
    await vi.advanceTimersByTimeAsync(500);
    queue.push({ text: 'fr' });
    expect(queue.getState()).toMatchObject({ status: 'saving', unsaved: { goal: 25, text: 'fr' } });
    calls[0]?.resolve('ok');
    await vi.advanceTimersByTimeAsync(0);
    expect(queue.getState().unsaved).toEqual({ text: 'fr' });
  });

  it('onSaved recebe a resposta do servidor de cada envio confirmado', async () => {
    const { calls, send } = controlledSend();
    const onSaved = vi.fn();
    const queue = new SaveQueue<Patch, string>({ send, onSaved });
    queue.push({ goal: 25 });
    await vi.advanceTimersByTimeAsync(500);
    calls[0]?.resolve('resposta 1');
    await vi.advanceTimersByTimeAsync(0);
    expect(onSaved.mock.calls).toEqual([['resposta 1']]);
  });

  describe('falha', () => {
    it('mantém o valor em unsaved, não reenvia sozinha e "Tentar de novo" (flush) reenvia o mesmo patch', async () => {
      const { calls, send } = controlledSend();
      const queue = new SaveQueue<Patch, string>({ send });
      queue.push({ goal: 25 });
      await vi.advanceTimersByTimeAsync(500);
      calls[0]?.reject();
      await vi.advanceTimersByTimeAsync(5000);
      expect(queue.getState()).toMatchObject({ status: 'failed', unsaved: { goal: 25 }, savedCount: 0 });
      expect(calls).toHaveLength(1);

      const retry = queue.flush();
      expect(calls.map((call) => call.patch)).toEqual([{ goal: 25 }, { goal: 25 }]);
      calls[1]?.resolve('ok');
      await retry;
      expect(queue.getState()).toMatchObject({ status: 'idle', unsaved: undefined, savedCount: 1 });
    });

    it('uma nova mudança também reenvia o que falhou', async () => {
      const { calls, send } = controlledSend();
      const queue = new SaveQueue<Patch, string>({ send });
      queue.push({ goal: 25 });
      await vi.advanceTimersByTimeAsync(500);
      calls[0]?.reject();
      await vi.advanceTimersByTimeAsync(0);
      queue.push({ text: 'de' });
      await vi.advanceTimersByTimeAsync(500);
      expect(calls[1]?.patch).toEqual({ goal: 25, text: 'de' });
    });

    it('campo alterado de novo depois da falha usa o valor novo', async () => {
      const { calls, send } = controlledSend();
      const queue = new SaveQueue<Patch, string>({ send });
      queue.push({ goal: 25 });
      await vi.advanceTimersByTimeAsync(500);
      calls[0]?.reject();
      await vi.advanceTimersByTimeAsync(0);
      queue.push({ goal: 45 });
      await vi.advanceTimersByTimeAsync(500);
      expect(calls[1]?.patch).toEqual({ goal: 45 });
    });

    it('campo alterado durante o envio que falha usa o valor novo, sem esperar outro debounce se ele já venceu', async () => {
      const { calls, send } = controlledSend();
      const queue = new SaveQueue<Patch, string>({ send });
      queue.push({ goal: 25, text: 'es' });
      await vi.advanceTimersByTimeAsync(500);
      queue.push({ goal: 50 });
      await vi.advanceTimersByTimeAsync(600);
      calls[0]?.reject();
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.map((call) => call.patch)).toEqual([
        { goal: 25, text: 'es' },
        { goal: 50, text: 'es' },
      ]);
    });

    it('flush nunca rejeita', async () => {
      const { calls, send } = controlledSend();
      const queue = new SaveQueue<Patch, string>({ send });
      queue.push({ goal: 25 });
      const flushed = queue.flush();
      calls[0]?.reject();
      await expect(flushed).resolves.toBeUndefined();
    });
  });

  describe('flush', () => {
    it('envia na hora, sem esperar o debounce, e resolve depois da resposta', async () => {
      const { calls, send } = controlledSend();
      const queue = new SaveQueue<Patch, string>({ send });
      queue.push({ goal: 25 });
      let done = false;
      const flushed = queue.flush().then(() => {
        done = true;
      });
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(0);
      expect(done).toBe(false);
      calls[0]?.resolve('ok');
      await flushed;
      expect(done).toBe(true);
      // O timer do debounce foi cancelado: não há segundo envio.
      await vi.advanceTimersByTimeAsync(1000);
      expect(calls).toHaveLength(1);
    });

    it('durante um envio, espera ele e o seguinte (mudança feita no meio) terminarem', async () => {
      const { calls, send } = controlledSend();
      const queue = new SaveQueue<Patch, string>({ send });
      queue.push({ goal: 25 });
      await vi.advanceTimersByTimeAsync(500);
      queue.push({ goal: 30 });
      let done = false;
      const flushed = queue.flush().then(() => {
        done = true;
      });
      calls[0]?.resolve('ok');
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.map((call) => call.patch)).toEqual([{ goal: 25 }, { goal: 30 }]);
      expect(done).toBe(false);
      calls[1]?.resolve('ok');
      await flushed;
      expect(done).toBe(true);
    });

    it('sem nada pendente resolve na hora e não envia', async () => {
      const { calls, send } = controlledSend();
      const queue = new SaveQueue<Patch, string>({ send });
      await queue.flush();
      expect(calls).toHaveLength(0);
    });
  });

  it('subscribe avisa a cada mudança de estado e para depois do cancelamento', async () => {
    const { calls, send } = controlledSend();
    const queue = new SaveQueue<Patch, string>({ send });
    const listener = vi.fn();
    const unsubscribe = queue.subscribe(listener);
    queue.push({ goal: 25 });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    await vi.advanceTimersByTimeAsync(500);
    calls[0]?.resolve('ok');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
