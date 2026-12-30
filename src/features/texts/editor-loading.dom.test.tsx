import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '@/shared/lib/test/axe';
import { echoSaved, savedText } from './editor-fixtures';

// O código do editor fica retido até o teste liberar.
let releaseCode: () => void;
// A carga da lista, para prender a saída do editor.
let listLoad: Promise<void> | undefined;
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
  listLoad = undefined;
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
          createRoute({
            getParentRoute: () => textos,
            path: '/',
            component: () => <p>lista</p>,
            loader: () => listLoad,
            gcTime: 0,
          }),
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

describe('4.11: vale a última escolha de passo depois de "Próximo"', () => {
  const step = (n: number) => document.getElementById(`wizard-step-${n}`) as HTMLButtonElement;
  const current = (n: number) => vi.waitFor(() => expect(step(n).getAttribute('aria-current')).toBe('step'));
  const next = () => screen.getByRole('button', { name: 'Próximo: traduções' });
  const save = () => screen.getByRole('button', { name: 'Salvar' });

  type Input = Parameters<typeof echoSaved>[0];
  // Cada envio fica preso até o teste responder.
  let sends: { input: Input; respond: (status?: 'failed' | 'conflict' | 'cards') => Promise<void> }[];
  let stored: ReturnType<typeof echoSaved> | undefined;

  function holdSends() {
    sends = [];
    stored = undefined;
    vi.mocked(server.saveText).mockImplementation(
      (({ data }: { data: Input }) =>
        new Promise((resolve, reject) => {
          sends.push({
            input: data,
            respond: (status) =>
              act(async () => {
                if (status === 'failed') reject(new Error('rede'));
                else if (status === 'conflict') resolve({ status, currentRevision: 5 });
                else if (status === 'cards') resolve({ status: 'cards-at-risk', sentenceIds: [data.id] });
                else {
                  stored = echoSaved(data);
                  resolve({ status: 'saved', text: stored, timingsDiscarded: [] });
                }
              }),
          });
        })) as never,
    );
  }

  async function at(router: Awaited<ReturnType<typeof open>>['router'], passo?: number) {
    await current(passo ?? 1);
    expect(router.state.location.search).toEqual(passo === undefined ? {} : { passo });
  }

  async function back(router: Awaited<ReturnType<typeof open>>['router'], pathname: string) {
    await act(async () => router.history.back());
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(pathname));
  }

  // Texto que já existia, com uma mudança por salvar.
  async function openSaved() {
    holdSends();
    const text = savedText();
    vi.mocked(server.getText).mockImplementation((async () => ({
      status: 'found',
      text: stored ?? text,
      userTags: [],
      markOffsetMs: 0,
    })) as never);
    releaseCode();
    const path = `/textos/${text.id}/editar`;
    const { router } = await open(path);
    await userEvent.type(await screen.findByRole('textbox', { name: 'Título' }), ' novo');
    return { router, path };
  }

  // Texto novo; a leitura da tela de edição fica presa até `release`.
  async function openNew() {
    holdSends();
    vi.mocked(server.getNewTextData).mockResolvedValue({
      language: 'en',
      translationLanguage: 'pt-BR',
      userTags: [],
    } as never);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(server.getText).mockImplementation((async () => {
      await gate;
      return { status: 'found', text: stored, userTags: [], markOffsetMs: 0 };
    }) as never);
    releaseCode();
    const { router } = await open('/textos/novo');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Título' }), 'Oliver');
    return { router, release: () => act(async () => release()), path: () => `/textos/${stored?.id}/editar` };
  }

  it('texto existente, "Próximo" sozinho: passo 2 em entrada própria', async () => {
    const { router, path } = await openSaved();
    await userEvent.click(next());
    await sends[0]?.respond();
    await at(router, 2);
    await back(router, path);
    await at(router);
    await back(router, '/textos');
  });

  it('texto existente, passo 3 antes de o salvamento responder: fica no 3', async () => {
    const { router, path } = await openSaved();
    await userEvent.click(next());
    await userEvent.click(step(3));
    await at(router, 3);
    await sends[0]?.respond();
    await at(router, 3);
    await back(router, path);
    await at(router);
    await back(router, '/textos');
  });

  it('texto existente, passo atual antes de o salvamento responder: fica no 1, sem entrada extra', async () => {
    const { router } = await openSaved();
    const entries = router.history.length;
    await userEvent.click(next());
    await userEvent.click(step(1));
    await sends[0]?.respond();
    await at(router);
    expect(router.history.length).toBe(entries);
    await back(router, '/textos');
  });

  it('texto novo, passo 1 com a edição ainda carregando: fica no 1, sem entrada extra', async () => {
    const { router, release } = await openNew();
    await userEvent.click(next());
    await sends[0]?.respond();
    await vi.waitFor(() => expect(server.getText).toHaveBeenCalled());
    await userEvent.click(step(1));
    await release();
    await at(router);
    await back(router, '/textos');
  });

  it('texto novo, clique antes do primeiro salvamento responder: 2 e 3 desligados; no 1, fica no 1', async () => {
    const { router, release } = await openNew();
    await userEvent.click(next());
    expect(step(2).disabled).toBe(true);
    expect(step(3).disabled).toBe(true);
    await userEvent.click(step(1));
    await sends[0]?.respond();
    await release();
    await at(router);
    await back(router, '/textos');
  });

  it('passo atual sem "Próximo" pendente: não navega nem mexe no histórico ou no foco', async () => {
    const { router, path } = await openSaved();
    const entries = router.history.length;
    const href = router.history.location.href;
    await userEvent.click(step(1));
    expect(router.history.length).toBe(entries);
    expect(router.history.location.href).toBe(href);
    expect(router.history.location.pathname).toBe(path);
    expect(document.activeElement).toBe(step(1));
  });

  it.each(['failed', 'conflict'] as const)(
    'texto existente, envio com %s depois de "Próximo": a escolha anterior não afeta o "Próximo" seguinte',
    async (status) => {
      const { router } = await openSaved();
      await userEvent.click(next());
      await userEvent.click(step(1));
      await sends[0]?.respond(status);
      await at(router);
      await userEvent.click(next());
      await sends[1]?.respond();
      await at(router, 2);
    },
  );

  it('texto novo, "Próximo" que falhou não fica pendente: o Salvar seguinte fica no passo 1', async () => {
    const { router, release } = await openNew();
    await userEvent.click(next());
    await sends[0]?.respond('failed');
    await userEvent.click(save());
    await sends[1]?.respond();
    await release();
    await at(router);
    await back(router, '/textos');
  });

  it.each(
    (['Próximo: traduções', 'Salvar'] as const).flatMap((button) =>
      [
        [3, 1],
        [3, 2],
        [2, 3, 1],
      ].map((picks) => ({ button, picks, name: picks.join(' → ') })),
    ),
  )('texto novo, "$button" e $name com a edição carregando: vale o último', async ({ button, picks }) => {
    const { router, release, path } = await openNew();
    await userEvent.click(screen.getByRole('button', { name: button }));
    await sends[0]?.respond();
    await vi.waitFor(() => expect(server.getText).toHaveBeenCalled());
    for (const pick of picks) {
      // biome-ignore lint/performance/noAwaitInLoops: um clique por vez, na ordem
      await userEvent.click(step(pick));
    }
    await release();
    const last = picks.at(-1) as number;
    await at(router, last === 1 ? undefined : last);
    if (last !== 1) {
      await back(router, path());
      await at(router);
    }
    await back(router, '/textos');
  });

  it('texto existente com a leitura lenta: a troca de passo não fica pendente', async () => {
    const { router, path } = await openSaved();
    vi.mocked(server.getText).mockReturnValue(new Promise(() => undefined));
    await userEvent.click(step(3));
    await at(router, 3);
    await userEvent.click(step(1));
    await at(router);
    await back(router, path);
    await at(router, 3);
  });

  // No passo 2, com mudança por salvar, e "Próximo: áudio".
  async function nextFromStep2() {
    const opened = await openSaved();
    await userEvent.click(step(2));
    await at(opened.router, 2);
    await userEvent.click(screen.getByRole('button', { name: 'Próximo: áudio' }));
    return opened;
  }

  it('o Voltar do navegador antes de o salvamento responder é uma escolha: fica no 1', async () => {
    const { router, path } = await nextFromStep2();
    await back(router, path);
    await at(router);
    await sends[0]?.respond();
    await at(router);
    await back(router, '/textos');
  });

  it('aviso de cards: confirmar leva ao passo seguinte', async () => {
    const { router } = await nextFromStep2();
    await sends[0]?.respond('cards');
    const box = await screen.findByRole('alertdialog');
    await userEvent.click(within(box).getByRole('button', { name: 'Salvar' }));
    await sends[1]?.respond();
    await at(router, 3);
  });

  it('aviso de cards: o Voltar do navegador antes de confirmar vale', async () => {
    const { router, path } = await nextFromStep2();
    await sends[0]?.respond('cards');
    await screen.findByRole('alertdialog');
    await back(router, path);
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Salvar' }));
    await sends[1]?.respond();
    await at(router);
  });

  it('passo bloqueado por frases não divididas: não navega e não trava o "Próximo" seguinte', async () => {
    const { router } = await openSaved();
    const entries = router.history.length;
    await userEvent.click(screen.getByRole('button', { name: 'Editar texto completo' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Texto completo' }), ' Bye.');
    await userEvent.click(step(2));
    await at(router);
    expect(router.history.length).toBe(entries);
    await userEvent.click(screen.getByRole('button', { name: /Dividir/ }));
    await userEvent.click(next());
    await sends[0]?.respond();
    await at(router, 2);
  });

  it.each([3, 2])('saindo para Textos com a lista por chegar, o clique no passo %i não cancela a saída', async (n) => {
    const { router } = await openSaved();
    await userEvent.click(step(3));
    await at(router, 3);
    let release: () => void = () => undefined;
    listLoad = new Promise((resolve) => {
      release = resolve;
    });
    await userEvent.click(screen.getByRole('link', { name: 'Textos' }));
    // Mudança por salvar: o aviso de saída pergunta antes.
    await userEvent.click(await screen.findByRole('button', { name: /Sair sem salvar/ }));
    await vi.waitFor(() => expect(router.history.location.pathname).toBe('/textos'));
    await userEvent.click(step(n));
    expect(router.history.location.pathname).toBe('/textos');
    await act(async () => release());
    expect(await screen.findByText('lista')).toBeTruthy();
  });

  it('dois cliques no passo de baixo antes de o recuo chegar: volta uma entrada só, e a escolha seguinte vale', async () => {
    const { router, release, path } = await openNew();
    await userEvent.click(save());
    await sends[0]?.respond();
    await vi.waitFor(() => expect(server.getText).toHaveBeenCalled());
    await userEvent.click(step(3));
    // No navegador o recuo só chega depois (popstate).
    const real = router.history.back;
    const delayed = vi.spyOn(router.history, 'back').mockImplementation(() => undefined);
    await userEvent.click(step(1));
    await userEvent.click(step(1));
    expect(delayed).toHaveBeenCalledTimes(1);
    delayed.mockRestore();
    await act(async () => real());
    // Chegado o recuo, as escolhas seguem: 3 e de volta ao 1.
    await userEvent.click(step(3));
    await userEvent.click(step(1));
    await release();
    await at(router);
    expect(router.history.location.pathname).toBe(path());
    await back(router, '/textos');
  });
});
