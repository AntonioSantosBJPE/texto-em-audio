// O Detalhe foi aberto por um cartão da lista: "Textos" volta uma entrada, com a busca e os filtros que a lista tinha.
declare module '@tanstack/react-router' {
  interface HistoryState {
    fromList?: boolean;
    // Quantas entradas o Detalhe e o Desvendar empilharam desde a lista (cada ida e volta entre eles empilha duas).
    listHops?: number;
  }
}

export const FROM_LIST_STATE = { fromList: true };

export const cameFromList = (state: unknown): boolean =>
  typeof state === 'object' && state !== null && 'fromList' in state && state.fromList === true;

const hopsOf = (state: unknown): number =>
  typeof state === 'object' && state !== null && 'listHops' in state && typeof state.listHops === 'number'
    ? state.listHops
    : 0;

// O estado da próxima entrada, ao ir do Detalhe ao Desvendar ou ao voltar: leva a origem e conta mais uma entrada.
export const originState = (state: unknown): { fromList?: boolean; listHops?: number } =>
  cameFromList(state) ? { fromList: true, listHops: hopsOf(state) + 1 } : {};

// Sem origem: links que não vêm do Detalhe nem da lista (a Hoje). Referência estável.
export const NO_ORIGIN: ReturnType<typeof originState> = {};

// Quantas entradas voltar para chegar à lista.
export const entriesToList = (state: unknown): number => hopsOf(state) + 1;

// Conquistas não está no menu: quem a abre diz de onde veio, para o "voltar" dela levar de volta. `stampOpen`: há uma
// entrada a mais, a do carimbo escolhido.
declare module '@tanstack/react-router' {
  interface HistoryState {
    achievementsFrom?: 'hoje' | 'progresso';
    stampOpen?: boolean;
  }
}

// Quem chega ao Detalhe vindo de uma tela que some por inteiro (a triagem) pede o foco no título, que senão iria ao body.
declare module '@tanstack/react-router' {
  interface HistoryState {
    focusTitle?: boolean;
  }
}

export const FOCUS_TITLE_STATE = { focusTitle: true };

export const asksTitleFocus = (state: unknown): boolean =>
  typeof state === 'object' && state !== null && 'focusTitle' in state && state.focusTitle === true;
