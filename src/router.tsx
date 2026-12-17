import '@/shared/lib/zod-setup';
import { QueryClient } from '@tanstack/react-query';
import { createRouter } from '@tanstack/react-router';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import { createIsomorphicFn, getGlobalStartContext } from '@tanstack/react-start';
import { RouteError } from '@/shared/components/load-failure';
import { routeTree } from './routeTree.gen';

// O nonce do CSP nasce no middleware de requisição; só o SSR marca os scripts inline com ele.
const readNonce = createIsomorphicFn()
  .server(() => (getGlobalStartContext() as { nonce?: string } | undefined)?.nonce)
  .client(() => undefined);

export function getRouter() {
  const nonce = readNonce();
  // Um QueryClient por requisição no servidor: em módulo, o cache vazaria dados entre usuários.
  // `networkMode: 'always'`: sem isso, com `navigator.onLine` falso o Query pausa a consulta e a tela fica no esqueleto
  // para sempre; as telas têm estado de falha e "Tentar de novo". As mutações e as filas do aparelho cuidam da rede.
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, networkMode: 'always' } } });
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    defaultErrorComponent: RouteError,
    context: { queryClient },
    ...(nonce === undefined ? {} : { ssr: { nonce } }),
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
