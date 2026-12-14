// O Detalhe foi aberto por um cartão da lista: "Textos" volta uma entrada, com a busca e os filtros que a lista tinha.
declare module '@tanstack/react-router' {
  interface HistoryState {
    fromList?: boolean;
  }
}

export const FROM_LIST_STATE = { fromList: true };

export const cameFromList = (state: unknown): boolean =>
  typeof state === 'object' && state !== null && 'fromList' in state && state.fromList === true;
