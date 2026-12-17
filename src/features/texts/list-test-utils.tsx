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
import type { TextSummary } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { ArchivedList } from './archived-list';
import { textKeys } from './queries';
import { TextList } from './text-list';

// Telas da lista montadas num roteador de teste. O módulo que importa este precisa de `vi.mock('./texts.server')`.
export function summary(overrides: Partial<TextSummary> = {}): TextSummary {
  return {
    id: newId(),
    number: 1,
    title: 'Oliver Grant',
    phase: 'new',
    tags: [],
    sentenceCount: 3,
    incompleteReason: null,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    listens: 0,
    lastListenAt: null,
    lastStudiedAt: overrides.lastListenAt ?? null,
    hasHistory: false,
    ...overrides,
  };
}

export async function renderScreens(
  texts: TextSummary[] | undefined,
  {
    url = '/textos',
    Page = TextList,
    newLoader = async () => null,
  }: { url?: string; Page?: () => React.ReactNode; newLoader?: () => Promise<unknown> } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } } });
  if (texts !== undefined) queryClient.setQueryData(textKeys.list(), texts);
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/textos', component: Page }),
      createRoute({ getParentRoute: () => root, path: '/textos/arquivados', component: ArchivedList }),
      createRoute({
        getParentRoute: () => root,
        path: '/textos/novo',
        loader: newLoader,
        component: () => <p>Cadastro novo</p>,
      }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/editar', component: () => <p>Cadastro</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId', component: () => <p>Detalhe</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
  });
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
