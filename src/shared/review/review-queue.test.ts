import { beforeEach, describe, expect, it } from 'vitest';
import type { ReviewAnswer, UndoReviewAnswer } from '@/domain/review-queue';
import { NEW_CARD_STATE } from '@/domain/review-schedule';
import { undoReviewInput } from '@/features/cards/schemas';
import { newId } from '@/shared/lib/id';
import type { SendResult } from '../listen/device-queue';
import {
  type QueuedReview,
  type QueuedReviewUndo,
  REVIEW_QUEUE_KEY_PREFIX,
  ReviewQueue,
  type ReviewQueueItem,
} from './review-queue';
import { LEGACY_REVIEW_QUEUE_KEY_PREFIX, reviewWire, type SendReview, type SendUndo } from './review-send';

const ME = newId();
const OTHER = newId();
const TEXT = newId();
const NOW = '2026-12-23T12:00:00.000Z';

let table: Map<string, string>;
const storage = {
  getItem: (key: string) => table.get(key) ?? null,
  setItem: (key: string, value: string) => void table.set(key, value),
};

const answer = (): QueuedReview => ({
  id: newId(),
  cardId: newId(),
  sentenceId: newId(),
  textId: TEXT,
  kind: 'reading',
  rating: 3,
  round: 0,
  reviewedAt: NOW,
  previousReviewAt: null,
  next: { ...NEW_CARD_STATE, dueAt: NOW, lastReviewAt: NOW, state: 1, reps: 1 },
});

// Servidor falso: recusa a conta que não é a da sessão, como o `recordReview`.
function server() {
  const state = { online: true, account: ME };
  const received: ReviewAnswer[] = [];
  const send = async (item: ReviewAnswer) => {
    if (!state.online) throw new Error('rede fora');
    if (item.userId !== state.account) return { status: 'wrong_account' as const };
    received.push(item);
    return { status: 'recorded' as const };
  };
  return { state, received, send };
}

const queueOf = (send: SendReview, sendUndo: SendUndo = send as never) =>
  new ReviewQueue({
    storage,
    ...reviewWire(send, sendUndo, storage),
    now: () => Date.parse(NOW),
    setInterval: () => 1,
    clearInterval: () => undefined,
    page: null,
  });

const stored = (userId: string) => JSON.parse(table.get(`${REVIEW_QUEUE_KEY_PREFIX}${userId}`) ?? '[]');

describe('2.1b C-05 e C-04: respostas na fila do aparelho', () => {
  beforeEach(() => {
    table = new Map();
  });

  it('sem rede a resposta fica guardada, sobrevive a recarregar e vai uma vez, sem o que é só do aparelho', async () => {
    const api = server();
    api.state.online = false;
    const item = answer();
    const before = queueOf(api.send);
    before.signIn(ME);
    before.put(item);
    before.put({ ...item, rating: 1 });
    await before.flush();
    expect(stored(ME)).toEqual([item]);
    expect(before.getSnapshot()).toMatchObject({ pending: 1, pendingByText: { [TEXT]: 1 } });

    api.state.online = true;
    const reloaded = queueOf(api.send);
    reloaded.signIn(ME);
    await reloaded.flush();
    await reloaded.flush();
    const { sentenceId: _sentence, next: _next, ...sent } = item;
    expect(api.received).toEqual([{ ...sent, userId: ME }]);
    expect(stored(ME)).toEqual([]);
  });

  it('trocar de conta não leva a resposta: a outra conta não a envia, e a dona envia depois', async () => {
    const api = server();
    api.state.online = false;
    const queue = queueOf(api.send);
    queue.signIn(ME);
    queue.put(answer());
    await queue.flush();

    api.state.online = true;
    api.state.account = OTHER;
    queue.signIn(OTHER);
    await queue.flush();
    expect(api.received).toEqual([]);
    expect(queue.getSnapshot().pending).toBe(0);
    expect(stored(ME)).toHaveLength(1);

    api.state.account = ME;
    queue.signIn(ME);
    await queue.flush();
    expect(api.received.map((item) => item.userId)).toEqual([ME]);
  });

  it('a sessão do servidor já é de outra conta: a resposta não vai e não se perde', async () => {
    const api = server();
    api.state.account = OTHER;
    const queue = queueOf(api.send);
    queue.signIn(ME);
    queue.put(answer());
    await queue.flush();
    expect(api.received).toEqual([]);
    expect(stored(ME)).toHaveLength(1);
  });
});

