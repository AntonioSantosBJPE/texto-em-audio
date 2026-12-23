import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '@/domain/settings';
import { getCardStats, getFreeDeck, getReviewDeck } from '@/features/cards/cards.server';
import { deckCard, reviewDeck } from '@/features/cards/cards-test-utils';
import { getSettings, updateSettings } from '@/features/settings/settings.server';
import { getToday } from '@/features/today/today.server';
import { newId } from '@/shared/lib/id';
import { deferred } from '@/shared/lib/test/deferred';

// Só as server functions são falsas: a espera (`_authed`), a fila de Ajustes e as rotas são as de verdade.
vi.mock('@/features/auth/session.server', () => ({ getSessionUser: vi.fn(async () => ({ id: newId() })) }));
// Lê o cookie pelo servidor, que aqui não existe.
vi.mock('@/shared/lib/sidebar-state', () => ({ readCollapsed: () => false }));
vi.mock('@/features/player/player.server', () => ({ getPlayableAudios: vi.fn() }));
vi.mock('@/features/study/study.server', () => ({ recordStudyListen: vi.fn(), recordStudySessionBeat: vi.fn() }));
vi.mock('@/features/settings/settings.server', () => ({ getSettings: vi.fn(), updateSettings: vi.fn() }));
vi.mock('@/features/cards/cards.server', () => ({
  getReviewDeck: vi.fn(),
  recordReview: vi.fn(),
  getFreeDeck: vi.fn(),
  recordFreeReview: vi.fn(),
  getCardStats: vi.fn(),
}));
vi.mock('@/features/today/today.server', () => ({ getToday: vi.fn() }));

const { Route: AuthedRoute } = await import('@/routes/_authed');
const { Route: SettingsRoute } = await import('@/routes/_authed/ajustes');
const { Route: CardsRoute } = await import('@/routes/_authed/cards.index');
const { Route: FreeRoute } = await import('@/routes/_authed/cards.estudo-livre');
const { Route: TodayRoute } = await import('@/routes/_authed/index');

// O que o servidor tem: 10 novos por dia e 12 cards, todos novos.
let saved: Settings;
const cards = Array.from({ length: 12 }, () => deckCard());
const save = () => deferred<Awaited<ReturnType<typeof updateSettings>>>();
// O envio que o teste segura; gravar muda o que o servidor tem.
function holdSave() {
  const held = save();
  vi.mocked(updateSettings).mockImplementation(() => held.promise);
  return () => {
    saved = { ...saved, newCardsPerDay: 5 };
    held.resolve({ status: 'saved', settings: saved });
  };
}

beforeEach(() => {
  window.localStorage.clear();
  saved = { ...DEFAULT_SETTINGS, newCardsPerDay: 10 };
  vi.mocked(getSettings).mockImplementation(async () => saved);
  vi.mocked(updateSettings).mockReset();
  vi.mocked(getReviewDeck)
    .mockReset()
    .mockImplementation(async () =>
      reviewDeck(cards, { limits: { newPerDay: saved.newCardsPerDay, reviewsPerDay: 200, newOrder: 'mixed' } }),
    );
  // Os números do servidor acompanham o limite gravado, para dar para ver de qual leitura vieram.
  vi.mocked(getCardStats)
    .mockReset()
    .mockImplementation(async () => ({
      status: 'ok',
      total: 100 + saved.newCardsPerDay,
      mature: 0,
      retention: null,
      nextDays: [0, 0, 0, 0, 0, 0],
    }));
  vi.mocked(getToday).mockReset().mockRejectedValue(new Error('só interessa a ordem'));
});
afterEach(cleanup);

