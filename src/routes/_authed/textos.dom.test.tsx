import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextSummary } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import { deferred } from '@/shared/lib/test/deferred';

const server = vi.hoisted(() => ({
  saveText: vi.fn(),
  getText: vi.fn(),
  getNewTextData: vi.fn(),
  getTexts: vi.fn(),
  searchTexts: vi.fn(),
  archiveText: vi.fn(),
  unarchiveText: vi.fn(),
  deleteText: vi.fn(),
}));
vi.mock('@/features/texts/texts.server', () => server);
const { Route: ListRoute } = await import('./textos.index');

function summary(overrides: Partial<TextSummary> = {}): TextSummary {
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
    lastStudiedAt: null,
    hasHistory: false,
    ...overrides,
  };
}

const rain = summary({ number: 3, title: 'Rain', phase: 'practicing', createdAt: '2026-03-01T00:00:00.000Z' });
const sun = summary({ number: 2, title: 'Sun', phase: 'new', createdAt: '2026-02-01T00:00:00.000Z' });
const snow = summary({ number: 1, title: 'Snow', phase: 'new', createdAt: '2026-01-01T00:00:00.000Z' });

// A rota de verdade (validação da URL, loader e recarga) montada num roteador de teste.
async function renderRoute(url: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const root = createRootRoute({ component: Outlet });
  const list = createRoute({
    ...(ListRoute.options as object),
    getParentRoute: () => root,
    path: '/textos',
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      list,
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/editar', component: () => <p>Cadastro</p> }),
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

const titles = () => screen.queryAllByRole('listitem').map((card) => within(card).getByRole('heading').textContent);
const field = () => screen.getByRole('textbox', { name: 'Buscar textos' }) as HTMLInputElement;

beforeEach(() => {
  vi.resetAllMocks();
  server.getTexts.mockImplementation(async () => [rain, sun, snow]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function fakeTimers() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

describe('C-10: filtrar não busca a lista de novo', () => {
  it('fase, tag, ordem e busca só leem o que já está na tela', async () => {
    server.searchTexts.mockResolvedValue([rain.id]);
    const u = fakeTimers();
    await renderRoute('/textos');
    await screen.findByRole('link', { name: 'Rain' });
    expect(server.getTexts).toHaveBeenCalledTimes(1);

    await u.click(screen.getByRole('button', { name: /Novo\s+2/ }));
    await waitFor(() => expect(titles()).toEqual(['Sun', 'Snow']));
    await u.click(screen.getByRole('button', { name: /Ordenar/ }));
    await u.click(screen.getByRole('menuitemradio', { name: 'Título' }));
    await waitFor(() => expect(titles()).toEqual(['Snow', 'Sun']));
    await u.click(screen.getByRole('button', { name: /Todos/ }));
    await u.type(field(), 'rain{Enter}');
    await waitFor(() => expect(titles()).toEqual(['Rain']));

    expect(server.getTexts).toHaveBeenCalledTimes(1);
    // Os números das fases continuam contando todos os não arquivados.
    expect(screen.getByRole('button', { name: /Novo\s+2/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Praticando\s+1/ })).toBeTruthy();
  });
});

describe('C-08: a busca é uma consulta por termo', () => {
  it('digitar rápido gera uma consulta só, 300 ms depois da última tecla', async () => {
    server.searchTexts.mockResolvedValue([rain.id]);
    fakeTimers();
    // Teclas espaçadas como as de uma pessoa: com todas no mesmo instante, um atraso que não recomeça passaria.
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime, delay: 40 });
    await renderRoute('/textos');
    await screen.findByRole('link', { name: 'Rain' });
    await u.type(field(), 'rain');
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(server.searchTexts).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(100));
    await waitFor(() => expect(titles()).toEqual(['Rain']));
    expect(server.searchTexts).toHaveBeenCalledTimes(1);
    expect(server.searchTexts).toHaveBeenCalledWith({ data: { term: 'rain' } });
  });

  it('resposta atrasada de um termo antigo não aparece', async () => {
    const slow = deferred<string[]>();
    const fast = deferred<string[]>();
    server.searchTexts.mockImplementation(({ data }: { data: { term: string } }) =>
      data.term === 'su' ? slow.promise : fast.promise,
    );
    const u = fakeTimers();
    const { router } = await renderRoute('/textos');
    await screen.findByRole('link', { name: 'Rain' });
    await u.type(field(), 'su');
    await act(() => vi.advanceTimersByTimeAsync(300));
    await u.type(field(), 'n');
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(server.searchTexts).toHaveBeenCalledTimes(2);

    await act(async () => fast.resolve([sun.id]));
    await waitFor(() => expect(titles()).toEqual(['Sun']));
    // A resposta de "su" chega depois e traz outro resultado: não pode trocar o de "sun".
    await act(async () => slow.resolve([rain.id, snow.id]));
    expect(titles()).toEqual(['Sun']);
    expect(field().value).toBe('sun');
    expect(router.state.location.search).toMatchObject({ busca: 'sun' });
  });

  it('enquanto a consulta nova roda, o resultado anterior fica esmaecido', async () => {
    const next = deferred<string[]>();
    server.searchTexts.mockImplementation(({ data }: { data: { term: string } }) =>
      data.term === 'ra' ? Promise.resolve([rain.id]) : next.promise,
    );
    const u = fakeTimers();
    await renderRoute('/textos?busca=ra');
    expect(titles()).toEqual(['Rain']);
    await u.type(field(), 'i');
    await act(() => vi.advanceTimersByTimeAsync(300));
    await waitFor(() => expect(screen.getByRole('list').getAttribute('aria-busy')).toBe('true'));
    expect(titles()).toEqual(['Rain']);
    await act(async () => next.resolve([rain.id, snow.id]));
    await waitFor(() => expect(screen.getByRole('list').getAttribute('aria-busy')).toBe('false'));
  });

  it('falha mostra "Tentar de novo" e mantém os filtros; tentar de novo traz o resultado', async () => {
    server.searchTexts.mockRejectedValueOnce(new Error('rede')).mockResolvedValue([sun.id]);
    const u = fakeTimers();
    await renderRoute('/textos?fase=novo');
    await u.type(field(), 'sun{Enter}');
    await screen.findByText('Não foi possível buscar');
    expect(screen.getByRole('button', { name: /Novo\s+2/ }).getAttribute('aria-pressed')).toBe('true');
    expect(field().value).toBe('sun');
    await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(titles()).toEqual(['Sun']));
  });
});

describe('URL e SSR', () => {
  it('abrir com ?busca= já mostra o resultado filtrado, sem passar pela lista inteira', async () => {
    server.searchTexts.mockResolvedValue([snow.id]);
    await renderRoute('/textos?busca=snow');
    // Sem esperar nada: o loader já trouxe a lista e a busca.
    expect(titles()).toEqual(['Snow']);
    expect(field().value).toBe('snow');
  });

  it.each(['12', '1e3', 'true', '012', 'null', '1.50'])(
    'o termo "%s" volta igual ao recarregar a URL',
    async (term) => {
      server.searchTexts.mockResolvedValue([]);
      const first = await renderRoute('/textos');
      await userEvent.setup().type(field(), `${term}{Enter}`);
      await waitFor(() => expect(first.router.state.location.href).toContain('busca'));
      const url = first.router.state.location.href;
      cleanup();
      await renderRoute(url);
      expect(field().value).toBe(term);
    },
  );

  it('a busca em si não refaz a lista, mas entrar na tela de novo sim', async () => {
    server.searchTexts.mockResolvedValue([]);
    const { router } = await renderRoute('/textos?busca=a');
    expect(server.getTexts).toHaveBeenCalledTimes(1);
    await act(() => router.navigate({ to: '/textos', search: { busca: 'ab' }, replace: true } as never));
    expect(server.getTexts).toHaveBeenCalledTimes(1);
  });
});
