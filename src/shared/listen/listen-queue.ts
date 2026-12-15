import { z } from 'zod';

// Fila de escutas no aparelho (spec 1.7, D6; arquitetura §4 e §5). A escuta nasce aqui, com ID e horário do aparelho, e
// só sai da fila quando o servidor confirma. Reenviar é inofensivo (o servidor ignora ID repetido), então o motor tenta
// sempre que pode: ao abrir o app, ao voltar a rede e a cada 30 s. Vive em `shared` para o Praticar e a playlist (1.10)
// usarem a mesma fila; quem sabe falar com o servidor (`send`) é dito pela raiz do app, como no motor de áudio.

export type QueuedListen = { id: string; textId: string; variantId: string; listenedAt: string };

// `recorded`: o servidor tem a escuta (ou a descartou de propósito, D14). `rejected`: o horário do aparelho está à frente do
// servidor; a escuta fica na fila e passa quando o relógio do servidor alcança. `wrong_account`: a sessão já é de outra conta
// (trocada em outra aba): a escuta fica na fila e esta aba para de enviar até a conta dela ser a dona. `userId` é a conta
// que esta aba acha que está no app.
export type SendListen = (
  item: QueuedListen,
  userId: string,
) => Promise<{ status: 'recorded' | 'rejected' | 'wrong_account' }>;

export const LISTEN_FLUSH_INTERVAL_MS = 30_000;
export const LISTEN_STALE_AFTER_MS = 60 * 60 * 1000;
export const LISTEN_QUEUE_KEY_PREFIX = 'tea.listen-queue.v1.';

export type ListenQueueState = {
  pending: number;
  pendingByText: Readonly<Record<string, number>>;
  // Algum item espera há mais de 1 h: só então a tela avisa (D6).
  stale: boolean;
};

export const EMPTY_LISTEN_QUEUE_STATE: ListenQueueState = { pending: 0, pendingByText: {}, stale: false };

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

type Target = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

