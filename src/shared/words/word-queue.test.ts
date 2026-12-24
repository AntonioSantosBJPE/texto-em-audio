import { beforeEach, describe, expect, it } from 'vitest';
import type { WordOp } from '@/domain/words/ops';
import { newId } from '@/shared/lib/id';
import type { StorageLike } from '../listen/device-queue';
import type { ApplyWordOpInput } from './schemas';
import { type ApplyWordOpStatus, WORD_QUEUE_KEY_PREFIX, WordQueue } from './word-queue';

const ME = newId();
const OTHER = newId();
const AT = '2026-12-24T12:00:00.000Z';

let table: Map<string, string>;
const storage: StorageLike = {
  getItem: (key) => table.get(key) ?? null,
  setItem: (key, value) => void table.set(key, value),
};

beforeEach(() => {
  table = new Map();
});

// Servidor falso: recusa a conta que não é a da sessão e responde o que o teste mandar.
function server() {
  const state = { online: true, account: ME, answer: 'applied' as ApplyWordOpStatus };
  const received: ApplyWordOpInput[] = [];
  const send = async (input: ApplyWordOpInput) => {
    if (!state.online) throw new Error('rede fora');
    if (input.userId !== state.account) return { status: 'wrong_account' as const };
    received.push(input);
    return { status: state.answer };
  };
  return { state, received, send };
}

// Uma aba: o evento `storage` das outras chega por `tell`.
function tab(send: ReturnType<typeof server>['send']) {
  const page = new EventTarget();
  const queue = new WordQueue({
    storage,
    send,
    now: () => Date.parse(AT),
    setInterval: () => 1,
    clearInterval: () => undefined,
    page,
  });
  queue.signIn(ME);
  queue.start();
  return { queue, tell: () => page.dispatchEvent(new Event('storage')) };
}

const status = (term: string, value: 'known' | 'learning' = 'known'): WordOp => ({
  id: newId(),
  at: AT,
  source: 'words',
  language: 'en',
  kind: 'status',
  terms: [term],
  status: value,
});

const stored = (userId = ME) => JSON.parse(table.get(`${WORD_QUEUE_KEY_PREFIX}${userId}`) ?? '[]');

