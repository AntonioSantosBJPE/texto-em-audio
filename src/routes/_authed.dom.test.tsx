import { QueryClient } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, settle, variantId } from '@/shared/audio/player-test-kit';
import type { QueuedListen } from '@/shared/listen/listen-queue';
import type { QueuedStudySession } from '@/shared/listen/study-session-queue';

const getCookie = vi.fn<(name: string) => string | undefined>();
vi.mock('@tanstack/react-start/server', () => ({ getCookie }));
const getSessionUser = vi.fn<() => Promise<{ id: string; email: string; name: string } | null>>();
vi.mock('@/features/auth/session.server', () => ({ getSessionUser }));

const USER = { id: 'u1', email: 'eu@exemplo.com', name: 'Eu' };
const { Route: AuthedRoute } = await import('@/routes/_authed');
const { confirmSession } = await import('@/features/auth/session-check');
const { forgetUser } = await import('@/shared/lib/confirmed-user');
const { configureListenQueue, getListenQueue, resetListenQueue } = await import('@/shared/listen/listen');
const { configureStudyQueue, resetStudyQueue } = await import('@/shared/listen/study-queue');
const { watchRouteChunks } = await import('@/shared/lib/route-chunks');

// O loader de uma tela: como as server functions, traz os dados da conta da sessão de quando é chamado.
let account = 'A';
const loadData = vi.fn(async () => `dados da conta ${account}`);

const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});

beforeEach(async () => {
  // Uma conferência que um teste deixou no ar termina antes do próximo.
  await confirmSession();
  forgetUser();
  reload.mockReset();
  account = 'A';
  loadData.mockClear();
  getSessionUser.mockReset();
  getSessionUser.mockResolvedValue(USER);
});
afterEach(() => {
  cleanup();
  resetPlayer();
  vi.useRealTimers();
});

// Uma tela cujo pedaço ainda não chegou: como o `lazyRouteComponent`, tem `preload` até chegar.
const notLoaded = () => Object.assign(() => <p>Tela C</p>, { preload: () => Promise.resolve() });