async function openSettings() {
  const queryClient = new QueryClient();
  const root = createRootRoute({ component: Outlet });
  const authed = createRoute({
    ...(AuthedRoute.options as object),
    getParentRoute: () => root,
    id: '_authed',
    component: Outlet,
  } as never);
  const child = (path: string, options: object) =>
    createRoute({ ...options, getParentRoute: () => authed, path } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      authed.addChildren([
        child('/ajustes', SettingsRoute.options),
        child('/cards', CardsRoute.options),
        child('/cards/estudo-livre', FreeRoute.options),
        child('/', { loader: TodayRoute.options.loader, component: () => <p>Hoje</p>, errorComponent: () => null }),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/ajustes'] }),
    context: { queryClient },
  } as never);
  await router.load();
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole('group', { name: 'Novos por dia' });
  return router;
}
async function changeLimitInSettings() {
  const router = await openSettings();
  const stepper = screen.getByRole('group', { name: 'Novos por dia' });
  await userEvent.click(within(stepper).getByRole('button', { name: 'Menos' }));
  return router;
}
const reviewLink = (count: number, timeout = 2_000) =>
  screen.findByRole('link', { name: `Revisar ${count} cards` }, { timeout });

it('2.1c C-03: ir para Cards logo após a mudança grava antes de ler o baralho', async () => {
  const commit = holdSave();
  const router = await changeLimitInSettings();
  const going = router.navigate({ to: '/cards' });
  await waitFor(() => expect(updateSettings).toHaveBeenCalled());
  expect(getReviewDeck).not.toHaveBeenCalled();
  commit();
  await going;
  expect(await reviewLink(5)).toBeDefined();
});

it('2.1c C-03: a Hoje também só é lida depois de a mudança gravar', async () => {
  const commit = holdSave();
  const router = await changeLimitInSettings();
  const going = router.navigate({ to: '/' });
  await waitFor(() => expect(updateSettings).toHaveBeenCalled());
  expect(getToday).not.toHaveBeenCalled();
  commit();
  await going;
  expect(getToday).toHaveBeenCalled();
});

it('2.1c C-03: gravação que falha não prende a navegação', async () => {
  vi.mocked(updateSettings).mockRejectedValue(new Error('rede fora'));
  const router = await changeLimitInSettings();
  await router.navigate({ to: '/cards' });
  expect(await reviewLink(10)).toBeDefined();
});

it('2.1c C-03: gravação presa abre a tela com o do servidor, que se corrige quando ela entra', async () => {
  const commit = holdSave();
  const router = await changeLimitInSettings();
  await router.navigate({ to: '/cards' });
  expect(await reviewLink(10)).toBeDefined();
  commit();
  expect(await reviewLink(5)).toBeDefined();
}, 15_000);

it('2.1c C-04: o estudo livre logo após desligar a Escuta grava antes de ler os cards', async () => {
  const held = save();
  vi.mocked(updateSettings).mockImplementation(() => held.promise);
  const all = [deckCard(), deckCard(), deckCard({ kind: 'listening' })];
  vi.mocked(getFreeDeck).mockImplementation(async () => ({
    status: 'ok',
    cards: all.filter((card) => saved.listeningCards || card.kind !== 'listening'),
  }));
  const router = await openSettings();
  await userEvent.click(screen.getByRole('switch', { name: 'Escuta' }));
  const going = router.navigate({ to: '/cards/estudo-livre', search: { textos: 1 } });
  await waitFor(() => expect(updateSettings).toHaveBeenCalled());
  expect(getFreeDeck).not.toHaveBeenCalled();
  saved = { ...saved, listeningCards: false };
  held.resolve({ status: 'saved', settings: saved });
  await going;
  expect(await screen.findByRole('heading', { name: /card 1 de 2$/ })).toBeDefined();
});

const total = async (value: number) =>
  expect((await screen.findByText(String(value), {}, { timeout: 2_000 })).closest('li')?.textContent).toBe(
    `${value} cards`,
  );

it('2.1c C-07: os números também são lidos depois de a mudança gravar', async () => {
  const commit = holdSave();
  const router = await changeLimitInSettings();
  const going = router.navigate({ to: '/cards' });
  await waitFor(() => expect(updateSettings).toHaveBeenCalled());
  expect(getCardStats).not.toHaveBeenCalled();
  commit();
  await going;
  await total(105);
});

it('2.1c C-07: gravação atrasada relê os números', async () => {
  const commit = holdSave();
  const router = await changeLimitInSettings();
  await router.navigate({ to: '/cards' });
  await total(110);
  commit();
  await total(105);
}, 15_000);
