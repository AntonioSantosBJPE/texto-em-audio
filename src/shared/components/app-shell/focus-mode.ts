import { useMatches } from '@tanstack/react-router';

// Telas de estudo (Desvendar, depois Praticar e Dominar) escondem a navegação: a rota diz `staticData: { focusMode: true }`
// e a casca tira o menu lateral, a barra de baixo e o mini-player. Cada rota decide por si; a casca não conhece nenhuma.
declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    focusMode?: boolean;
  }
}

// Lê só as rotas já carregadas: com a tela nova ainda pendente, a casca da anterior continua até ela chegar.
export function useFocusMode(): boolean {
  return useMatches({ select: (matches) => matches.some((match) => match.staticData.focusMode === true) });
}
