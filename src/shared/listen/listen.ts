import { newId } from '@/shared/lib/id';
import { ListenQueue, type SendListen } from './listen-queue';

let configured: SendListen | null = null;
let instance: ListenQueue | null = null;

// A raiz do app diz como falar com o servidor (a fila não o conhece), como no motor de áudio.
export function configureListenQueue(send: SendListen): void {
  configured = send;
}

function storageOrNull() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// A fila é do navegador: no servidor, estado de módulo vazaria entre usuários. Lá devolve `null`.
export function getListenQueue(): ListenQueue | null {
  if (typeof document === 'undefined') return null;
  if (instance === null && configured !== null) {
    instance = new ListenQueue({
      storage: storageOrNull(),
      send: configured,
      now: () => Date.now(),
      newId,
      setInterval: (callback, ms) => setInterval(callback, ms),
      clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
      page: window,
    });
  }
  return instance;
}

// Testes: solta a fila.
export function resetListenQueue(): void {
  instance = null;
  configured = null;
}
