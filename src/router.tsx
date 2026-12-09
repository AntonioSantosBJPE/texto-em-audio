import '@/shared/lib/zod-setup';
import { createRouter } from '@tanstack/react-router';
import { createIsomorphicFn, getGlobalStartContext } from '@tanstack/react-start';
import { routeTree } from './routeTree.gen';

// O nonce do CSP nasce no middleware de requisição; só o SSR marca os scripts inline com ele.
const readNonce = createIsomorphicFn()
  .server(() => (getGlobalStartContext() as { nonce?: string } | undefined)?.nonce)
  .client(() => undefined);

export function getRouter() {
  const nonce = readNonce();
  return createRouter({ routeTree, scrollRestoration: true, ...(nonce === undefined ? {} : { ssr: { nonce } }) });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
