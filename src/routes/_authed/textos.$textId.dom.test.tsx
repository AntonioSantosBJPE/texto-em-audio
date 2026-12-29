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
import type { StudySentence, StudyText, StudyTextResult, StudyVariant } from '@/domain/study';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, type Rig, settle, variantId } from '@/shared/audio/player-test-kit';
import { axeViolations } from '@/shared/lib/test/axe';
import { deferred } from '@/shared/lib/test/deferred';
import { configureListenQueue, getListenQueue, resetListenQueue } from '@/shared/listen/listen';
import { getWordQueue, resetWordQueue } from '@/shared/words/word-queue';

const server = vi.hoisted(() => ({
  getStudyText: vi.fn(),
  changeStudyPhase: vi.fn(),
  addCards: vi.fn(),
  removeCards: vi.fn(),
  addAllCards: vi.fn(),
}));
const words = vi.hoisted(() => ({
  getTextWords: vi.fn(),
  getDictionary: vi.fn(),
  getTriage: vi.fn(),
  applyWordOp: vi.fn(),
}));
vi.mock('@/shared/words/words.server', () => words);
vi.mock('@/shared/cards/cards.server', () => server);
vi.mock('@/features/study/study.server', () => server);
const { Route: DetailRoute } = await import('./textos.$textId.index');
const { startWordDelivery } = await import('@/shared/words/word-delivery');

const TEXT_ID = '019f0000-0000-7000-8000-00000000aaaa';
const USER_ID = '019f0000-0000-7000-8000-00000000cccc';
let rig: Rig;

function sentence(n: number, overrides: Partial<StudySentence> = {}): StudySentence {
  return {
    id: `019f0000-0000-7000-8000-0000000b${String(n).padStart(4, '0')}`,
    original: `Original ${n}`,
    endsParagraph: false,
    translation: `Tradução ${n}`,
    note: '',
    startMs: (n - 1) * 2000,
    endMs: n * 2000,
    inCards: false,
    ...overrides,
  };
}

function variant(n: number, overrides: Partial<StudyVariant> = {}): StudyVariant {
  return {
    id: variantId(n),
    label: `Variante ${n}`,
    audioFileId: `arquivo-${n}`,
    audioDurationMs: 24_000,
    savedPosition: null,
    sentences: [sentence(1), sentence(2), sentence(3)],
    ...overrides,
  };
}

function study(overrides: Partial<StudyText> = {}): StudyText {
  return {
    id: TEXT_ID,
    number: 2,
    title: 'A Rainy Saturday',
    sourceUrl: 'https://www.exemplo.com/artigo',
    language: 'en',
    translationLanguage: 'pt-BR',
    phase: 'new',
    notes: '',
    tags: ['exemplo', 'casa'],
    archived: false,
    listens: { total: 0, byPhase: [] },
    createdAt: '2026-12-01T09:00:00.000Z',
    phaseChanges: [],
    defaultPlaybackRate: 1,
    timezone: 'America/Recife',
    variants: [variant(1)],
    ...overrides,
  };
}

const found = (text: StudyText): StudyTextResult => ({ status: 'found', text });

