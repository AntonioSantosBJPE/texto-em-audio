import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@/shared/lib/id';
import { configureListenQueue, getListenQueue, resetListenQueue } from '@/shared/listen/listen';
import { LISTEN_QUEUE_KEY_PREFIX } from '@/shared/listen/listen-queue';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import { StorageNotice } from './listen-parts';

const LEAD = 'O armazenamento do navegador está cheio. Não feche esta aba até';
const USER = newId();

const at = new Date().toISOString();
const session = () => ({
  id: newId(),
  textId: newId(),
  variantId: newId(),
  mode: 'practice' as const,
  startedAt: at,
  endedAt: at,
  activeSeconds: 30,
});

describe('armazenamento cheio: aviso do Praticar e do Dominar', () => {
  const sent: string[] = [];
  let online = false;
  const send = async (item: { id: string }) => {
    if (!online) throw new Error('rede fora');
    sent.push(item.id);
    return { status: 'recorded' as const };
  };

  beforeEach(() => {
    window.localStorage.clear();
    sent.length = 0;
    online = false;
    resetListenQueue();
    resetStudyQueue();
    configureListenQueue(send);
    configureStudyQueue(send);
    full = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    getListenQueue()?.signIn(USER);
    getStudyQueue()?.signIn(USER);
  });
  // O `restoreAllMocks` não devolve o `setItem` do happy-dom: restaura pelo próprio espião.
  let full: { mockRestore: () => void } | undefined;
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    full?.mockRestore();
    vi.restoreAllMocks();
  });

  it('aparece com a palavra certa, e some quando tudo é enviado', async () => {
    vi.useFakeTimers();
    render(<StorageNotice />);
    // A região já existe, vazia, antes de haver o que dizer.
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

    let listen: string | null | undefined;
    await act(async () => {
      listen = getListenQueue()?.enqueue({ textId: newId(), variantId: newId() });
    });
    await later(1900);
    expect(region.textContent).toBe('');
    await later(100);
    expect(region.textContent).toBe(`${LEAD} as escutas serem enviadas.`);

    const time = session();
    await act(async () => {
      getStudyQueue()?.put(time);
    });
    expect(region.textContent).toBe(`${LEAD} as escutas e o tempo de estudo serem enviados.`);

    online = true;
    await act(async () => {
      await getListenQueue()?.flush();
    });
    expect(region.textContent).toBe(`${LEAD} o tempo de estudo ser enviado.`);
    await act(async () => {
      await getStudyQueue()?.flush();
    });
    expect(region.textContent).toBe('');
    expect(sent).toEqual([listen, time.id]);
    expect(window.localStorage.getItem(`${LISTEN_QUEUE_KEY_PREFIX}${USER}`)).toBeNull();
  });

  it('o que grava ou envia antes de 2 s não aparece, e a contagem recomeça no item seguinte', async () => {
    vi.useFakeTimers();
    online = true;
    render(<StorageNotice />);
    const region = screen.getByRole('status');
    const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    for (const _ of [1, 2]) {
      online = false;
      // biome-ignore lint/performance/noAwaitInLoops: um item depois do outro, como na tela
      await act(async () => {
        getStudyQueue()?.put(session());
      });
      await later(1500);
      expect(region.textContent).toBe('');
      online = true;
      await act(async () => {
        await getStudyQueue()?.flush();
      });
      await later(1000);
      expect(region.textContent).toBe('');
    }
  });
});