describe('2.1b C-04: corrente de respostas que o servidor não grava', () => {
  beforeEach(() => {
    table = new Map();
  });

  // Três respostas em corrente do mesmo card e uma de outro.
  function chain() {
    const first = answer();
    const link = (from: QueuedReview, minute: number): QueuedReview => ({
      ...from,
      id: newId(),
      round: from.round + 1,
      previousReviewAt: from.reviewedAt,
      reviewedAt: `2026-12-23T12:0${minute}:00.000Z`,
    });
    const second = link(first, 1);
    return [first, second, link(second, 2), answer()] as const;
  }

  // Grava na `queue` sem rede e devolve a fila religada a um servidor que responde o que `reply` disser.
  async function drain(items: readonly QueuedReview[], reply: (answer: ReviewAnswer) => SendResult['status']) {
    const off = server();
    off.state.online = false;
    const writer = queueOf(off.send);
    writer.signIn(ME);
    for (const item of items) writer.put(item);
    await writer.flush();
    const sent: string[] = [];
    const queue = queueOf(async (item) => {
      sent.push(item.id);
      return { status: reply(item) };
    });
    queue.signIn(ME);
    await queue.flush();
    return { sent, left: stored(ME).map((item: QueuedReview) => item.id) };
  }

  it('descartada a primeira, as que nasceram dela saem sem envio; a de outro card segue', async () => {
    const items = chain();
    const [first, , , other] = items;
    const { sent, left } = await drain(items, (item) => (item.id === first.id ? 'discarded' : 'recorded'));
    expect(sent).toEqual([first.id, other.id]);
    expect(left).toEqual([]);
  });

  it('a resposta dada sobre o baralho já atualizado não é da corrente perdida', async () => {
    const [first] = chain();
    const fresh = { ...first, id: newId(), round: 1, previousReviewAt: '2026-12-23T11:00:00.000Z' };
    const { sent } = await drain([first, fresh], (item) => (item.id === first.id ? 'discarded' : 'recorded'));
    expect(sent).toEqual([first.id, fresh.id]);
  });

  it('rodada adiantada sem a anterior na fila é solta, com as sucessoras', async () => {
    const [, second, third] = chain();
    const { sent, left } = await drain([second, third], () => 'ahead');
    expect(sent).toEqual([second.id]);
    expect(left).toEqual([]);
  });

  it('com a anterior ainda na fila (relógio adiantado, outra aba), nada se perde', async () => {
    const [first, second, third] = chain();
    const { left } = await drain([first, second, third], (item) => (item.id === first.id ? 'rejected' : 'ahead'));
    expect(left).toEqual([first.id, second.id, third.id]);
  });

  it('erro de rede não descarta nada', async () => {
    const items = chain();
    const { left } = await drain(items, () => {
      throw new Error('rede');
    });
    expect(left).toHaveLength(4);
  });
});

