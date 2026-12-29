import type { CardsOrigin } from './history-state';

// O estado do histórico pode ter vindo de outra versão do app: só vale se tiver o formato inteiro.
export function cardsOriginOf(state: unknown): CardsOrigin | null {
  if (typeof state !== 'object' || state === null || !('cardsOrigin' in state)) return null;
  const origin = state.cardsOrigin;
  if (typeof origin !== 'object' || origin === null || !('kind' in origin) || !('sentenceId' in origin)) return null;
  const { kind, sentenceId } = origin;
  if ((kind !== 'review' && kind !== 'free') || typeof sentenceId !== 'string' || sentenceId === '') return null;
  return { kind, sentenceId };
}

export const BACK_TO_CARDS_LABEL: Record<CardsOrigin['kind'], string> = {
  review: 'Voltar à revisão',
  free: 'Voltar ao estudo livre',
};
