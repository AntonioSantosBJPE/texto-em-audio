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
import type { StudyText } from '@/domain/study';
import type { Word } from '@/domain/words/ops';
import { newId } from '@/shared/lib/id';
import { resetWordQueue } from '@/shared/words/word-queue';

const study = vi.hoisted(() => ({ getStudyText: vi.fn() }));
vi.mock('@/features/study/study.server', () => study);
const words = vi.hoisted(() => ({ getTextWords: vi.fn(), getDictionary: vi.fn(), applyWordOp: vi.fn() }));
vi.mock('@/shared/words/words.server', () => words);
// No teste não há o plugin que escolhe o lado do cookie.
vi.mock('@/shared/lib/word-colors-state', () => ({ readWordColors: () => true }));
const { Route: PracticeRoute } = await import('./textos.$textId.praticar');
const { Route: UnravelRoute } = await import('./textos.$textId.desvendar');

const TEXT_ID = '019f0000-0000-7000-8000-00000000aaaa';

const TEXT: StudyText = {
  id: TEXT_ID,
  number: 2,
  title: 'A Rainy Saturday',
  sourceUrl: null,
  language: 'en',
  translationLanguage: 'pt-BR',
  phase: 'new',
  notes: '',
  tags: [],
  archived: false,
  listens: { total: 0, byPhase: [] },
  createdAt: '2026-12-01T09:00:00.000Z',
  phaseChanges: [],
  defaultPlaybackRate: 1,
  timezone: 'America/Recife',
  variants: [
    {
      id: '019f0000-0000-7000-8000-0000000c0001',
      label: '',
      audioFileId: 'arquivo',
      audioDurationMs: 9000,
      savedPosition: null,
      sentences: ['The cat ran.', 'The dog sat.'].map((original, index) => ({
        id: `019f0000-0000-7000-8000-0000000b000${index}`,
        original,
        endsParagraph: true,
        translation: '',
        note: '',
        startMs: index * 2000,
        endMs: index * 2000 + 1900,
        inCards: false,
      })),
    },
  ],
};

const word = (term: string, status: Word['status'], baseTerm: string | null = null) => ({
  term,
  status,
  baseTerm,
  meaning: '',
  inText: true,
  texts: 1,
});

beforeEach(() => {
  localStorage.clear();
  study.getStudyText.mockResolvedValue({ status: 'found', text: TEXT });
  words.getTextWords.mockResolvedValue({
    status: 'found',
    language: 'en',
    words: ['the', 'cat', 'ran', 'dog', 'sat'].map((term) => word(term, term === 'the' ? 'known' : 'new')),
  });
  words.applyWordOp.mockReturnValue(new Promise(() => undefined));
});

afterEach(() => {
  cleanup();
  resetWordQueue();
  vi.clearAllMocks();
});

async function renderAt(url: string) {
  const queryClient = new QueryClient();
  const root = createRootRoute({ component: Outlet });
  const child = (options: unknown, path: string) =>
    createRoute({ ...(options as object), getParentRoute: () => root, path } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      child(PracticeRoute.options, '/textos/$textId/praticar'),
      child(UnravelRoute.options, '/textos/$textId/desvendar'),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId', component: () => <p>Detalhe</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient, user: { id: newId() } },
  } as never);
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { name: /A Rainy Saturday/ });
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

const marked = (text: string) => screen.getByText(text, { selector: '[data-word]' });
const PRACTICE = `/textos/${TEXT_ID}/praticar`;
const UNRAVEL = `/textos/${TEXT_ID}/desvendar`;

