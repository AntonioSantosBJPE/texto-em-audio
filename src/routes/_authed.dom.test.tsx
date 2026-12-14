import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const getCookie = vi.fn<(name: string) => string | undefined>();
vi.mock('@tanstack/react-start/server', () => ({ getCookie }));
const getSessionUser = vi.fn<() => Promise<{ id: string; email: string; name: string } | null>>();
vi.mock('@/features/auth/session.server', () => ({ getSessionUser }));

const USER = { id: 'u1', email: 'eu@exemplo.com', name: 'Eu' };
const { Route: AuthedRoute } = await import('@/routes/_authed');

beforeEach(() => {
  getSessionUser.mockReset();
  getSessionUser.mockResolvedValue(USER);
});
afterEach(cleanup);

// A casca de verdade (as opções da rota `_authed`) com duas telas dentro, no roteador de verdade.
async function mount(url: string) {
  const root = createRootRoute({ component: Outlet });
  const authed = createRoute({
    ...(AuthedRoute.options as object),
    getParentRoute: () => root,
    id: '_authed',
    component: Outlet,
  } as never);
  const search = (raw: Record<string, unknown>) => ({ frase: typeof raw.frase === 'number' ? raw.frase : undefined });
  const router = createRouter({
    routeTree: root.addChildren([
      authed.addChildren([
        createRoute({
          getParentRoute: () => authed,
          path: '/a',
          validateSearch: search,
          component: () => <p>Tela A</p>,
        }),
        createRoute({ getParentRoute: () => authed, path: '/b', component: () => <p>Tela B</p> }),
      ]),
      createRoute({ getParentRoute: () => root, path: '/login', component: () => <p>Login</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
  } as never);
  await router.load();
  render(<RouterProvider router={router} />);
  const go = (to: string, search?: object) =>
    act(async () => {
      await router.navigate({ to, search } as never);
    });
  return { router, go };
}

it('a entrada confere a sessão uma vez; trocar só a busca na mesma tela não volta ao servidor', async () => {
  const { router, go } = await mount('/a');
  await screen.findByText('Tela A');
  expect(getSessionUser).toHaveBeenCalledTimes(1);

  await go('/a', { frase: 2 });
  await go('/a', { frase: 3 });
  expect(router.state.location.searchStr).toBe('?frase=3');
  expect(getSessionUser).toHaveBeenCalledTimes(1);
  // O usuário continua no contexto da casca, mesmo sem nova conferência.
  const shell = router.state.matches.find((match) => match.routeId === '/_authed');
  expect((shell?.context as { user?: unknown } | undefined)?.user).toEqual(USER);
});

it('com o servidor fora do ar, trocar só a busca continua funcionando', async () => {
  const { router, go } = await mount('/a');
  await screen.findByText('Tela A');
  getSessionUser.mockRejectedValue(new Error('rede caiu'));
  await go('/a', { frase: 2 });
  expect(router.state.location.searchStr).toBe('?frase=2');
  expect(router.state.status).toBe('idle');
  expect(screen.getByText('Tela A')).toBeTruthy();
});

it('entrar em outra rota confere a sessão de novo, e a sessão vencida leva ao login com o destino', async () => {
  const { router, go } = await mount('/a');
  await screen.findByText('Tela A');
  await go('/b');
  expect(getSessionUser).toHaveBeenCalledTimes(2);
  expect(await screen.findByText('Tela B')).toBeTruthy();

  getSessionUser.mockResolvedValue(null);
  await go('/a', { frase: 2 });
  expect(await screen.findByText('Login')).toBeTruthy();
  expect(router.state.location.pathname).toBe('/login');
  expect(router.state.location.search).toEqual({ redirect: '/a?frase=2' });
});

it('invalidar (o "Tentar de novo" das telas) confere a sessão de novo', async () => {
  const { router } = await mount('/a');
  await screen.findByText('Tela A');
  getSessionUser.mockResolvedValue(null);
  await act(async () => {
    await router.invalidate();
  });
  expect(getSessionUser).toHaveBeenCalledTimes(2);
  expect(await screen.findByText('Login')).toBeTruthy();
});
