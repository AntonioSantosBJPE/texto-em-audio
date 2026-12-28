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
import type { WordStatus } from '@/domain/words/count';
import { applyWordOps, type WordOp } from '@/domain/words/ops';
import type { TriageItem } from '@/domain/words/triage';
import { newId } from '@/shared/lib/id';
import { axeViolations } from '@/shared/lib/test/axe';

const server = vi.hoisted(() => ({
  getTriage: vi.fn(),
  getTextWords: vi.fn(),
  getDictionary: vi.fn(),
  applyWordOp: vi.fn(),
}));
vi.mock('@/shared/words/words.server', () => server);
const cardServer = vi.hoisted(() => ({ addCards: vi.fn(), removeCards: vi.fn(), addAllCards: vi.fn() }));
vi.mock('@/shared/cards/cards.server', () => cardServer);
// Os pedaços dos diálogos que não chegam: o resto da tela usa o carregamento de verdade.
const chunk = vi.hoisted(() => ({ broken: false, pending: false, load: vi.fn() }));
vi.mock('@/shared/lib/use-lazy-module', async (original) => {
  const real = await original<typeof import('@/shared/lib/use-lazy-module')>();
  const { useReducer } = await import('react');
  return {
    useLazyModule: <M,>(importer: () => Promise<M>) => {
      const loaded = real.useLazyModule(importer);
      const [, draw] = useReducer((n: number) => n + 1, 0);
      const load = () => {
        chunk.load();
        draw();
      };
      if (chunk.pending) return { module: null, failed: false, loading: true, load };
      return chunk.broken ? { module: null, failed: true, loading: false, load } : loaded;
    },
  };
});
const { Route: VocabularyRoute } = await import('./textos.$textId.vocabulario');
const { startWordDelivery } = await import('@/shared/words/word-delivery');
const { getWordQueue, resetWordQueue, WORD_QUEUE_KEY_PREFIX } = await import('@/shared/words/word-queue');

const TEXT_ID = '019f0000-0000-7000-8000-00000000aaaa';
const ME = '019f0000-0000-7000-8000-00000000cccc';

function item(term: string, extra: Partial<TriageItem> = {}): TriageItem {
  return {
    term,
    sentence: {
      id: newId(),
      variantId: newId(),
      original: `Say ${term}.`,
      translation: `Diga ${term}.`,
      startMs: null,
      endMs: null,
      hasAudio: false,
      inCards: false,
    },
    start: 4,
    end: 4 + term.length,
    times: 1,
    suggestIgnore: false,
    suggestBase: null,
    ...extra,
  };
}
type ServerWord = { term: string; status: WordStatus; baseTerm: string | null; meaning: string; inText: boolean };
const word = (term: string, extra: Partial<ServerWord> = {}): ServerWord => ({
  term,
  status: 'new',
  baseTerm: null,
  meaning: '',
  inText: true,
  ...extra,
});

function serve(items: TriageItem[], words: ServerWord[]) {
  server.getTriage.mockResolvedValue({
    status: 'found',
    number: 1,
    title: 'Oliver Grant',
    language: 'en',
    translationLanguage: 'pt-BR',
    items,
  });
  server.getTextWords.mockResolvedValue({ status: 'found', language: 'en', words });
  server.getDictionary.mockResolvedValue({ language: 'en', languages: ['en'], tags: [], words });
}
// Três novas e uma já conhecida.
const simple = () =>
  serve(
    [item('old'), item('wales', { suggestIgnore: true }), item('nurse'), item('thin')],
    [word('old', { status: 'known' }), word('wales'), word('nurse'), word('thin')],
  );

async function open() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const root = createRootRoute({
    component: () => (
      <main>
        <Outlet />
      </main>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        ...(VocabularyRoute.options as object),
        getParentRoute: () => root,
        path: '/textos/$textId/vocabulario',
      } as never),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId', component: () => <p>Detalhe do texto</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/editar', component: () => <p>Cadastro</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos', component: () => <p>Lista</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: [`/textos/${TEXT_ID}/vocabulario`] }),
    context: { queryClient, user: { id: ME } },
  } as never);
  await router.load();
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, user: userEvent.setup() };
}

