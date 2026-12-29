import type { z } from 'zod';

// Fila durável do aparelho (spec 1.7, D6; spec 1.9, D8; arquitetura §4 e §5). O item nasce aqui, com ID e horário do
// aparelho, e só sai da fila quando o servidor confirma. Reenviar é inofensivo (o servidor ignora ID repetido), então o
// motor tenta sempre que pode: ao abrir o app, ao voltar a rede e a cada 30 s. Vive em `shared` para as escutas e as
// sessões de estudo usarem a mesma fila; quem sabe falar com o servidor (`send`) é dito pela raiz do app, como no motor de áudio.

// `recorded`: o servidor tem o item (ou o descartou de propósito). `rejected`: o horário do aparelho está à frente do
// servidor; o item fica na fila e passa quando o relógio do servidor alcança. `wrong_account`: a sessão já é de outra conta
// (trocada em outra aba): o item fica na fila e esta aba para de enviar até a conta dela ser a dona. `userId` é a conta
// que esta aba acha que está no app.
// `discarded` e `ahead` são das filas em corrente (respostas de card): ver `drop`.
export type SendResult = { status: 'recorded' | 'rejected' | 'wrong_account' | 'discarded' | 'ahead' };

export const DEVICE_QUEUE_FLUSH_INTERVAL_MS = 30_000;
export const DEVICE_QUEUE_STALE_AFTER_MS = 60 * 60 * 1000;

export type DeviceQueueState = {
  pending: number;
  pendingByText: Readonly<Record<string, number>>;
  // Algum item espera há mais de 1 h: só então a tela avisa (D6).
  stale: boolean;
  // Quantos só existem na memória desta aba (armazenamento cheio ou bloqueado): fechá-la os perde.
  unsaved: number;
};

export const EMPTY_DEVICE_QUEUE_STATE: DeviceQueueState = { pending: 0, pendingByText: {}, stale: false, unsaved: 0 };

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

type Target = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

