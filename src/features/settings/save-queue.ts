export type SaveStatus = 'idle' | 'saving' | 'failed';

export type SaveQueueState<P> = {
  status: SaveStatus;
  // O que o servidor ainda não confirmou (envio em curso + pendente + falho), com o valor mais novo de cada campo.
  unsaved: P | undefined;
  // Sobe a cada envio confirmado.
  savedCount: number;
};

type Options<P, R> = {
  send: (patch: P) => Promise<R>;
  onSaved?: (result: R) => void;
  delayMs?: number;
};

// O campo do patch mais novo vence.
const merge = <P extends object>(older: P | undefined, newer: P | undefined): P => ({ ...older, ...newer }) as P;

// Fila de salvamento dos ajustes: junta mudanças por campo (a mais nova vence), espera `delayMs` sem mudança,
// envia um patch por vez e devolve à fila o que falhou. Não conhece React nem a tela.
export class SaveQueue<P extends object, R> {
  readonly #options: Options<P, R>;
  #pending: P | undefined;
  #inflight: P | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<void> | undefined;
  // Pedido de envio feito durante um envio: sai logo depois dele.
  #chase = false;
  #status: SaveStatus = 'idle';
  #savedCount = 0;
  #revision = 0;
  #state: SaveQueueState<P> = { status: 'idle', unsaved: undefined, savedCount: 0 };
  readonly #listeners = new Set<() => void>();

  constructor(options: Options<P, R>) {
    this.#options = options;
  }

  getState = (): SaveQueueState<P> => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  // Quantas mudanças já entraram: quem espera a gravação sabe por ele se há algo novo.
  revision = (): number => this.#revision;

  push(patch: P): void {
    this.#revision += 1;
    this.#pending = merge(this.#pending, patch);
    this.#publish();
    if (this.#timer !== undefined) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      void this.#drain();
    }, this.#options.delayMs ?? 500);
  }

  // Envia já o que estiver pendente e resolve quando a fila esvaziar (ou falhar). Nunca rejeita.
  flush(): Promise<void> {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer);
      this.#timer = undefined;
    }
    return this.#drain();
  }

  #drain(): Promise<void> {
    if (this.#running) {
      this.#chase = true;
      return this.#running;
    }
    if (!this.#pending) return Promise.resolve();
    this.#running = this.#loop();
    return this.#running;
  }

  async #loop(): Promise<void> {
    for (;;) {
      const patch = this.#pending;
      if (!patch) return this.#finish();
      this.#pending = undefined;
      this.#inflight = patch;
      this.#status = 'saving';
      this.#chase = false;
      this.#publish();

      let outcome: { ok: true; result: R } | { ok: false };
      try {
        // biome-ignore lint/performance/noAwaitInLoops: um envio por vez é a regra desta fila
        outcome = { ok: true, result: await this.#options.send(patch) };
      } catch {
        outcome = { ok: false };
      }
      this.#inflight = undefined;

      if (outcome.ok) {
        this.#status = 'idle';
        this.#savedCount += 1;
        // Antes de publicar: quem lê o servidor e a fila no mesmo render nunca vê o valor antigo no meio.
        this.#options.onSaved?.(outcome.result);
      } else {
        // O que foi alterado de novo durante o envio vence o valor que falhou.
        this.#pending = merge(patch, this.#pending);
        this.#status = 'failed';
      }
      this.#publish();
      if (!this.#chase) return this.#finish();
    }
  }

  // Síncrono com o último teste de `#chase`: nenhum pedido se perde entre decidir parar e liberar a fila.
  #finish(): void {
    this.#running = undefined;
  }

  #publish(): void {
    const unsaved = this.#inflight || this.#pending ? merge(this.#inflight, this.#pending) : undefined;
    this.#state = { status: this.#status, unsaved, savedCount: this.#savedCount };
    for (const listener of this.#listeners) listener();
  }
}