async function renderAt(url: string, first?: StudyTextResult | Promise<StudyTextResult>) {
  if (first !== undefined) server.getStudyText.mockImplementationOnce(() => first);
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const root = createRootRoute({ component: Outlet });
  const detail = createRoute({
    ...(DetailRoute.options as object),
    getParentRoute: () => root,
    path: '/textos/$textId',
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      detail,
      createRoute({ getParentRoute: () => root, path: '/textos', component: () => <p>Lista de textos</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/editar', component: () => <p>Cadastro</p> }),
      createRoute({
        getParentRoute: () => root,
        path: '/textos/$textId/desvendar',
        component: () => <p>Desvendar</p>,
      }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/praticar', component: () => <p>Praticar</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient, user: { id: USER_ID } },
  } as never);
  await router.load();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, queryClient, ...view };
}

const base = `/textos/${TEXT_ID}`;
const href = (name: string | RegExp) => screen.getByRole('link', { name }).getAttribute('href') ?? '';
const search = (url: string) => Object.fromEntries(new URL(url, 'http://x').searchParams);

beforeEach(() => {
  server.getStudyText.mockReset();
  server.changeStudyPhase.mockReset();
  words.getTextWords.mockReset();
  // Sem palavra nenhuma, o bloco de vocabulário não aparece.
  words.getTextWords.mockResolvedValue({ status: 'found', language: 'en', words: [] });
  words.applyWordOp.mockReset();
  words.applyWordOp.mockResolvedValue({ status: 'applied' });
  resetWordQueue();
  localStorage.clear();
  rig = createRig([1, 2].map((n) => audio(variantId(n), { textId: TEXT_ID })));
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
});
afterEach(() => {
  cleanup();
  resetPlayer();
  // Solta o envio (ele lembra a conta) antes de jogar a fila fora.
  startWordDelivery(USER_ID)();
  resetWordQueue();
});

const stat = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;

describe('C-13 e C-17: Praticar e o contador de escutas no Detalhe', () => {
  it('"Praticar" abre a variante que está na tela, e a primeira sem `variante` na URL', async () => {
    server.getStudyText.mockResolvedValue(found(study({ variants: [variant(1), variant(2)] })));
    const second = variantId(2);
    const { router, unmount } = await renderAt(`${base}?variante=${second}`);
    expect(href('Praticar')).toBe(`${base}/praticar?variante=${second}`);
    await userEvent.click(screen.getByRole('link', { name: 'Praticar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`${base}/praticar`));
    expect(router.state.location.search).toEqual({ variante: second });
    unmount();
    await renderAt(base);
    expect(href('Praticar')).toBe(`${base}/praticar`);
  });

  it('sem áudio: "Praticar" desligado, com o motivo ligado a ele, e não leva a lugar nenhum', async () => {
    const noAudio = variant(1, { audioFileId: null, audioDurationMs: null });
    server.getStudyText.mockResolvedValue(found(study({ variants: [noAudio] })));
    const { router } = await renderAt(base);
    const why = screen.getByText('Para praticar ou dominar, envie o áudio.');
    for (const name of ['Praticar', 'Dominar']) {
      const button = screen.getByRole('button', { name });
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.getAttribute('aria-describedby')).toBe(why.id);
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    await userEvent.click(screen.getByRole('button', { name: 'Praticar' }));
    expect(router.state.location.pathname).toBe(base);
  });

  it('com áudio na variante aberta e sem na outra, o botão acompanha a aba', async () => {
    const noAudio = variant(2, { audioFileId: null, audioDurationMs: null });
    server.getStudyText.mockResolvedValue(found(study({ variants: [variant(1), noAudio] })));
    await renderAt(base);
    expect(screen.getByRole('link', { name: 'Praticar' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Variante 2/ }));
    expect(await screen.findByRole('button', { name: 'Praticar' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Praticar' })).toBeNull();
  });

  it('zero escutas diz "0" e "escutas"; uma diz "escuta"; o total vem do servidor', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    await renderAt(base);
    expect(stat('escutas')).toBe('0');
    cleanup();
    server.getStudyText.mockResolvedValue(
      found(study({ listens: { total: 1, byPhase: [{ phase: 'new', count: 1 }] } })),
    );
    await renderAt(base);
    expect(stat('escuta')).toBe('1');
    cleanup();
    server.getStudyText.mockResolvedValue(
      found(study({ listens: { total: 23, byPhase: [{ phase: 'new', count: 23 }] } })),
    );
    await renderAt(base);
    expect(stat('escutas')).toBe('23');
  });

  it('a divisão por fase só aparece com duas fases ou mais', async () => {
    const one = { total: 23, byPhase: [{ phase: 'new' as const, count: 23 }] };
    server.getStudyText.mockResolvedValue(found(study({ listens: one })));
    await renderAt(base);
    expect(screen.queryByText(/Novo: 23/)).toBeNull();
    cleanup();
    const two = {
      total: 64,
      byPhase: [
        { phase: 'practicing' as const, count: 23 },
        { phase: 'mastering' as const, count: 41 },
      ],
    };
    server.getStudyText.mockResolvedValue(found(study({ listens: two })));
    await renderAt(base);
    expect(screen.getByText('Praticar: 23 · Dominar: 41')).toBeTruthy();
    expect(stat('escutas')).toBe('64');
  });

  describe('escuta entregue com a tela aberta', () => {
    beforeEach(() => {
      window.localStorage.clear();
      resetListenQueue();
    });
    afterEach(() => resetListenQueue());

    it('o contador sobe na hora, e quando o servidor confirma a consulta do texto é buscada de novo', async () => {
      const send = deferred<{ status: 'recorded' }>();
      configureListenQueue(() => send.promise);
      getListenQueue()?.signIn('usuario-1');
      server.getStudyText.mockResolvedValue(
        found(study({ listens: { total: 5, byPhase: [{ phase: 'new', count: 5 }] } })),
      );
      await renderAt(base);
      expect(stat('escutas')).toBe('5');
      const calls = server.getStudyText.mock.calls.length;
      server.getStudyText.mockResolvedValue(
        found(study({ listens: { total: 6, byPhase: [{ phase: 'new', count: 6 }] } })),
      );

      act(() => {
        getListenQueue()?.enqueue({ textId: TEXT_ID, variantId: variantId(1) });
      });
      expect(stat('escutas')).toBe('6');
      expect(server.getStudyText.mock.calls.length).toBe(calls);

      await act(async () => {
        send.resolve({ status: 'recorded' });
        await settle();
      });
      await waitFor(() => expect(server.getStudyText.mock.calls.length).toBe(calls + 1));
      await waitFor(() => expect(stat('escutas')).toBe('6'));
    });

    it('escuta de outro texto não busca este de novo', async () => {
      configureListenQueue(async () => ({ status: 'recorded' }));
      getListenQueue()?.signIn('usuario-1');
      server.getStudyText.mockResolvedValue(found(study()));
      await renderAt(base);
      const calls = server.getStudyText.mock.calls.length;
      await act(async () => {
        getListenQueue()?.enqueue({ textId: '019f0000-0000-7000-8000-00000000bbbb', variantId: variantId(1) });
        await settle();
      });
      expect(server.getStudyText.mock.calls.length).toBe(calls);
    });
  });
});

describe('C-04: cada estado do protótipo', () => {
  it('texto novo: "Começar a desvendar" é botão (grava e abre o Desvendar), sem "Mudar de fase" e com os outros dois modos', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    server.changeStudyPhase.mockResolvedValue({ status: 'recorded' });
    const { router } = await renderAt(base);
    expect(screen.getByRole('heading', { level: 1, name: 'A Rainy Saturday' })).toBeTruthy();
    expect(screen.getByText('Novo')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /desvendar/i })).toBeNull();
    expect(href('Praticar')).toBe(`${base}/praticar`);
    expect(href('Dominar')).toBe(`${base}/dominar`);
    expect(screen.queryByRole('button', { name: 'Mudar de fase' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Começar a desvendar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`${base}/desvendar`));
    expect(server.changeStudyPhase).toHaveBeenCalledTimes(1);
    expect(server.changeStudyPhase.mock.calls[0]?.[0].data).toMatchObject({
      textId: TEXT_ID,
      fromPhase: 'new',
      toPhase: 'unraveling',
      selfAssessment: null,
    });
  });

  it.each([
    ['unraveling', 'Desvendando', 'Continuar desvendando', 'desvendar', ['Praticar', 'Dominar']],
    ['practicing', 'Praticando', 'Continuar praticando', 'praticar', ['Desvendar', 'Dominar']],
    ['mastering', 'Dominando', 'Continuar dominando', 'dominar', ['Desvendar', 'Praticar']],
    ['done', 'Concluído', 'Ouvir no Dominar', 'dominar', ['Desvendar', 'Praticar']],
  ] as const)(
    'fase %s: selo "%s", ação principal "%s" e os outros dois modos, com "Mudar de fase"',
    async (phase, label, action, route, others) => {
      server.getStudyText.mockResolvedValue(found(study({ phase })));
      await renderAt(base);
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
      expect(href(action)).toBe(`${base}/${route}`);
      const card = within(screen.getByRole('region', { name: 'Fase do texto' }));
      const modeLinks = card.getAllByRole('link').map((link) => link.textContent);
      expect(modeLinks).toEqual([action, ...others]);
      expect(card.getByRole('button', { name: 'Mudar de fase' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Começar a desvendar' })).toBeNull();
    },
  );

  it('a trilha marca a fase atual e as anteriores como feitas', async () => {
    server.getStudyText.mockResolvedValue(found(study({ phase: 'practicing' })));
    await renderAt(base);
    const steps = within(screen.getByRole('list', { name: 'Fases do estudo' })).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual(['Desvendar (feito)', 'Praticar', 'Dominar', 'Concluído']);
    expect(steps[1]?.getAttribute('aria-current')).toBe('step');
  });

  it('sem frases: a ação principal vira "Adicionar frases", para a variante aberta', async () => {
    const second = variant(2, { sentences: [], audioFileId: null, audioDurationMs: null });
    server.getStudyText.mockResolvedValue(found(study({ variants: [variant(1), second] })));
    await renderAt(`${base}?variante=${second.id}`);
    expect(screen.getByText('Este texto ainda não tem frases.')).toBeTruthy();
    const link = href('Adicionar frases');
    expect(link).toContain('/editar');
    expect(search(link)).toEqual({ variante: second.id });
    expect(screen.queryByRole('link', { name: /desvendar/i })).toBeNull();
    expect(screen.queryByText('de áudio')).toBeNull();
    expect(screen.queryByRole('heading', { name: /Frases/ })).toBeNull();
  });

  it('sem áudio: dá para desvendar lendo, e o atalho leva ao passo do áudio; as frases não são botões', async () => {
    const noAudio = variant(1, {
      audioFileId: null,
      audioDurationMs: null,
      sentences: [sentence(1, { startMs: null, endMs: null }), sentence(2, { startMs: null, endMs: null })],
    });
    server.getStudyText.mockResolvedValue(found(study({ variants: [noAudio] })));
    await renderAt(base);
    expect(screen.getByText('Falta o áudio.')).toBeTruthy();
    expect(href('Enviar áudio')).toBe(`${base}/editar?passo=3`);
    expect(screen.getByRole('button', { name: 'Começar a desvendar' })).toBeTruthy();
    // Os botões são só o "Começar", os dois modos desligados e o dos cards: nenhuma frase é botão.
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Começar a desvendar',
      'Praticar',
      'Dominar',
      'Adicionar todas',
    ]);
    expect(screen.getByText('–')).toBeTruthy();
  });

  it('marcação pela metade: diz quantas faltam, o atalho abre a marcação, e a frase sem tempo não é botão', async () => {
    const partial = variant(1, {
      sentences: [
        sentence(1),
        sentence(2, { startMs: null, endMs: null }),
        sentence(3, { startMs: null, endMs: null }),
      ],
    });
    server.getStudyText.mockResolvedValue(found(study({ variants: [partial] })));
    await renderAt(base);
    expect(screen.getByText('Falta marcar 2 de 3 frases.')).toBeTruthy();
    expect(search(href('Marcar frases'))).toEqual({ passo: '3', modo: 'marcar' });
    expect(screen.getByRole('button', { name: 'Começar a desvendar' })).toBeTruthy();
    // "Praticar" e "Dominar" são links nesta variante (tem áudio); só o "Começar", a frase marcada e o "Adicionar todas" são botões.
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.getAllByText('sem tempo')).toHaveLength(2);
  });

  it('uma variante: sem abas. Quatro: abas com o que falta em cada outra, nome longo inteiro', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    await renderAt(base);
    expect(screen.queryByRole('group', { name: 'Variante' })).toBeNull();
    cleanup();

    const long = 'Versão lenta gravada para iniciantes';
    const variants = [
      variant(1),
      variant(2, { sentences: [sentence(1), sentence(2, { startMs: null, endMs: null })] }),
      variant(3, { label: long, audioFileId: null, audioDurationMs: null }),
      variant(4, { sentences: [] }),
    ];
    server.getStudyText.mockResolvedValue(found(study({ variants })));
    await renderAt(base);
    const group = screen.getByRole('group', { name: 'Variante' });
    const tabs = within(group).getAllByRole('button');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Variante 1',
      'Variante 2falta marcação',
      `${long}falta áudio`,
      'Variante 4sem frases',
    ]);
    expect(tabs[0]?.getAttribute('aria-pressed')).toBe('true');
  });

  it('arquivado abre e diz "arquivado"; sem notas o bloco não aparece; notas abrem no lugar', async () => {
    server.getStudyText.mockResolvedValue(found(study({ archived: true })));
    await renderAt(base);
    expect(screen.getByText(/· arquivado/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Notas do texto/ })).toBeNull();
    cleanup();

    server.getStudyText.mockResolvedValue(found(study({ notes: '# Foco\n\nUm **ponto**.' })));
    await renderAt(base);
    const toggle = screen.getByRole('button', { name: /Notas do texto/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const body = document.getElementById(toggle.getAttribute('aria-controls') ?? '') as HTMLElement;
    expect(body.hasAttribute('inert')).toBe(true);
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(body.hasAttribute('inert')).toBe(false);
    expect(within(body).getByRole('heading', { level: 2, name: 'Foco' })).toBeTruthy();
    await userEvent.click(toggle);
    expect(body.hasAttribute('inert')).toBe(true);
  });

  it('a ordem dos títulos da página não pula nível, com notas que começam em `##`', async () => {
    server.getStudyText.mockResolvedValue(
      found(study({ notes: '## Sobre o texto\n\nUm.\n\n# Foco\n\n## Fundo\n\nDois.' })),
    );
    await renderAt(base);
    await userEvent.click(screen.getByRole('button', { name: /Notas do texto/ }));
    const levels = screen.getAllByRole('heading').map((heading) => Number(heading.tagName.slice(1)));
    expect(levels[0]).toBe(1);
    expect(levels.length).toBeGreaterThan(3);
    levels.forEach((level, index) => {
      if (index > 0) expect(level).toBeLessThanOrEqual((levels[index - 1] ?? 0) + 1);
    });
  });

  it('número, idiomas, fonte em outra aba, tags e o idioma de cada texto em `lang`', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    await renderAt(base);
    expect(screen.getByText(/#002 · Inglês → Português/)).toBeTruthy();
    const source = screen.getByRole('link', { name: /exemplo\.com/ });
    expect(source.getAttribute('href')).toBe('https://www.exemplo.com/artigo');
    expect(source.getAttribute('target')).toBe('_blank');
    expect(source.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText('casa')).toBeTruthy();
    expect(screen.getByText('Original 1').getAttribute('lang')).toBe('en');
    expect(screen.getByText('Tradução 1').getAttribute('lang')).toBe('pt-BR');
    expect(screen.getByRole('heading', { level: 1 }).getAttribute('lang')).toBe('en');
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'texto sem endereço'])(
    'fonte que não é http(s) (%s) não vira link nem aparece',
    async (sourceUrl) => {
      server.getStudyText.mockResolvedValue(found(study({ sourceUrl })));
      const { container } = await renderAt(base);
      await screen.findByRole('heading', { level: 1 });
      expect(container.querySelector('a[target="_blank"]')).toBeNull();
      expect(container.innerHTML).not.toContain('javascript:');
    },
  );

  it('os números vêm depois do rótulo na ordem do documento (dt antes de dd)', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    const { container } = await renderAt(base);
    await screen.findByRole('heading', { level: 1 });
    const terms = [...container.querySelectorAll('dl dt')];
    expect(terms.map((term) => term.textContent)).toEqual(['escutas', 'frases', 'de áudio']);
    for (const term of terms) expect(term.nextElementSibling?.tagName).toBe('DD');
  });

  it('a lista traz original, tradução, o ponto de "tem nota" e o tempo; só tem nota quem tem', async () => {
    const withNote = variant(1, { sentences: [sentence(1, { note: 'Uma nota' }), sentence(2, { translation: '' })] });
    server.getStudyText.mockResolvedValue(found(study({ variants: [withNote] })));
    await renderAt(base);
    expect(screen.getAllByRole('img', { name: 'tem nota' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Original 1.*0:00\.0/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Original 2.*0:02\.0/ }).textContent).not.toContain('Tradução 2');
    expect(screen.getByText('Frases · 2')).toBeTruthy();
  });

  it('axe sem violações (estrutura; o contraste fica para as capturas)', async () => {
    server.getStudyText.mockResolvedValue(
      found(study({ notes: '# Foco\n\n- um\n- dois', variants: [variant(1), variant(2)] })),
    );
    const { container } = await renderAt(base);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('C-07: a variante na URL', () => {
  const two = () =>
    study({ variants: [variant(1), variant(2, { sentences: [sentence(1, { original: 'Só da segunda' })] })] });

  it('abre a variante do link; trocar de aba escreve o id (a primeira, nada) sem empilhar e sem buscar de novo', async () => {
    server.getStudyText.mockResolvedValue(found(two()));
    const { router } = await renderAt(`${base}?variante=${variantId(2)}`);
    expect(screen.getByText('Só da segunda')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Variante 2' }).getAttribute('aria-pressed')).toBe('true');
    const calls = server.getStudyText.mock.calls.length;
    const length = router.history.length;
    await userEvent.click(screen.getByRole('button', { name: 'Variante 1' }));
    expect(screen.getByText('Original 1')).toBeTruthy();
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    await userEvent.click(screen.getByRole('button', { name: 'Variante 2' }));
    await waitFor(() => expect(router.state.location.search).toEqual({ variante: variantId(2) }));
    expect(router.history.length).toBe(length);
    expect(server.getStudyText.mock.calls.length).toBe(calls);
  });

  it.each([
    ['um valor estranho', 'lixo'],
    ['uma variante apagada', variantId(9)],
    ['a primeira escrita por extenso', variantId(1)],
  ])('%s abre a primeira variante e a URL deixa de ter o parâmetro', async (_name, raw) => {
    server.getStudyText.mockResolvedValue(found(two()));
    const { router } = await renderAt(`${base}?variante=${raw}`);
    expect(screen.getByRole('button', { name: 'Variante 1' }).getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  it('parâmetro de outro tipo nunca derruba a tela', async () => {
    server.getStudyText.mockResolvedValue(found(two()));
    await renderAt(`${base}?variante=%5B1%2C2%5D`);
    expect(screen.getByRole('heading', { level: 1, name: 'A Rainy Saturday' })).toBeTruthy();
  });

  it('trocar de variante não toca nada', async () => {
    server.getStudyText.mockResolvedValue(found(two()));
    await renderAt(base);
    await userEvent.click(screen.getByRole('button', { name: 'Variante 2' }));
    await settle();
    expect(rig.fetchPlayable).not.toHaveBeenCalled();
    expect(getPlayer()?.getSnapshot().status).toBe('empty');
  });
});

describe('C-06: tocar numa frase ouve só ela', () => {
  async function open() {
    server.getStudyText.mockResolvedValue(found(study()));
    await renderAt(base);
  }
  const row = (n: number) => screen.getByRole('button', { name: new RegExp(`^Original ${n}`) });

  it('toca o trecho da frase, do início ao fim dela, e a marca como tocando', async () => {
    await open();
    await act(async () => {
      row(2).click();
      await settle();
    });
    rig.element.loaded();
    expect(rig.element.currentTime).toBe(2);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ variantId: variantId(1), clip: true });
    rig.element.startPlayback();
    await act(settle);
    expect(row(2).className).toContain('bg-highlight-soft');
    expect(row(1).className).not.toContain('bg-highlight-soft');
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(1);
    // Passou do fim do trecho: para, e a marca some.
    rig.element.currentTime = 4.1;
    rig.fireTimeouts();
    rig.runFrame();
    await act(settle);
    expect(getPlayer()?.getSnapshot().clip).toBe(false);
    expect(row(2).className).not.toContain('bg-highlight-soft');
  });

  it('com a primeira resposta pendente, tocar em outra faz só a segunda soar', async () => {
    await open();
    const slow = rig.hold();
    await act(async () => {
      row(1).click();
      await settle();
    });
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'loading', clip: true });
    await act(async () => {
      row(3).click();
      await settle();
    });
    // A primeira resposta ainda não chegou; ao chegar, só o pedido de agora toca.
    expect(rig.element.playCalls).toBe(0);
    await act(async () => {
      slow.release([audio(variantId(1), { textId: TEXT_ID })]);
      await settle();
    });
    rig.element.loaded();
    expect(rig.element.playCalls).toBe(1);
    expect(rig.element.currentTime).toBe(4);
    rig.element.startPlayback();
    await act(settle);
    expect(row(3).className).toContain('bg-highlight-soft');
    expect(row(1).className).not.toContain('bg-highlight-soft');
  });

  it('se não tocou: aviso, o resto da tela continua e "Tentar de novo" toca a frase', async () => {
    await open();
    rig.failNextFetch();
    await act(async () => {
      row(2).click();
      await settle();
    });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível tocar. Confira a conexão.');
    expect(row(1)).toBeTruthy();
    await act(async () => {
      within(alert).getByRole('button', { name: 'Tentar de novo' }).click();
      await settle();
    });
    rig.element.loaded();
    rig.element.startPlayback();
    await act(settle);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(rig.element.currentTime).toBe(2);
    expect(document.activeElement).toBe(row(2));
  });
});

describe('C-06: áudio apagado', () => {
  it('tocar numa frase cujo áudio não existe mais mostra o aviso, sem "Tentar de novo"', async () => {
    rig = createRig([]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    server.getStudyText.mockResolvedValue(found(study()));
    await renderAt(base);
    await act(async () => {
      screen.getByRole('button', { name: /^Original 2/ }).click();
      await settle();
    });
    expect(getPlayer()?.getSnapshot().status).toBe('missing');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Este áudio não existe mais.');
    expect(within(alert).queryByRole('button')).toBeNull();
  });
});

describe('C-20: o texto falhando, demorando e não encontrado', () => {
  it('demorando: a tela de carregando, nunca vazia; ao chegar, o texto', async () => {
    const slow = deferred<StudyTextResult>();
    server.getStudyText.mockReturnValueOnce(slow.promise);
    const queryClient = new QueryClient();
    const root = createRootRoute({ component: Outlet });
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({
          ...(DetailRoute.options as object),
          getParentRoute: () => root,
          path: '/textos/$textId',
        } as never),
      ]),
      history: createMemoryHistory({ initialEntries: [base] }),
      context: { queryClient, user: { id: USER_ID } },
      defaultPendingMs: 0,
    } as never);
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('status', { name: 'Carregando o texto' })).toBeTruthy();
    await act(async () => slow.resolve(found(study())));
    expect(await screen.findByRole('heading', { level: 1, name: 'A Rainy Saturday' })).toBeTruthy();
    expect(screen.queryByRole('status', { name: 'Carregando o texto' })).toBeNull();
  });

  it('falhando: aviso, e "Tentar de novo" busca outra vez e mostra o texto', async () => {
    server.getStudyText.mockRejectedValueOnce(new Error('sem rede'));
    server.getStudyText.mockResolvedValue(found(study()));
    await renderAt(base);
    expect(await screen.findByText('Não foi possível carregar o texto')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'A Rainy Saturday' })).toBeTruthy();
    expect(server.getStudyText).toHaveBeenCalledTimes(2);
  });

  it('não encontrado: o aviso e o caminho de volta, sem diferenciar a causa', async () => {
    server.getStudyText.mockResolvedValue({ status: 'not-found' });
    await renderAt(base);
    expect(screen.getByRole('heading', { level: 1, name: 'Texto não encontrado' })).toBeTruthy();
    expect(href('Voltar para Textos')).toBe('/textos');
  });
});

describe('C-10: voltar mostra a versão atual', () => {
  it('salvo na edição, o Detalhe aberto de novo (inclusive pelo Voltar) traz o novo, sem mostrar o velho', async () => {
    server.getStudyText.mockResolvedValue(found(study({ title: 'Título antigo' })));
    const { router } = await renderAt(base);
    expect(screen.getByRole('heading', { level: 1, name: 'Título antigo' })).toBeTruthy();
    await act(async () => {
      await router.navigate({ to: '/textos/$textId/editar', params: { textId: TEXT_ID } } as never);
    });
    expect(screen.getByText('Cadastro')).toBeTruthy();
    // A edição salvou: o servidor já tem o título novo.
    server.getStudyText.mockResolvedValue(found(study({ title: 'Título novo' })));
    await act(async () => {
      router.history.back();
      await settle();
    });
    await waitFor(() => expect(screen.queryByText('Cadastro')).toBeNull());
    // Logo ao chegar, e não só depois de uma atualização por trás: nada do título antigo aparece.
    expect(screen.queryByText('Título antigo')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Título novo' })).toBeTruthy();
  });
});

describe('C-09: "Textos" no topo', () => {
  it('veio da lista: volta uma entrada, com a busca e os filtros que ela tinha', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    const { router } = await renderAt('/textos?busca=chuva&fase=novo');
    await act(async () => {
      await router.navigate({ to: '/textos/$textId', params: { textId: TEXT_ID }, state: { fromList: true } } as never);
    });
    await userEvent.click(await screen.findByRole('link', { name: 'Textos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/textos'));
    expect(router.state.location.search).toEqual({ busca: 'chuva', fase: 'novo' });
  });

  it('o link para o Desvendar leva a origem junto', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    const { router } = await renderAt('/textos?busca=chuva');
    await act(async () => {
      await router.navigate({ to: '/textos/$textId', params: { textId: TEXT_ID }, state: { fromList: true } } as never);
    });
    server.changeStudyPhase.mockResolvedValue({ status: 'recorded' });
    await userEvent.click(await screen.findByRole('button', { name: 'Começar a desvendar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`${base}/desvendar`));
    expect(router.state.location.state).toMatchObject({ fromList: true, listHops: 1 });
  });

  it('depois de ir ao Desvendar e voltar, "Textos" pula as entradas empilhadas e chega à lista com os filtros', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    const { router } = await renderAt('/textos?busca=chuva');
    await act(async () => {
      await router.navigate({ to: '/textos/$textId', params: { textId: TEXT_ID }, state: { fromList: true } } as never);
      await router.navigate({
        to: '/textos/$textId/desvendar',
        params: { textId: TEXT_ID },
        state: { fromList: true, listHops: 1 },
      } as never);
      await router.navigate({
        to: '/textos/$textId',
        params: { textId: TEXT_ID },
        state: { fromList: true, listHops: 2 },
      } as never);
    });
    await userEvent.click(await screen.findByRole('link', { name: 'Textos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/textos'));
    expect(router.state.location.search).toEqual({ busca: 'chuva' });
  });

  it('por link direto, abre a lista sem filtros', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    const { router } = await renderAt(base);
    expect(href('Textos')).toBe('/textos');
    await userEvent.click(screen.getByRole('link', { name: 'Textos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/textos'));
    expect(router.state.location.search).toEqual({});
  });

  it('aberto de outro lugar (sem vir da lista), mesmo com filtros antes na história, abre a lista limpa', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    const { router } = await renderAt('/textos?busca=chuva');
    await act(async () => {
      await router.navigate({ to: '/textos/$textId', params: { textId: TEXT_ID } } as never);
    });
    await userEvent.click(await screen.findByRole('link', { name: 'Textos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/textos'));
    expect(router.state.location.search).toEqual({});
  });

  it('trocar de variante mantém a origem: "Textos" ainda volta à lista com os filtros', async () => {
    server.getStudyText.mockResolvedValue(found(study({ variants: [variant(1), variant(2)] })));
    const { router } = await renderAt('/textos?busca=chuva');
    await act(async () => {
      await router.navigate({ to: '/textos/$textId', params: { textId: TEXT_ID }, state: { fromList: true } } as never);
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Variante 2' }));
    await waitFor(() => expect(router.state.location.search).toEqual({ variante: variantId(2) }));
    await userEvent.click(screen.getByRole('link', { name: 'Textos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/textos'));
    expect(router.state.location.search).toEqual({ busca: 'chuva' });
  });

  it('corrigir uma variante estranha também mantém a origem: "Textos" volta à lista com os filtros', async () => {
    server.getStudyText.mockResolvedValue(found(study({ variants: [variant(1), variant(2)] })));
    const { router } = await renderAt('/textos?busca=chuva');
    await act(async () => {
      await router.navigate({
        to: '/textos/$textId',
        params: { textId: TEXT_ID },
        search: { variante: 'lixo' },
        state: { fromList: true },
      } as never);
    });
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    await userEvent.click(screen.getByRole('link', { name: 'Textos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/textos'));
    expect(router.state.location.search).toEqual({ busca: 'chuva' });
  });
});

describe('C-05, C-07 e C-08: mudar de fase pelo painel', () => {
  const openPanel = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Mudar de fase' }));
    return within(await screen.findByRole('dialog', { name: 'Mudar de fase' }));
  };
  const sent = () => server.changeStudyPhase.mock.calls.map((call) => call[0].data);

  it('de Praticar abre com Dominar marcada, pergunta "lendo e ouvindo" e o botão espera a avaliação, com o motivo', async () => {
    server.getStudyText.mockResolvedValue(found(study({ phase: 'practicing' })));
    await renderAt(base);
    const panel = await openPanel();
    expect(panel.getByRole('button', { name: 'Dominar' }).getAttribute('aria-pressed')).toBe('true');
    expect(panel.getByRole('button', { name: 'Desvendar' }).getAttribute('aria-pressed')).toBe('false');
    expect(panel.getByRole('button', { name: 'Concluído' }).getAttribute('aria-pressed')).toBe('false');
    // A fase atual e "Novo" não são destino.
    expect(panel.queryByRole('button', { name: 'Praticar' })).toBeNull();
    expect(panel.getByRole('heading', { name: 'Quanto você entende lendo e ouvindo?' })).toBeTruthy();
    expect(panel.getAllByRole('radio').map((radio) => (radio as HTMLInputElement).checked)).toEqual([
      false,
      false,
      false,
    ]);
    const submit = panel.getByRole('button', { name: 'Mudar para Dominar' });
    expect(submit.getAttribute('aria-disabled')).toBe('true');
    expect(submit.getAttribute('aria-describedby')).toBe(panel.getByText('Escolha quanto você entende.').id);
    await userEvent.click(submit);
    expect(server.changeStudyPhase).not.toHaveBeenCalled();
    expect(panel.queryByText(/As escutas continuam/)).toBeNull();
  });

  it('grava com a avaliação, fecha, devolve o foco ao link e a tela mostra fase, ação e histórico novos sem recarregar', async () => {
    server.getStudyText.mockResolvedValueOnce(found(study({ phase: 'practicing' })));
    const { queryClient } = await renderAt(base);
    server.changeStudyPhase.mockImplementationOnce(async () => {
      server.getStudyText.mockResolvedValue(
        found(
          study({
            phase: 'mastering',
            phaseChanges: [
              {
                id: 'x',
                fromPhase: 'practicing',
                toPhase: 'mastering',
                selfAssessment: 80,
                changedAt: '2026-12-05T15:00:00.000Z',
              },
            ],
          }),
        ),
      );
      return { status: 'recorded' };
    });
    const panel = await openPanel();
    await userEvent.click(panel.getByRole('radio', { name: /80%/ }));
    await userEvent.click(panel.getByRole('button', { name: 'Mudar para Dominar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({
      textId: TEXT_ID,
      fromPhase: 'practicing',
      toPhase: 'mastering',
      selfAssessment: 80,
    });
    expect(await screen.findByRole('link', { name: 'Continuar dominando' })).toBeTruthy();
    expect(screen.getAllByText('Dominando').length).toBeGreaterThan(0);
    const history = within(screen.getByRole('region', { name: 'Histórico' }));
    expect(history.getByText(/entendimento 80%/)).toBeTruthy();
    expect(history.getByText('Cadastrado')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Mudar de fase' }));
    // A raiz do texto foi invalidada: a leitura de estudo foi refeita.
    expect(queryClient.getQueryState(['text', TEXT_ID, 'study'])?.isInvalidated).toBe(false);
    expect(server.getStudyText).toHaveBeenCalledTimes(2);
  });

  it('voltar de fase também pede a avaliação, pergunta "só ouvindo" e diz que as escutas continuam', async () => {
    server.getStudyText.mockResolvedValue(found(study({ phase: 'mastering' })));
    server.changeStudyPhase.mockResolvedValue({ status: 'recorded' });
    await renderAt(base);
    const panel = await openPanel();
    expect(panel.getByRole('heading', { name: 'Quanto você entende só ouvindo?' })).toBeTruthy();
    await userEvent.click(panel.getByRole('button', { name: 'Praticar' }));
    const submit = panel.getByRole('button', { name: 'Voltar para Praticar' });
    expect(submit.getAttribute('aria-disabled')).toBe('true');
    expect(panel.getByText(/As escutas continuam/)).toBeTruthy();
    await userEvent.click(panel.getByRole('radio', { name: /60%/ }));
    await userEvent.click(submit);
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({ fromPhase: 'mastering', toPhase: 'practicing', selfAssessment: 60 });
  });

  it('de Concluído nada vem marcado: o botão diz "Mudar de fase" e pede a fase e a avaliação', async () => {
    server.getStudyText.mockResolvedValue(found(study({ phase: 'done' })));
    server.changeStudyPhase.mockResolvedValue({ status: 'recorded' });
    await renderAt(base);
    const panel = await openPanel();
    for (const name of ['Desvendar', 'Praticar', 'Dominar']) {
      expect(panel.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('false');
    }
    expect(panel.queryByRole('button', { name: 'Concluído' })).toBeNull();
    const submit = panel.getByRole('button', { name: 'Mudar de fase' });
    expect(submit.getAttribute('aria-disabled')).toBe('true');
    expect(panel.getByText('Escolha a fase e quanto você entende.')).toBeTruthy();
    await userEvent.click(panel.getByRole('radio', { name: /95%/ }));
    expect(panel.getByRole('button', { name: 'Mudar de fase' }).getAttribute('aria-disabled')).toBe('true');
    await userEvent.click(panel.getByRole('button', { name: 'Dominar' }));
    await userEvent.click(panel.getByRole('button', { name: 'Voltar para Dominar' }));
    await waitFor(() => expect(sent()).toHaveLength(1));
  });

  it('o destino Concluído diz "Concluir texto"', async () => {
    server.getStudyText.mockResolvedValue(found(study({ phase: 'mastering' })));
    await renderAt(base);
    const panel = await openPanel();
    await userEvent.click(panel.getByRole('button', { name: 'Concluído' }));
    expect(panel.getByRole('button', { name: 'Concluir texto' })).toBeTruthy();
  });

  it('cancelar fecha sem gravar, e reabrir recomeça a escolha', async () => {
    server.getStudyText.mockResolvedValue(found(study({ phase: 'practicing' })));
    await renderAt(base);
    let panel = await openPanel();
    await userEvent.click(panel.getByRole('radio', { name: /80%/ }));
    await userEvent.click(panel.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(server.changeStudyPhase).not.toHaveBeenCalled();
    panel = await openPanel();
    expect(panel.getAllByRole('radio').every((radio) => !(radio as HTMLInputElement).checked)).toBe(true);
  });

  describe('C-07: falha, reenvio e corrida', () => {
    it('a falha mantém o painel e a escolha, e "Tentar de novo" reenvia o mesmo ID e fecha', async () => {
      server.getStudyText.mockResolvedValue(found(study({ phase: 'practicing' })));
      server.changeStudyPhase.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce({ status: 'recorded' });
      await renderAt(base);
      const panel = await openPanel();
      await userEvent.click(panel.getByRole('radio', { name: /80%/ }));
      await userEvent.click(panel.getByRole('button', { name: 'Mudar para Dominar' }));
      expect((await panel.findByRole('alert')).textContent).toContain(
        'Não foi possível mudar a fase. Confira a conexão.',
      );
      expect((panel.getByRole('radio', { name: /80%/ }) as HTMLInputElement).checked).toBe(true);
      expect(panel.getByRole('button', { name: 'Dominar' }).getAttribute('aria-pressed')).toBe('true');
      await userEvent.click(panel.getByRole('button', { name: 'Tentar de novo' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(sent()).toHaveLength(2);
      expect(sent()[1]?.id).toBe(sent()[0]?.id);
    });

    it('escolher outra avaliação depois da falha gera ID novo', async () => {
      server.getStudyText.mockResolvedValue(found(study({ phase: 'practicing' })));
      server.changeStudyPhase.mockRejectedValue(new Error('rede'));
      await renderAt(base);
      const panel = await openPanel();
      await userEvent.click(panel.getByRole('radio', { name: /80%/ }));
      await userEvent.click(panel.getByRole('button', { name: 'Mudar para Dominar' }));
      await panel.findByRole('alert');
      await userEvent.click(panel.getByRole('radio', { name: /95%/ }));
      await userEvent.click(panel.getByRole('button', { name: 'Mudar para Dominar' }));
      await waitFor(() => expect(sent()).toHaveLength(2));
      expect(sent()[1]?.id).not.toBe(sent()[0]?.id);
      expect(sent()[1]?.selfAssessment).toBe(95);
    });

    it('clique duplo envia uma vez só, com a primeira chamada pendente, e o painel não fecha por Esc enquanto grava', async () => {
      server.getStudyText.mockResolvedValue(found(study({ phase: 'practicing' })));
      const first = deferred<{ status: 'recorded' }>();
      server.changeStudyPhase.mockImplementation(() => first.promise);
      await renderAt(base);
      const panel = await openPanel();
      await userEvent.click(panel.getByRole('radio', { name: /80%/ }));
      const submit = panel.getByRole('button', { name: 'Mudar para Dominar' });
      await userEvent.click(submit);
      await userEvent.click(submit);
      await userEvent.keyboard('{Escape}');
      expect(server.changeStudyPhase).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('dialog')).toBeTruthy();
      await act(async () => {
        first.resolve({ status: 'recorded' });
        await settle();
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(server.changeStudyPhase).toHaveBeenCalledTimes(1);
    });

    it('outra aba mudou antes: o painel fecha, o aviso diz isso e a tela mostra a fase atual', async () => {
      server.getStudyText.mockResolvedValueOnce(found(study({ phase: 'unraveling' })));
      await renderAt(base);
      server.changeStudyPhase.mockImplementationOnce(async () => {
        server.getStudyText.mockResolvedValue(found(study({ phase: 'practicing' })));
        return { status: 'conflict', currentPhase: 'practicing' };
      });
      const panel = await openPanel();
      await userEvent.click(panel.getByRole('radio', { name: /80%/ }));
      await userEvent.click(panel.getByRole('button', { name: 'Mudar para Praticar' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect((await screen.findAllByText('A fase mudou em outra aba.')).length).toBeGreaterThan(0);
      expect(await screen.findByRole('link', { name: 'Continuar praticando' })).toBeTruthy();
    });
  });

  describe('"Começar a desvendar" sem rede ou com conflito', () => {
    it('sem rede: fica no Detalhe, avisa com "Tentar de novo", e o reenvio usa o mesmo ID e abre o Desvendar', async () => {
      server.getStudyText.mockResolvedValue(found(study()));
      server.changeStudyPhase.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce({ status: 'recorded' });
      const { router } = await renderAt(base);
      await userEvent.click(screen.getByRole('button', { name: 'Começar a desvendar' }));
      expect((await screen.findAllByText('Não foi possível mudar a fase. Confira a conexão.')).length).toBeGreaterThan(
        0,
      );
      expect(router.state.location.pathname).toBe(base);
      await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      await waitFor(() => expect(router.state.location.pathname).toBe(`${base}/desvendar`));
      expect(sent()).toHaveLength(2);
      expect(sent()[1]?.id).toBe(sent()[0]?.id);
    });

    it('outra aba já mudou: não navega, avisa e o cartão passa a mostrar a fase atual', async () => {
      server.getStudyText.mockResolvedValueOnce(found(study()));
      const { router } = await renderAt(base);
      server.changeStudyPhase.mockImplementationOnce(async () => {
        server.getStudyText.mockResolvedValue(found(study({ phase: 'practicing' })));
        return { status: 'conflict', currentPhase: 'practicing' };
      });
      await userEvent.click(screen.getByRole('button', { name: 'Começar a desvendar' }));
      expect((await screen.findAllByText('A fase mudou em outra aba.')).length).toBeGreaterThan(0);
      expect(router.state.location.pathname).toBe(base);
      expect(await screen.findByRole('link', { name: 'Continuar praticando' })).toBeTruthy();
    });

    it('clique duplo grava uma vez só', async () => {
      server.getStudyText.mockResolvedValue(found(study()));
      const first = deferred<{ status: 'recorded' }>();
      server.changeStudyPhase.mockImplementation(() => first.promise);
      const { router } = await renderAt(base);
      const start = screen.getByRole('button', { name: 'Começar a desvendar' });
      await userEvent.click(start);
      await userEvent.click(start);
      expect(server.changeStudyPhase).toHaveBeenCalledTimes(1);
      await act(async () => {
        first.resolve({ status: 'recorded' });
        await settle();
      });
      await waitFor(() => expect(router.state.location.pathname).toBe(`${base}/desvendar`));
    });
  });

  describe('C-08: contador dividido e histórico', () => {
    it('o histórico vem do mais novo ao mais velho, com "Voltou para", "Desvendar iniciado" e "Cadastrado" por último', async () => {
      const change = (
        id: string,
        from: StudyText['phase'],
        to: StudyText['phase'],
        selfAssessment: 60 | 80 | 95 | null,
        day: number,
      ) => ({
        id,
        fromPhase: from,
        toPhase: to,
        selfAssessment,
        changedAt: `2026-12-0${day}T15:00:00.000Z`,
      });
      server.getStudyText.mockResolvedValue(
        found(
          study({
            phase: 'practicing',
            createdAt: '2026-11-30T15:00:00.000Z',
            phaseChanges: [
              change('4', 'mastering', 'practicing', 60, 5),
              change('3', 'practicing', 'mastering', 80, 4),
              change('2', 'unraveling', 'practicing', 60, 3),
              change('1', 'new', 'unraveling', null, 2),
            ],
          }),
        ),
      );
      await renderAt(base);
      const items = within(screen.getByRole('region', { name: 'Histórico' })).getAllByRole('listitem');
      expect(items.map((item) => item.textContent)).toEqual([
        'Voltou para Praticar · entendimento 60%05 dez',
        'Dominar · entendimento 80%04 dez',
        'Praticar · entendimento 60%03 dez',
        'Desvendar iniciado02 dez',
        'Cadastrado30 nov',
      ]);
    });

    it('C-06: a data usa o fuso salvo em Ajustes, que vem no estudo do texto', async () => {
      const createdAt = '2026-12-06T02:30:00.000Z';
      server.getStudyText.mockResolvedValue(found(study({ createdAt, timezone: 'America/Noronha' })));
      await renderAt(base);
      const items = within(screen.getByRole('region', { name: 'Histórico' })).getAllByRole('listitem');
      expect(items.map((item) => item.textContent)).toEqual(['Cadastrado06 dez']);
    });

    it('C-06: no fuso padrão (Recife) o mesmo instante ainda é o dia anterior', async () => {
      server.getStudyText.mockResolvedValue(found(study({ createdAt: '2026-12-06T02:30:00.000Z' })));
      await renderAt(base);
      const items = within(screen.getByRole('region', { name: 'Histórico' })).getAllByRole('listitem');
      expect(items.map((item) => item.textContent)).toEqual(['Cadastrado05 dez']);
    });

    it('sem mudanças só há "Cadastrado"', async () => {
      server.getStudyText.mockResolvedValue(found(study({ createdAt: '2026-12-01T15:00:00.000Z' })));
      await renderAt(base);
      const items = within(screen.getByRole('region', { name: 'Histórico' })).getAllByRole('listitem');
      expect(items.map((item) => item.textContent)).toEqual(['Cadastrado01 dez']);
    });
  });

  it('axe: o Detalhe com o painel aberto não tem violações', async () => {
    server.getStudyText.mockResolvedValue(found(study({ phase: 'practicing' })));
    await renderAt(base);
    await openPanel();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe('2.1a: linha "Cards" do Detalhe', () => {
  const row = () => screen.getByRole('region', { name: 'Cards' });
  const addAll = () => screen.getByRole('button', { name: 'Adicionar todas' });
  const three = (flags: boolean[], overrides: Partial<StudySentence> = {}) =>
    study({
      variants: [variant(1, { sentences: flags.map((inCards, i) => sentence(i + 1, { inCards, ...overrides })) })],
    });
  // Com chaves: o retorno de um beforeEach vira limpeza, e o mock voltaria a ser chamado depois do teste.
  beforeEach(() => {
    server.addAllCards.mockReset();
  });

  it('C-02: mostra quantas estão nos cards e "Adicionar todas" completa a variante aberta', async () => {
    const user = userEvent.setup();
    server.addAllCards.mockResolvedValue({
      status: 'ok',
      sentenceIds: [1, 2, 3].map((n) => sentence(n).id),
    });
    server.getStudyText.mockResolvedValue({ status: 'found', text: three([true, false, false]) });
    await renderAt(base);
    expect(row().textContent).toContain('1 de 3 frases');
    server.getStudyText.mockResolvedValue({ status: 'found', text: three([true, true, true]) });
    await user.click(addAll());
    expect(server.addAllCards).toHaveBeenCalledWith({ data: { variantId: variantId(1) } });
    await waitFor(() => expect(row().textContent).toContain('todas as 3 frases'));
    expect(screen.queryByRole('button', { name: 'Adicionar todas' })).toBeNull();
    expect(document.activeElement).toBe(row());
  });

  it('C-02: com frases incompletas, diz quantas esperam', async () => {
    server.getStudyText.mockResolvedValue({ status: 'found', text: three([true, true, true], { translation: '' }) });
    await renderAt(base);
    expect(row().textContent).toContain('3 frases · 3 esperam tradução ou marcação');
  });

  it('C-07: sem rede a contagem não muda e o aviso permite tentar de novo', async () => {
    const user = userEvent.setup();
    server.addAllCards.mockRejectedValue(new Error('rede'));
    server.getStudyText.mockResolvedValue({ status: 'found', text: three([false, false, false]) });
    await renderAt(base);
    await user.click(addAll());
    expect(await screen.findByText('Não foi possível adicionar.')).toBeTruthy();
    expect(row().textContent).toContain('0 de 3 frases');
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(server.addAllCards).toHaveBeenCalledTimes(2);
  });
});

describe('2.2 D29: vocabulário no Detalhe', () => {
  const word = (term: string, status: string, extra: Record<string, unknown> = {}) => ({
    term,
    status,
    baseTerm: null,
    meaning: '',
    inText: true,
    texts: 1,
    ...extra,
  });
  // O bloco baixa à parte: até chegar, o lugar dele mostra o carregamento.
  const block = async () => {
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Carregando o vocabulário' })).toBeNull());
    return (await screen.findByRole('heading', { name: 'Vocabulário' })).closest('section');
  };
  const show = async (list: unknown[]) => {
    server.getStudyText.mockResolvedValue(found(study()));
    words.getTextWords.mockResolvedValue({ status: 'found', language: 'en', words: list });
    return renderAt(base);
  };

  it('porcentagem, contagens por status e o atalho das novas; grupo conta um e ignorada fica fora', async () => {
    await show([
      word('a', 'known'),
      word('b', 'known'),
      word('c', 'learning'),
      word('d', 'new'),
      word('e', 'new'),
      word('f', 'new'),
      word('g', 'ignored'),
      word('am', 'known', { baseTerm: 'be' }),
      word('be', 'known', { inText: false }),
      word('is', 'known', { baseTerm: 'be' }),
    ]);
    const text = (await block())?.textContent ?? '';
    // Conhecidas: a, b e o grupo de "be" = 3 de 7.
    expect(text).toContain('42%');
    expect(text).toContain('7 palavras');
    expect(text).toContain('3 conhecidas');
    expect(text).toContain('1 aprendendo');
    expect(text).toContain('3 novas');
    expect(text).toContain('1 ignorada (fora da conta)');
    expect(href('3 novas · revisar triagem')).toBe(`${base}/vocabulario`);
  });

  it('sem novas não há atalho; só ignoradas mostra "—"', async () => {
    await show([word('a', 'ignored'), word('b', 'ignored')]);
    const text = (await block())?.textContent ?? '';
    expect(text).toContain('—');
    expect(text).toContain('0 palavras');
    expect(screen.queryByRole('link', { name: /revisar triagem/ })).toBeNull();
  });

  it.each([
    [0, '0 palavras', '0 conhecidas', '0 novas', '0 ignoradas'],
    [1, '1 palavra', '1 conhecida', '1 nova', '1 ignorada'],
    [2, '2 palavras', '2 conhecidas', '2 novas', '2 ignoradas'],
  ])('as contas concordam em número com %i', async (count, words_, known, fresh, ignored) => {
    // Uma unidade de cada status por `count`; com 0, só a palavra de apoio "aprendendo" para o bloco existir.
    const of = (status: string) => Array.from({ length: count }, (_, index) => word(`${status}${index}`, status));
    const list =
      count === 0 ? [word('x', 'learning', { inText: false })] : [...of('known'), ...of('new'), ...of('ignored')];
    await show(list);
    const text = (await block())?.textContent ?? '';
    // O plural contém o singular: confere a palavra inteira.
    for (const phrase of [known, fresh, ignored]) expect(text).toMatch(new RegExp(`${phrase}(?![a-z])`));
    if (count === 0) expect(text).toContain(words_);
    else expect(text).toContain(count === 1 ? '2 palavras' : '4 palavras');
  });

  it('uma palavra só: "1 palavra" e "1 nova · revisar triagem"', async () => {
    await show([word('a', 'new')]);
    const text = (await block())?.textContent ?? '';
    expect(text).toContain('1 palavra');
    expect(text).not.toContain('1 palavras');
    expect(screen.getByRole('link', { name: '1 nova · revisar triagem' })).toBeTruthy();
  });

  it('tudo decidido, sem novas: números sem atalho', async () => {
    await show([word('a', 'known'), word('b', 'learning')]);
    expect((await block())?.textContent).toContain('2 palavras');
    expect(screen.queryByRole('link', { name: /revisar triagem/ })).toBeNull();
  });

  it('escolha ainda não entregue já vale nos números', async () => {
    words.applyWordOp.mockReturnValue(new Promise(() => {}));
    await show([word('a', 'new'), word('b', 'known')]);
    expect((await block())?.textContent).toContain('50%');
    // O bloco baixa à parte: o efeito que liga a fila roda depois de ele aparecer.
    await act(async () => {});
    act(() => {
      getWordQueue()?.add({
        id: '019f0000-0000-7000-8000-00000000dddd',
        at: new Date().toISOString(),
        source: 'reading',
        language: 'en',
        kind: 'status',
        terms: ['a'],
        status: 'known',
      });
    });
    await waitFor(async () => expect((await block())?.textContent).toContain('100%'));
  });

  it('escolha recusada de vez (vinda da triagem): o bloco avisa e os números voltam ao servidor', async () => {
    words.applyWordOp.mockResolvedValue({ status: 'invalid' });
    await show([word('a', 'new'), word('b', 'known')]);
    await block();
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => {
      getWordQueue()?.add({
        id: '019f0000-0000-7000-8000-00000000dddd',
        at: new Date().toISOString(),
        source: 'triage',
        language: 'en',
        kind: 'status',
        terms: ['a'],
        status: 'known',
      });
    });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Não foi possível salvar. Tente de novo.');
    expect((await block())?.contains(alert)).toBe(true);
    await waitFor(async () => expect((await block())?.textContent).toContain('50%'));
  });

  it('falha ao ler não derruba a tela: avisa e "Tentar de novo" traz os números', async () => {
    server.getStudyText.mockResolvedValue(found(study()));
    words.getTextWords.mockRejectedValue(new Error('rede'));
    await renderAt(base);
    expect((await block())?.textContent).toContain('Não foi possível carregar o vocabulário.');
    expect(screen.getByRole('link', { name: 'Praticar' })).toBeTruthy();
    words.getTextWords.mockResolvedValue({ status: 'found', language: 'en', words: [word('a', 'known')] });
    await userEvent.click(
      screen.getByRole('button', { name: 'Tentar de novo Não foi possível carregar o vocabulário.' }),
    );
    await waitFor(async () => expect((await block())?.textContent).toContain('100%'));
  });
});
