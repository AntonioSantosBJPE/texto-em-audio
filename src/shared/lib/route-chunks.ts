// Os pedaços (chunks) das telas. Trocar de tela sem o pedaço dela na memória, com a rede ou o servidor fora, faz o roteador
// recarregar a página (`lazyRouteComponent`), e a pessoa cai na tela "sem conexão" do navegador. Só a API pública: o
// componente preguiçoso tem `preload()`, que some depois de o pedaço chegar.
import type { AnyRoute, AnyRouter } from '@tanstack/react-router';

const SLOTS = ['component', 'errorComponent', 'pendingComponent', 'notFoundComponent'] as const;

// `failsInPlace`: peça cuja falha ao carregar vira o erro da rota, sem recarregar a página (o editor, em
// `features/texts/editor-code.ts`). Ela não precisa estar na memória para a troca deixar de esperar a sessão.
type Lazy = { preload?: () => Promise<unknown>; failsInPlace?: boolean } | undefined;
const piece = (route: AnyRoute, slot: (typeof SLOTS)[number]) =>
  (route.options as unknown as Record<string, unknown>)[slot] as Lazy;

let router: AnyRouter | null = null;

export function watchRouteChunks(next: AnyRouter): void {
  router = next;
}

// Sem o roteador registrado não se sabe: vale como não carregado.
export function chunksLoaded(routeIds: readonly string[]): boolean {
  if (router === null) return false;
  const routes = router.routesById as Record<string, AnyRoute>;
  return routeIds.every((id) => {
    const route = routes[id];
    return (
      route !== undefined &&
      SLOTS.every((slot) => {
        const lazy = piece(route, slot);
        return lazy?.preload === undefined || lazy.failsInPlace === true;
      })
    );
  });
}

// Uma falha aqui não aparece: o pedaço segue por carregar, e a troca para essa tela espera a conferência da sessão.
export function preloadScreens(paths: readonly string[]): void {
  if (router === null) return;
  for (const path of paths) {
    const [routes] = router.getMatchedRoutes(path);
    for (const route of routes) {
      for (const slot of SLOTS) void piece(route as AnyRoute, slot)?.preload?.();
    }
  }
}
