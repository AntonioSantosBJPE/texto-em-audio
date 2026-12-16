import { type SendStudySession, StudySessionQueue } from './study-session-queue';

let configured: SendStudySession | null = null;
let instance: StudySessionQueue | null = null;

// A raiz do app diz como falar com o servidor (a fila não o conhece), como na fila de escutas.
export function configureStudyQueue(send: SendStudySession): void {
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
export function getStudyQueue(): StudySessionQueue | null {
  if (typeof document === 'undefined') return null;
  if (instance === null && configured !== null) {
    instance = new StudySessionQueue({
      storage: storageOrNull(),
      send: configured,
      now: () => Date.now(),
      setInterval: (callback, ms) => setInterval(callback, ms),
      clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
      page: window,
    });
  }
  return instance;
}

// Testes: solta a fila.
export function resetStudyQueue(): void {
  instance = null;
  configured = null;
}
