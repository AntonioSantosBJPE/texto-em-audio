import { vi } from 'vitest';

// Borda: o esquema de cores do aparelho (`matchMedia`). `setDark` simula o aparelho trocando de tema.
export function stubSystemScheme(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return dark && query.includes('dark');
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    listenerCount: () => listeners.size,
    setDark(next: boolean) {
      dark = next;
      for (const listener of [...listeners]) listener();
    },
  };
}
