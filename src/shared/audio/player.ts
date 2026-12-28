import { browserStorage } from '@/shared/lib/browser-storage';
import { bindMediaSession, type MediaSessionLike } from './media-session';
import { PlayerEngine } from './player-engine';
import { createPlayerStore } from './player-store';
import type { FetchPlayable, PlayerDeps } from './player-types';

let configured: { fetchPlayable: FetchPlayable; overrides: Partial<PlayerDeps> } | null = null;
let instance: PlayerEngine | null = null;

// A raiz do app diz como buscar as URLs (o motor não conhece o servidor). `overrides` é só dos testes.
export function configurePlayer(fetchPlayable: FetchPlayable, overrides: Partial<PlayerDeps> = {}): void {
  configured = { fetchPlayable, overrides };
}

// Grava o ponto quando a página some (guia em segundo plano, fechar, navegar para fora).
export function bindPageLifecycle(
  engine: PlayerEngine,
  page: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>,
  isHidden: () => boolean,
): () => void {
  const onHide = () => engine.flush();
  const onVisibility = () => {
    if (isHidden()) engine.flush();
  };
  page.addEventListener('pagehide', onHide);
  page.addEventListener('visibilitychange', onVisibility);
  return () => {
    page.removeEventListener('pagehide', onHide);
    page.removeEventListener('visibilitychange', onVisibility);
  };
}

function createBrowserPlayer({ fetchPlayable, overrides }: NonNullable<typeof configured>): PlayerEngine {
  const engine = new PlayerEngine({
    element: new Audio(),
    fetchPlayable,
    store: createPlayerStore(browserStorage()),
    now: () => Date.now(),
    raf: (callback) => requestAnimationFrame(callback),
    cancelRaf: (handle) => cancelAnimationFrame(handle as number),
    timers: {
      setInterval: (callback, ms) => setInterval(callback, ms),
      clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
      setTimeout: (callback, ms) => setTimeout(callback, ms),
      clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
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
  bindPageLifecycle(engine, window, () => document.visibilityState === 'hidden');
  const mediaSession =
    'mediaSession' in navigator && typeof MediaMetadata !== 'undefined'
      ? (navigator.mediaSession as unknown as MediaSessionLike)
      : null;
  bindMediaSession(engine, mediaSession, (init) => new MediaMetadata(init));
  return engine;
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
