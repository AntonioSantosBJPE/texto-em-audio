import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS, type AchievementsData } from '@/domain/achievements';
import { axeViolations } from '@/shared/lib/test/axe';
import { AchievementsPage } from './achievements-page';

const syncAchievements = vi.hoisted(() => vi.fn());
vi.mock('./achievements.server', () => ({ syncAchievements }));

const PROGRESS = { texts: 3, listens: 100, audioMs: 0, words: 412, streak: 12, answers: 1, answerDays: 1 };
const data = (earned: [string, string][] = [], progress = PROGRESS): AchievementsData => ({
  status: 'ok',
  earned: earned.map(([key, day]) => ({ key, day, seen: true })),
  progress,
});
const SOME: [string, string][] = [
  ['texts-1', '2020-03-05'],
  ['listens-100', '2020-02-28'],
];

let narrow = false;

async function open(url = '/conquistas', state?: { achievementsFrom: 'progresso' }) {
  const root = createRootRoute();
  const routes = [
    createRoute({
      getParentRoute: () => root,
      path: '/conquistas',
      component: AchievementsPage,
      validateSearch: (raw: Record<string, unknown>): { carimbo?: string } =>
        typeof raw.carimbo === 'string' ? { carimbo: raw.carimbo } : {},
    }),
    createRoute({ getParentRoute: () => root, path: '/', component: () => <h1>Hoje</h1> }),
    createRoute({ getParentRoute: () => root, path: '/progresso', component: () => <h1>Progresso</h1> }),
  ];
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [state ? '/progresso' : url] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  await act(() => router.load());
  if (state) await act(() => router.navigate({ to: '/conquistas', state }));
  return { ...view, router, client };
}

const stamp = (name: RegExp) => screen.getByRole('button', { name });
const panel = () => screen.getByRole('complementary', { name: 'Detalhe do carimbo' });

beforeEach(() => {
  narrow = false;
  vi.stubGlobal('matchMedia', () => ({
    matches: narrow,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  syncAchievements.mockReset();
});

describe('C-08: tela Conquistas', () => {
  it('alguns: conta, categorias, data no ganho e progresso no que falta', async () => {
    syncAchievements.mockResolvedValue(data(SOME));
    const { container } = await open();
    expect((await screen.findByText('de 16 carimbos')).parentElement?.textContent).toBe('2de 16 carimbos');
    expect(within(screen.getByRole('region', { name: 'Textos' })).getByText('1/4')).toBeTruthy();
    expect(stamp(/Primeiro texto concluído/).textContent).toContain('05 mar 2020');
    expect(stamp(/Mil palavras/).textContent).toContain('412/1.000');
    // Sem escolhido, o painel mostra o ganho mais recente.
    expect(within(panel()).getByText('conquistado em 05 mar 2020')).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('nenhum: o painel mostra o mais próximo', async () => {
    syncAchievements.mockResolvedValue(
      data([], { ...PROGRESS, texts: 0, listens: 0, words: 99, streak: 0, answers: 0, answerDays: 0 }),
    );
    await open();
    expect(await screen.findByRole('heading', { level: 2, name: 'Cem palavras' })).toBeTruthy();
    expect(within(panel()).getByText('falta 1')).toBeTruthy();
    expect(within(panel()).getByText('ainda não conquistado')).toBeTruthy();
  });

  it('todos: 16 de 16, nenhum progresso', async () => {
    syncAchievements.mockResolvedValue(data(ACHIEVEMENTS.map(({ key }) => [key, '2020-01-01'])));
    const { container } = await open();
    expect((await screen.findByText('de 16 carimbos')).parentElement?.textContent).toBe('16de 16 carimbos');
    expect(container.textContent).not.toContain('faltam');
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(15);
  });

  it('o escolhido vai para a URL: abrir empilha, trocar não, e voltar desfaz; chave inválida é ignorada', async () => {
    syncAchievements.mockResolvedValue(data(SOME));
    const { router } = await open('/conquistas?carimbo=nada');
    await screen.findByText('de 16 carimbos');
    expect(within(panel()).getByRole('heading').textContent).toBe('Primeiro texto concluído');
    const before = router.history.length;
    await userEvent.click(stamp(/Mil palavras/));
    expect(router.state.location.search).toEqual({ carimbo: 'words-1000' });
    expect(within(panel()).getByText('412 / 1.000 palavras conhecidas')).toBeTruthy();
    await userEvent.click(stamp(/Dez horas/));
    expect(router.history.length).toBe(before + 1);
    expect(stamp(/Dez horas/).getAttribute('aria-pressed')).toBe('true');
    act(() => router.history.back());
    await waitFor(() => expect(within(panel()).getByRole('heading').textContent).toBe('Primeiro texto concluído'));
  });

  it('no celular abre a gaveta; "Fechar" volta a entrada e devolve o foco ao carimbo', async () => {
    narrow = true;
    syncAchievements.mockResolvedValue(data(SOME));
    const { router } = await open();
    await screen.findByText('de 16 carimbos');
    expect(screen.queryByRole('complementary')).toBeNull();
    await userEvent.click(stamp(/Mil palavras/));
    const sheet = await screen.findByRole('dialog', { name: 'Mil palavras' });
    expect(router.state.location.search).toEqual({ carimbo: 'words-1000' });
    expect(await axeViolations(sheet)).toEqual([]);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.search).toEqual({});
    expect(router.history.canGoBack()).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(stamp(/Mil palavras/)));
  });

  it('aberta pela URL com carimbo, a gaveta fecha sem sair da tela', async () => {
    narrow = true;
    syncAchievements.mockResolvedValue(data(SOME));
    const { router } = await open('/conquistas?carimbo=hours-10');
    await screen.findByRole('dialog', { name: 'Dez horas de áudio' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.pathname).toBe('/conquistas');
    expect(router.state.location.search).toEqual({});
  });

  it('voltar leva à tela de onde veio, mesmo com um carimbo aberto', async () => {
    syncAchievements.mockResolvedValue(data(SOME));
    const { router } = await open('/conquistas', { achievementsFrom: 'progresso' });
    await screen.findByText('de 16 carimbos');
    await userEvent.click(stamp(/Mil palavras/));
    await userEvent.click(screen.getByRole('link', { name: 'Progresso' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/progresso'));
  });

  it('sem origem, o voltar é "Hoje"', async () => {
    syncAchievements.mockResolvedValue(data(SOME));
    await open();
    expect((await screen.findByRole('link', { name: 'Hoje' })).getAttribute('href')).toBe('/');
  });
});

describe('C-10: carregando e falha', () => {
  it('carregando e, falhando a primeira leitura, "Tentar de novo" carrega', async () => {
    syncAchievements.mockReturnValueOnce(new Promise(() => {}));
    const { container } = await open();
    expect(screen.getByRole('status', { name: 'Carregando as conquistas' })).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
    cleanup();

    syncAchievements.mockRejectedValueOnce(new Error('rede')).mockResolvedValue(data(SOME));
    const failed = await open();
    expect(await screen.findByText('Não foi possível carregar as conquistas')).toBeTruthy();
    expect(await axeViolations(failed.container)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('de 16 carimbos')).toBeTruthy();
  });

  it('a releitura que falha mantém os carimbos com o aviso', async () => {
    syncAchievements.mockResolvedValueOnce(data(SOME)).mockRejectedValue(new Error('rede'));
    const { client, container } = await open();
    await screen.findByText('de 16 carimbos');
    await act(() => client.refetchQueries());
    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível carregar');
    expect(screen.getByText('de 16 carimbos')).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });
});