export type DeviceQueueDeps<T extends { id: string; textId: string | null }> = {
  // `null` quando o aparelho não deixa guardar: a fila vale só até recarregar.
  storage: StorageLike | null;
  // Chave no storage: o prefixo mais o ID da conta.
  keyPrefix: string;
  // Item estragado no storage some sozinho; os bons ficam.
  itemSchema: z.ZodType<T>;
  send: (item: T, userId: string) => Promise<SendResult>;
  // O que sai da fila quando o servidor não vai gravar: os IDs; nenhum mantém o item para depois. `before` é a fila como
  // estava ao enviar, `now` como está na volta.
  drop?: (sent: T, status: 'discarded' | 'ahead', before: readonly T[], now: readonly T[]) => ReadonlySet<string>;
  // Antes de cada leitura que vai enviar ou acrescentar: traz o que outra chave guarda desta conta (spec 4.5, `.v1`).
  beforeRead?: ((userId: string) => void) | undefined;
  // Mesmo ID já na fila: o que fica no lugar dos dois.
  merge: (existing: T, incoming: T) => T;
  // Horário (ms) em que o item nasceu, para o aviso de item parado.
  ageOf: (item: T) => number;
  now: () => number;
  setInterval: (callback: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
  // Janela (eventos `online` e `storage`) e documento (visibilidade); `null` fora do navegador.
  page: Target | null;
};

// O ID do item que este desfaz (spec 4.5); só as filas de respostas têm. Entregue, ele leva o desfeito junto, e nenhum dos
// dois entra em `pending`, o número que a tela mostra (o resto do estado conta todos).
const undoneId = (item: object): string | undefined => (item as { undo?: string }).undo;

function parse<T>(raw: string | null, itemSchema: z.ZodType<T>): T[] {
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

// O que o storage recusou (cheio ou bloqueado): o que esta aba mudou ou tirou, aplicado por cima do guardado a cada
// leitura. Assim o item segue na memória até ser entregue, o entregue não volta e o que outra aba guardou não se perde.
type Unsaved<T> = { changed: ReadonlyMap<string, T>; gone: ReadonlySet<string> };

function overlay<T extends { id: string }>(stored: T[], unsaved: Unsaved<T> | undefined): T[] {
  if (!unsaved) return stored;
  const changed = new Map(unsaved.changed);
  const kept = stored
    .filter((item) => !unsaved.gone.has(item.id))
    .map((item) => {
      const newer = changed.get(item.id);
      changed.delete(item.id);
      return newer ?? item;
    });
  return [...kept, ...changed.values()];
}

export class DeviceQueue<T extends { id: string; textId: string | null }> {
  readonly #deps: DeviceQueueDeps<T>;
  #userId: string | null = null;
  // Cópia do que está no storage mais o que ele recusou (e a verdade quando o storage não existe).
  #items: T[] = [];
  // Por chave: trocar de conta e voltar não perde o que só estava na memória.
  readonly #unsaved = new Map<string, Unsaved<T>>();
  #state: DeviceQueueState = EMPTY_DEVICE_QUEUE_STATE;
  // Os IDs do último aviso: outra aba pode trocar um item por outro sem mudar as contagens.
  #publishedIds = '';
  #inFlight: Promise<void> | null = null;
  #drainingFor: string | null = null;
  // A sessão é de outra conta: não adianta enviar. Só uma conta nova no app (`signIn` com outro ID) libera.
  #wrongAccount = false;
  readonly #subscribers = new Set<() => void>();
  readonly #deliveredListeners = new Set<(item: T) => void>();
  #timer: unknown = null;
  #started = 0;

  constructor(deps: DeviceQueueDeps<T>) {
    this.#deps = deps;
  }

  // A conta que está no app. A fila de cada conta fica na sua chave: trocar de conta nunca envia a fila da outra.
  signIn(userId: string): void {
    if (this.#userId !== userId) {
      this.#userId = userId;
      this.#wrongAccount = false;
      this.#deps.beforeRead?.(userId);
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

  // O contador sobe na hora (otimista); o envio vem em seguida. Sem conta no app não faz nada e devolve `false`. Item com
  // ID que já está na fila é fundido por `merge`.
  put(item: T): boolean {
    if (this.#userId === null) return false;
    this.#deps.beforeRead?.(this.#userId);
    // Relê antes de gravar: outra aba pode ter mexido na fila desde a última vez.
    const current = this.#read();
    const index = current.findIndex((existing) => existing.id === item.id);
    this.#items =
      index < 0
        ? [...current, item]
        : current.map((existing, at) => (at === index ? this.#deps.merge(existing, item) : existing));
    this.#write();
    this.#publish();
    void this.flush();
    return true;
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
      // Voltou a caber: o que estava só na memória passa ao storage.
      if (this.#unsaved.has(this.#key())) {
        this.#items = this.#read();
        this.#write();
        // Gravou: o aviso some já, sem esperar o envio.
        this.#publish();
      }
      for (;;) {
        if (this.#userId !== userId) return;
        this.#deps.beforeRead?.(userId);
        this.#items = this.#read();
        const before = this.#items;
        const next = this.#items.find((item) => !skipped.has(item.id));
        if (!next) break;
        let status: SendResult['status'];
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
        if (status === 'discarded' || status === 'ahead') {
          const now = this.#read();
          const gone = this.#deps.drop?.(next, status, before, now);
          if (!gone?.size) {
            skipped.add(next.id);
            continue;
          }
          this.#items = now.filter((item) => !gone.has(item.id));
          this.#write();
          this.#publish();
          // Avisa como numa entrega: o que o servidor tem mudou, e quem mostra relê.
          for (const listener of this.#deliveredListeners) listener(next);
          continue;
        }
        // O item pode ter mudado durante o envio (a sessão aberta recebe batida nova): a resposta velha não solta o novo, que
        // segue na fila e vai na volta seguinte do laço.
        const stored = this.#read();
        const current = stored.find((item) => item.id === next.id);
        if (current !== undefined && JSON.stringify(current) !== JSON.stringify(next)) {
          this.#items = stored;
          this.#publish();
          continue;
        }
        const undone = undoneId(next);
        this.#items = stored.filter((item) => item.id !== next.id && item.id !== undone);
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
      }, DEVICE_QUEUE_FLUSH_INTERVAL_MS);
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
  onDelivered = (listener: (item: T) => void): (() => void) => {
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

  getSnapshot = (): DeviceQueueState => this.#state;

  // O que ainda espera o servidor (a revisão desconta do baralho lido).
  items = (): readonly T[] => this.#items;

  #key(): string {
    return `${this.#deps.keyPrefix}${this.#userId ?? ''}`;
  }

  #memoryOnly(): number {
    if (!this.#deps.storage) return this.#items.length;
    const changed = this.#unsaved.get(this.#key())?.changed;
    return changed ? this.#items.filter((item) => changed.has(item.id)).length : 0;
  }

  #read(): T[] {
    const { storage } = this.#deps;
    if (!storage || this.#userId === null) return this.#items;
    try {
      const key = this.#key();
      return overlay(parse(storage.getItem(key), this.#deps.itemSchema), this.#unsaved.get(key));
    } catch {
      return this.#items;
    }
  }

  #write(): void {
    const { storage } = this.#deps;
    if (!storage || this.#userId === null) return;
    const key = this.#key();
    const raw = JSON.stringify(this.#items);
    try {
      storage.setItem(key, raw);
      this.#unsaved.delete(key);
    } catch {
      this.#keep(storage, key, raw);
    }
  }

  // Compara o que se queria guardar com o que ficou guardado, os dois lidos do mesmo jeito.
  #keep(storage: StorageLike, key: string, raw: string): void {
    let stored: T[] = [];
    try {
      stored = parse(storage.getItem(key), this.#deps.itemSchema);
    } catch {
      // Sem leitura, tudo fica na memória.
    }
    const wanted = parse(raw, this.#deps.itemSchema);
    const before = new Map(stored.map((item) => [item.id, JSON.stringify(item)]));
    const ids = new Set(wanted.map((item) => item.id));
    this.#unsaved.set(key, {
      changed: new Map(wanted.filter((item) => before.get(item.id) !== JSON.stringify(item)).map((i) => [i.id, i])),
      gone: new Set(stored.filter((item) => !ids.has(item.id)).map((item) => item.id)),
    });
  }

  // Só troca o objeto quando uma contagem mudou: o React compara por referência. Quem lê os itens (`items`) também é
  // avisado quando só o conjunto deles muda; para quem lê o estado, esse aviso não muda nada.
  #publish(): void {
    const pendingByText: Record<string, number> = {};
    let oldest = Number.POSITIVE_INFINITY;
    for (const item of this.#items) {
      // Item sem texto (a sessão de cards) conta no total, mas não prende texto nenhum.
      if (item.textId !== null) pendingByText[item.textId] = (pendingByText[item.textId] ?? 0) + 1;
      oldest = Math.min(oldest, this.#deps.ageOf(item));
    }
    const gone = new Set(this.#items.map(undoneId));
    const pending = this.#items.filter((item) => !gone.has(item.id) && undoneId(item) === undefined).length;
    const stale = this.#items.length > 0 && this.#deps.now() - oldest > DEVICE_QUEUE_STALE_AFTER_MS;
    const unsaved = this.#memoryOnly();
    const previous = this.#state;
    const same =
      previous.unsaved === unsaved &&
      previous.pending === pending &&
      previous.stale === stale &&
      Object.keys(pendingByText).length === Object.keys(previous.pendingByText).length &&
      Object.entries(pendingByText).every(([key, value]) => previous.pendingByText[key] === value);
    const ids = this.#items.map((item) => item.id).join(' ');
    if (same && ids === this.#publishedIds) return;
    this.#publishedIds = ids;
    if (!same) this.#state = { pending, pendingByText, stale, unsaved };
    for (const callback of this.#subscribers) callback();
  }
}