// A casca de verdade (a rota `_authed`, com o layout dela) e telas dentro, no roteador de verdade.
async function mount(url: string) {
  const queryClient = new QueryClient();
  const root = createRootRoute({ component: Outlet });
  const authed = createRoute({
    ...(AuthedRoute.options as object),
    getParentRoute: () => root,
    id: '_authed',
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
        createRoute({
          getParentRoute: () => authed,
          path: '/dados',
          loader: () => queryClient.ensureQueryData({ queryKey: ['dados'], queryFn: loadData }),
          component: () => <p>{queryClient.getQueryData<string>(['dados'])}</p>,
        }),
        createRoute({ getParentRoute: () => authed, path: '/c', component: notLoaded() }),
        createRoute({
          getParentRoute: () => authed,
          path: '/foco',
          staticData: { focusMode: true },
          component: () => <p>Foco</p>,
        }),
      ]),
      createRoute({ getParentRoute: () => root, path: '/login', component: () => <p>Login</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
  } as never);
  watchRouteChunks(router as never);
  await router.load();
  render(<RouterProvider router={router} />);
  const go = (to: string, search?: object) =>
    act(async () => {
      await router.navigate({ to, search } as never);
    });
  return { router, go, queryClient };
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

it('com a conferência pendente, a troca de tela acontece', async () => {
  const { go } = await mount('/a');
  await screen.findByText('Tela A');
  let release = () => {};
  getSessionUser.mockReturnValue(
    new Promise((resolve) => {
      release = () => resolve(USER);
    }),
  );
  await go('/b');
  expect(screen.getByText('Tela B')).toBeTruthy();
  expect(getSessionUser).toHaveBeenCalledTimes(2);
  release();
});

it('com o servidor fora do ar, trocar de rota não tira a pessoa do app', async () => {
  const { router, go } = await mount('/a');
  await screen.findByText('Tela A');
  getSessionUser.mockRejectedValue(new Error('rede caiu'));
  await go('/b');
  await act(() => confirmSession());
  expect(screen.getByText('Tela B')).toBeTruthy();
  expect(router.state.location.pathname).toBe('/b');
});

it('a resposta de outra conta recarrega a tela', async () => {
  const { go } = await mount('/a');
  await screen.findByText('Tela A');
  getSessionUser.mockResolvedValue({ id: 'u2', email: 'outra@exemplo.com', name: 'Outra' });
  await go('/b');
  await act(() => confirmSession());
  expect(reload).toHaveBeenCalled();
});

it('com o pedaço da tela por carregar, a troca espera a conferência e a falha dela não recarrega nada', async () => {
  const { go } = await mount('/a');
  await screen.findByText('Tela A');
  let release = () => {};
  getSessionUser.mockReturnValue(
    new Promise((resolve) => {
      release = () => resolve(USER);
    }),
  );
  await act(async () => {
    void go('/c');
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(screen.queryByText('Tela C')).toBeNull();
  await act(async () => release());
  expect(await screen.findByText('Tela C')).toBeTruthy();
  expect(reload).not.toHaveBeenCalled();
});

it('com o pedaço por carregar, a sessão vencida leva ao login com o destino', async () => {
  const { router, go } = await mount('/a');
  await screen.findByText('Tela A');
  getSessionUser.mockResolvedValue(null);
  await go('/c');
  expect(await screen.findByText('Login')).toBeTruthy();
  expect(router.state.location.search).toEqual({ redirect: '/c' });
});

const failure = () => screen.getByRole('alert').textContent;
const menus = () => [...screen.queryAllByRole('navigation')].map((nav) => nav.getAttribute('aria-label'));
const listen = () => getListenQueue()?.enqueue({ textId: crypto.randomUUID(), variantId: crypto.randomUUID() });
const retry = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' })));

it('a primeira carga com a sessão falhando mostra a falha dentro da casca, e "Tentar de novo" recupera', async () => {
  getSessionUser.mockRejectedValue(new Error('banco fora'));
  await mount('/a');
  expect(failure()).toContain('Não foi possível carregar a página');
  expect(menus()).toEqual(['Menu lateral', 'Barra inferior']);
  expect(screen.getAllByRole('main')).toHaveLength(1);
  expect(screen.queryByText('Tela A')).toBeNull();
  // Ninguém confirmado: a fila de escutas não tem conta.
  expect(listen()).toBeNull();

  getSessionUser.mockResolvedValue(USER);
  await retry();
  expect(await screen.findByText('Tela A')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('a falha ao ir a uma tela por carregar fica na casca, que segue ligada à conta confirmada', async () => {
  const { router, go } = await mount('/a');
  await screen.findByText('Tela A');
  getSessionUser.mockRejectedValue(new Error('rede caiu'));
  await go('/c');
  expect(failure()).toContain('Não foi possível carregar a página');
  expect(menus()).toEqual(['Menu lateral', 'Barra inferior']);
  expect(router.state.location.pathname).toBe('/c');
  // O áudio pode seguir tocando ao lado da falha: a escuta não se perde.
  expect(listen()).toEqual(expect.any(String));

  getSessionUser.mockResolvedValue(USER);
  await retry();
  expect(await screen.findByText('Tela C')).toBeTruthy();
});

it('com a conferência falhando na primeira carga, o loader da tela não roda e nada da conta aparece', async () => {
  getSessionUser.mockRejectedValue(new Error('só a sessão'));
  const { queryClient } = await mount('/dados');
  expect(failure()).toContain('Não foi possível carregar a página');
  expect(loadData).not.toHaveBeenCalled();
  expect(queryClient.getQueryCache().getAll()).toEqual([]);
  expect(document.body.textContent).not.toContain('dados da conta');
});

it('outra conta depois da falha na primeira carga: "Tentar de novo" só traz dados dela', async () => {
  getSessionUser.mockRejectedValue(new Error('só a sessão'));
  await mount('/dados');
  account = 'B';
  getSessionUser.mockResolvedValue({ id: 'u2', email: 'outra@exemplo.com', name: 'Outra' });
  await retry();
  expect(await screen.findByText('dados da conta B')).toBeTruthy();
  expect(document.body.textContent).not.toContain('conta A');
});

it('numa tela de foco, a falha da sessão segue sem menu', async () => {
  getSessionUser.mockRejectedValue(new Error('banco fora'));
  await mount('/foco');
  expect(failure()).toContain('Não foi possível carregar a página');
  expect(menus()).toEqual([]);
});

// Uma playlist tocando na casca, com a sessão falhando no meio da faixa.
const DURATION = 100_000;

async function playlistOnShell() {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: Date.parse('2026-12-23T12:00:00.000Z') });
  window.localStorage.clear();
  resetListenQueue();
  resetStudyQueue();
  const listens: QueuedListen[] = [];
  const sessions = new Map<string, QueuedStudySession>();
  configureListenQueue(async (item) => {
    listens.push(item);
    return { status: 'recorded' };
  });
  configureStudyQueue(async (item) => {
    sessions.set(item.id, item);
    return { status: 'recorded' };
  });
  const ids = [variantId(1), variantId(2)];
  const rig = createRig(ids.map((id) => audio(id, { textId: crypto.randomUUID(), durationMs: DURATION })));
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
  const app = await mount('/a');
  const player = getPlayer();
  player?.prepare(ids[0] ?? '');
  await act(settle);
  const playlist = { origin: 'fase:praticando', repeat: false, shuffled: false, baseOrder: ids, rate: 1 };
  act(() => player?.play(ids, 0, { playlist }));
  act(() => rig.element.loaded());
  act(() => rig.element.startPlayback());
  await act(settle);

  // Como o navegador: avança de 2 em 2 segundos (um salto maior não é som).
  const playThrough = (fromS: number, toS: number) => {
    for (let at = fromS + 2; at <= toS; at += 2) {
      act(() => {
        vi.advanceTimersByTime(2_000);
        rig.element.currentTime = at;
        rig.element.emit('timeupdate');
      });
    }
  };
  const finish = async () => {
    act(() => rig.element.finish());
    await act(settle);
  };
  return { ...app, listens, sessions, playThrough, finish, first: ids[0] };
}

const fail = async (go: (to: string) => Promise<void>) => {
  getSessionUser.mockRejectedValue(new Error('rede caiu'));
  await go('/c');
  expect(failure()).toContain('Não foi possível carregar a página');
};

const recover = async () => {
  getSessionUser.mockResolvedValue(USER);
  await retry();
  await act(settle);
  expect(screen.queryByRole('alert')).toBeNull();
};

it('a faixa que termina com a falha na tela grava a escuta', async () => {
  const { go, listens, playThrough, finish, first } = await playlistOnShell();
  playThrough(0, 50);
  await fail(go);
  playThrough(50, 100);
  await finish();
  expect(listens).toMatchObject([{ variantId: first, source: 'playlist' }]);
});

it('a falha e a recuperação no meio da faixa não zeram a escuta nem partem a sessão de estudo', async () => {
  const { go, listens, sessions, playThrough, finish, first } = await playlistOnShell();
  playThrough(0, 40);
  await fail(go);
  playThrough(40, 60);
  await recover();
  playThrough(60, 100);
  await finish();
  expect(listens).toMatchObject([{ variantId: first, source: 'playlist' }]);
  expect([...sessions.values()].filter((item) => item.variantId === first)).toHaveLength(1);
});
