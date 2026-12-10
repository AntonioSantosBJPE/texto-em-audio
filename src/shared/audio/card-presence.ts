import { useEffect, useSyncExternalStore } from 'react';

// Quais variantes têm o cartão do player na tela agora. O mini-player do celular some quando o cartão do mesmo áudio está
// à vista (os dois controlariam a mesma coisa); quem registra é o cartão, quem lê é o mini-player.
const shown = new Map<string, number>();
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of [...listeners]) listener();
};

export function registerCard(variantId: string): () => void {
  shown.set(variantId, (shown.get(variantId) ?? 0) + 1);
  notify();
  return () => {
    const left = (shown.get(variantId) ?? 1) - 1;
    if (left <= 0) shown.delete(variantId);
    else shown.set(variantId, left);
    notify();
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useCardShown(variantId: string | null): boolean {
  return useSyncExternalStore(
    subscribe,
    () => variantId !== null && shown.has(variantId),
    () => false,
  );
}

export function useRegisterCard(variantId: string): void {
  useEffect(() => registerCard(variantId), [variantId]);
}
