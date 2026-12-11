import { vi } from 'vitest';
import { createPlayerStore, type StorageLike } from './player-store';
import type { AudioElementLike, PlayableAudio, PlayerDeps } from './player-types';

// Elemento falso fiel ao navegador no que o motor usa: `play()` devolve uma promessa que só resolve quando começa a
// tocar e rejeita com AbortError se a fonte muda ou pausa; trocar a fonte pausa e zera;
// o fim dispara `pause` e depois `ended`. Os eventos que o navegador dispara sozinho o teste dispara por métodos.
export class FakeAudioElement implements AudioElementLike {
  preload = '';
  paused = true;
  ended = false;
  error: { code: number } | null = null;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  preservesPitch = false;
  // Como no navegador, mudar a posição para antes do fim tira o elemento do estado "acabou".
  private position = 0;
  playCalls = 0;
  pauseCalls = 0;
  // Próximas chamadas de `play()` recusadas com este nome de erro.
  rejectPlayWith: string | null = null;
  durationSeconds = 60;
  private source = '';
  private readonly listeners = new Map<string, Set<() => void>>();
  private pendingPlays: { resolve: () => void; reject: (error: unknown) => void }[] = [];

  get currentTime(): number {
    return this.position;
  }

  set currentTime(value: number) {
    this.position = value;
    if (value < this.durationSeconds) this.ended = false;
  }

  get src(): string {
    return this.source;
  }

  set src(value: string) {
    this.source = value;
    this.reload();
  }

  private reload() {
    this.rejectPending('AbortError');
    this.paused = true;
    this.ended = false;
    this.error = null;
    this.position = 0;
    // A carga volta a velocidade ao padrão do elemento.
    this.playbackRate = this.defaultPlaybackRate;
  }

  private rejectPending(name: string) {
    const pending = this.pendingPlays;
    this.pendingPlays = [];
    for (const play of pending) play.reject(new DOMException('interrompido', name));
  }

  play(): Promise<void> {
    this.playCalls++;
    if (this.rejectPlayWith !== null) {
      const name = this.rejectPlayWith;
      this.rejectPlayWith = null;
      return Promise.reject(new DOMException('recusado', name));
    }
    this.paused = false;
    return new Promise((resolve, reject) => this.pendingPlays.push({ resolve, reject }));
  }

  pause(): void {
    this.pauseCalls++;
    if (this.paused) return;
    this.paused = true;
    this.rejectPending('AbortError');
    this.emit('pause');
  }

  // No Chromium, `load()` sem fonte só dispara `emptied` (não `error`).
  load(): void {
    this.reload();
    this.emit('emptied');
  }

  removeAttribute(name: string): void {
    if (name === 'src') this.source = '';
  }

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  listenerCount(): number {
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0);
  }

  emit(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }

  // O navegador terminou de ler o cabeçalho.
  loaded(): void {
    this.emit('loadedmetadata');
  }

  // O som começou: resolve o `play()` pendente e dispara `playing`.
  startPlayback(): void {
    const pending = this.pendingPlays;
    this.pendingPlays = [];
    for (const play of pending) play.resolve();
    this.emit('playing');
  }

  advance(seconds: number): void {
    this.currentTime += seconds;
  }

  finish(): void {
    this.currentTime = this.durationSeconds;
    this.ended = true;
    this.paused = true;
    this.emit('pause');
    this.emit('ended');
  }

  fail(code = 4): void {
    this.error = { code };
    this.emit('error');
  }
}

// localStorage falso; `blocked` imita o aparelho que lança só de ler ou gravar.
export class FakeStorage implements StorageLike {
  readonly data = new Map<string, string>();
  blocked = false;
  writes = 0;

  getItem(key: string): string | null {
    if (this.blocked) throw new DOMException('bloqueado', 'SecurityError');
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.blocked) throw new DOMException('bloqueado', 'SecurityError');
    this.writes++;
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    if (this.blocked) throw new DOMException('bloqueado', 'SecurityError');
    this.data.delete(key);
  }
}

// IDs de variante válidos (o que o aparelho guarda é conferido como UUID).
export const variantId = (n: number) => `019f0000-0000-7000-8000-${String(n).padStart(12, '0')}`;

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Deixa as promessas pendentes andarem.
export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export const NOW = Date.parse('2026-12-10T08:00:00Z');

