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
import type { ReactNode } from 'react';
import { goalPanel, type TodayData, type TodayOther, type TodayText } from '@/domain/today';

// A Hoje montada pela rota de verdade (loader, esqueleto e erro) num roteador de teste. O módulo que importa este precisa
// de `vi.mock('./today.server')` com `getToday`.
export const NOW_ISO = '2026-12-09T15:00:00.000Z';

export function focusText(overrides: Partial<TodayText> = {}): TodayText {
  return {
    textId: 't1',
    number: 1,
    title: 'Oliver Grant',
    phase: 'practicing',
    listens: 23,
    sentenceCount: 20,
    durationMs: 36_000,
    ...overrides,
  };
}

export function other(number: number, phase: TodayOther['phase'], listens = number): TodayOther {
  return { textId: `t${number}`, number, title: `Texto ${number}`, phase, listens };
}

export function todayData(overrides: Partial<TodayData> = {}): TodayData {
  return {
    status: 'ok',
    nowIso: NOW_ISO,
    timezone: 'America/Recife',
    ...goalPanel([{ day: '2026-12-09', seconds: 14 * 60 }], { current: 20, changes: [] }, '2026-12-09'),
    hasTexts: true,
    focus: { kind: 'continue', text: focusText() },
    others: [],
    fresh: null,
    cards: null,
    review: null,
    ...overrides,
  };
}

const DESTINATIONS = [
  '/ouvir',
  '/cards/revisar',
  '/conquistas',
  '/textos/novo',
  '/textos/$textId',
  '/textos/$textId/desvendar',
  '/textos/$textId/praticar',
  '/textos/$textId/dominar',
];

export async function renderToday(
  queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } }),
  // Peças do casco que a Hoje não desenha (o mini-player), ao lado da tela.
  extra: ReactNode = null,
  userId = 'u1',
) {
  const { Route } = await import('@/routes/_authed/index');
  const root = createRootRoute({
    component: () => (
      <>
        <Outlet />
        {extra}
      </>
    ),
  });
  const today = createRoute({ ...(Route.options as object), getParentRoute: () => root, path: '/' } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      today,
      ...DESTINATIONS.map((path) => createRoute({ getParentRoute: () => root, path, component: () => <p>{path}</p> })),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    context: { queryClient, user: { id: userId } },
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
