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
import { configurePlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, settle, variantId } from '@/shared/audio/player-test-kit';
import { takeRemovedSentences } from '@/shared/cards/removed-sentences';
import { axeViolations } from '@/shared/lib/test/axe';
import {
  configurePositionQueue,
  getPositionQueue,
  type QueuedPosition,
  resetPositionQueue,
} from '@/shared/listen/position-queue';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';

const server = vi.hoisted(() => ({
  getStudyText: vi.fn(),
  addCards: vi.fn(),
  removeCards: vi.fn(),
  addAllCards: vi.fn(),
}));
vi.mock('@/shared/cards/cards.server', () => server);
vi.mock('@/features/study/study.server', () => server);
// No teste não há o plugin que escolhe o lado do cookie.
vi.mock('@/shared/lib/word-colors-state', () => ({ readWordColors: () => true }));
// As palavras têm testes próprios (`features/study`): aqui o texto não tem nenhuma.
vi.mock('@/shared/words/words.server', () => ({
  getTextWords: vi.fn(async () => ({ status: 'not-found' })),
  getDictionary: vi.fn(),
  applyWordOp: vi.fn(),
}));
const { Route: UnravelRoute } = await import('./textos.$textId.desvendar');

const TEXT_ID = '019f0000-0000-7000-8000-00000000aaaa';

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
    sentences: [1, 2, 3, 4].map((item) => sentence(item)),
    ...overrides,
  };
}

function study(overrides: Partial<StudyText> = {}): StudyText {
  return {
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
    variants: [variant(1)],
    ...overrides,
  };
}

const found = (text: StudyText): StudyTextResult => ({ status: 'found', text });

type CardsState = { cardsOrigin: unknown };

// Como o app: a sessão está no histórico e o card empilha o Desvendar, com a origem no estado.
async function fromCards(url: string, state: CardsState, { load = true } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const root = createRootRoute({ component: Outlet });
  const history = createMemoryHistory({ initialEntries: ['/cards/revisar'] });
  history.push(url, state as never);
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        ...(UnravelRoute.options as object),
        getParentRoute: () => root,
        path: '/textos/$textId/desvendar',
      } as never),
      createRoute({ getParentRoute: () => root, path: '/cards/revisar', component: () => <p>Sessão</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId', component: () => <p>Detalhe</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/editar', component: () => <p>Cadastro</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos', component: () => <p>Lista</p> }),
    ]),
    history,
    context: { queryClient },
  } as never);
  if (load) await router.load();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, ...view };
}

const review = (n: number): CardsState => ({ cardsOrigin: { kind: 'review', sentenceId: sentence(n).id } });
const base = `/textos/${TEXT_ID}/desvendar`;
const CONSULT = 'Aberta pelos cards. O ponto onde você parou no texto não muda.';
const HARD_CONSULT = 'Aberta pelas frases difíceis. O ponto onde você parou no texto não muda.';
const MISSING = 'Esta frase não está mais no texto. O ponto onde você parou não muda.';
const shown = () => screen.getByText(/^Original \d$/, { selector: 'p' }).textContent;
const notice = (text: string) => screen.queryByText(text, { selector: '[aria-hidden]' });
const next = () => screen.getByRole('button', { name: /^(Próxima|Concluir)$/ });
const search = (router: { state: { location: { search: unknown } } }) => router.state.location.search;
// A seta do topo e o botão do aviso têm o mesmo nome.
const backButtons = (name = 'Voltar à revisão') => screen.getAllByRole('button', { name });
const two = () =>
  study({
    variants: [
      variant(1, { sentences: [sentence(1), sentence(2)] }),
      variant(2, { sentences: [sentence(5), sentence(6), sentence(7)] }),
    ],
  });

let sent: QueuedPosition[];
const open = async (text: StudyText, url: string, state: CardsState) => {
  server.getStudyText.mockResolvedValue(found(text));
  return fromCards(url, state);
};

beforeEach(() => {
  server.getStudyText.mockReset();
  server.removeCards.mockReset();
  resetStudyQueue();
  configureStudyQueue(async () => ({ status: 'recorded' }));
  getStudyQueue()?.signIn('usuario-1');
  const rig = createRig([1, 2].map((n) => audio(variantId(n), { textId: TEXT_ID })));
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
  window.localStorage.clear();
  resetPositionQueue();
  sent = [];
  configurePositionQueue(async (item) => {
    sent.push(item);
    return { status: 'recorded' };
  });
  getPositionQueue()?.signIn('usuario-1');
  takeRemovedSentences();
});
afterEach(() => {
  cleanup();
  resetPlayer();
  resetPositionQueue();
});

