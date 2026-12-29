import { describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { FREE_REVIEW_QUEUE_KEY_PREFIX, FreeReviewQueue } from '@/shared/review/free-review-queue';
import { REVIEW_QUEUE_KEY_PREFIX, ReviewQueue } from '@/shared/review/review-queue';
import { WORD_QUEUE_KEY_PREFIX, WordQueue } from '@/shared/words/word-queue';
import type { DeviceQueue, SendResult, StorageLike } from './device-queue';
import { LISTEN_QUEUE_KEY_PREFIX, ListenQueue } from './listen-queue';
import { STUDY_QUEUE_KEY_PREFIX, StudySessionQueue } from './study-session-queue';

// O aparelho sem espaço: `setItem` lança, `getItem` segue lendo o que já estava.
function device() {
  const data = new Map<string, string>();
  const state = { full: false };
  const storage: StorageLike = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (state.full) throw new DOMException('cheio', 'QuotaExceededError');
      data.set(key, value);
    },
  };
  return { data, state, storage };
}

// Servidor falso que conta os envios; passa a recusar depois de muitos, para um laço não travar o teste.
function server() {
  const sent: string[] = [];
  const state = { online: true, hanging: false };
  const send = async (id: string): Promise<SendResult> => {
    if (state.hanging) return new Promise(() => undefined);
    if (!state.online || sent.length >= 50) throw new Error('rede fora');
    sent.push(id);
    return { status: 'recorded' };
  };
  return { sent, state, send };
}

const at = '2026-12-23T12:00:00.000Z';
const deps = (storage: StorageLike | null) => ({
  storage,
  now: () => Date.parse(at),
  setInterval: () => 1,
  clearInterval: () => undefined,
  page: null,
});

type Kind = {
  name: string;
  prefix: string;
  create: (storage: StorageLike | null, send: (id: string) => Promise<SendResult>) => DeviceQueue<never>;
  item: () => { id: string; textId: string | null };
};

const kinds: Kind[] = [
  {
    name: 'escutas',
    prefix: LISTEN_QUEUE_KEY_PREFIX,
    create: (storage, send) => new ListenQueue({ ...deps(storage), newId, send: (item) => send(item.id) }) as never,
    item: () => ({ id: newId(), textId: newId(), variantId: newId(), source: 'study', listenedAt: at }),
  },
  {
    name: 'sessões de estudo',
    prefix: STUDY_QUEUE_KEY_PREFIX,
    create: (storage, send) => new StudySessionQueue({ ...deps(storage), send: (item) => send(item.id) }) as never,
    item: () => ({
      id: newId(),
      textId: newId(),
      variantId: newId(),
      mode: 'practice',
      startedAt: at,
      endedAt: at,
      activeSeconds: 30,
    }),
  },
  {
    name: 'respostas da revisão',
    prefix: REVIEW_QUEUE_KEY_PREFIX,
    create: (storage, send) =>
      new ReviewQueue({
        ...deps(storage),
        send: (item) => send(item.id),
      }) as never,
    item: () => ({
      id: newId(),
      cardId: newId(),
      sentenceId: newId(),
      textId: newId(),
      kind: 'reading',
      rating: 4,
      round: 0,
      reviewedAt: at,
      previousReviewAt: null,
      next: {
        dueAt: at,
        lastReviewAt: at,
        stability: 1,
        difficulty: 1,
        state: 2,
        learningStep: 0,
        scheduledDays: 1,
        reps: 1,
        lapses: 0,
      },
    }),
  },
  {
    name: 'respostas do estudo livre',
    prefix: FREE_REVIEW_QUEUE_KEY_PREFIX,
    create: (storage, send) =>
      new FreeReviewQueue({
        ...deps(storage),
        send: (item) => send(item.id),
      }) as never,
    item: () => ({ id: newId(), cardId: newId(), textId: newId(), kind: 'reading', rating: 3, reviewedAt: at }),
  },
  {
    name: 'escolhas de palavra',
    prefix: WORD_QUEUE_KEY_PREFIX,
    create: (storage, send) =>
      new WordQueue({
        ...deps(storage),
        send: async (input) => {
          await send(input.id);
          return { status: 'applied' };
        },
      }) as never,
    item: () => {
      const id = newId();
      return {
        id,
        textId: null,
        op: { id, at, source: 'words', language: 'en', kind: 'ungroup', term: 'went' },
      };
    },
  },
];