describe('cores na leitura, pelas rotas', () => {
  it('Praticar: recolore na hora, envia a escolha e a legenda acompanha', async () => {
    await renderAt(PRACTICE);
    const legend = screen.getByRole('region', { name: 'Neste texto' });
    const line = (name: string) => within(legend).getByText(name).closest('li')?.textContent;
    expect(line('nova')).toBe('Aanova4');
    expect(marked('cat').className).toContain('decoration-solid');

    await userEvent.click(marked('cat'));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Ignorada' }));

    expect(marked('cat').className).toContain('decoration-dotted');
    expect(line('nova')).toBe('Aanova3');
    await waitFor(() =>
      expect(words.applyWordOp).toHaveBeenCalledWith({
        data: expect.objectContaining({ kind: 'status', terms: ['cat'], status: 'ignored', source: 'reading' }),
      }),
    );
  });

  it('o botão desliga as cores e a tela volta a ser a de antes', async () => {
    await renderAt(PRACTICE);
    await userEvent.click(screen.getByRole('switch', { name: 'Cores das palavras' }));
    expect(document.querySelector('[data-word]')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Neste texto' })).toBeNull();
    expect(screen.getByRole('button', { name: 'The cat ran.' }).textContent).toBe('The cat ran.');
  });

  it('Desvendar: só a frase grande ganha palavras, todas com Tab, e Enter abre o quadro', async () => {
    await renderAt(UNRAVEL);
    expect(document.querySelectorAll('[data-word]')).toHaveLength(3);
    expect(marked('cat').tabIndex).toBe(0);
    marked('ran').focus();
    await userEvent.keyboard('{Enter}');
    expect((await screen.findByRole('dialog')).textContent).toContain('1 vez neste texto');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(marked('ran')));
  });

  it('Agrupar com…: cria a base a partir do quadro, envia e devolve o foco à palavra', async () => {
    words.getDictionary.mockResolvedValue({ status: 'found', language: 'en', languages: ['en'], tags: [], words: [] });
    await renderAt(PRACTICE);
    await userEvent.click(marked('cat'));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Agrupar com/ }));
    const dialog = await screen.findByRole('dialog', { name: /Agrupar/ });
    await userEvent.type(within(dialog).getByRole('textbox'), 'feline');
    await userEvent.click(await within(dialog).findByRole('button', { name: /feline/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(words.applyWordOp).toHaveBeenCalledWith({
        data: expect.objectContaining({ kind: 'group', term: 'cat', baseTerm: 'feline' }),
      }),
    );
    await waitFor(() => expect(document.activeElement).toBe(marked('cat')));
  });

  it('agrupar pelo quadro: depois que a entrega volta e a releitura traz o grupo, cores, contas e foco continuam certos', async () => {
    const dictionary = [word('cat', 'new'), word('dog', 'known')].map((item) => ({ ...item, sentences: 1, tags: [] }));
    words.getDictionary.mockResolvedValue({
      status: 'found',
      language: 'en',
      languages: ['en'],
      tags: [],
      words: dictionary,
    });
    const read = (extra: Partial<Record<string, Word>>) => ({
      status: 'found',
      language: 'en',
      words: ['the', 'cat', 'ran', 'dog', 'sat'].map((term) => ({
        ...word(term, term === 'the' || term === 'dog' ? 'known' : 'new'),
        ...extra[term],
      })),
    });
    words.getTextWords.mockResolvedValue(read({}));
    // A entrega resolve, e a releitura já devolve o grupo, com a base na frente.
    words.applyWordOp.mockImplementation(async () => {
      const after = read({ cat: word('cat', 'known', 'dog') });
      words.getTextWords.mockResolvedValue({
        ...after,
        words: [...after.words].sort((a) => (a.term === 'dog' ? -1 : 1)),
      });
      return { status: 'applied' };
    });
    await renderAt(PRACTICE);
    const legend = screen.getByRole('region', { name: 'Neste texto' });
    const line = (name: string) => within(legend).getByText(name).closest('li')?.textContent;
    const cat = marked('cat');
    await userEvent.click(cat);
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Agrupar com/ }));
    const dialog = await screen.findByRole('dialog', { name: /Agrupar/ });
    await userEvent.type(within(dialog).getByRole('textbox'), 'dog');
    await userEvent.click(await within(dialog).findByRole('button', { name: /^dog/ }));
    // A segunda leitura é a que vem depois da entrega.
    await waitFor(() => expect(words.getTextWords).toHaveBeenCalledTimes(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(marked('cat')).toBe(cat);
    expect(document.activeElement).toBe(cat);
    expect(cat.className).not.toContain('decoration-solid');
    expect(line('nova')).toBe('Aanova2');
    expect(line('conhecida')).toBe('Aaconhecida2');

    await userEvent.click(cat);
    const panel = await screen.findByRole('dialog');
    expect(panel.textContent).toContain('cat · forma de dog');
    expect(within(panel).getByRole('button', { name: 'Conhecida' }).getAttribute('aria-pressed')).toBe('true');
  });

  it.each([
    ['Praticar', PRACTICE, 'Tocar'],
    ['Desvendar', UNRAVEL, 'Ouvir'],
  ])(
    '%s: escolha recusada de uma palavra que saiu do texto avisa e deixa o foco num controle da tela',
    async (_, url, name) => {
      words.applyWordOp.mockImplementation(async () => {
        words.getTextWords.mockResolvedValue({ status: 'found', language: 'en', words: [word('the', 'known')] });
        return { status: 'not-found' };
      });
      await renderAt(url);
      await userEvent.click(marked('cat'));
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Ignorada' }));

      expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível salvar.');
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: new RegExp(`^${name}`) })),
      );
    },
  );

  it('Tab na ponta do quadro o fecha e devolve o foco à palavra, sem passar para a página', async () => {
    await renderAt(PRACTICE);
    await userEvent.click(marked('cat'));
    const panel = await screen.findByRole('dialog');
    const last = within(panel).getByRole('link', { name: 'Ver no dicionário' });
    // Dentro do quadro o Tab anda normalmente e chega ao link.
    within(panel)
      .getByRole('button', { name: /Agrupar com/ })
      .focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(last);
    last.focus();
    await userEvent.tab();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(marked('cat')));

    await userEvent.click(marked('cat'));
    const again = await screen.findByRole('dialog');
    again.focus();
    await userEvent.tab({ shift: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(marked('cat')));
  });

  it('sem as palavras, lê sem cores, avisa e tenta de novo', async () => {
    words.getTextWords.mockRejectedValue(new Error('fora'));
    await renderAt(PRACTICE);
    expect(screen.getByRole('button', { name: 'The cat ran.' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Cores das palavras' })).toBeNull();
    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toContain('Não foi possível carregar as cores das palavras.');
    words.getTextWords.mockResolvedValue({ status: 'found', language: 'en', words: [word('cat', 'new')] });
    await userEvent.click(within(notice).getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(marked('cat').className).toContain('decoration-solid'));
  });
});
