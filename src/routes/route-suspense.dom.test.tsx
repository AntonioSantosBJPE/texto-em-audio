import { createRouter } from '@tanstack/react-router';
import { expect, test } from 'vitest';
import { routeTree } from '@/routeTree.gen';

// Sem `pendingComponent` nem `wrapInSuspense`, o `Suspense` da rota só existe enquanto o `errorComponent` não foi
// carregado: a carga no ócio o tira e a próxima renderização remonta a tela, perdendo o digitado (1.11b, B6).
test('toda rota com errorComponent próprio mantém o Suspense depois de os pedaços carregarem', () => {
  const router = createRouter({ routeTree, context: {} as never });
  const withError = Object.values(router.routesById).filter((route) => route.options.errorComponent !== undefined);
  const unstable = withError
    .filter((route) => route.options.pendingComponent === undefined && route.options.wrapInSuspense !== true)
    .map((route) => route.id);

  expect(withError.length).toBeGreaterThan(0);
  expect(unstable).toEqual([]);
});
