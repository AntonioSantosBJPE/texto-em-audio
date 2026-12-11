import type { HistoryState } from '@tanstack/react-router';

// O Detalhe foi aberto por um cartão da lista: "Textos" volta uma entrada, com a busca e os filtros que a lista tinha.
export const FROM_LIST_STATE = { fromList: true } as HistoryState;

export const cameFromList = (state: unknown): boolean =>
  typeof state === 'object' && state !== null && 'fromList' in state && state.fromList === true;