export type ListenQueueDeps = {
  // `null` quando o aparelho não deixa guardar: a fila vale só até recarregar.
  storage: StorageLike | null;
  send: SendListen;
  now: () => number;
  newId: () => string;
  setInterval: (callback: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
  // Janela (eventos `online` e `storage`) e documento (visibilidade); `null` fora do navegador.
  page: Target | null;
};

const itemSchema = z.strictObject({
  // v7 como o servidor exige: item com outro ID seria recusado para sempre e travaria a fila.
  id: z.uuid({ version: 'v7' }),
  textId: z.uuid(),
  variantId: z.uuid(),
  listenedAt: z.iso.datetime({ offset: true }),
});

function parse(raw: string | null): QueuedListen[] {
  if (raw === null) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  // Item estragado some sozinho; os bons ficam.
  return data.flatMap((entry) => {
    const parsed = itemSchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

export class ListenQueue {
  readonly #deps: ListenQueueDeps;
  #userId: string | null = null;
  // Cópia do que está no storage (e a verdade quando o storage não existe).
  #items: QueuedListen[] = [];
  #state: ListenQueueState = EMPTY_LISTEN_QUEUE_STATE;
  #inFlight: Promise<void> | null = null;
  #drainingFor: string | null = null;
  // A sessão é de outra conta: não adianta enviar. Só uma conta nova no app (`signIn` com outro ID) libera.
  #wrongAccount = false;
  readonly #subscribers = new Set<() => void>();
  readonly #deliveredListeners = new Set<(item: QueuedListen) => void>();
  #timer: unknown = null;
  #started = 0;

  constructor(deps: ListenQueueDeps) {
    this.#deps = deps;
  }

  // A conta que está no app. A fila de cada conta fica na sua chave: trocar de conta nunca envia a fila da outra.
  signIn(userId: string): void {
    if (this.#userId !== userId) {
      this.#userId = userId;
      this.#wrongAccount = false;
      this.#items = this.#read();
      this.#publish();
    }
    void this.flush();
  }

  signOut(): void {
    this.#userId = null;
    this.#wrongAccount = false;
    this.#items = [];
    this.#publish();
  }

  // O contador sobe na hora (otimista); o envio vem em seguida. `null` sem conta no app.
  enqueue(input: { textId: string; variantId: string }): string | null {
    if (this.#userId === null) return null;
    const item: QueuedListen = {
      id: this.#deps.newId(),
      textId: input.textId,
      variantId: input.variantId,
      listenedAt: new Date(this.#deps.now()).toISOString(),
    };
    // Relê antes de gravar: outra aba pode ter mexido na fila desde a última vez.
    this.#items = [...this.#read(), item];
    this.#write();
    this.#publish();
    void this.flush();
    return item.id;
  }

  // Tenta enviar tudo, um por vez, na ordem. Uma só rodada por vez; parar na primeira falha (rede fora) poupa as outras.
  flush(): Promise<void> {
    const userId = this.#userId;
    if (userId === null || this.#wrongAccount) return Promise.resolve();
    if (this.#drainingFor !== null) {
      const running = this.#inFlight ?? Promise.resolve();
      // Rodada de outra conta ainda terminando: esta conta espera ela sair e então envia a sua.
      return this.#drainingFor === userId ? running : running.then(() => this.flush());
    }
    this.#drainingFor = userId;
    const run = this.#drain(userId);
    this.#inFlight = run;
    return run;
  }

  async #drain(userId: string): Promise<void> {
    const skipped = new Set<string>();
    try {
      for (;;) {
        if (this.#userId !== userId) return;
        this.#items = this.#read();
        const next = this.#items.find((item) => !skipped.has(item.id));
        if (!next) break;
        let status: 'recorded' | 'rejected' | 'wrong_account';
        try {
          // biome-ignore lint/performance/noAwaitInLoops: um envio por vez, na ordem; a primeira falha para a rodada
          status = (await this.#deps.send(next, userId)).status;
        } catch {
          break;
        }
        // A conta mudou durante o envio: o que foi feito vale para o servidor, mas esta fila já não é a ativa.
        if (this.#userId !== userId) return;
        if (status === 'wrong_account') {
          this.#wrongAccount = true;
          break;
        }
        if (status === 'rejected') {
          skipped.add(next.id);
          continue;
        }
        this.#items = this.#read().filter((item) => item.id !== next.id);
        this.#write();
        this.#publish();
        for (const listener of this.#deliveredListeners) listener(next);
      }
      this.#publish();
    } finally {
      // Solto aqui, de forma síncrona, e não num `.finally` da promessa: uma escuta que entra logo depois do fim da
      // rodada precisa de uma rodada nova, não da promessa velha.
      this.#drainingFor = null;
    }
  }

  // Liga o reenvio em segundo plano: a cada 30 s, ao voltar a rede e ao voltar à aba. Devolve o desligamento.
  start(): () => void {
    this.#started += 1;
    if (this.#started === 1) {
      this.#timer = this.#deps.setInterval(() => {
        this.#publish();
        void this.flush();
      }, LISTEN_FLUSH_INTERVAL_MS);
      this.#deps.page?.addEventListener('online', this.#onOnline);
      this.#deps.page?.addEventListener('storage', this.#onStorage);
    }
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      this.#started -= 1;
      if (this.#started === 0) {
        this.#deps.clearInterval(this.#timer);
        this.#deps.page?.removeEventListener('online', this.#onOnline);
        this.#deps.page?.removeEventListener('storage', this.#onStorage);
      }
    };
  }

  readonly #onOnline = () => {
    void this.flush();
  };

  // Outra aba mexeu na fila: o contador desta aba acompanha.
  readonly #onStorage = () => {
    if (this.#userId === null) return;
    this.#items = this.#read();
    this.#publish();
  };

  // Chamado depois que o servidor confirmou a escuta (a tela invalida a consulta do texto).
  onDelivered = (listener: (item: QueuedListen) => void): (() => void) => {
    this.#deliveredListeners.add(listener);
    return () => {
      this.#deliveredListeners.delete(listener);
    };
  };

  subscribe = (callback: () => void): (() => void) => {
    this.#subscribers.add(callback);
    return () => {
      this.#subscribers.delete(callback);
    };
  };

  getSnapshot = (): ListenQueueState => this.#state;

  #key(): string {
    return `${LISTEN_QUEUE_KEY_PREFIX}${this.#userId ?? ''}`;
  }

  #read(): QueuedListen[] {
    const { storage } = this.#deps;
    if (!storage || this.#userId === null) return this.#items;
    try {
      return parse(storage.getItem(this.#key()));
    } catch {
      return this.#items;
    }
  }

  #write(): void {
    const { storage } = this.#deps;
    if (!storage || this.#userId === null) return;
    try {
      storage.setItem(this.#key(), JSON.stringify(this.#items));
    } catch {
      // Cheio ou bloqueado: a fila segue na memória desta aba.
    }
  }

  // Só troca o objeto quando algo mudou: o React compara por referência.
  #publish(): void {
    const pendingByText: Record<string, number> = {};
    let oldest = Number.POSITIVE_INFINITY;
    for (const item of this.#items) {
      pendingByText[item.textId] = (pendingByText[item.textId] ?? 0) + 1;
      oldest = Math.min(oldest, Date.parse(item.listenedAt));
    }
    const stale = this.#items.length > 0 && this.#deps.now() - oldest > LISTEN_STALE_AFTER_MS;
    const previous = this.#state;
    const same =
      previous.pending === this.#items.length &&
      previous.stale === stale &&
      Object.keys(pendingByText).length === Object.keys(previous.pendingByText).length &&
      Object.entries(pendingByText).every(([key, value]) => previous.pendingByText[key] === value);
    if (same) return;
    this.#state = { pending: this.#items.length, pendingByText, stale };
    for (const callback of this.#subscribers) callback();
  }
}
