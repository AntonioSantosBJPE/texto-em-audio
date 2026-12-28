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
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    getListenQueue()?.signIn(USER);
    getStudyQueue()?.signIn(USER);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('aparece com a palavra certa, e some quando tudo é enviado', async () => {
    render(<StorageNotice />);
    expect(screen.queryByRole('status')).toBeNull();

    let listen: string | null | undefined;
    await act(async () => {
      listen = getListenQueue()?.enqueue({ textId: newId(), variantId: newId() });
    });
    expect(screen.getByRole('status').textContent).toBe(`${LEAD} as escutas serem enviadas.`);

    const time = session();
    await act(async () => {
      getStudyQueue()?.put(time);
    });
    expect(screen.getByRole('status').textContent).toBe(`${LEAD} as escutas e o tempo de estudo serem enviados.`);

    online = true;
    await act(async () => {
      await getListenQueue()?.flush();
    });
    expect(screen.getByRole('status').textContent).toBe(`${LEAD} o tempo de estudo ser enviado.`);
    await act(async () => {
      await getStudyQueue()?.flush();
    });
    expect(screen.queryByRole('status')).toBeNull();
    expect(sent).toEqual([listen, time.id]);
    expect(window.localStorage.getItem(`${LISTEN_QUEUE_KEY_PREFIX}${USER}`)).toBeNull();
  });
});
