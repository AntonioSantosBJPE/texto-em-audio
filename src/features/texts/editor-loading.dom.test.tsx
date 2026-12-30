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
import { echoSaved } from './editor-fixtures';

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
  // O guarda de saída reconhece a edição pelo id da rota, que inclui `_authed`.
  const authed = createRoute({ getParentRoute: () => root, id: '_authed', component: Outlet });
  const textos = createRoute({ ...(Layout.options as object), getParentRoute: () => authed, path: '/textos' } as never);
  const child = (options: unknown, path: string) =>
    createRoute({ ...(options as object), getParentRoute: () => textos, path, pendingMs: 0, pendingMinMs: 0 } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      authed.addChildren([
        textos.addChildren([
          createRoute({ getParentRoute: () => textos, path: '/', component: () => <p>lista</p> }),
          child(NewRoute.options, '/novo'),
          child(EditRoute.options, '/$textId/editar'),
        ]),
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
  return { ...view, router };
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

describe('4.11: passo escolhido logo depois do primeiro Salvar', () => {
  const step = (n: number) => document.getElementById(`wizard-step-${n}`) as HTMLElement;
  const current = (n: number) => vi.waitFor(() => expect(step(n).getAttribute('aria-current')).toBe('step'));

  // Salva o texto novo e prende a leitura que a tela de edição faz; `release` a solta.
  async function saveAndHold(button: 'Salvar' | 'Próximo: traduções') {
    const saved: { text?: ReturnType<typeof echoSaved> } = {};
    vi.mocked(server.getNewTextData).mockResolvedValue({
      language: 'en',
      translationLanguage: 'pt-BR',
      userTags: [],
    } as never);
    vi.mocked(server.saveText).mockImplementation((async ({ data }: { data: Parameters<typeof echoSaved>[0] }) => {
      saved.text = echoSaved(data);
      return { status: 'saved', text: saved.text, timingsDiscarded: [] };
    }) as never);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(server.getText).mockImplementation((async () => {
      await gate;
      return { status: 'found', text: saved.text, userTags: [], markOffsetMs: 0 };
    }) as never);
    releaseCode();
    const { router } = await open('/textos/novo');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Título' }), 'Oliver');
    await userEvent.click(screen.getByRole('button', { name: button }));
    await vi.waitFor(() => expect(server.getText).toHaveBeenCalled());
    const editPath = () => `/textos/${saved.text?.id}/editar`;
    // Volta uma entrada e confere onde caiu.
    const back = async (pathname: string) => {
      await act(async () => router.history.back());
      await vi.waitFor(() => expect(router.state.location.pathname).toBe(pathname));
    };
    return { release: () => act(async () => release()), back, editPath, router };
  }

  it('com a tela de edição ainda carregando, o clique no passo 3 vale quando ela chega', async () => {
    const { release } = await saveAndHold('Salvar');
    await userEvent.click(step(3));
    await release();
    await current(3);
  });

  it('"Próximo" sozinho: passo 2 em entrada própria, e voltar leva ao passo 1 do texto salvo', async () => {
    const { release, back, editPath, router } = await saveAndHold('Próximo: traduções');
    await release();
    await current(2);
    await back(editPath());
    await current(1);
    expect(router.state.location.search).toEqual({});
    await back('/textos');
  });

  it('"Próximo" e o passo 3 antes de a edição chegar: vale o 3, e voltar leva ao passo 1', async () => {
    const { release, back, editPath, router } = await saveAndHold('Próximo: traduções');
    await userEvent.click(step(3));
    await release();
    await current(3);
    expect(router.state.location.search).toEqual({ passo: 3 });
    await back(editPath());
    await current(1);
    await back('/textos');
  });
});
