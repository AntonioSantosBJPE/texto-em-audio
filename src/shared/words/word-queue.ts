import { z } from 'zod';
import type { WordOp } from '@/domain/words/ops';
import { DeviceQueue, type DeviceQueueDeps, type SendResult } from '../listen/device-queue';
import { type BrowserQueueDeps, createQueueSingleton } from '../listen/queue-singleton';
import { type ApplyWordOpInput, queuedWordOpSchema } from './schemas';
import { bindJournal } from './word-journal';

// Fila das escolhas de palavra no aparelho (spec 2.2, D28; design 2.2, §4): a mecânica é a `DeviceQueue`. A escolha
// ainda não confirmada fica aqui, por cima do que o servidor mandou, e nunca é escrita no cache do Query.

export type ApplyWordOpStatus = 'applied' | 'not-found' | 'invalid' | 'rejected' | 'wrong_account';
export type SendWordOp = (input: ApplyWordOpInput) => Promise<{ status: ApplyWordOpStatus }>;

export const WORD_QUEUE_KEY_PREFIX = 'tea.word-queue.v1.';

type QueuedWord = { id: string; textId: null; op: WordOp };

const itemSchema = z.strictObject({ id: z.string(), textId: z.literal(null), op: queuedWordOpSchema });

// O que o servidor confirmou, numerado: uma leitura que saiu antes da gravação e chega depois não traz a escolha, e a
// tela a reaplica a partir do número que anotou antes de pedir.
type Delivered = { seq: number; userId: string; op: WordOp };

export type WordQueueView = {
  pending: readonly WordOp[];
  delivered: readonly Delivered[];
  // Recusadas de vez: saíram da fila, a tela voltou ao servidor e avisa.
  failures: readonly WordOp[];
};

export const EMPTY_WORD_VIEW: WordQueueView = { pending: [], delivered: [], failures: [] };

export type WordQueueDeps = Omit<
  DeviceQueueDeps<QueuedWord>,
  'keyPrefix' | 'itemSchema' | 'send' | 'merge' | 'ageOf' | 'drop'
> & { send: SendWordOp };

export class WordQueue extends DeviceQueue<QueuedWord> {
  #account: string | null = null;
  #view: WordQueueView = EMPTY_WORD_VIEW;
  #known: readonly QueuedWord[] = [];
  #delivered: Delivered[] = [];
  #failed: { userId: string; op: WordOp }[] = [];
  #seq = 0;
  readonly #viewListeners = new Set<() => void>();
  readonly #settledListeners = new Set<() => void>();

  constructor({ send, ...deps }: WordQueueDeps) {
    super({
      ...deps,
      keyPrefix: WORD_QUEUE_KEY_PREFIX,
      itemSchema,
      // Lançar para a rodada e o item fica: a ordem das escolhas vale, nenhuma passa na frente.
      send: async ({ op }, userId): Promise<SendResult> => {
        const { status } = await send(toInput(op, userId));
        if (status === 'rejected') throw new Error('horário do aparelho à frente do servidor');
        if (status === 'wrong_account') return { status };
        // A entregue vai para o diário quando sai da fila (`#sync`), no mesmo passo síncrono.
        if (status === 'applied') return { status: 'recorded' };
        this.#failed.push({ userId, op });
        return { status: 'discarded' };
      },
      drop: (sent) => new Set([sent.id]),
      merge: (existing) => existing,
      ageOf: (item) => Date.parse(item.op.at),
    });
    this.subscribe(() => this.#sync());
  }

  override signIn(userId: string): void {
    const changed = this.#account !== userId;
    if (changed) this.#known = [];
    this.#account = userId;
    super.signIn(userId);
    // Conta nova sem nada na fila não gera aviso, e a anterior não pode ficar na tela.
    if (changed) this.#sync();
  }

  override signOut(): void {
    this.#account = null;
    this.#known = [];
    super.signOut();
    this.#sync();
  }

  add(op: WordOp): boolean {
    // Uma escolha nova é o "tente de novo": o aviso da recusada sai.
    if (this.#account !== null && this.#failed.length > 0) this.dismissFailures();
    return this.put({ id: op.id, textId: null, op });
  }

  journalMark(): number {
    return this.#seq;
  }

  dismissFailures(): void {
    this.#failed = [];
    this.#sync();
  }

  subscribeView = (callback: () => void): (() => void) => {
    this.#viewListeners.add(callback);
    return () => {
      this.#viewListeners.delete(callback);
    };
  };

  getView = (): WordQueueView => this.#view;

  // Uma escolha deixou a fila (entregue, recusada, ou levada por outra aba): o que o servidor tem mudou.
  onSettled = (listener: () => void): (() => void) => {
    this.#settledListeners.add(listener);
    return () => {
      this.#settledListeners.delete(listener);
    };
  };

  #sync(): void {
    const account = this.#account;
    const items = account === null ? [] : this.items();
    const ids = new Set(items.map((item) => item.id));
    const gone = this.#known.filter((item) => !ids.has(item.id));
    this.#known = items;
    if (account !== null) {
      // Saiu da fila sem ser recusada: entregue, por esta aba ou por outra. Vale por cima das leituras já pedidas.
      for (const { op } of gone) {
        if (this.#failed.some((entry) => entry.op.id === op.id)) continue;
        this.#seq += 1;
        this.#delivered.push({ seq: this.#seq, userId: account, op });
      }
    }
    this.#view = {
      pending: items.map((item) => item.op),
      delivered: this.#delivered.filter((entry) => entry.userId === account),
      failures: this.#failed.filter((entry) => entry.userId === account).map((entry) => entry.op),
    };
    for (const callback of this.#viewListeners) callback();
    if (gone.length > 0) for (const listener of this.#settledListeners) listener();
  }
}

// `baseStatus` é só do aparelho.
function toInput(op: WordOp, userId: string): ApplyWordOpInput {
  if (op.kind !== 'group') return { ...op, userId };
  const { baseStatus: _local, ...sent } = op;
  return { ...sent, userId };
}

// A fila existe antes de haver quem envie, como a das respostas de card: a tela já mostra o que espera.
let sender: SendWordOp = () => Promise.reject(new Error('fila de palavras sem envio'));

const create = (deps: BrowserQueueDeps<SendWordOp>) => new WordQueue(deps);
const singleton = createQueueSingleton(create);
const forward: SendWordOp = (input) => sender(input);
singleton.configure(forward);

export function configureWordQueue(send: SendWordOp): void {
  sender = send;
}

export const getWordQueue = singleton.get;

// Cada `queryFn` de palavras anota isto antes de pedir (0 no servidor).
bindJournal(() => getWordQueue()?.journalMark() ?? 0);

// Testes: solta a fila.
export function resetWordQueue(): void {
  singleton.reset();
  singleton.configure(forward);
}
