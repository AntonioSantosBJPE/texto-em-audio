import { useSyncExternalStore } from 'react';

// Escutas da reprodução em curso (o "sessão n" da tela Ouvir). Só decorativo e em memória: quem conta é o
// `PlaylistTracking`, que vive no layout; a tela só lê. Recarregar zera (limite aceito, design 6).
let count = 0;
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of [...listeners]) listener();
};

export const sessionListens = {
  get: () => count,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  increment: () => {
    count += 1;
    emit();
  },
  reset: () => {
    if (count === 0) return;
    count = 0;
    emit();
  },
};

export function useSessionListens(): number {
  return useSyncExternalStore(sessionListens.subscribe, sessionListens.get, () => 0);
}
