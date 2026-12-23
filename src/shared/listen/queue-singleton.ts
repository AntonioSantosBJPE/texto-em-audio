// A fila do aparelho é uma só por aba. A raiz do app diz como falar com o servidor (`configure`; a fila não o conhece),
// como no motor de áudio.
export type BrowserQueueDeps<TSend> = {
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  send: TSend;
  now: () => number;
  setInterval: (callback: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
  page: Window;
};

function storageOrNull() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createQueueSingleton<TQueue, TSend>(create: (deps: BrowserQueueDeps<TSend>) => TQueue) {
  let configured: TSend | null = null;
  let instance: TQueue | null = null;
  return {
    configure(send: TSend): void {
      configured = send;
    },
    // A fila é do navegador: no servidor, estado de módulo vazaria entre usuários. Lá devolve `null`.
    get(): TQueue | null {
      if (typeof document === 'undefined') return null;
      if (instance === null && configured !== null) {
        instance = create({
          storage: storageOrNull(),
          send: configured,
          now: () => Date.now(),
          setInterval: (callback, ms) => setInterval(callback, ms),
          clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
          page: window,
        });
      }
      return instance;
    },
    // Testes: solta a fila.
    reset(): void {
      instance = null;
      configured = null;
    },
  };
}