describe('WordQueue', () => {
  it('a guardada que o servidor recusa pelo esquema sai como recusa definitiva e não prende a seguinte', async () => {
    const api = server();
    api.state.online = false;
    const { queue } = tab(api.send);
    const long = { ...status('a'.repeat(5000)), id: newId() };
    const next = status('cat');
    table.set(
      `${WORD_QUEUE_KEY_PREFIX}${ME}`,
      JSON.stringify([long, next].map((op) => ({ id: op.id, textId: null, op }))),
    );
    api.state.online = true;
    api.state.answer = 'invalid';
    queue.subscribeView(() => {
      if (queue.getView().failures.length > 0) api.state.answer = 'applied';
    });
    queue.signIn(ME);
    await queue.flush();
    expect(api.received.map((input) => input.id)).toEqual([long.id, next.id]);
    expect(queue.getView().failures).toEqual([long]);
    expect(queue.getView().pending).toEqual([]);
  });

  it('guarda até o servidor confirmar, e confirmada vai para o diário antes de sair', async () => {
    const api = server();
    api.state.online = false;
    const { queue } = tab(api.send);
    const op = status('cat');
    queue.add(op);
    await queue.flush();
    expect(queue.getView().pending).toEqual([op]);
    expect(stored()).toHaveLength(1);

    const mark = queue.journalMark();
    const during: number[] = [];
    queue.subscribeView(() => {
      const view = queue.getView();
      during.push(view.pending.length + view.delivered.filter((entry) => entry.seq > mark).length);
    });
    api.state.online = true;
    await queue.flush();
    expect(queue.getView().pending).toEqual([]);
    expect(queue.getView().delivered).toMatchObject([{ seq: mark + 1, op }]);
    expect(during.every((count) => count > 0)).toBe(true);
    expect(stored()).toEqual([]);
  });

  it('não manda o baseStatus ao servidor', async () => {
    const api = server();
    const { queue } = tab(api.send);
    queue.add({
      id: newId(),
      at: AT,
      source: 'triage',
      language: 'en',
      kind: 'group',
      term: 'went',
      baseTerm: 'go',
      baseStatus: 'known',
    });
    await queue.flush();
    expect(api.received[0]).toMatchObject({ kind: 'group', baseTerm: 'go', userId: ME });
    expect(api.received[0]).not.toHaveProperty('baseStatus');
  });

  it.each(['rejected', 'rede fora'])('%s: para a rodada, sem a escolha seguinte passar na frente', async (failure) => {
    const api = server();
    api.state.online = false;
    const { queue } = tab(api.send);
    queue.add(status('cat', 'learning'));
    queue.add(status('cat', 'known'));
    await queue.flush();
    const tried: string[] = [];
    const send = async (input: ApplyWordOpInput) => {
      tried.push(input.id);
      if (failure === 'rede fora') throw new Error(failure);
      return { status: 'rejected' as const };
    };
    const reopened = tab(send).queue;
    await reopened.flush();
    expect(tried).toEqual([stored()[0].id]);
    expect(reopened.getView().pending).toHaveLength(2);
  });

  it('entrega as escolhas da mesma palavra na ordem em que foram feitas', async () => {
    const api = server();
    api.state.online = false;
    const { queue } = tab(api.send);
    const ops = [status('cat', 'learning'), status('cat', 'known'), status('cat', 'learning')];
    for (const op of ops) queue.add(op);
    await queue.flush();
    api.state.online = true;
    await queue.flush();
    expect(api.received.map((input) => input.id)).toEqual(ops.map((op) => op.id));
  });

  it.each(['not-found', 'invalid'] as const)('%s sai da fila, avisa e não conta como confirmada', async (answer) => {
    const api = server();
    api.state.answer = answer;
    const { queue } = tab(api.send);
    let settled = 0;
    queue.onSettled(() => {
      settled += 1;
    });
    const op = status('cat');
    queue.add(op);
    await queue.flush();
    expect(queue.getView()).toEqual({ pending: [], delivered: [], failures: [op] });
    expect(stored()).toEqual([]);
    expect(settled).toBe(1);
    queue.dismissFailures();
    expect(queue.getView().failures).toEqual([]);
  });

  it('duas abas: a outra vê o pendente e, quando ele some, o mantém na tela e manda reler', async () => {
    const api = server();
    api.state.online = false;
    const first = tab(api.send);
    const second = tab(api.send);
    let settled = 0;
    second.queue.onSettled(() => {
      settled += 1;
    });
    const op = status('cat');
    first.queue.add(op);
    await first.queue.flush();
    second.tell();
    expect(second.queue.getView().pending).toEqual([op]);

    const mark = second.queue.journalMark();
    api.state.online = true;
    await first.queue.flush();
    second.tell();
    expect(second.queue.getView().pending).toEqual([]);
    expect(second.queue.getView().delivered.filter((entry) => entry.seq > mark)).toMatchObject([{ op }]);
    expect(settled).toBe(1);
  });

  it('duas abas: a troca de um item por outro, sem mudar a contagem, chega à tela', async () => {
    const api = server();
    api.state.online = false;
    const first = tab(api.send);
    const second = tab(api.send);
    first.queue.add(status('cat'));
    await first.queue.flush();
    second.tell();
    const next = status('dog');
    table.set(`${WORD_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([{ id: next.id, textId: null, op: next }]));
    second.tell();
    expect(second.queue.getView().pending).toEqual([next]);
  });

  it('duas contas no mesmo aparelho não veem nem enviam a fila uma da outra', async () => {
    const api = server();
    const { queue } = tab(api.send);
    await queue.flush();
    const delivered = status('sun');
    queue.add(delivered);
    await queue.flush();
    api.state.online = false;
    const waiting = status('cat');
    queue.add(waiting);
    await queue.flush();

    queue.signOut();
    expect(queue.getView()).toEqual({ pending: [], delivered: [], failures: [] });
    api.state.online = true;
    api.state.account = OTHER;
    queue.signIn(OTHER);
    await queue.flush();
    expect(queue.getView()).toEqual({ pending: [], delivered: [], failures: [] });
    expect(api.received.map((input) => input.id)).toEqual([delivered.id]);
    expect(stored(ME)).toHaveLength(1);

    api.state.account = ME;
    queue.signIn(ME);
    await queue.flush();
    expect(api.received.map((input) => input.id)).toEqual([delivered.id, waiting.id]);
  });

  it('troca de conta sem sair antes não leva o pendente nem a recusa da anterior', async () => {
    const api = server();
    api.state.answer = 'invalid';
    const { queue } = tab(api.send);
    await queue.flush();
    queue.add(status('sun'));
    await queue.flush();
    api.state.online = false;
    queue.add(status('cat'));
    await queue.flush();
    queue.signIn(OTHER);
    expect(queue.getView()).toEqual({ pending: [], delivered: [], failures: [] });
  });

  it('sessão de outra conta: o item fica', async () => {
    const api = server();
    api.state.account = OTHER;
    const { queue } = tab(api.send);
    queue.add(status('cat'));
    await queue.flush();
    expect(queue.getView()).toMatchObject({ pending: [{ terms: ['cat'] }], delivered: [], failures: [] });
  });
});
