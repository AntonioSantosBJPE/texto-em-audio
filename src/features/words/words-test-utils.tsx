import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  type RouterHistory,
  RouterProvider,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { newId } from '@/shared/lib/id';
import type { DictionaryWord } from './word-list';

// As telas de Palavras montadas pelas rotas de verdade. O teste precisa de `vi.mock('@/shared/words/words.server')`.

export const USER_ID = newId();

export function word(term: string, patch: Partial<DictionaryWord> = {}): DictionaryWord {
  return {
    term,
    status: 'new',
    baseTerm: null,
    meaning: '',
    texts: 1,
    sentences: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    tags: [],
    ...patch,
  };
}

export const dictionary = (words: DictionaryWord[], tags: string[] = [], languages = ['en']) => ({
  language: 'en' as const,
  languages,
  tags,
  words,
});

export async function renderWords(url = '/palavras', history?: RouterHistory) {
  const { Route: Layout } = await import('@/routes/_authed/palavras');
  const { Route: Index } = await import('@/routes/_authed/palavras.index');
  const { Route: Term } = await import('@/routes/_authed/palavras.$term');
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, networkMode: 'always' } } });
  const root = createRootRoute({ component: Outlet });
  const layout = createRoute({ ...(Layout.options as object), getParentRoute: () => root, path: '/palavras' } as never);
  const index = createRoute({ ...(Index.options as object), getParentRoute: () => layout, path: '/' } as never);
  const term = createRoute({ ...(Term.options as object), getParentRoute: () => layout, path: '$term' } as never);
  const other = (path: string) => createRoute({ getParentRoute: () => root, path, component: () => <p>{path}</p> });
  const router = createRouter({
    routeTree: root.addChildren([
      (layout as unknown as { addChildren: (children: unknown[]) => unknown }).addChildren([index, term]),
      other('/textos'),
      other('/textos/$textId'),
    ] as never),
    history: history ?? createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient, user: { id: USER_ID } },
  } as never);
  await router.load();
  return {
    router,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}
