// O código do Desvendar. Ir para ele sem o pedaço na memória, com a rede fora, faz o roteador recarregar a página, e a
// sessão se perde (spec 4.5): a sessão o adianta ao abrir e só navega com ele carregado.
import type { AnyRoute, AnyRouter } from '@tanstack/react-router';

type Lazy = { preload?: () => Promise<unknown> } | undefined;

export async function loadUnravel(router: AnyRouter): Promise<boolean> {
  const [routes] = router.getMatchedRoutes('/textos/$textId/desvendar');
  // Só as peças da própria tela: `preload` some depois de o pedaço chegar.
  const own = routes.at(-1) as AnyRoute | undefined;
  const pieces = () => [own?.options.component, own?.options.errorComponent, own?.options.pendingComponent] as Lazy[];
  await Promise.all(pieces().map((piece) => piece?.preload?.()));
  return pieces().every((piece) => piece?.preload === undefined);
}