export function audio(id: string, overrides: Partial<PlayableAudio> = {}): PlayableAudio {
  return {
    variantId: id,
    textId: `texto-${id}`,
    title: `Título ${id}`,
    variantLabel: `Variante ${id}`,
    audioFileId: `arquivo-${id}`,
    durationMs: 36_000,
    url: `https://storage.exemplo/${id}?assinatura=segredo-${id}`,
    expiresAt: new Date(NOW + 12 * 60 * 60 * 1000).toISOString(),
    ...overrides,
  };
}

export type Rig = ReturnType<typeof createRig>;

// Motor com elemento, relógio, quadros, temporizadores e visibilidade falsos. `fetchPlayable` responde na hora com o que
// `catalog` tem; `hold()` deixa a próxima resposta pendente até o teste liberar.
export function createRig(catalog: PlayableAudio[] = []) {
  const element = new FakeAudioElement();
  const storage = new FakeStorage();
  const state = { now: NOW, visible: true, nextFrame: 1 };
  const frames = new Map<number, () => void>();
  const visibilityListeners = new Set<() => void>();
  const intervals = new Map<number, { callback: () => void; ms: number }>();
  const timeouts = new Map<number, { callback: () => void; ms: number }>();
  // Cada `hold()` cria a resposta pendente da próxima consulta; as consultas as pegam na ordem.
  const holds: ReturnType<typeof deferred<PlayableAudio[]>>[] = [];
  let failNext = 0;
  const entries = new Map(catalog.map((item) => [item.variantId, item]));

  const fetchPlayable = vi.fn(async (ids: string[]): Promise<PlayableAudio[]> => {
    const answer = () => ids.flatMap((id) => (entries.get(id) ? [entries.get(id) as PlayableAudio] : []));
    if (failNext > 0) {
      failNext--;
      throw new Error('sem rede');
    }
    const pending = holds.shift();
    if (pending) return pending.promise;
    return answer();
  });

  const deps: PlayerDeps = {
    element,
    fetchPlayable,
    store: createPlayerStore(storage),
    now: () => state.now,
    raf: (callback) => {
      const handle = state.nextFrame++;
      frames.set(handle, callback);
      return handle;
    },
    cancelRaf: (handle) => {
      frames.delete(handle as number);
    },
    timers: {
      setInterval: (callback, ms) => {
        const handle = state.nextFrame++;
        intervals.set(handle, { callback, ms });
        return handle;
      },
      clearInterval: (handle) => {
        intervals.delete(handle as number);
      },
      setTimeout: (callback, ms) => {
        const handle = state.nextFrame++;
        timeouts.set(handle, { callback, ms });
        return handle;
      },
      clearTimeout: (handle) => {
        timeouts.delete(handle as number);
      },
    },
    visibility: {
      isVisible: () => state.visible,
      subscribe: (callback) => {
        visibilityListeners.add(callback);
        return () => visibilityListeners.delete(callback);
      },
    },
  };

  return {
    element,
    storage,
    deps,
    fetchPlayable,
    catalog: entries,
    pendingFrames: () => frames.size,
    // Roda os quadros que estavam agendados (os que eles agendarem ficam para o próximo).
    runFrame: () => {
      const due = [...frames.entries()];
      for (const [handle, callback] of due) {
        frames.delete(handle);
        callback();
      }
    },
    intervalCount: () => intervals.size,
    timeoutCount: () => timeouts.size,
    // Esperas pedidas e ainda não disparadas (ms).
    timeoutDelays: () => [...timeouts.values()].map((entry) => entry.ms),
    // Dispara os temporizadores de parada pendentes (os que eles pedirem ficam para a próxima vez).
    fireTimeouts: () => {
      const due = [...timeouts.entries()];
      for (const [handle, { callback }] of due) {
        timeouts.delete(handle);
        callback();
      }
    },
    tickIntervals: () => {
      for (const { callback } of [...intervals.values()]) callback();
    },
    advanceClock: (ms: number) => {
      state.now += ms;
    },
    setVisible: (visible: boolean) => {
      state.visible = visible;
      for (const listener of [...visibilityListeners]) listener();
    },
    // A próxima consulta fica pendente; devolve o que libera a resposta.
    hold: () => {
      const pending = deferred<PlayableAudio[]>();
      holds.push(pending);
      return {
        release: (items: PlayableAudio[] = []) => pending.resolve(items),
        reject: () => pending.reject(new Error('sem rede')),
      };
    },
    failNextFetch: () => {
      failNext++;
    },
  };
}