const term = () => screen.getByRole('heading', { level: 2, name: /^[a-z'-]+$/ }).textContent;
const listed = () => screen.getAllByRole('listitem').map((row) => row.textContent);
const ops = () => server.applyWordOp.mock.calls.map(([call]) => call.data);
const summary = () => screen.getByText(/conhecidas? · \d+ para aprender/).textContent;
const left = (router: { state: { location: { pathname: string } } }) =>
  waitFor(() => expect(router.state.location.pathname).toBe(`/textos/${TEXT_ID}`));

beforeEach(() => {
  localStorage.clear();
  chunk.broken = false;
  chunk.pending = false;
  chunk.load.mockReset();
  resetWordQueue();
  for (const mock of Object.values(server)) mock.mockReset();
  for (const mock of Object.values(cardServer)) mock.mockReset();
  cardServer.addCards.mockResolvedValue({ status: 'ok' });
  // Nunca responde: a escolha fica na fila, e a tela mostra o que foi escolhido (D28).
  server.applyWordOp.mockReturnValue(new Promise(() => {}));
});
afterEach(() => {
  cleanup();
  startWordDelivery(ME)();
  resetWordQueue();
});

const pending = () => getWordQueue()?.getView().pending ?? [];

// O servidor que responde: grava a escolha, e a releitura seguinte vem como `readTriage` a devolve, com um item por
// unidade (a forma agrupada vira a base).
function serveDelivering(items: TriageItem[], words: ServerWord[]) {
  let state = words;
  serve(items, state);
  server.applyWordOp.mockImplementation(async ({ data }: { data: WordOp }) => {
    state = applyWordOps(state, [data]);
    const units = new Map<string, TriageItem>();
    for (const each of items) {
      const unit = state.find((found) => found.term === each.term)?.baseTerm ?? each.term;
      if (!units.has(unit)) units.set(unit, { ...each, term: unit });
    }
    serve([...units.values()], state);
    return { status: 'applied' };
  });
}
const reads = () => server.getTriage.mock.settledResults.length;
// A entrega saiu e a tela já releu os itens depois das `before` leituras.
async function reread(before: number) {
  await waitFor(() => expect(pending()).toHaveLength(0));
  await waitFor(() => expect(reads()).toBeGreaterThan(before));
  await new Promise((resolve) => setTimeout(resolve, 50));
}

describe('a sessão é estável durante a visita', () => {
  it('a base criada continua na posição da forma depois da releitura, e os atalhos agem nela', async () => {
    serveDelivering(
      [item('they'), item('went', { suggestBase: 'go' }), item('home'), item('she')],
      [word('they'), word('went'), word('home'), word('she')],
    );
    const { user } = await open();
    await user.keyboard('k');
    await reread(1);
    const before = reads();
    await user.click(screen.getByRole('button', { name: 'Agrupar com “go”' }));
    expect(term()).toBe('go');
    await reread(before);
    expect(term()).toBe('go');
    expect(screen.queryByRole('heading', { name: /têm uma decisão/ })).toBeNull();
    expect(listed()).toEqual(['theyconhecida', 'gosem decisão', 'homesem decisão', 'shesem decisão']);
    expect(document.activeElement).not.toBe(document.body);
    await user.keyboard('a');
    expect(term()).toBe('home');
    // Decidida, a base continua no lugar em que apareceu.
    expect(listed()[1]).toBe('goaprendendo');
    await user.keyboard('{ArrowLeft}');
    expect(term()).toBe('go');
  });

  it('a forma agrupada segue na lista, decidida e com a base, sem contar em "já no seu dicionário"', async () => {
    serveDelivering(
      [item('cat'), item('cats'), item('dog'), item('home')],
      [word('cat', { status: 'known' }), word('cats'), word('dog'), word('home')],
    );
    const { user } = await open();
    const before = reads();
    await user.keyboard('g');
    await user.type(await screen.findByRole('textbox', { name: 'Buscar ou digitar a palavra base' }), 'cat{Enter}');
    await waitFor(() => expect(term()).toBe('dog'));
    await reread(before);
    expect(listed()).toEqual(['catsconhecida', 'dogsem decisão', 'homesem decisão']);
    expect(screen.getByText(/já no seu dicionário/).textContent).toContain('1 já');
    await user.keyboard('{ArrowLeft}');
    expect(term()).toBe('cats');
    expect(screen.getByText(/forma de “cat”/)).toBeTruthy();
    expect(document.activeElement).not.toBe(document.body);
    await user.keyboard('i');
    expect(term()).toBe('dog');
    expect(listed()[0]).toBe('catsignorada');
    expect(screen.queryByRole('heading', { name: /têm uma decisão/ })).toBeNull();
  });
});

const choose = (body: Pick<Extract<WordOp, { kind: 'status' }>, 'terms' | 'status'>) =>
  getWordQueue()?.add({
    id: newId(),
    at: new Date().toISOString(),
    source: 'reading',
    language: 'en',
    kind: 'status',
    ...body,
  });

describe('a palavra exibida não muda sozinha', () => {
  it('decidida por fora da tela (outra aba), ela continua onde está, com a escolha marcada', async () => {
    simple();
    await open();
    act(() => void choose({ terms: ['wales'], status: 'known' }));
    expect(term()).toBe('wales');
    expect(screen.getByRole('button', { name: /Conhecida/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('2 sem decisão')).toBeTruthy();
  });

  it('com o agrupamento ainda na fila ao entrar, a base não conta como "já no seu dicionário"', async () => {
    serve([item('am'), item('be')], [word('am'), word('be')]);
    startWordDelivery(ME);
    getWordQueue()?.add({
      id: newId(),
      at: new Date().toISOString(),
      source: 'triage',
      language: 'en',
      kind: 'group',
      term: 'am',
      baseTerm: 'be',
    });
    await open();
    expect(listed()).toEqual(['besem decisão']);
    expect(screen.queryByText(/já no seu dicionário/)).toBeNull();
  });
});

describe('entrar com escolha ainda não entregue (recarregar)', () => {
  // Como depois de recarregar: a escolha está guardada no aparelho e a fila ainda não foi aberta.
  const stored = (op: Record<string, unknown>) => {
    const id = newId();
    const full = { id, at: new Date().toISOString(), source: 'triage', language: 'en', ...op };
    localStorage.setItem(`${WORD_QUEUE_KEY_PREFIX}${ME}`, JSON.stringify([{ id, textId: null, op: full }]));
  };

  it('abre na próxima sem decisão, sem a palavra já decidida na lista', async () => {
    simple();
    stored({ kind: 'status', terms: ['wales'], status: 'known' });
    await open();
    expect(term()).toBe('nurse');
    expect(listed()).toEqual(['nursesem decisão', 'thinsem decisão']);
  });
});

describe('triagem (C-05)', () => {
  it('K, A e I decidem e avançam; setas voltam; trocar vale a última; no fim, "Concluir triagem"', async () => {
    simple();
    const { router, user } = await open();
    expect(term()).toBe('wales');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Palavras novas neste texto');
    expect(screen.getByText('3 sem decisão')).toBeTruthy();
    expect(await axeViolations(document.body)).toEqual([]);

    await user.keyboard('k');
    expect(term()).toBe('nurse');
    await user.keyboard('a');
    expect(term()).toBe('thin');
    expect(summary()).toBe('1 conhecida · 1 para aprender · 0 ignoradas');
    await user.keyboard('{ArrowLeft}');
    expect(term()).toBe('nurse');
    expect(screen.getByRole('button', { name: /Aprender/ }).getAttribute('aria-pressed')).toBe('true');
    await user.keyboard('i');
    // Avança para a próxima sem decisão.
    expect(term()).toBe('thin');
    expect(listed()).toEqual(['walesconhecida', 'nurseignorada', 'thinsem decisão']);
    await user.keyboard('k');

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Triagem concluída');
    expect(screen.getByRole('heading', { name: 'Todas as 3 palavras têm uma decisão' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Deixar para depois' })).toBeNull();
    await user.keyboard('{ArrowLeft}');
    expect(term()).toBe('thin');
    expect(pending().map((op) => (op.kind === 'status' ? [op.terms, op.status] : op.kind))).toEqual([
      [['wales'], 'known'],
      [['nurse'], 'learning'],
      [['nurse'], 'ignored'],
      [['thin'], 'known'],
    ]);
    await user.click(screen.getByRole('button', { name: 'Concluir triagem' }));
    await left(router);
  });

  it('os atalhos não valem com o cursor no significado nem com diálogo aberto; o significado se salva', async () => {
    simple();
    const { user } = await open();
    await user.type(screen.getByRole('textbox', { name: 'Significado curto (opcional)' }), 'kai');
    await user.keyboard('{ArrowLeft}');
    expect(term()).toBe('wales');
    await user.tab();
    expect(pending()).toMatchObject([{ kind: 'meaning', term: 'wales', value: 'kai' }]);
    expect(screen.getByText('3 sem decisão')).toBeTruthy();

    await user.keyboard('g');
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('textbox', { name: 'Buscar ou digitar a palavra base' });
    (document.activeElement as HTMLElement).blur();
    await user.keyboard('kai{ArrowRight}');
    expect(pending()).toHaveLength(1);
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(term()).toBe('wales');
  });

  it('o diálogo que não baixa avisa ao apertar G, com "Tentar de novo"', async () => {
    simple();
    chunk.broken = true;
    const { user } = await open();
    expect(screen.queryByRole('alert')).toBeNull();
    await user.keyboard('g');
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível abrir');
    chunk.load.mockClear();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(chunk.load).toHaveBeenCalledOnce();
  });

  it.each([
    ['ver quais', 'ver quais'],
    ['marcar restantes', 'Marcar restantes como conhecidas'],
  ])('a janela de "%s" que não baixa avisa, com "Tentar de novo"', async (_, name) => {
    serve([item('nurse'), item('thin')], [word('nurse', { status: 'known' }), word('thin')]);
    chunk.broken = true;
    const { user } = await open();
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('button', { name }));
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível abrir a janela.');
    chunk.load.mockClear();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(chunk.load).toHaveBeenCalledOnce();
  });

  const windows = [
    ['ver quais', 'ver quais', 'dialog'],
    ['marcar restantes', 'Marcar restantes como conhecidas', 'alertdialog'],
  ] as const;
  const twoWords = () =>
    serve(
      [item('nurse'), item('thin'), item('wales')],
      [word('nurse', { status: 'known' }), word('thin'), word('wales')],
    );

  it.each(windows)('com a janela de "%s" a caminho, os atalhos não mexem na palavra por trás', async (_, name) => {
    twoWords();
    chunk.pending = true;
    const { user } = await open();
    const shown = term();
    await user.click(screen.getByRole('button', { name }));
    await user.keyboard('kai{ArrowRight}');
    expect(pending()).toEqual([]);
    expect(term()).toBe(shown);
  });

  it.each(windows)('a janela de "%s" que falhou não trava os atalhos', async (_, name) => {
    twoWords();
    chunk.broken = true;
    const { user } = await open();
    await user.click(screen.getByRole('button', { name }));
    await user.keyboard('k');
    expect(pending()).toHaveLength(1);
  });

  it.each(windows)(
    'Esc na janela de "%s", aberta pelo "Tentar de novo", volta a quem a pediu',
    async (_, name, role) => {
      twoWords();
      chunk.broken = true;
      chunk.load.mockImplementation(() => {
        chunk.broken = false;
      });
      const { user } = await open();
      await user.click(screen.getByRole('button', { name }));
      await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      await screen.findByRole(role);
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole(role)).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name })));
    },
  );

  it('as contas concordam em número com 0, 1 e 2 (tela, diálogo e fim)', async () => {
    serve([item('nurse'), item('thin')], [word('nurse'), word('thin')]);
    const { user } = await open();
    expect(summary()).toBe('0 conhecidas · 0 para aprender · 0 ignoradas');
    await user.click(screen.getByRole('button', { name: 'Marcar restantes como conhecidas' }));
    expect(await screen.findByRole('alertdialog', { name: 'Marcar 2 palavras como conhecidas?' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.keyboard('i');
    expect(summary()).toBe('0 conhecidas · 0 para aprender · 1 ignorada');
    await user.click(screen.getByRole('button', { name: 'Marcar restantes como conhecidas' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Marcar 1 palavra como conhecida?' });
    expect(within(confirm).getByRole('button', { name: 'Marcar como conhecida' })).toBeTruthy();
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));
    await user.keyboard('i');
    expect(summary()).toBe('0 conhecidas · 0 para aprender · 2 ignoradas');
    expect(screen.getByText('todas decididas')).toBeTruthy();
  });

  it('com uma palavra só o fim fala no singular', async () => {
    serve([item('nurse')], [word('nurse')]);
    const { user } = await open();
    await user.keyboard('k');
    expect(summary()).toBe('1 conhecida · 0 para aprender · 0 ignoradas');
    expect(screen.getByText('decidida')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'A palavra tem uma decisão' })).toBeTruthy();
  });

  it('a sugestão de nome ignora e avança, e some na palavra já decidida', async () => {
    simple();
    const { user } = await open();
    expect(screen.getByText('Parece nome próprio. Sugestão: ignorar.')).toBeTruthy();
    const hint = screen.getByText('Parece nome próprio. Sugestão: ignorar.').parentElement as HTMLElement;
    await user.click(within(hint).getByRole('button', { name: 'Ignorar' }));
    expect(term()).toBe('nurse');
    expect(pending()).toMatchObject([{ kind: 'status', terms: ['wales'], status: 'ignored' }]);
    await user.keyboard('{ArrowLeft}');
    expect(screen.queryByText(/Sugestão: ignorar/)).toBeNull();
  });

  it('base que não existe toma o lugar da forma e pede a decisão na hora (§7, item 3)', async () => {
    serve([item('am', { suggestBase: 'be', times: 9 }), item('nurse')], [word('am'), word('nurse')]);
    const { user } = await open();
    expect(screen.getByText('9 vezes neste texto')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Agrupar com “be”' }));
    expect(term()).toBe('be');
    expect(screen.getByText('2 sem decisão')).toBeTruthy();
    expect(screen.queryByText(/Sugestão/)).toBeNull();
    // A frase continua a da forma.
    expect(screen.getByRole('mark').textContent).toBe('am');
    await user.keyboard('k');
    expect(term()).toBe('nurse');
    expect(pending()).toMatchObject([
      { kind: 'group', term: 'am', baseTerm: 'be' },
      { kind: 'status', terms: ['be'], status: 'known' },
    ]);
  });

  it('agrupar numa base já decidida pelo diálogo conta como decidida e avança', async () => {
    serve([item('am'), item('nurse'), item('be')], [word('am'), word('nurse'), word('be', { status: 'known' })]);
    const { user } = await open();
    await user.keyboard('g');
    await user.type(await screen.findByRole('textbox', { name: 'Buscar ou digitar a palavra base' }), 'be{Enter}');
    await waitFor(() => expect(term()).toBe('nurse'));
    expect(listed()).toEqual(['amconhecida', 'nursesem decisão']);
  });

  it('"Marcar restantes" confirma o número, manda só as sem decisão num lote e vai ao texto', async () => {
    simple();
    const { router, user } = await open();
    await user.keyboard('i');
    await user.click(screen.getByRole('button', { name: 'Marcar restantes como conhecidas' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Marcar 2 palavras como conhecidas?' });
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));
    expect(pending()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Marcar restantes como conhecidas' }));
    await user.click(await screen.findByRole('button', { name: 'Marcar como conhecidas' }));
    expect(pending()[1]).toMatchObject({ kind: 'status', terms: ['nurse', 'thin'], status: 'known', source: 'triage' });
    await left(router);
  });

  it('"Deixar para depois" sai sem gravar; voltar traz só o que ficou novo e o que ainda espera', async () => {
    simple();
    const first = await open();
    await first.user.keyboard('k');
    await first.user.click(screen.getByRole('button', { name: 'Deixar para depois' }));
    await left(first.router);
    expect(pending()).toHaveLength(1);
    cleanup();
    // O servidor ainda não sabe de "wales": a escolha pendente a tira da entrada.
    await open();
    expect(term()).toBe('nurse');
    expect(listed()).toEqual(['nursesem decisão', 'thinsem decisão']);
    expect(screen.getByText(/já no seu dicionário/).textContent).toContain('2 já');
  });

  it('com a rede fora as escolhas ficam na tela e na fila', async () => {
    simple();
    server.applyWordOp.mockRejectedValue(new Error('rede'));
    const { user } = await open();
    await user.keyboard('ka');
    expect(listed()).toEqual(['walesconhecida', 'nurseaprendendo', 'thinsem decisão']);
    await waitFor(() => expect(ops().length).toBeGreaterThan(0));
    expect(pending()).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('"ver quais" lista as que já estavam, com o status, até doze', async () => {
    const known = Array.from({ length: 14 }, (_, index) => `w${'a'.repeat(index + 1)}`);
    serve(
      [...known.map((each) => item(each)), item('nurse')],
      [...known.map((each) => word(each, { status: 'learning' })), word('nurse')],
    );
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'ver quais' }));
    const dialog = await screen.findByRole('dialog', { name: 'Já no seu dicionário · 14' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(12);
    expect(within(dialog).getByText('e mais 2')).toBeTruthy();
    expect(within(dialog).getAllByRole('listitem')[0]?.textContent).toBe('waaprendendo');
  });

  it('sem palavra nova: diz isso e leva ao texto', async () => {
    serve([item('old')], [word('old', { status: 'known' })]);
    const { router, user } = await open();
    expect(screen.getByRole('heading', { name: 'Nenhuma palavra nova neste texto' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Ir para o texto' }));
    await left(router);
  });

  it('falha ao abrir: avisa e "Tentar de novo" traz a tela', async () => {
    simple();
    server.getTriage.mockRejectedValueOnce(new Error('rede'));
    const { user } = await open();
    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível carregar o vocabulário');
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(term()).toBe('wales'));
  });
});

describe('4.7: a oferta da frase depois de "Aprender" (C-04)', () => {
  const offered = () => document.querySelector('[data-card-offer]');
  const addButton = () => screen.getByRole('button', { name: 'Adicionar a frase aos cards' });
  const sent = () => cardServer.addCards.mock.calls.map(([call]) => call.data.sentenceId);
  const items = () => [item('old'), item('nurse'), item('thin'), item('calm')];
  const words = [word('old'), word('nurse'), word('thin'), word('calm')];
  // O servidor de verdade: depois de adicionar, a releitura já traz a frase nos cards.
  const serveCards = (all: TriageItem[]) => {
    serve(all, words);
    cardServer.addCards.mockImplementation(async ({ data }: { data: { sentenceId: string } }) => {
      for (const each of all) if (each.sentence.id === data.sentenceId) each.sentence.inCards = true;
      serve(structuredClone(all), words);
      return { status: 'ok' };
    });
  };

  it('oferece a frase da palavra anterior; o clique e o C criam os cards dela; outra decisão tira a oferta', async () => {
    const all = items();
    serveCards(all);
    const { user } = await open();
    await user.keyboard('k');
    expect(offered()).toBeNull();
    await user.keyboard('a');
    expect(term()).toBe('thin');
    expect(offered()?.textContent).toContain('nurse marcada para aprender');
    expect(offered()?.textContent).toContain('Say nurse.');
    await user.click(addButton());
    await screen.findByRole('button', { name: 'Frase nos cards' });
    expect(sent()).toEqual([all[1]?.sentence.id]);
    // Já está nos cards: C não manda de novo.
    await user.keyboard('c');
    expect(sent()).toHaveLength(1);
    await user.keyboard('a');
    expect(offered()?.textContent).toContain('thin marcada para aprender');
    await user.keyboard('c');
    await screen.findByRole('button', { name: 'Frase nos cards' });
    expect(sent()).toEqual([all[1]?.sentence.id, all[2]?.sentence.id]);
    await user.keyboard('i');
    expect(offered()).toBeNull();
    await user.keyboard('c');
    expect(sent()).toHaveLength(2);
  });

  it('frase que já está nos cards não gera oferta', async () => {
    const carded = item('nurse');
    serve([{ ...carded, sentence: { ...carded.sentence, inCards: true } }, item('thin')], words);
    const { user } = await open();
    await user.keyboard('a');
    expect(term()).toBe('thin');
    expect(offered()).toBeNull();
    await user.keyboard('c');
    expect(sent()).toEqual([]);
  });

  it('falha ao adicionar: a palavra segue em Aprender e dá para tentar de novo (C-07)', async () => {
    serveCards(items());
    cardServer.addCards.mockRejectedValueOnce(new Error('rede'));
    const { user } = await open();
    await user.keyboard('a');
    await user.click(addButton());
    await screen.findByText('Não foi possível adicionar.');
    expect(listed()[0]).toBe('oldaprendendo');
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByRole('button', { name: 'Frase nos cards' });
    expect(sent()).toHaveLength(2);
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
