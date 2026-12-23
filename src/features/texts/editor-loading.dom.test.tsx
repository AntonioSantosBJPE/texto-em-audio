import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';

// O código do editor fica retido até o teste liberar.
let releaseCode: () => void;
// Borda: a rede (server functions).
vi.mock('./texts.server', () => ({ saveText: vi.fn(), getText: vi.fn(), getNewTextData: vi.fn(), getTexts: vi.fn() }));
vi.mock('./audio.server', () => ({ getTextAudios: vi.fn(async () => []) }));
let server: typeof import('./texts.server');
let Layout: { options: unknown };
let NewRoute: { options: unknown };
let EditRoute: { options: unknown };

// Módulos novos a cada caso: o editor carregado num não vale para o seguinte.
beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  // Registrado de novo a cada caso: a fábrica de um `vi.mock` fica em cache e devolveria o editor já carregado.
  const gate = new Promise<void>((resolve) => {
    releaseCode = resolve;
  });
  vi.doMock('./text-editor-page', async (importOriginal) => {
    await gate;
    return importOriginal();
  });
  server = await import('./texts.server');
  ({ Route: Layout } = await import('@/routes/_authed/textos'));
  ({ Route: NewRoute } = await import('@/routes/_authed/textos.novo'));
  ({ Route: EditRoute } = await import('@/routes/_authed/textos.$textId.editar'));
});

// Parte da lista e troca de tela, como na vida real: a carga direta vem pronta do servidor.
async function open(url: string) {
  const queryClient = new QueryClient();
  const root = createRootRoute({ component: Outlet });
  const textos = createRoute({ ...(Layout.options as object), getParentRoute: () => root, path: '/textos' } as never);
  const child = (options: unknown, path: string) =>
    createRoute({ ...(options as object), getParentRoute: () => textos, path, pendingMs: 0, pendingMinMs: 0 } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      textos.addChildren([
        createRoute({ getParentRoute: () => textos, path: '/', component: () => <p>lista</p> }),
        child(NewRoute.options, '/novo'),
        child(EditRoute.options, '/$textId/editar'),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/textos'] }),
    context: { queryClient },
  } as never);
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByText('lista');
  act(() => void router.history.push(url));
  return view;
}

const skeleton = () => screen.queryByRole('status', { name: 'Carregando' });
const heading = (name: string) => screen.getByRole('heading', { level: 1, name });

afterEach(cleanup);

describe('1.11e: esqueleto do editor', () => {
  it('"Editar texto" com o texto por chegar: o esqueleto sob o título dessa tela', async () => {
    vi.mocked(server.getText).mockReturnValue(new Promise(() => undefined));
    await open('/textos/0190a000-0000-7000-8000-000000000001/editar');
    expect(await screen.findByRole('status', { name: 'Carregando' })).toBeTruthy();
    expect(heading('Editar texto')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Textos' })).toBeTruthy();
  });

  it('"Novo texto" com o código por chegar: cabeçalho e esqueleto; depois o editor, com o mesmo cabeçalho', async () => {
    vi.mocked(server.getNewTextData).mockResolvedValue({
      language: 'en',
      translationLanguage: 'pt-BR',
      userTags: [],
    } as never);
    const { container } = await open('/textos/novo');
    const status = await screen.findByRole('status', { name: 'Carregando' });
    expect(status.getAttribute('aria-busy')).toBe('true');
    expect(heading('Novo texto')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Textos' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(await axeViolations(container)).toEqual([]);

    await act(async () => releaseCode());
    expect(await screen.findByRole('textbox', { name: 'Título' })).toBeTruthy();
    expect(skeleton()).toBeNull();
    expect(heading('Novo texto')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Textos' })).toBeTruthy();
  });

  it('"Tentar de novo" depois da falha: o esqueleto enquanto lê outra vez, e depois o editor', async () => {
    const data = { language: 'en', translationLanguage: 'pt-BR', userTags: [] } as never;
    let release: () => void = () => undefined;
    vi.mocked(server.getNewTextData)
      .mockRejectedValueOnce(new Error('rede'))
      .mockReturnValue(new Promise((resolve) => (release = () => resolve(data))));
    releaseCode();
    await open('/textos/novo');
    await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('status', { name: 'Carregando' })).toBeTruthy();

    await act(async () => release());
    expect(await screen.findByRole('textbox', { name: 'Título' })).toBeTruthy();
    expect(skeleton()).toBeNull();
  });
});