describe('4.5 C-03 e C-04: o desfazer na fila', () => {
  beforeEach(() => {
    table = new Map();
  });

  const undoOf = (from: QueuedReview): QueuedReviewUndo => {
    const { id, cardId, sentenceId, textId, kind, rating, round, reviewedAt } = from;
    return {
      id: newId(),
      undo: id,
      cardId,
      sentenceId,
      textId,
      kind,
      rating,
      round,
      reviewedAt,
      undoneAt: NOW,
      previous: { ...NEW_CARD_STATE },
    };
  };
  // A resposta A, o desfazer, a nova nota B na mesma rodada e o "De novo" C que nasceu de B.
  function story() {
    const a = answer();
    const b: QueuedReview = { ...a, id: newId(), rating: 1, reviewedAt: '2026-12-23T12:01:00.000Z' };
    const c: QueuedReview = {
      ...b,
      id: newId(),
      round: 1,
      previousReviewAt: b.reviewedAt,
      reviewedAt: '2026-12-23T12:02:00.000Z',
    };
    return [a, undoOf(a), b, c] as const;
  }

  // Um servidor que anota a ordem e responde o que o teste disser.
  function recorder(reply: (label: string) => SendResult['status'] = () => 'recorded') {
    const log: string[] = [];
    const run = async (label: string) => {
      log.push(label);
      return { status: reply(label) };
    };
    const send = (item: ReviewAnswer) => run(item.id);
    const sendUndo = (item: UndoReviewAnswer) => run(`desfaz ${item.id}`);
    return { log, queue: () => queueOf(send, sendUndo) };
  }

  const writeOffline = async (items: readonly ReviewQueueItem[]) => {
    const offline = () => Promise.reject(new Error('rede'));
    const writer = queueOf(offline, offline);
    writer.signIn(ME);
    for (const item of items) writer.put(item);
    await writer.flush();
    return writer;
  };

  it('sem rede fica na ordem, sobrevive a recarregar e chega resposta, desfazer e a nova nota', async () => {
    const [a, u, b, c] = story();
    const writer = await writeOffline([a, u, b, c]);
    // A resposta desfeita e o desfazer não entram no "N respostas serão enviadas", mas ainda prendem o texto.
    expect(writer.getSnapshot()).toMatchObject({ pending: 2, pendingByText: { [TEXT]: 4 } });
    const api = recorder();
    const reloaded = api.queue();
    reloaded.signIn(ME);
    await reloaded.flush();
    expect(api.log).toEqual([a.id, `desfaz ${a.id}`, b.id, c.id]);
    expect(stored(ME)).toEqual([]);
  });

  it('o desfazer leva ao servidor só o que o contrato pede, com o ID da resposta', async () => {
    const [a, u] = story();
    const sent: UndoReviewAnswer[] = [];
    const queue = queueOf(
      () => Promise.resolve({ status: 'recorded' }),
      async (item) => {
        sent.push(item);
        return { status: 'recorded' };
      },
    );
    queue.signIn(ME);
    queue.put(a);
    queue.put(u);
    await queue.flush();
    const { sentenceId: _s, next: _n, previousReviewAt: _p, ...expected } = a;
    expect(sent).toEqual([{ ...expected, userId: ME }]);
    expect(undoReviewInput.parse(sent[0])).toEqual(sent[0]);
  });

  it('com a resposta em voo o desfazer espera, e nada se perde', async () => {
    const [a, u, b] = story();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const log: string[] = [];
    const queue = queueOf(
      async (item) => {
        log.push(item.id);
        if (item.id === a.id) await held;
        return { status: 'recorded' };
      },
      async (item) => {
        log.push(`desfaz ${item.id}`);
        return { status: 'recorded' };
      },
    );
    queue.signIn(ME);
    queue.put(a);
    queue.put(u);
    queue.put(b);
    expect(log).toEqual([a.id]);
    release();
    await queue.flush();
    expect(log).toEqual([a.id, `desfaz ${a.id}`, b.id]);
    expect(stored(ME)).toEqual([]);
  });

  it('A adiantada (relógio): o desfazer passa e leva a resposta junto, que não volta a contar', async () => {
    const [a, u, b, c] = story();
    await writeOffline([a, u, b, c]);
    const api = recorder((label) => (label === a.id ? 'rejected' : 'recorded'));
    const queue = api.queue();
    queue.signIn(ME);
    await queue.flush();
    expect(api.log).toEqual([a.id, `desfaz ${a.id}`, b.id, c.id]);
    expect(stored(ME)).toEqual([]);
  });

  it('A recusada pela rodada: o desfazer segue e a nova nota não sai como da corrente dela', async () => {
    const [a, u, b, c] = story();
    await writeOffline([a, u, b, c]);
    const api = recorder((label) => (label === a.id ? 'discarded' : 'recorded'));
    const queue = api.queue();
    queue.signIn(ME);
    await queue.flush();
    expect(api.log).toEqual([a.id, `desfaz ${a.id}`, b.id, c.id]);
  });

  it('a nova nota recusada leva a corrente dela, não o desfazer', async () => {
    const [a, u, b, c] = story();
    await writeOffline([a, u, b, c]);
    const api = recorder((label) => (label === b.id ? 'discarded' : 'recorded'));
    const queue = api.queue();
    queue.signIn(ME);
    await queue.flush();
    expect(api.log).toEqual([a.id, `desfaz ${a.id}`, b.id]);
    expect(stored(ME)).toEqual([]);
  });

  it('uma rodada adiantada só com o desfazer na frente sai: desfazer não é a resposta anterior', async () => {
    const [a, , , c] = story();
    const old = { ...undoOf(a), round: 0 };
    await writeOffline([old, c]);
    const api = recorder((label) => (label === c.id ? 'ahead' : 'rejected'));
    const queue = api.queue();
    queue.signIn(ME);
    await queue.flush();
    expect(stored(ME).map((item: ReviewQueueItem) => item.id)).not.toContain(c.id);
  });

  it('o que a versão anterior guardou na chave v1 passa para a v2, vai na ordem e a v1 esvazia', async () => {
    const [a, , b] = story();
    const other = answer();
    table.set(`${LEGACY_REVIEW_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([a, other]));
    const offline = () => Promise.reject(new Error('rede'));
    const writer = queueOf(offline, offline);
    writer.signIn(ME);
    writer.put(b);
    expect(stored(ME).map((item: ReviewQueueItem) => item.id)).toEqual([a.id, other.id, b.id]);
    expect(table.get(`${LEGACY_REVIEW_QUEUE_KEY_PREFIX}${ME}`)).toBe('[]');

    // Uma aba ainda no código antigo responde depois: também vai.
    const late = answer();
    table.set(`${LEGACY_REVIEW_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([late]));
    await writer.flush();
    const api = recorder();
    const queue = api.queue();
    queue.signIn(ME);
    await queue.flush();
    expect(api.log).toEqual([a.id, other.id, b.id, late.id]);
  });

  it('sem espaço para gravar a v2, a v1 fica como está; com espaço, vai uma vez só', async () => {
    const [a] = story();
    const legacy = `${LEGACY_REVIEW_QUEUE_KEY_PREFIX}${ME}`;
    table.set(legacy, JSON.stringify([a]));
    let full = true;
    const limited = {
      getItem: storage.getItem,
      setItem: (key: string, value: string) => {
        if (full) throw new DOMException('cheio', 'QuotaExceededError');
        storage.setItem(key, value);
      },
    };
    const log: string[] = [];
    const queue = new ReviewQueue({
      storage: limited,
      ...reviewWire(
        (item) => {
          log.push(item.id);
          return Promise.resolve({ status: 'recorded' });
        },
        () => Promise.resolve({ status: 'recorded' }),
        limited,
      ),
      now: () => Date.parse(NOW),
      setInterval: () => 1,
      clearInterval: () => undefined,
      page: null,
    });
    queue.signIn(ME);
    await queue.flush();
    expect([log, table.get(legacy)]).toEqual([[], JSON.stringify([a])]);
    full = false;
    await queue.flush();
    await queue.flush();
    expect([log, table.get(legacy)]).toEqual([[a.id], '[]']);
  });
});