describe('4.5: a frase do card', () => {
  it('abre na frase do card, não na primeira nem na salva, com o aviso e sem gravar', async () => {
    const saved = { sentenceId: sentence(2).id, seenAt: '2026-12-29T12:00:00.000Z' };
    const { router } = await open(study({ variants: [variant(1, { savedPosition: saved })] }), base, review(3));
    expect(await screen.findByText('Original 3', { selector: 'p' })).toBeTruthy();
    await waitFor(() => expect(search(router)).toEqual({ frase: 3 }));
    expect(notice(CONSULT)).toBeTruthy();
    expect(screen.queryByText(/^Continuando da frase/)).toBeNull();
    await act(() => settle());
    expect(sent).toEqual([]);
    expect(getPositionQueue()?.latest(variantId(1))).toBeNull();
  });

  it('acha a frase movida para outra variante e corrige a variante na URL, nos dois sentidos', async () => {
    const first = await open(two(), `${base}?variante=${variantId(1)}`, review(6));
    expect(await screen.findByText('Original 6', { selector: 'p' })).toBeTruthy();
    await waitFor(() => expect(search(first.router)).toEqual({ variante: variantId(2), frase: 2 }));
    cleanup();
    const back = await open(two(), `${base}?variante=${variantId(2)}`, review(2));
    expect(await screen.findByText('Original 2', { selector: 'p' })).toBeTruthy();
    await waitFor(() => expect(search(back.router)).toEqual({ frase: 2 }));
    expect(notice(CONSULT)).toBeTruthy();
    expect([...takeRemovedSentences()]).toEqual([]);
  });

  it('apagada: primeira frase da variante da URL, com o aviso, que sobrevive a recarregar, e entra nas tiradas', async () => {
    const { router } = await open(two(), `${base}?variante=${variantId(2)}`, review(9));
    expect(await screen.findByText('Original 5', { selector: 'p' })).toBeTruthy();
    await waitFor(() => expect(search(router)).toEqual({ variante: variantId(2), frase: 1 }));
    expect(notice(MISSING)).toBeTruthy();
    expect(notice(CONSULT)).toBeNull();
    expect([...takeRemovedSentences()]).toEqual([sentence(9).id]);
    cleanup();
    await open(two(), `${base}?variante=${variantId(2)}&frase=1`, review(9));
    expect(await screen.findByText(MISSING, { selector: '[aria-hidden]' })).toBeTruthy();
    await act(() => settle());
    expect(sent).toEqual([]);
  });

  it('texto que não existe mais: a frase entra nas tiradas', async () => {
    server.getStudyText.mockResolvedValue({ status: 'not-found' });
    await fromCards(base, review(3));
    expect(await screen.findByText('Texto não encontrado')).toBeTruthy();
    expect([...takeRemovedSentences()]).toEqual([sentence(3).id]);
  });

  it('variante sem frases também mostra o aviso', async () => {
    await open(study({ variants: [variant(1, { sentences: [] })] }), base, review(3));
    expect(await screen.findByText('Este texto ainda não tem frases')).toBeTruthy();
    expect(notice(MISSING)).toBeTruthy();
    expect(backButtons()).toHaveLength(1);
  });
});

describe('4.5: nada muda a posição', () => {
  it('trocar de frase, pela lista e até o fim: aviso fica, origem fica e nada entra na fila', async () => {
    const user = userEvent.setup();
    const { router } = await open(study(), base, review(2));
    await screen.findByText('Original 2', { selector: 'p' });
    await user.click(next());
    await waitFor(() => expect(shown()).toBe('Original 3'));
    expect(notice(CONSULT)).toBeTruthy();
    const list = screen.getByRole('complementary', { name: 'Frases' });
    await user.click(within(list).getByRole('button', { name: /Original 4/ }));
    await waitFor(() => expect(shown()).toBe('Original 4'));
    await user.click(next());
    expect(await screen.findByText('Você chegou ao fim das 4 frases')).toBeTruthy();
    expect(notice(CONSULT)).toBeTruthy();
    expect(router.state.location.state.cardsOrigin?.sentenceId).toBe(sentence(2).id);
    await act(() => settle());
    expect(sent).toEqual([]);
    expect(getPositionQueue()?.latest(variantId(1))).toBeNull();
  });

  it('o seletor de modos guarda a origem e, sem `frase`, volta à frase do card', async () => {
    const user = userEvent.setup();
    const { router } = await open(study(), `${base}?frase=4`, review(2));
    await screen.findByText('Original 4', { selector: 'p' });
    await user.click(screen.getByRole('link', { name: 'Desvendar' }));
    await waitFor(() => expect(shown()).toBe('Original 2'));
    expect(router.state.location.state.cardsOrigin?.sentenceId).toBe(sentence(2).id);
    expect(sent).toEqual([]);
  });

  it.each([
    ['sem origem', { cardsOrigin: undefined }],
    ['com estado estranho', { cardsOrigin: { kind: 'x', sentenceId: sentence(3).id } }],
  ])('%s retoma a posição salva e grava como antes', async (_, state) => {
    const saved = { sentenceId: sentence(2).id, seenAt: '2026-12-29T12:00:00.000Z' };
    await open(study({ variants: [variant(1, { savedPosition: saved })] }), base, state);
    expect(await screen.findByText('Original 2', { selector: 'p' })).toBeTruthy();
    expect(notice('Continuando da frase 2')).toBeTruthy();
    expect(notice(CONSULT)).toBeNull();
    expect(screen.getByRole('link', { name: 'Voltar ao texto' })).toBeTruthy();
    await waitFor(() => expect(sent.map((item) => item.sentenceId)).toEqual([sentence(2).id]));
  });
});