describe.each(kinds)('aparelho sem espaço: $name', ({ prefix, create, item }) => {
  const user = newId();
  function setup() {
    const disk = device();
    const remote = server();
    const open = () => {
      const queue = create(disk.storage, remote.send);
      queue.signIn(user);
      return queue;
    };
    const stored = (): string[] =>
      JSON.parse(disk.data.get(`${prefix}${user}`) ?? '[]').map((entry: { id: string }) => entry.id);
    const put = (queue: DeviceQueue<never>) => {
      const next = item();
      expect(queue.put(next as never)).toBe(true);
      return next.id;
    };
    return { disk, remote, open, stored, put };
  }

  it('cheio desde o início, com rede: tudo é entregue, uma vez cada', async () => {
    const { disk, remote, open, put } = setup();
    disk.state.full = true;
    const queue = open();
    const ids = [put(queue), put(queue), put(queue)];
    await queue.flush();
    expect(remote.sent).toEqual(ids);
    expect(queue.items()).toEqual([]);
  });

  it('enche no meio, sem rede: ao voltar entrega tudo uma vez, sem ressuscitar o guardado', async () => {
    const { disk, remote, open, stored, put } = setup();
    remote.state.online = false;
    const queue = open();
    const first = put(queue);
    disk.state.full = true;
    const ids = [first, put(queue), put(queue), put(queue)];
    expect(queue.getSnapshot().pending).toBe(4);
    await queue.flush();
    remote.state.online = true;
    await queue.flush();
    await queue.flush();
    expect(remote.sent).toEqual(ids);
    expect(queue.items()).toEqual([]);
    // O storage cheio não deixou apagar o primeiro, mas a aba não o traz de volta.
    expect(stored()).toEqual([first]);
    disk.state.full = false;
    put(queue);
    await queue.flush();
    expect(stored()).toEqual([]);
    expect(remote.sent.filter((id) => id === first)).toHaveLength(1);
  });

  it('avisa quantos estão só na memória, e zera quando são gravados ou enviados', async () => {
    const { disk, remote, open, put } = setup();
    remote.state.online = false;
    const queue = open();
    const seen: number[] = [];
    queue.subscribe(() => seen.push(queue.getSnapshot().unsaved));
    put(queue);
    expect(queue.getSnapshot().unsaved).toBe(0);
    disk.state.full = true;
    put(queue);
    put(queue);
    // O primeiro está gravado: só os dois de depois se perderiam com a aba.
    expect(queue.getSnapshot()).toMatchObject({ pending: 3, unsaved: 2 });
    await queue.flush();
    disk.state.full = false;
    await queue.flush();
    expect(queue.getSnapshot()).toMatchObject({ pending: 3, unsaved: 0 });
    disk.state.full = true;
    put(queue);
    await queue.flush();
    expect(queue.getSnapshot().unsaved).toBe(1);
    remote.state.online = true;
    await queue.flush();
    expect(queue.getSnapshot()).toMatchObject({ pending: 0, unsaved: 0 });
    expect(remote.sent).toHaveLength(4);
    // Quem mostra o aviso é chamado quando ele muda.
    expect(seen.at(-1)).toBe(0);
  });

  it('voltou a caber: o aviso some já, com o envio ainda pendente', async () => {
    const { disk, remote, open, put } = setup();
    remote.state.online = false;
    disk.state.full = true;
    const queue = open();
    put(queue);
    await queue.flush();
    const seen: number[] = [];
    queue.subscribe(() => seen.push(queue.getSnapshot().unsaved));
    disk.state.full = false;
    remote.state.hanging = true;
    void queue.flush();
    expect(queue.getSnapshot()).toMatchObject({ pending: 1, unsaved: 0 });
    expect(seen).toEqual([0]);
  });

  it('armazenamento bloqueado: tudo o que espera está só na memória', async () => {
    const remote = server();
    remote.state.online = false;
    const queue = create(null, remote.send);
    queue.signIn(user);
    queue.put(item() as never);
    expect(queue.getSnapshot()).toMatchObject({ pending: 1, unsaved: 1 });
    await queue.flush();
    remote.state.online = true;
    await queue.flush();
    expect(queue.getSnapshot()).toMatchObject({ pending: 0, unsaved: 0 });
  });

  it('com o espaço de volta, o que estava só na memória passa ao storage', async () => {
    const { disk, remote, open, stored, put } = setup();
    remote.state.online = false;
    disk.state.full = true;
    const queue = open();
    const id = put(queue);
    await queue.flush();
    expect(stored()).toEqual([]);
    disk.state.full = false;
    await queue.flush();
    expect(stored()).toEqual([id]);
  });

  it('duas abas: o que a outra guardou não se perde, e o desta segue na memória', async () => {
    const { disk, remote, open, stored, put } = setup();
    remote.state.online = false;
    const here = open();
    const there = open();
    const theirs = put(there);
    await Promise.all([here.flush(), there.flush()]);
    disk.state.full = true;
    const mine = put(here);
    await here.flush();
    disk.state.full = false;
    const later = put(there);
    await there.flush();
    expect(stored()).toEqual([theirs, later]);
    remote.state.online = true;
    await here.flush();
    expect([...remote.sent].sort()).toEqual([theirs, mine, later].sort());
    expect(stored()).toEqual([]);
  });

  it('duas contas: o que ficou só na memória não passa de uma para a outra', async () => {
    const { disk, remote, open, put } = setup();
    remote.state.online = false;
    disk.state.full = true;
    const queue = open();
    const ids = () => queue.items().map((entry: { id: string }) => entry.id);
    const mine = put(queue);
    await queue.flush();
    queue.signIn(newId());
    expect(ids()).toEqual([]);
    const theirs = put(queue);
    await queue.flush();
    expect(ids()).toEqual([theirs]);
    queue.signIn(user);
    expect(ids()).toEqual([mine]);
  });

  it('duas abas: a memória de uma não ressuscita o que a outra entregou', async () => {
    const { disk, remote, open, stored, put } = setup();
    remote.state.online = false;
    const here = open();
    const saved = put(here);
    await here.flush();
    disk.state.full = true;
    const unsaved = put(here);
    await here.flush();
    disk.state.full = false;
    remote.state.online = true;
    // A outra aba só conhece o guardado: entrega e tira.
    await open().flush();
    expect(stored()).toEqual([]);
    await here.flush();
    expect(remote.sent).toEqual([saved, unsaved]);
    expect(here.items()).toEqual([]);
  });
});
