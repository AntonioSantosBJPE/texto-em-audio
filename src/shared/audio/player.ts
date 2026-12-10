import { PlayerEngine } from './player-engine';
import type { FetchPlayable, PlayerDeps } from './player-types';

let configured: { fetchPlayable: FetchPlayable; overrides: Partial<PlayerDeps> } | null = null;
let instance: PlayerEngine | null = null;

// A raiz do app diz como buscar as URLs (o motor não conhece o servidor). `overrides` é só dos testes.
export function configurePlayer(fetchPlayable: FetchPlayable, overrides: Partial<PlayerDeps> = {}): void {
  configured = { fetchPlayable, overrides };
}

function createBrowserPlayer({ fetchPlayable, overrides }: NonNullable<typeof configured>): PlayerEngine {
  return new PlayerEngine({
    element: new Audio(),
    fetchPlayable,
    now: () => Date.now(),
    raf: (callback) => requestAnimationFrame(callback),
    cancelRaf: (handle) => cancelAnimationFrame(handle as number),
    timers: {
      setInterval: (callback, ms) => setInterval(callback, ms),
      clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
    },
    visibility: {
      isVisible: () => document.visibilityState === 'visible',
      subscribe: (callback) => {
        document.addEventListener('visibilitychange', callback);
        return () => document.removeEventListener('visibilitychange', callback);
      },
    },
    ...overrides,
  });
}

// O motor é do navegador: no servidor, estado de módulo seria compartilhado entre usuários e não há elemento de áudio.
// Por isso aqui devolve `null` (e os hooks leem "nada tocando") e nada é criado.
export function getPlayer(): PlayerEngine | null {
  if (typeof document === 'undefined') return null;
  if (instance === null && configured !== null) instance = createBrowserPlayer(configured);
  return instance;
}

// Testes e hot reload: solta o motor e o elemento.
export function resetPlayer(): void {
  instance?.dispose();
  instance = null;
  configured = null;
}