describe('4.5: voltar aos cards', () => {
  it.each([
    ['review', 'Voltar à revisão'],
    ['free', 'Voltar ao estudo livre'],
    ['hard', 'Voltar às frases difíceis'],
  ])('%s: a seta e o aviso dizem "%s"', async (kind, label) => {
    await open(study(), base, { cardsOrigin: { kind, sentenceId: sentence(2).id } });
    await screen.findByText('Original 2', { selector: 'p' });
    expect(backButtons(label)).toHaveLength(2);
    expect(notice(kind === 'hard' ? HARD_CONSULT : CONSULT)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Voltar ao texto' })).toBeNull();
  });

  it.each([0, 1])('o botão %i volta uma entrada só, mesmo com dois toques, sem gravar na saída', async (which) => {
    const user = userEvent.setup();
    const { router } = await open(study(), base, review(2));
    await screen.findByText('Original 2', { selector: 'p' });
    await user.click(next());
    await waitFor(() => expect(shown()).toBe('Original 3'));
    const back = vi.spyOn(router.history, 'back');
    const button = backButtons()[which] as HTMLElement;
    act(() => {
      button.click();
      button.click();
    });
    expect(await screen.findByText('Sessão')).toBeTruthy();
    expect(back).toHaveBeenCalledTimes(1);
    await act(() => settle());
    expect(sent).toEqual([]);
  });

  it('o voltar do navegador também não grava na saída', async () => {
    const { router } = await open(study(), base, review(2));
    await screen.findByText('Original 2', { selector: 'p' });
    act(() => router.history.back());
    expect(await screen.findByText('Sessão')).toBeTruthy();
    await act(() => settle());
    expect(sent).toEqual([]);
  });
});

describe('4.5: falha ao carregar pelos cards', () => {
  it('mostra o erro com a volta; "Tentar de novo" abre na frase do card', async () => {
    server.getStudyText.mockRejectedValueOnce(new Error('sem rede'));
    server.getStudyText.mockResolvedValue(found(study()));
    await fromCards(base, review(3));
    expect(await screen.findByText('Não foi possível carregar o texto')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Voltar para Textos' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Original 3', { selector: 'p' })).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('"Voltar à revisão" volta à sessão, sem violações de axe', async () => {
    server.getStudyText.mockRejectedValue(new Error('sem rede'));
    const { container } = await fromCards(base, review(3));
    await screen.findByText('Não foi possível carregar o texto');
    expect(await axeViolations(container)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Voltar à revisão' }));
    expect(await screen.findByText('Sessão')).toBeTruthy();
  });
});

describe('4.5: tirar dos cards na consulta', () => {
  it('só registra a frase depois da confirmação do servidor', async () => {
    let answer: (value: { status: string }) => void = () => undefined;
    server.removeCards.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const text = study({ variants: [variant(1, { sentences: [sentence(1), sentence(2, { inCards: true })] })] });
    await open(text, base, review(2));
    await screen.findByText('Original 2', { selector: 'p' });
    await userEvent.click(screen.getByRole('button', { name: /Nos cards/ }));
    expect([...takeRemovedSentences()]).toEqual([]);
    await act(async () => answer({ status: 'ok' }));
    expect([...takeRemovedSentences()]).toEqual([sentence(2).id]);
  });
});

describe('4.5: foco, anúncio e axe', () => {
  it('o aviso é anunciado, a volta é alcançável pelo teclado e não há violações', async () => {
    const user = userEvent.setup();
    const { container } = await open(study(), base, review(3));
    await screen.findByText('Original 3', { selector: 'p' });
    await waitFor(() => expect(screen.getAllByRole('status').map((region) => region.textContent)).toContain(CONSULT));
    await user.tab();
    expect(document.activeElement).toBe(backButtons()[0]);
    expect(await axeViolations(container)).toEqual([]);
    next().focus();
    await user.click(next());
    await waitFor(() => expect(shown()).toBe('Original 4'));
    expect(document.activeElement).toBe(next());
  });
});
