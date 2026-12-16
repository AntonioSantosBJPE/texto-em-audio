import { act, cleanup, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@/shared/lib/id';
import { deferred } from '@/shared/lib/test/deferred';
import { configureListenQueue, getListenQueue, resetListenQueue } from './listen';
import {
  LISTEN_FLUSH_INTERVAL_MS,
  LISTEN_QUEUE_KEY_PREFIX,
  ListenQueue,
  type QueuedListen,
  type SendListen,
} from './listen-queue';
import { useListenCount, useListenQueueState } from './use-listen-queue';

const ME = newId();
const OTHER = newId();
const TEXT = newId();
const VARIANT = newId();

let clock = Date.parse('2026-12-14T12:00:00.000Z');
const tick = { callback: null as (() => void) | null };

function makeQueue(send: SendListen, page: EventTarget | null = null) {
  return new ListenQueue({
    storage: window.localStorage,
    send,
    now: () => clock,
    newId,
    setInterval: (callback) => {
      tick.callback = callback;
      return 1;
    },
    clearInterval: () => {
      tick.callback = null;
    },
    page,
  });
}

const stored = (userId: string): QueuedListen[] =>
  JSON.parse(window.localStorage.getItem(`${LISTEN_QUEUE_KEY_PREFIX}${userId}`) ?? '[]');
const input = { textId: TEXT, variantId: VARIANT };

// Servidor falso que guarda por ID, como o `ON CONFLICT DO NOTHING`: o que importa é quantas escutas existem no fim.
function fakeServer() {
  const recorded = new Map<string, QueuedListen>();
  const calls: string[] = [];
  const state = { online: true };
  const send: SendListen = async (item) => {
    calls.push(item.id);
    if (!state.online) throw new Error('rede fora');
    recorded.set(item.id, item);
    return { status: 'recorded' };
  };
  return { recorded, calls, state, send };
}

beforeEach(() => {
  cleanup();
  window.localStorage.clear();
  clock = Date.parse('2026-12-14T12:00:00.000Z');
  tick.callback = null;
  resetListenQueue();
});

describe('C-03: fila de escutas no aparelho', () => {
  it('conta trocada em outra aba: o item fica, esta aba para de enviar e a dona envia depois', async () => {
    const calls: { id: string; userId: string }[] = [];
    const send: SendListen = async (item, userId) => {
      calls.push({ id: item.id, userId });
      return { status: 'wrong_account' };
    };
    const page = new EventTarget();
    const queue = makeQueue(send, page);
    queue.signIn(ME);
    const stop = queue.start();
    const id = queue.enqueue(input);
    await queue.flush();
    expect(calls).toEqual([{ id: id ?? '', userId: ME }]);
    expect(stored(ME).map((item) => item.id)).toEqual([id]);
    expect(queue.getSnapshot().pending).toBe(1);

    // Parou: nem o tique, nem a rede de volta, nem outra escuta mandam de novo enquanto a conta da aba é a errada.
    page.dispatchEvent(new Event('online'));
    tick.callback?.();
    await queue.flush();
    expect(calls).toHaveLength(1);
    stop();

    // A dona abre o app com a sessão certa (outra instância, o mesmo aparelho): envia e esvazia.
    const server = fakeServer();
    const owner = makeQueue(server.send);
    owner.signIn(ME);
    await owner.flush();
    expect([...server.recorded.keys()]).toEqual([id]);
    expect(stored(ME)).toEqual([]);
  });

  it('duas abas no mesmo storage: enqueue não apaga o que a outra aba gravou', () => {
    const offline = fakeServer();
    offline.state.online = false;
    const tabA = makeQueue(offline.send);
    const tabB = makeQueue(offline.send);
    tabA.signIn(ME);
    tabB.signIn(ME);
    const a = tabA.enqueue(input);
    const b = tabB.enqueue(input);
    expect(stored(ME).map((item) => item.id)).toEqual([a, b]);
  });

  it('duas abas: ao confirmar um envio, não apaga o que a outra aba gravou no meio', async () => {
    const gate = deferred<{ status: 'recorded' }>();
    let first = true;
    const sendA: SendListen = () => {
      if (!first) return Promise.reject(new Error('rede fora'));
      first = false;
      return gate.promise;
    };
    const offline = fakeServer();
    offline.state.online = false;
    const tabA = makeQueue(sendA);
    const tabB = makeQueue(offline.send);
    tabA.signIn(ME);
    tabB.signIn(ME);
    const a = tabA.enqueue(input);
    const b = tabB.enqueue(input);
    // A aba A já está com o envio de `a` em voo quando a aba B grava `b`.
    gate.resolve({ status: 'recorded' });
    await tabA.flush();
    expect(stored(ME).map((item) => item.id)).toEqual([b]);
    expect(a).not.toBe(b);
  });

  it('com a rede fora a escuta fica na fila, no aparelho; ao voltar a rede é enviada uma vez só', async () => {
    const server = fakeServer();
    server.state.online = false;
    const page = new EventTarget();
    const queue = makeQueue(server.send, page);
    queue.signIn(ME);
    const stop = queue.start();
    const id = queue.enqueue(input);
    await queue.flush();

    expect(queue.getSnapshot()).toMatchObject({ pending: 1, pendingByText: { [TEXT]: 1 } });
    expect(stored(ME).map((item) => item.id)).toEqual([id]);
    expect(server.recorded.size).toBe(0);

    server.state.online = true;
    page.dispatchEvent(new Event('online'));
    await queue.flush();
    expect([...server.recorded.keys()]).toEqual([id]);
    expect(queue.getSnapshot().pending).toBe(0);
    expect(stored(ME)).toEqual([]);

    // Nada mais a enviar: nem o tique de 30 s nem outro "online" reenviam.
    server.calls.length = 0;
    page.dispatchEvent(new Event('online'));
    tick.callback?.();
    await queue.flush();
    expect(server.calls).toEqual([]);
    stop();
  });

  it('o item guarda o ID e o horário do aparelho', () => {
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    const id = queue.enqueue(input);
    expect(stored(ME)).toEqual([
      { id, textId: TEXT, variantId: VARIANT, source: 'study', listenedAt: '2026-12-14T12:00:00.000Z' },
    ]);
  });

  it('a origem da playlist vai no item guardado e no envio; sem origem, vale study', async () => {
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    const fromPlaylist = queue.enqueue({ ...input, source: 'playlist' });
    const fromStudy = queue.enqueue(input);
    expect(stored(ME).map((item) => [item.id, item.source])).toEqual([
      [fromPlaylist, 'playlist'],
      [fromStudy, 'study'],
    ]);
  });

  it('item guardado antes da 1.10, sem origem, é enviado como study', async () => {
    const old = { id: newId(), textId: TEXT, variantId: VARIANT, listenedAt: '2026-12-14T11:00:00.000Z' };
    window.localStorage.setItem(`${LISTEN_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([old]));
    const server = fakeServer();
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    expect(queue.getSnapshot().pending).toBe(1);
    await queue.flush();
    expect(server.recorded.get(old.id)?.source).toBe('study');
  });

  it('os três gatilhos de reenvio disparam sozinhos: abrir o app, voltar a rede e o tique de 30 s', async () => {
    const offline = fakeServer();
    offline.state.online = false;
    const seed = makeQueue(offline.send);
    seed.signIn(ME);
    seed.enqueue(input);
    await seed.flush();
    seed.signOut();

    const send = vi.fn<SendListen>(async () => {
      throw new Error('rede fora');
    });
    const page = new EventTarget();
    const queue = makeQueue(send, page);
    const stop = queue.start();
    queue.signIn(ME);
    expect(send).toHaveBeenCalledTimes(1);
    await queue.flush();
    page.dispatchEvent(new Event('online'));
    expect(send).toHaveBeenCalledTimes(2);
    await queue.flush();
    tick.callback?.();
    expect(send).toHaveBeenCalledTimes(3);
    await queue.flush();
    stop();
  });

  it('o reenvio a cada 30 s também esvazia a fila', async () => {
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    const stop = queue.start();
    queue.enqueue(input);
    await queue.flush();
    expect(LISTEN_FLUSH_INTERVAL_MS).toBe(30_000);
    server.state.online = true;
    await act(async () => {
      tick.callback?.();
      await queue.flush();
    });
    expect(server.recorded.size).toBe(1);
    stop();
  });

  it('recarregar com a fila cheia envia ao abrir o app', async () => {
    const offline = fakeServer();
    offline.state.online = false;
    const before = makeQueue(offline.send);
    before.signIn(ME);
    const first = before.enqueue(input);
    const second = before.enqueue(input);
    await before.flush();
    expect(offline.recorded.size).toBe(0);

    // "Recarregar": outra instância, o mesmo aparelho.
    const online = fakeServer();
    const after = makeQueue(online.send);
    after.signIn(ME);
    expect(after.getSnapshot().pending).toBe(2);
    await after.flush();
    expect([...online.recorded.keys()]).toEqual([first, second]);
    expect(stored(ME)).toEqual([]);
  });

  it('duas rodadas ao mesmo tempo mandam cada escuta uma vez só', async () => {
    const gate = deferred<{ status: 'recorded' }>();
    const send = vi.fn<SendListen>(() => gate.promise);
    const queue = makeQueue(send);
    queue.signIn(ME);
    queue.enqueue(input);
    const second = queue.flush();
    const third = queue.flush();
    gate.resolve({ status: 'recorded' });
    await Promise.all([second, third]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('outra conta no mesmo aparelho não envia a fila da anterior, e a anterior a recupera ao voltar', async () => {
    const offline = fakeServer();
    offline.state.online = false;
    const queue = makeQueue(offline.send);
    queue.signIn(ME);
    const id = queue.enqueue(input);
    await queue.flush();
    queue.signOut();

    const server = fakeServer();
    const other = makeQueue(server.send);
    other.signIn(OTHER);
    await other.flush();
    expect(server.calls).toEqual([]);
    expect(other.getSnapshot().pending).toBe(0);
    expect(stored(ME).map((item) => item.id)).toEqual([id]);

    other.signOut();
    const back = makeQueue(server.send);
    back.signIn(ME);
    await back.flush();
    expect([...server.recorded.keys()]).toEqual([id]);
  });

  it('trocar de conta no meio de um envio não grava no storage da nova conta nem mexe nela', async () => {
    const gate = deferred<{ status: 'recorded' }>();
    const queue = makeQueue(() => gate.promise);
    const delivered = vi.fn();
    queue.onDelivered(delivered);
    queue.signIn(ME);
    queue.enqueue(input);
    queue.signIn(OTHER);
    gate.resolve({ status: 'recorded' });
    await queue.flush();
    expect(queue.getSnapshot().pending).toBe(0);
    expect(stored(OTHER)).toEqual([]);
    expect(delivered).not.toHaveBeenCalled();
    // O envio da conta anterior terminou sem a fila dela saber: reenviar depois é seguro (ID repetido).
    expect(stored(ME)).toHaveLength(1);
  });

  it('horário recusado fica na fila e não trava as outras escutas', async () => {
    const sent: string[] = [];
    const send: SendListen = async (item) => {
      sent.push(item.id);
      return { status: item.id === sent[0] ? 'rejected' : 'recorded' };
    };
    const queue = makeQueue(send);
    queue.signIn(ME);
    const first = queue.enqueue(input);
    const secondId = queue.enqueue(input);
    await queue.flush();
    expect(stored(ME).map((item) => item.id)).toEqual([first]);
    expect(sent).toContain(secondId);
  });

  it('item estragado no storage some sozinho e os bons ficam', () => {
    const good: QueuedListen = {
      id: newId(),
      textId: TEXT,
      variantId: VARIANT,
      source: 'study',
      listenedAt: '2026-12-14T11:00:00.000Z',
    };
    window.localStorage.setItem(
      `${LISTEN_QUEUE_KEY_PREFIX}${ME}`,
      JSON.stringify([good, { id: 'x' }, 7, { ...good, id: newId(), extra: 1 }]),
    );
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    expect(queue.getSnapshot().pending).toBe(1);
    window.localStorage.setItem(`${LISTEN_QUEUE_KEY_PREFIX}${OTHER}`, '{não é json');
    queue.signIn(OTHER);
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it('o aviso só vale com item esperando há mais de 1 h', async () => {
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    const stop = queue.start();
    queue.enqueue(input);
    await queue.flush();
    expect(queue.getSnapshot().stale).toBe(false);
    // Limites em número literal (1 h = 3 600 000 ms), não pela constante: trocar a constante tem de derrubar o teste.
    clock += 59 * 60_000;
    tick.callback?.();
    expect(queue.getSnapshot().stale).toBe(false);
    clock += 60_000;
    tick.callback?.();
    expect(queue.getSnapshot().stale).toBe(false);
    clock += 1;
    tick.callback?.();
    expect(queue.getSnapshot().stale).toBe(true);
    // O tique também tentou enviar (e falhou, rede fora); espera essa rodada acabar antes de a rede voltar.
    await queue.flush();
    server.state.online = true;
    await queue.flush();
    expect(queue.getSnapshot().stale).toBe(false);
    stop();
  });

  it('item com ID que o servidor recusaria (não v7) é descartado na leitura e não trava os seguintes', async () => {
    const good: QueuedListen = {
      id: newId(),
      textId: TEXT,
      variantId: VARIANT,
      source: 'study',
      listenedAt: '2026-12-14T11:00:00.000Z',
    };
    const adulterated = { ...good, id: crypto.randomUUID() };
    window.localStorage.setItem(`${LISTEN_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([adulterated, good]));
    const server = fakeServer();
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    expect(queue.getSnapshot().pending).toBe(1);
    await queue.flush();
    expect([...server.recorded.keys()]).toEqual([good.id]);
    expect(stored(ME)).toEqual([]);
  });

  it('sem conta, enqueue não guarda nada', () => {
    const queue = makeQueue(fakeServer().send);
    expect(queue.enqueue(input)).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it('avisa quando o servidor confirma', async () => {
    const queue = makeQueue(fakeServer().send);
    const delivered: string[] = [];
    queue.onDelivered((item) => delivered.push(item.id));
    queue.signIn(ME);
    const id = queue.enqueue(input);
    await queue.flush();
    expect(delivered).toEqual([id]);
  });

  it('uma aba vê a fila que outra aba gravou', () => {
    const page = new EventTarget();
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send, page);
    queue.signIn(ME);
    const stop = queue.start();
    const item: QueuedListen = {
      id: newId(),
      textId: TEXT,
      variantId: VARIANT,
      source: 'study',
      listenedAt: '2026-12-14T11:59:00.000Z',
    };
    window.localStorage.setItem(`${LISTEN_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([item]));
    page.dispatchEvent(new Event('storage'));
    expect(queue.getSnapshot().pending).toBe(1);
    stop();
  });
});

function Counter({ serverTotal }: { serverTotal: number }) {
  const count = useListenCount(TEXT, serverTotal);
  const { pending } = useListenQueueState();
  return <p data-testid="contador">{`${count}|${pending}`}</p>;
}

describe('C-03: contador otimista (D6)', () => {
  it('sobe na hora com a rede fora e não desce quando a fila esvazia antes do servidor responder', async () => {
    const server = fakeServer();
    server.state.online = false;
    configureListenQueue(server.send);
    const queue = getListenQueue();
    if (!queue) throw new Error('fila ausente');
    queue.signIn(ME);
    const view = render(<Counter serverTotal={5} />);
    expect(screen.getByTestId('contador').textContent).toBe('5|0');

    await act(async () => {
      queue.enqueue(input);
      await queue.flush();
    });
    expect(screen.getByTestId('contador').textContent).toBe('6|1');

    server.state.online = true;
    await act(async () => {
      await queue.flush();
    });
    // Fila vazia, consulta ainda com 5: o número não pode voltar a 5.
    expect(screen.getByTestId('contador').textContent).toBe('6|0');

    view.rerender(<Counter serverTotal={6} />);
    expect(screen.getByTestId('contador').textContent).toBe('6|0');
    view.rerender(<Counter serverTotal={7} />);
    expect(screen.getByTestId('contador').textContent).toBe('7|0');
  });

  it('só conta a fila do próprio texto', async () => {
    const server = fakeServer();
    server.state.online = false;
    configureListenQueue(server.send);
    const queue = getListenQueue();
    if (!queue) throw new Error('fila ausente');
    queue.signIn(ME);
    render(<Counter serverTotal={2} />);
    await act(async () => {
      queue.enqueue({ textId: newId(), variantId: VARIANT });
      await queue.flush();
    });
    expect(screen.getByTestId('contador').textContent).toBe('2|1');
  });
});
