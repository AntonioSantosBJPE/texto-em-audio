import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { PlayableText } from '@/domain/playlist';
import type { Phase } from '@/domain/texts';
import { audio, createRig } from '@/shared/audio/player-test-kit';

// A tela Ouvir montada pela rota de verdade (validação da URL e loader) num roteador de teste. O módulo que importa este
// precisa de `vi.mock('./playlist.server')` com `getPlayableTexts`.
export function playable(number: number, phase: Phase, tags: string[] = [], overrides: Partial<PlayableText> = {}) {
  const id = `v${number}`;
  return {
    textId: `t${number}`,
    number,
    title: `Texto ${number}`,
    phase,
    tags,
    variantId: id,
    durationMs: 60_000,
    listens: number,
    lastListenedAt: null,
    idleDays: null,
    ...overrides,
  } satisfies PlayableText;
}

export const rigFor = (texts: readonly PlayableText[]) =>
  createRig(
    texts.map((text) =>
      audio(text.variantId, { textId: text.textId, title: text.title, durationMs: text.durationMs, variantLabel: '' }),
    ),
  );

export async function renderOuvir(url: string) {
  const { Route } = await import('@/routes/_authed/ouvir');
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const root = createRootRoute({ component: Outlet });
  const ouvir = createRoute({
    ...(Route.options as object),
    getParentRoute: () => root,
    path: '/ouvir',
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      ouvir,
      createRoute({ getParentRoute: () => root, path: '/textos', component: () => <p>Lista de textos</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient },
  } as never);
  await router.load();
  return {
    router,
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

// O celular: o ponto de quebra é uma media query que o happy-dom não calcula.
export function setPhone(on: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: on,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}
