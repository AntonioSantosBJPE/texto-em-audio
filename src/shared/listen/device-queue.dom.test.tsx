import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { deferred } from '@/shared/lib/test/deferred';
import {
  type QueuedStudySession,
  type SendStudySession,
  STUDY_QUEUE_KEY_PREFIX,
  StudySessionQueue,
} from './study-session-queue';

const ME = newId();
const TEXT = newId();
const VARIANT = newId();
const SESSION = newId();

let clock = Date.parse('2026-12-16T12:00:00.000Z');
const tick = { callback: null as (() => void) | null };

function makeQueue(send: SendStudySession, page: EventTarget | null = null) {
  return new StudySessionQueue({
    storage: window.localStorage,
    send,
    now: () => clock,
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

const stored = (userId: string): QueuedStudySession[] =>
  JSON.parse(window.localStorage.getItem(`${STUDY_QUEUE_KEY_PREFIX}${userId}`) ?? '[]');

function beat(activeSeconds: number, id = SESSION): QueuedStudySession {
  return {
    id,
    textId: TEXT,
    variantId: VARIANT,
    mode: 'practice',
    startedAt: '2026-12-16T12:00:00.000Z',
    endedAt: new Date(Date.parse('2026-12-16T12:00:00.000Z') + activeSeconds * 1000).toISOString(),
    activeSeconds,
  };
}

// Servidor falso como o `ON CONFLICT ... greatest`: guarda o maior total por ID.
function fakeServer() {
  const rows = new Map<string, QueuedStudySession>();
  const calls: number[] = [];
  const state = { online: true };
  const send: SendStudySession = async (item) => {
    calls.push(item.activeSeconds);
    if (!state.online) throw new Error('rede fora');
    const row = rows.get(item.id);
    rows.set(item.id, row && row.activeSeconds >= item.activeSeconds ? row : item);
    return { status: 'recorded' };
  };
  return { rows, calls, state, send };
}

beforeEach(() => {
  window.localStorage.clear();
  clock = Date.parse('2026-12-16T12:00:00.000Z');
  tick.callback = null;
});

describe('C-02: fila de sessões de estudo', () => {
  it('a batida seguinte da mesma sessão funde pelo maior e não cria outro item', () => {
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    queue.put(beat(30));
    queue.put(beat(60));
    // Batida velha chegando depois (ordem trocada) não faz o total descer.
    queue.put(beat(45));
    expect(stored(ME)).toEqual([beat(60)]);
    expect(queue.getSnapshot()).toMatchObject({ pending: 1, pendingByText: { [TEXT]: 1 } });
  });

  it('o item que mudou com o envio pendente não é solto pela resposta velha e segue com o total novo', async () => {
    const first = deferred<{ status: 'recorded' }>();
    const server = fakeServer();
    let pending = true;
    const send: SendStudySession = (item, userId) => {
      if (pending) {
        pending = false;
        server.calls.push(item.activeSeconds);
        return first.promise;
      }
      return server.send(item, userId);
    };
    const queue = makeQueue(send);
    queue.signIn(ME);
    queue.put(beat(30));
    // O envio de 30 s está em voo quando a batida de 60 s entra.
    queue.put(beat(60));
    expect(server.calls).toEqual([30]);
    first.resolve({ status: 'recorded' });
    await queue.flush();
    expect(server.calls).toEqual([30, 60]);
    expect(server.rows.get(SESSION)?.activeSeconds).toBe(60);
    expect(stored(ME)).toEqual([]);
    expect(queue.getSnapshot().pending).toBe(0);
  });

  it('o item que mudou fica na fila mesmo se o reenvio falhar', async () => {
    const first = deferred<{ status: 'recorded' }>();
    let calls = 0;
    const send: SendStudySession = () => {
      calls += 1;
      if (calls === 1) return first.promise;
      return Promise.reject(new Error('rede fora'));
    };
    const queue = makeQueue(send);
    queue.signIn(ME);
    queue.put(beat(30));
    queue.put(beat(60));
    first.resolve({ status: 'recorded' });
    await queue.flush();
    expect(stored(ME)).toEqual([beat(60)]);
  });

  it('com a rede fora nada some; ao voltar a rede a sessão sai uma vez só e o servidor tem uma linha', async () => {
    const server = fakeServer();
    server.state.online = false;
    const page = new EventTarget();
    const queue = makeQueue(server.send, page);
    queue.signIn(ME);
    const stop = queue.start();
    queue.put(beat(30));
    queue.put(beat(60));
    await queue.flush();
    expect(stored(ME)).toEqual([beat(60)]);
    expect(server.rows.size).toBe(0);

    server.state.online = true;
    page.dispatchEvent(new Event('online'));
    await queue.flush();
    expect([...server.rows.values()]).toEqual([beat(60)]);
    expect(stored(ME)).toEqual([]);

    server.calls.length = 0;
    page.dispatchEvent(new Event('online'));
    tick.callback?.();
    await queue.flush();
    expect(server.calls).toEqual([]);
    stop();
  });

  it('sessões diferentes são itens diferentes', () => {
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    queue.put(beat(30));
    queue.put(beat(40, newId()));
    expect(stored(ME)).toHaveLength(2);
  });

  it('sem conta no app, put não guarda nada', () => {
    const queue = makeQueue(fakeServer().send);
    expect(queue.put(beat(30))).toBe(false);
    expect(stored(ME)).toEqual([]);
  });

  it('item com modo fora da lista é descartado na leitura', () => {
    window.localStorage.setItem(
      `${STUDY_QUEUE_KEY_PREFIX}${ME}`,
      JSON.stringify([{ ...beat(30), mode: 'outro' }, beat(40, newId())]),
    );
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    expect(queue.getSnapshot().pending).toBe(1);
  });

  it('item do modo playlist é aceito na leitura', () => {
    window.localStorage.setItem(`${STUDY_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([{ ...beat(30), mode: 'playlist' }]));
    const server = fakeServer();
    server.state.online = false;
    const queue = makeQueue(server.send);
    queue.signIn(ME);
    expect(queue.getSnapshot().pending).toBe(1);
  });
});

describe('aviso quando outra aba troca os itens sem mudar a contagem', () => {
  it('avisa quem lê os itens, e o estado é o mesmo objeto para quem lê as contagens', () => {
    const page = new EventTarget();
    const queue = makeQueue(() => new Promise(() => undefined), page);
    queue.signIn(ME);
    queue.start();
    queue.put(beat(30));
    const state = queue.getSnapshot();
    let calls = 0;
    queue.subscribe(() => {
      calls += 1;
    });
    const other = beat(30, newId());
    window.localStorage.setItem(`${STUDY_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([other]));
    page.dispatchEvent(new Event('storage'));
    expect(queue.items()).toEqual([other]);
    expect(calls).toBe(1);
    expect(queue.getSnapshot()).toBe(state);
  });
});
