import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, isInaccessible, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudySentence, StudyText, StudyTextResult, StudyVariant } from '@/domain/study';
import { StudyNotice } from '@/features/study/unravel-parts';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, type Rig, settle, variantId } from '@/shared/audio/player-test-kit';
import { axeViolations } from '@/shared/lib/test/axe';
import {
  configurePositionQueue,
  getPositionQueue,
  POSITION_QUEUE_KEY_PREFIX,
  type QueuedPosition,
  resetPositionQueue,
} from '@/shared/listen/position-queue';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import type { QueuedStudySession } from '@/shared/listen/study-session-queue';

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
let rig: Rig;
let studySent: QueuedStudySession[];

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

async function renderAt(url: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const root = createRootRoute({ component: Outlet });
  const unravel = createRoute({
    ...(UnravelRoute.options as object),
    getParentRoute: () => root,
    path: '/textos/$textId/desvendar',
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      unravel,
      createRoute({ getParentRoute: () => root, path: '/textos/$textId', component: () => <p>Detalhe</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/editar', component: () => <p>Cadastro</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos', component: () => <p>Lista</p> }),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient },
  } as never);
  await router.load();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, queryClient, ...view };
}

const base = `/textos/${TEXT_ID}/desvendar`;
const next = () => screen.getByRole('button', { name: /^(Próxima|Concluir)$/ });
const previous = () => screen.getByRole('button', { name: 'Anterior' });
const listenButton = () => screen.getByRole('button', { name: /^(Ouvir|Carregando…)$/ });
const showButton = () => screen.getByRole('button', { name: /tradução$/ });
const translation = () => document.querySelector('[data-translation]') as HTMLElement;
const sentenceText = () => screen.getByText(/^Original \d$/, { selector: 'p' }).textContent;
const search = (router: { state: { location: { search: unknown } } }) => router.state.location.search;

beforeEach(() => {
  server.getStudyText.mockReset();
  // A fila de sessões de estudo (spec 1.9): guarda no aparelho e envia pelo fake.
  resetStudyQueue();
  studySent = [];
  configureStudyQueue(async (item) => {
    studySent.push(item);
    return { status: 'recorded' };
  });
  getStudyQueue()?.signIn('usuario-1');
  rig = createRig([1, 2].map((n) => audio(variantId(n), { textId: TEXT_ID })));
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  resetPlayer();
  resetPositionQueue();
});

async function open(text: StudyText = study(), url = base) {
  server.getStudyText.mockResolvedValue(found(text));
  return renderAt(url);
}

describe('C-11: passar pelas frases, terminar e ver de novo', () => {
  it('Próxima passa uma a uma; na última vira "Concluir" e mostra o fim; "Ver de novo" volta à primeira', async () => {
    const user = userEvent.setup();
    await open();
    expect(sentenceText()).toBe('Original 1');
    await user.click(next());
    expect(await screen.findByText('Original 2', { selector: 'p' })).toBeTruthy();
    await user.click(next());
    expect(await screen.findByText('Original 3', { selector: 'p' })).toBeTruthy();
    await user.click(next());
    expect(await screen.findByText('Original 4', { selector: 'p' })).toBeTruthy();
    expect(next().textContent).toBe('Concluir');
    await user.click(next());
    expect(screen.getByRole('heading', { level: 2, name: 'Você chegou ao fim das 4 frases' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ouvir' })).toBeNull();
    // A seta do alto e o botão do aviso levam ao mesmo lugar.
    const backs = screen.getAllByRole('link', { name: 'Voltar ao texto' });
    expect(backs.map((link) => link.getAttribute('href'))).toEqual([`/textos/${TEXT_ID}`, `/textos/${TEXT_ID}`]);
    await user.click(screen.getByRole('button', { name: 'Ver de novo' }));
    expect(await screen.findByText('Original 1', { selector: 'p' })).toBeTruthy();
    expect(screen.queryByText(/chegou ao fim/)).toBeNull();
    // A fase do texto não muda nem é pedida de novo: a tela só lê.
    expect(server.getStudyText).toHaveBeenCalledTimes(1);
    for (const write of [server.addCards, server.removeCards, server.addAllCards]) expect(write).not.toHaveBeenCalled();
  });

  it('no fim só `←` vale: Espaço fica com o rádio focado e as setas são do grupo', async () => {
    const user = userEvent.setup();
    await open(study({ phase: 'unraveling' }), `${base}?frase=4`);
    await user.click(next());
    await user.keyboard('{ArrowRight}t ');
    expect(screen.getByRole('heading', { name: 'Você chegou ao fim das 4 frases' })).toBeTruthy();
    const radio = screen.getByRole<HTMLInputElement>('radio', { name: /^80%/ });
    radio.focus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('heading', { name: 'Você chegou ao fim das 4 frases' })).toBeTruthy();
    screen.getByRole<HTMLInputElement>('radio', { name: /^60%/ }).focus();
    await user.keyboard(' ');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /^60%/ }).checked).toBe(true);
    screen.getByRole('button', { name: 'Ver de novo' }).focus();
    await user.keyboard('{ArrowLeft}');
    expect(await screen.findByText('Original 4', { selector: 'p' })).toBeTruthy();
  });

  it('o fim de um texto com uma frase só fala no singular', async () => {
    const user = userEvent.setup();
    await open(study({ variants: [variant(1, { sentences: [sentence(1)] })] }));
    expect(next().textContent).toBe('Concluir');
    expect(previous().getAttribute('aria-disabled')).toBe('true');
    await user.click(next());
    expect(screen.getByRole('heading', { level: 2, name: 'Você chegou ao fim da única frase' })).toBeTruthy();
  });

  it('o contador diz a posição e, no fim, a barra do alto chega a 100% sem contador', async () => {
    const user = userEvent.setup();
    await open();
    const counter = screen.getByRole('button', { name: 'Frase 1 de 4, abrir a lista' });
    expect(within(counter).getByText('1 / 4').textContent).toBe('1 / 4');
    await user.click(next());
    expect(await screen.findByRole('button', { name: 'Frase 2 de 4, abrir a lista' })).toBeTruthy();
    // Duas setas antes de a URL andar: cada uma conta, e a quarta frase é a última.
    act(() => {
      for (const _ of [1, 2]) fireEvent.keyDown(window, { key: 'ArrowRight', code: 'ArrowRight' });
    });
    expect(await screen.findByText('Original 4', { selector: 'p' })).toBeTruthy();
    await user.keyboard('{ArrowRight}');
    expect(screen.queryByRole('button', { name: /abrir a lista/ })).toBeNull();
  });
});

describe('C-12: a URL guarda a frase', () => {
  it('escreve o número desde a primeira frase; trocar não empilha nem busca no servidor', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    const length = router.history.length;
    await waitFor(() => expect(search(router)).toEqual({ frase: 1 }));
    await user.click(next());
    await waitFor(() => expect(search(router)).toEqual({ frase: 2 }));
    await user.click(next());
    await waitFor(() => expect(search(router)).toEqual({ frase: 3 }));
    await user.click(previous());
    await user.click(previous());
    await waitFor(() => expect(search(router)).toEqual({ frase: 1 }));
    expect(router.history.length).toBe(length);
    expect(server.getStudyText).toHaveBeenCalledTimes(1);
  });

  it('abre na frase da URL; recarregar (abrir o mesmo endereço) mantém', async () => {
    await open(study(), `${base}?frase=3`);
    expect(sentenceText()).toBe('Original 3');
    cleanup();
    await open(study(), `${base}?frase=3`);
    expect(sentenceText()).toBe('Original 3');
  });

  it.each([
    ['zero', '0', 'Original 1', { frase: 1 }],
    ['texto', 'abc', 'Original 1', { frase: 1 }],
    ['negativa', '-2', 'Original 1', { frase: 1 }],
    ['além do fim', '99', 'Original 4', { frase: 4 }],
    ['a primeira por extenso', '1', 'Original 1', { frase: 1 }],
  ])('frase %s: abre a certa e a URL passa a dizer o que a tela mostra', async (_name, raw, shown, expected) => {
    const { router } = await open(study(), `${base}?frase=${raw}`);
    expect(sentenceText()).toBe(shown);
    await waitFor(() => expect(search(router)).toEqual(expected));
  });

  it('variante apagada abre a primeira variante sem usar o número da outra', async () => {
    const two = study({ variants: [variant(1), variant(2, { label: 'Outra' })] });
    const { router } = await open(two, `${base}?variante=${variantId(9)}&frase=3`);
    expect(sentenceText()).toBe('Original 1');
    await waitFor(() => expect(search(router)).toEqual({ frase: 1 }));
  });

  it('a variante da URL vale e é mantida ao trocar de frase; "Voltar" leva ao Detalhe nessa variante', async () => {
    const user = userEvent.setup();
    const two = study({ variants: [variant(1), variant(2, { label: 'Outra' })] });
    const { router } = await open(two, `${base}?variante=${variantId(2)}`);
    await user.click(next());
    await waitFor(() => expect(search(router)).toEqual({ variante: variantId(2), frase: 2 }));
    const back = screen.getByRole('link', { name: 'Voltar ao texto' });
    expect(back.getAttribute('href')).toBe(`/textos/${TEXT_ID}?variante=${variantId(2)}`);
    await user.click(back);
    expect(await screen.findByText('Detalhe')).toBeTruthy();
  });
});

describe('4.2: retomar na última frase vista', () => {
  let sent: QueuedPosition[];
  const notice = () => screen.queryByText(/^Continuando da frase/, { selector: '[aria-hidden]' })?.textContent ?? null;
  const at = (minute: number) => `2026-12-29T12:0${minute}:00.000Z`;
  const savedAt = (n: number | null, minute = 1) => ({
    sentenceId: n === null ? null : sentence(n).id,
    seenAt: at(minute),
  });
  const studyAt = (n: number | null, minute?: number) =>
    study({ variants: [variant(1, { savedPosition: savedAt(n, minute) })] });
  const sentIds = () => sent.map((item) => item.sentenceId);

  beforeEach(() => {
    window.localStorage.clear();
    resetPositionQueue();
    sent = [];
    configurePositionQueue(async (item) => {
      sent.push(item);
      return { status: 'recorded' };
    });
  });
  const signIn = () => getPositionQueue()?.signIn('usuario-1');

  it('sem `frase` abre na frase salva, com o aviso, que some ao trocar de frase e não volta', async () => {
    signIn();
    const user = userEvent.setup();
    const { router } = await open(studyAt(3));
    expect(sentenceText()).toBe('Original 3');
    expect(notice()).toBe('Continuando da frase 3');
    await waitFor(() => expect(search(router)).toEqual({ frase: 3 }));
    await user.click(next());
    await screen.findByText('Original 4', { selector: 'p' });
    expect(notice()).toBeNull();
    await user.click(previous());
    await screen.findByText('Original 3', { selector: 'p' });
    expect(notice()).toBeNull();
    await waitFor(() => expect(sentIds()).toEqual([3, 4, 3].map((n) => sentence(n).id)));
  });

  it('o leitor de tela recebe o aviso numa região que já estava na tela, vazia', async () => {
    signIn();
    server.getStudyText.mockResolvedValue(found(studyAt(3)));
    await renderAt(base);
    const region = screen.getByText('Continuando da frase 3', { selector: '[aria-hidden]' }).nextElementSibling;
    expect(region?.getAttribute('role')).toBe('status');
    await waitFor(() => expect(region?.textContent).toBe('Continuando da frase 3'));
  });

  it('no HTML do servidor a região do aviso vai vazia', () => {
    const html = renderToString(
      <StudyNotice message="Continuando da frase 3" action="Começar do início" onAction={() => undefined} />,
    );
    expect(html).toMatch(/<span role="status" class="sr-only"><\/span>/);
  });

  it('"Começar do início" abre a primeira, grava a primeira e leva o foco a "Ouvir"', async () => {
    signIn();
    const user = userEvent.setup();
    const { router } = await open(studyAt(3));
    await user.click(screen.getByRole('button', { name: 'Começar do início' }));
    await screen.findByText('Original 1', { selector: 'p' });
    await waitFor(() => expect(search(router)).toEqual({ frase: 1 }));
    expect(notice()).toBeNull();
    expect(document.activeElement).toBe(listenButton());
    await waitFor(() => expect(sentIds().at(-1)).toBe(sentence(1).id));
  });

  it('com `frase` na URL ela vence a salva, inclusive a primeira, sem aviso', async () => {
    signIn();
    await open(studyAt(3), `${base}?frase=1`);
    expect(sentenceText()).toBe('Original 1');
    expect(notice()).toBeNull();
    await waitFor(() => expect(sentIds()).toEqual([sentence(1).id]));
  });

  it.each([
    ['parada na primeira', 1],
    ['no fim do texto', null],
  ])('posição salva %s: primeira frase, sem aviso', async (_name, saved) => {
    signIn();
    await open(studyAt(saved));
    expect(sentenceText()).toBe('Original 1');
    expect(notice()).toBeNull();
  });

  it('chegar ao fim grava o fim; voltar do painel grava a frase', async () => {
    signIn();
    const user = userEvent.setup();
    await open(study(), `${base}?frase=4`);
    await user.click(next());
    await waitFor(() => expect(sentIds().at(-1)).toBeNull());
    await user.keyboard('{ArrowLeft}');
    await waitFor(() => expect(sentIds().at(-1)).toBe(sentence(4).id));
  });

  it('enquanto a fila não sabe a conta nada é gravado; depois vale a do aparelho, se for mais nova', async () => {
    window.localStorage.setItem(
      `${POSITION_QUEUE_KEY_PREFIX}usuario-1`,
      JSON.stringify([{ id: variantId(1), textId: TEXT_ID, ...savedAt(4, 5) }]),
    );
    // Sem rede: o item espera na fila.
    resetPositionQueue();
    configurePositionQueue(async (item) => {
      sent.push(item);
      throw new Error('rede fora');
    });
    const { router } = await open(studyAt(2, 1));
    await act(() => settle());
    expect(sentenceText()).toBe('Original 2');
    expect(search(router)).toEqual({});
    expect(sent).toEqual([]);
    act(() => signIn());
    await screen.findByText('Original 4', { selector: 'p' });
    expect(notice()).toBe('Continuando da frase 4');
    await waitFor(() => expect(search(router)).toEqual({ frase: 4 }));
    expect(sentIds()).not.toContain(sentence(2).id);
  });

  it('cada variante retoma a sua', async () => {
    signIn();
    const two = study({
      variants: [variant(1, { savedPosition: savedAt(2) }), variant(2, { savedPosition: savedAt(3) })],
    });
    await open(two, `${base}?variante=${variantId(2)}`);
    expect(sentenceText()).toBe('Original 3');
    expect(notice()).toBe('Continuando da frase 3');
  });
});

describe('seletor de modos (1.7, D8)', () => {
  it('Desvendar marcado e Praticar leva à mesma variante; trocar de frase não desmarca', async () => {
    const user = userEvent.setup();
    await open(study({ variants: [variant(1), variant(2)] }), `${base}?variante=${variantId(2)}`);
    const nav = screen.getByRole('navigation', { name: 'Modo' });
    const [unravel, practice] = [...nav.querySelectorAll('a')];
    expect(unravel?.textContent).toBe('Desvendar');
    expect(unravel?.getAttribute('aria-current')).toBe('page');
    expect(practice?.textContent).toBe('Praticar');
    expect(practice?.hasAttribute('aria-current')).toBe(false);
    expect(practice?.getAttribute('href')).toBe(`/textos/${TEXT_ID}/praticar?variante=${variantId(2)}`);
    await user.click(next());
    expect(screen.getByRole('navigation', { name: 'Modo' }).querySelectorAll('a')[1]?.getAttribute('href')).toBe(
      `/textos/${TEXT_ID}/praticar?variante=${variantId(2)}`,
    );
  });
});

describe('C-17: a tradução escondida', () => {
  it('começa borrada, fora da leitura de tela e da seleção; o botão, T e o clique mostram', async () => {
    const user = userEvent.setup();
    await open();
    expect(isInaccessible(translation())).toBe(true);
    expect(translation().className).toContain('select-none');
    expect(translation().className).toContain('blur-');
    expect(screen.queryByText('Tradução 1', { selector: '[data-translation=shown]' })).toBeNull();
    await user.click(showButton());
    expect(isInaccessible(translation())).toBe(false);
    expect(translation().className).not.toContain('blur-');
    expect(showButton().textContent).toBe('Esconder tradução');
    await user.click(showButton());
    expect(isInaccessible(translation())).toBe(true);
    await user.keyboard('t');
    expect(isInaccessible(translation())).toBe(false);
    await user.keyboard('T');
    expect(isInaccessible(translation())).toBe(true);
    await user.click(translation());
    expect(isInaccessible(translation())).toBe(false);
    // Clicar na já revelada não a esconde (seria perder o que se selecionava).
    await user.click(translation());
    expect(isInaccessible(translation())).toBe(false);
  });

  it('volta a se esconder ao trocar de frase, nos dois sentidos', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?frase=2`);
    await user.click(showButton());
    await user.click(next());
    await screen.findByText('Original 3', { selector: 'p' });
    expect(isInaccessible(translation())).toBe(true);
    await user.click(showButton());
    await user.click(previous());
    await screen.findByText('Original 2', { selector: 'p' });
    expect(isInaccessible(translation())).toBe(true);
    expect(translation().textContent).toBe('Tradução 2');
  });

  it('ir e voltar à frase em que a tradução estava aberta a mostra escondida', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?frase=2`);
    await user.click(showButton());
    expect(isInaccessible(translation())).toBe(false);
    await user.click(next());
    await screen.findByText('Original 3', { selector: 'p' });
    await user.click(previous());
    await screen.findByText('Original 2', { selector: 'p' });
    expect(isInaccessible(translation())).toBe(true);
  });

  it('o idioma de cada texto vai em `lang`: original, tradução e título', async () => {
    await open();
    expect(screen.getByText('Original 1', { selector: 'p' }).getAttribute('lang')).toBe('en');
    expect(translation().getAttribute('lang')).toBe('pt-BR');
    expect(screen.getByRole('heading', { level: 1, name: 'A Rainy Saturday' }).getAttribute('lang')).toBe('en');
  });
});

describe('C-18: estados', () => {
  it('sem tradução: nada para revelar, só o aviso', async () => {
    await open(study({ variants: [variant(1, { sentences: [sentence(1, { translation: '  ' })] })] }));
    expect(screen.getByText('Esta frase ainda não tem tradução.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /tradução$/ })).toBeNull();
    expect(document.querySelector('[data-translation]')).toBeNull();
    await userEvent.keyboard('t');
    expect(screen.getByText('Esta frase ainda não tem tradução.')).toBeTruthy();
  });

  it('sem nota o bloco não aparece; com nota ela é Markdown, com títulos abaixo do título da página', async () => {
    await open(
      study({
        variants: [variant(1, { sentences: [sentence(1), sentence(2, { note: '# Foco\n\nUm **ponto**.\n- a' })] })],
      }),
    );
    expect(screen.queryByRole('heading', { name: 'Nota' })).toBeNull();
    await userEvent.keyboard('{ArrowRight}');
    const note = await screen.findByRole('heading', { level: 2, name: 'Nota' });
    const box = note.closest('section') as HTMLElement;
    expect(within(box).getByRole('heading', { level: 3, name: 'Foco' })).toBeTruthy();
    expect(within(box).getByText('ponto').tagName).toBe('STRONG');
    expect(within(box).getByRole('listitem').textContent).toBe('a');
  });

  it('sem tempo: "Ouvir" desligado com o motivo, sem tocar; o resto funciona', async () => {
    const user = userEvent.setup();
    await open(study({ variants: [variant(1, { sentences: [sentence(1, { startMs: null, endMs: null })] })] }));
    const button = listenButton();
    expect(button.getAttribute('aria-disabled')).toBe('true');
    const why = screen.getByText('Esta frase ainda não foi marcada no áudio.');
    expect(button.getAttribute('aria-describedby')).toBe(why.id);
    await user.click(button);
    await user.keyboard(' ');
    expect(rig.fetchPlayable).not.toHaveBeenCalled();
    expect(getPlayer()?.getSnapshot().status).toBe('empty');
    await user.click(showButton());
    expect(isInaccessible(translation())).toBe(false);
  });

  it('sem áudio: "Ouvir" desligado com o motivo; dá para ler e trocar de frase', async () => {
    const user = userEvent.setup();
    await open(study({ variants: [variant(1, { audioFileId: null, audioDurationMs: null })] }));
    expect(listenButton().getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Ainda não há áudio para ouvir.')).toBeTruthy();
    await user.click(listenButton());
    expect(rig.fetchPlayable).not.toHaveBeenCalled();
    await user.click(next());
    expect(await screen.findByText('Original 2', { selector: 'p' })).toBeTruthy();
  });

  it('sem frases: o aviso com "Adicionar frases" (na variante da URL) e "Voltar ao texto"', async () => {
    const empty = variant(2, { sentences: [], audioFileId: null, audioDurationMs: null });
    const { router } = await open(study({ variants: [variant(1), empty] }), `${base}?variante=${empty.id}`);
    expect(screen.getByRole('heading', { level: 1, name: 'Este texto ainda não tem frases' })).toBeTruthy();
    const add = screen.getByRole('link', { name: 'Adicionar frases' });
    expect(add.getAttribute('href')).toBe(`/textos/${TEXT_ID}/editar?variante=${empty.id}`);
    expect(screen.getByRole('link', { name: 'Voltar ao texto' }).getAttribute('href')).toBe(
      `/textos/${TEXT_ID}?variante=${empty.id}`,
    );
    await waitFor(() => expect(search(router)).toEqual({ variante: empty.id }));
  });

  it('não encontrado: o aviso e o caminho de volta, sem diferenciar a causa', async () => {
    server.getStudyText.mockResolvedValue({ status: 'not-found' });
    await renderAt(base);
    expect(screen.getByRole('heading', { level: 1, name: 'Texto não encontrado' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar para Textos' }).getAttribute('href')).toBe('/textos');
  });

  it('falhando: aviso, "Tentar de novo" busca outra vez e mostra a frase, com a saída para a lista', async () => {
    server.getStudyText.mockRejectedValueOnce(new Error('sem rede'));
    server.getStudyText.mockResolvedValue(found(study()));
    await renderAt(base);
    expect(await screen.findByText('Não foi possível carregar o texto')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar para Textos' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Original 1', { selector: 'p' })).toBeTruthy();
    expect(server.getStudyText).toHaveBeenCalledTimes(2);
  });

  it('o cabeçalho nunca fica com o separador solto: sem rótulo diz "Desvendar", com rótulo o celular mostra só o rótulo', async () => {
    await open(study({ variants: [variant(1, { label: '' })] }));
    const bare = screen.getByText(/^#002 ·/);
    expect(bare.textContent).toBe('#002 · Desvendar');
    expect(bare.querySelector('.max-desk\\:hidden')).toBeNull();
    cleanup();

    await open(study({ variants: [variant(1, { label: 'Sem contrações' })] }));
    const labelled = screen.getByText(/^#002 ·/);
    expect(labelled.textContent).toBe('#002 · Desvendar · Sem contrações');
    expect(labelled.querySelector('.max-desk\\:hidden')?.textContent).toBe('Desvendar · ');
  });

  it('o botão da tradução usa sempre o ícone de olho, só o texto muda', async () => {
    await open();
    const icon = () => showButton().querySelector('svg')?.getAttribute('class');
    const before = icon();
    expect(before).toContain('lucide-eye');
    await userEvent.click(showButton());
    expect(showButton().textContent).toBe('Esconder tradução');
    expect(icon()).toBe(before);
  });

  it('título e número aparecem; a lista tem todas as frases, com a atual marcada', async () => {
    await open(study(), `${base}?frase=2`);
    expect(screen.getByText(/#002 · /)).toBeTruthy();
    const list = within(screen.getByRole('complementary', { name: 'Frases' }));
    expect(list.getAllByRole('button')).toHaveLength(4);
    expect(list.getByRole('button', { name: /Original 2/ }).getAttribute('aria-current')).toBe('true');
    expect(list.getByRole('button', { name: /Original 3/ }).getAttribute('aria-current')).toBeNull();
  });
});

describe('C-16: teclado', () => {
  async function listened() {
    rig.element.loaded();
    await act(settle);
  }

  it.each([
    ['em "Próxima"', () => next()],
    ['em "Anterior"', () => previous()],
    ['no link "Voltar ao texto"', () => screen.getByRole('link', { name: 'Voltar ao texto' })],
    ['no corpo da página', () => document.body],
  ])('espaço ouve onde quer que esteja o foco: %s', async (_name, where) => {
    const user = userEvent.setup();
    await open();
    const spot = where();
    if (spot === document.body) (document.activeElement as HTMLElement | null)?.blur();
    else spot.focus();
    await user.keyboard(' ');
    await listened();
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(1);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ clip: true, variantId: variantId(1) });
  });

  it('o espaço não aperta também o botão focado: depois de clicar em "Próxima", espaço ouve e a frase não anda', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(next());
    await screen.findByText('Original 2', { selector: 'p' });
    await user.keyboard(' ');
    await listened();
    expect(sentenceText()).toBe('Original 2');
    expect(rig.element.currentTime).toBe(2);
  });

  it('o espaço é barrado também ao soltar, para o botão focado não clicar sozinho', async () => {
    await open();
    next().focus();
    expect(fireEvent.keyDown(next(), { key: ' ', code: 'Space' })).toBe(false);
    expect(fireEvent.keyUp(next(), { key: ' ', code: 'Space' })).toBe(false);
    expect(fireEvent.keyUp(next(), { key: ' ', code: 'Space', ctrlKey: true })).toBe(true);
  });

  it('Enter aciona o botão focado (e só ele)', async () => {
    const user = userEvent.setup();
    await open();
    next().focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Original 2', { selector: 'p' })).toBeTruthy();
    showButton().focus();
    await user.keyboard('{Enter}');
    expect(isInaccessible(translation())).toBe(false);
    expect(rig.fetchPlayable).not.toHaveBeenCalled();
  });

  it('setas trocam de frase e param nas pontas; T mostra a tradução', async () => {
    const user = userEvent.setup();
    await open();
    await user.keyboard('{ArrowLeft}');
    expect(sentenceText()).toBe('Original 1');
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(await screen.findByText('Original 3', { selector: 'p' })).toBeTruthy();
    await user.keyboard('{ArrowLeft}');
    expect(await screen.findByText('Original 2', { selector: 'p' })).toBeTruthy();
    await user.keyboard('t');
    expect(isInaccessible(translation())).toBe(false);
  });

  it.each([
    ['Ctrl', '{Control>}', '{/Control}'],
    ['Alt', '{Alt>}', '{/Alt}'],
    ['Meta', '{Meta>}', '{/Meta}'],
  ])('com %s apertada nada acontece', async (_name, down, up) => {
    const user = userEvent.setup();
    await open();
    await user.keyboard(`${down}{ArrowRight}${up}`);
    await user.keyboard(`${down}t${up}`);
    await user.keyboard(`${down} ${up}`);
    expect(sentenceText()).toBe('Original 1');
    expect(isInaccessible(translation())).toBe(true);
    expect(rig.fetchPlayable).not.toHaveBeenCalled();
  });

  it('com a lista aberta (diálogo) as teclas não valem, e fechada voltam a valer', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: /abrir a lista/ }));
    const dialog = await screen.findByRole('dialog');
    await user.keyboard('{ArrowRight}t ');
    expect(sentenceText()).toBe('Original 1');
    expect(isInaccessible(translation())).toBe(true);
    expect(rig.fetchPlayable).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByText('Original 2', { selector: 'p' })).toBeTruthy();
  });

  it('com o painel de fim: ← volta à última frase; → e T não fazem nada', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?frase=4`);
    await user.keyboard('{ArrowRight}');
    expect(screen.getByText(/chegou ao fim/)).toBeTruthy();
    await user.keyboard('{ArrowRight}t ');
    expect(screen.getByText(/chegou ao fim/)).toBeTruthy();
    expect(rig.fetchPlayable).not.toHaveBeenCalled();
    await user.keyboard('{ArrowLeft}');
    expect(sentenceText()).toBe('Original 4');
  });
});

describe('C-24: foco e anúncio', () => {
  it('trocar de frase com os botões mantém o foco neles, inclusive na primeira e na última', async () => {
    const user = userEvent.setup();
    await open();
    previous().focus();
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(previous());
    next().focus();
    await user.keyboard('{Enter}{Enter}{Enter}');
    expect(sentenceText()).toBe('Original 4');
    expect(document.activeElement).toBe(next());
    expect(next().textContent).toBe('Concluir');
  });

  it('terminar leva o foco ao aviso de fim; "Ver de novo" leva a "Ouvir"', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?frase=4`);
    next().focus();
    await user.keyboard('{Enter}');
    const heading = screen.getByRole('heading', { level: 2, name: /chegou ao fim/ });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    await user.click(screen.getByRole('button', { name: 'Ver de novo' }));
    await waitFor(() => expect(document.activeElement).toBe(listenButton()));
  });

  it('a lista do celular: abre pelo contador, escolhe uma frase e o foco volta ao contador', async () => {
    const user = userEvent.setup();
    await open();
    const counter = screen.getByRole('button', { name: 'Frase 1 de 4, abrir a lista' });
    await user.click(counter);
    const dialog = await screen.findByRole('dialog', { name: 'Frases' });
    expect(within(dialog).getAllByRole('button', { name: /Original/ })).toHaveLength(4);
    await user.click(within(dialog).getByRole('button', { name: /Original 3/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Original 3', { selector: 'p' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Frase 3 de 4, abrir a lista' })),
    );
  });

  it('a lista fechada sem escolher devolve o foco ao contador', async () => {
    const user = userEvent.setup();
    await open();
    const counter = screen.getByRole('button', { name: /abrir a lista/ });
    await user.click(counter);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(counter));
  });

  it('a lista do computador: escolher uma frase mantém o foco no item', async () => {
    const user = userEvent.setup();
    await open();
    const list = within(screen.getByRole('complementary', { name: 'Frases' }));
    const item = list.getByRole('button', { name: /Original 3/ });
    await user.click(item);
    await screen.findByText('Original 3', { selector: 'p' });
    expect(document.activeElement).toBe(item);
    expect(item.getAttribute('aria-current')).toBe('true');
  });

  it('a frase nova é anunciada numa região viva sempre montada', async () => {
    const user = userEvent.setup();
    await open();
    const live = screen.getByRole('status');
    expect(live.textContent).toBe('Frase 1 de 4: Original 1');
    await user.click(next());
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Frase 2 de 4: Original 2'));
    expect(screen.getByRole('status')).toBe(live);
    expect(live.querySelector('[lang=en]')?.textContent).toBe('Original 2');
  });
});

describe('axe', () => {
  it('sem violações na frase, com a lista aberta e no fim', async () => {
    const user = userEvent.setup();
    const withNote = study({
      variants: [variant(1, { sentences: [sentence(1, { note: '# Foco\n\n- um\n- dois' }), sentence(2)] })],
    });
    const { container } = await open(withNote);
    expect(await axeViolations(container)).toEqual([]);
    await user.click(showButton());
    expect(await axeViolations(container)).toEqual([]);
    await user.click(next());
    await user.click(next());
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('C-13: "Ouvir" toca a frase e para no fim', () => {
  async function ready() {
    rig.element.loaded();
    await act(settle);
  }
  const isPlaying = () => getPlayer()?.getSnapshot().status === 'playing';

  it('toca do início da frase e para no fim dela; a barra acompanha e zera', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?frase=2`);
    await user.click(listenButton());
    await ready();
    rig.element.startPlayback();
    await act(settle);
    expect(rig.element.currentTime).toBe(2);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ clip: true, variantId: variantId(1), status: 'playing' });
    // Passou do fim da frase (4 s): para sozinho.
    rig.element.currentTime = 4.1;
    rig.fireTimeouts();
    rig.runFrame();
    await act(settle);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ clip: false, status: 'paused' });
    expect(rig.element.paused).toBe(true);
  });

  it('apertar de novo recomeça a frase, sem pedir o áudio outra vez', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?frase=2`);
    await user.click(listenButton());
    await ready();
    rig.element.startPlayback();
    await act(settle);
    rig.element.currentTime = 3.4;
    await user.click(listenButton());
    await act(settle);
    expect(rig.element.currentTime).toBe(2);
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(1);
    expect(getPlayer()?.getSnapshot().clip).toBe(true);
  });

  it('trocar de frase tocando para o som, e a frase nova não toca sozinha', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(listenButton());
    await ready();
    rig.element.startPlayback();
    await act(settle);
    expect(isPlaying()).toBe(true);
    await user.click(next());
    await screen.findByText('Original 2', { selector: 'p' });
    expect(rig.element.paused).toBe(true);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ clip: false, status: 'paused' });
    expect(rig.element.playCalls).toBe(1);
  });

  it('sair da tela tocando para o som', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(listenButton());
    await ready();
    rig.element.startPlayback();
    await act(settle);
    await act(async () => {
      await router.navigate({ to: '/textos' });
    });
    expect(await screen.findByText('Lista')).toBeTruthy();
    expect(rig.element.paused).toBe(true);
    expect(getPlayer()?.getSnapshot().status).not.toBe('playing');
    expect(getPlayer()?.getSnapshot().clip).toBe(false);
  });

  it('terminar (painel de fim) tocando também para o som', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?frase=4`);
    await user.click(listenButton());
    await ready();
    rig.element.startPlayback();
    await act(settle);
    await user.click(next());
    expect(screen.getByText(/chegou ao fim/)).toBeTruthy();
    expect(rig.element.paused).toBe(true);
  });
});

describe('C-14: corridas com a URL do áudio pendente', () => {
  const settled = (ms = 0) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  it('trocar de frase e ouvir outra: com a primeira resposta pendente, só a última toca', async () => {
    const user = userEvent.setup();
    await open();
    const slow = rig.hold();
    await user.click(listenButton());
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'loading', clip: true });
    await user.click(next());
    await screen.findByText('Original 2', { selector: 'p' });
    await user.click(listenButton());
    expect(rig.element.playCalls).toBe(0);
    await act(async () => {
      slow.release([audio(variantId(1), { textId: TEXT_ID })]);
      await settle();
    });
    rig.element.loaded();
    expect(rig.element.playCalls).toBe(1);
    expect(rig.element.currentTime).toBe(2);
    rig.element.startPlayback();
    await settled();
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'playing', clip: true });
  });

  it('trocar de frase sem ouvir outra: a resposta atrasada da frase anterior não toca', async () => {
    const user = userEvent.setup();
    await open();
    const slow = rig.hold();
    await user.click(listenButton());
    await user.click(next());
    await screen.findByText('Original 2', { selector: 'p' });
    await act(async () => {
      slow.release([audio(variantId(1), { textId: TEXT_ID })]);
      await settle();
    });
    rig.element.loaded();
    expect(rig.element.playCalls).toBe(0);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'paused', clip: false });
  });

  it('sair da tela com a resposta pendente: nada toca quando ela chega', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    const slow = rig.hold();
    await user.click(listenButton());
    expect(getPlayer()?.getSnapshot().status).toBe('loading');
    await act(async () => {
      await router.navigate({ to: '/textos' });
    });
    expect(await screen.findByText('Lista')).toBeTruthy();
    await act(async () => {
      slow.release([audio(variantId(1), { textId: TEXT_ID })]);
      await settle();
    });
    rig.element.loaded();
    expect(rig.element.playCalls).toBe(0);
    expect(getPlayer()?.getSnapshot().status).not.toBe('playing');
  });

  it('terminar com a resposta pendente: nada toca quando ela chega', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?frase=4`);
    const slow = rig.hold();
    await user.click(listenButton());
    await user.click(next());
    await act(async () => {
      slow.release([audio(variantId(1), { textId: TEXT_ID })]);
      await settle();
    });
    rig.element.loaded();
    expect(rig.element.playCalls).toBe(0);
  });
});

describe('C-14: a frase ou a variante muda por fora do app (a URL anda antes da tela, outra aba)', () => {
  const twoVariants = () => study({ variants: [variant(1), variant(2, { label: 'Outra' })] });
  const navigateTo = (router: Awaited<ReturnType<typeof open>>['router'], search: object) =>
    act(async () => {
      await router.navigate({ to: '/textos/$textId/desvendar', params: { textId: TEXT_ID }, search } as never);
    });

  it('a URL troca a frase sem passar pelos botões: o som que tocava para', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(listenButton());
    rig.element.loaded();
    rig.element.startPlayback();
    await act(settle);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'playing', clip: true });
    await navigateTo(router, { frase: 2 });
    expect(sentenceText()).toBe('Original 2');
    expect(rig.element.paused).toBe(true);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'paused', clip: false });
  });

  it('a URL troca a frase com a resposta pendente: nada toca quando ela chega', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    const slow = rig.hold();
    await user.click(listenButton());
    expect(getPlayer()?.getSnapshot().status).toBe('loading');
    await navigateTo(router, { frase: 2 });
    await act(async () => {
      slow.release([audio(variantId(1), { textId: TEXT_ID })]);
      await settle();
    });
    rig.element.loaded();
    expect(rig.element.playCalls).toBe(0);
    expect(getPlayer()?.getSnapshot().clip).toBe(false);
  });

  it('a variante muda (a tela se refaz): o som que tocava para', async () => {
    const user = userEvent.setup();
    const { router } = await open(twoVariants());
    await user.click(listenButton());
    rig.element.loaded();
    rig.element.startPlayback();
    await act(settle);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'playing', clip: true });
    await navigateTo(router, { variante: variantId(2) });
    await screen.findByText('Original 1', { selector: 'p' });
    expect(getPlayer()?.getSnapshot().clip).toBe(false);
    expect(rig.element.paused).toBe(true);
  });
});

describe('C-15: entrar com outro áudio tocando', () => {
  const OTHER = variantId(7);
  async function playOther() {
    rig = createRig([
      audio(OTHER, { textId: 'outro-texto', title: 'Outro texto' }),
      audio(variantId(1), { textId: TEXT_ID }),
    ]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    const player = getPlayer();
    player?.signIn('usuario-1');
    await act(async () => {
      player?.prepare(OTHER);
      await settle();
      player?.play([OTHER]);
      rig.element.loaded();
      rig.element.startPlayback();
      await settle();
    });
    rig.element.advance(12.5);
    expect(player?.getSnapshot().status).toBe('playing');
  }
  const saved = () =>
    JSON.parse(rig.storage.data.get('texto-em-audio:player') ?? rig.storage.data.values().next().value ?? 'null');

  it('pausa ao entrar e guarda o ponto; o áudio continua carregado para o mini-player voltar ao sair', async () => {
    await playOther();
    const { router } = await open();
    expect(rig.element.paused).toBe(true);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'paused', variantId: OTHER, clip: false });
    expect(saved()).toMatchObject({ variantIds: [OTHER], positionMs: 12_500 });
    await act(async () => {
      await router.navigate({ to: '/textos' });
    });
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'paused', variantId: OTHER });
  });

  it('entrar com o outro áudio ainda carregando também pausa', async () => {
    rig = createRig([
      audio(OTHER, { textId: 'outro-texto', title: 'Outro texto' }),
      audio(variantId(1), { textId: TEXT_ID }),
    ]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    const player = getPlayer();
    player?.signIn('usuario-1');
    await act(async () => {
      player?.prepare(OTHER);
      await settle();
      player?.play([OTHER]);
      await settle();
    });
    expect(player?.getSnapshot().status).toBe('loading');
    const before = rig.element.playCalls;
    await open();
    expect(getPlayer()?.getSnapshot().status).toBe('paused');
    rig.element.loaded();
    await act(settle);
    expect(rig.element.playCalls).toBe(before);
    expect(getPlayer()?.getSnapshot().status).not.toBe('playing');
  });

  it('com nada tocando, entrar não mexe no áudio', async () => {
    await open();
    expect(getPlayer()?.getSnapshot().status).toBe('empty');
    expect(rig.element.pauseCalls).toBe(0);
  });

  it('o aviso de não encontrado e o de falha também pausam (nenhuma tela do modo foco deixa som sem botão)', async () => {
    await playOther();
    server.getStudyText.mockResolvedValue({ status: 'not-found' });
    await renderAt(base);
    expect(rig.element.paused).toBe(true);
  });
});

describe('C-21: áudio falhando, demorando e apagado', () => {
  it('falhou: aviso, o resto da tela continua e "Tentar de novo" toca a frase, com o foco em "Ouvir"', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?frase=2`);
    rig.failNextFetch();
    await user.click(listenButton());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível tocar. Confira a conexão.');
    await user.click(showButton());
    expect(isInaccessible(translation())).toBe(false);
    await user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    rig.element.loaded();
    rig.element.startPlayback();
    await act(settle);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(rig.element.currentTime).toBe(2);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ status: 'playing', clip: true });
    expect(document.activeElement).toBe(listenButton());
  });

  it('o aviso some ao trocar de frase, e trocar de frase continua possível com ele na tela', async () => {
    const user = userEvent.setup();
    await open();
    rig.failNextFetch();
    await user.click(listenButton());
    await screen.findByRole('alert');
    await user.click(next());
    expect(await screen.findByText('Original 2', { selector: 'p' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(previous());
    await screen.findByText('Original 1', { selector: 'p' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('demorando: "Carregando…" só depois de 0,3 s; o resto da tela continua; ao chegar volta a "Ouvir"', async () => {
    const user = userEvent.setup();
    await open();
    const slow = rig.hold();
    await user.click(listenButton());
    expect(listenButton().textContent).toBe('Ouvir');
    expect(listenButton().getAttribute('aria-busy')).toBeNull();
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 380)));
    expect(listenButton().textContent).toBe('Carregando…');
    expect(listenButton().getAttribute('aria-busy')).toBe('true');
    await user.click(showButton());
    expect(isInaccessible(translation())).toBe(false);
    await act(async () => {
      slow.release([audio(variantId(1), { textId: TEXT_ID })]);
      await settle();
    });
    rig.element.loaded();
    rig.element.startPlayback();
    await act(settle);
    expect(listenButton().textContent).toBe('Ouvir');
    expect(listenButton().getAttribute('aria-busy')).toBeNull();
  });

  it('áudio que chega logo nunca mostra "Carregando…"', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(listenButton());
    rig.element.loaded();
    rig.element.startPlayback();
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 380)));
    expect(listenButton().textContent).toBe('Ouvir');
  });

  it('áudio apagado: aviso sem "Tentar de novo" (como no Detalhe), que some ao trocar de frase', async () => {
    const user = userEvent.setup();
    rig = createRig([]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    await open();
    await user.click(listenButton());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Este áudio não existe mais.');
    expect(within(alert).queryByRole('button')).toBeNull();
    await user.click(next());
    await screen.findByText('Original 2', { selector: 'p' });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('origem "veio da lista" atravessa o Desvendar', () => {
  const origin = (router: { state: { location: { state: unknown } } }) => {
    const { fromList, listHops } = router.state.location.state as { fromList?: boolean; listHops?: number };
    return { fromList, listHops };
  };

  async function openFromList() {
    const view = await open(study(), '/textos?busca=chuva');
    await act(async () => {
      await view.router.navigate({
        to: '/textos/$textId/desvendar',
        params: { textId: TEXT_ID },
        state: { fromList: true },
      } as never);
    });
    await screen.findByText('Original 1', { selector: 'p' });
    return view;
  }

  it('trocar de frase guarda a origem e o "Voltar" do alto a leva ao Detalhe', async () => {
    const user = userEvent.setup();
    const { router } = await openFromList();
    await user.click(next());
    await screen.findByText('Original 2', { selector: 'p' });
    expect(origin(router)).toEqual({ fromList: true, listHops: undefined });
    await user.click(screen.getAllByRole('link', { name: 'Voltar ao texto' })[0] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/textos/${TEXT_ID}`));
    expect(origin(router)).toEqual({ fromList: true, listHops: 1 });
  });

  it('o "Voltar ao texto" do painel de fim também leva a origem', async () => {
    const user = userEvent.setup();
    const { router } = await openFromList();
    await user.click(next());
    await user.click(next());
    await user.click(next());
    await user.click(next());
    await screen.findByRole('heading', { level: 2, name: 'Você chegou ao fim das 4 frases' });
    const links = screen.getAllByRole('link', { name: 'Voltar ao texto' });
    await user.click(links[links.length - 1] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/textos/${TEXT_ID}`));
    expect(origin(router)).toEqual({ fromList: true, listHops: 1 });
  });
});

describe('C-02: tempo de estudo na tela', () => {
  it('interagir por 35 s e sair entrega uma sessão do modo "unravel" desta variante pela fila', async () => {
    await open();
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    document.dispatchEvent(new Event('pointerdown'));
    vi.setSystemTime(start + 35_000);
    cleanup();
    await act(settle);
    expect(studySent).toHaveLength(1);
    expect(studySent[0]).toMatchObject({
      textId: TEXT_ID,
      variantId: variantId(1),
      mode: 'unravel',
      activeSeconds: 35,
    });
  });
});

describe('2.1a: botão dos cards', () => {
  const add = () => screen.getByRole('button', { name: 'Adicionar aos cards' });
  const inCards = () => screen.getByRole('button', { name: 'Nos cards' });
  beforeEach(() => {
    server.addCards.mockReset();
    server.removeCards.mockReset();
  });

  it('C-01: adicionar e tirar mandam a intenção e o botão só muda com a resposta; o clique duplo manda uma vez', async () => {
    const user = userEvent.setup();
    let answer!: (value: { status: 'ok' }) => void;
    server.addCards.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    server.removeCards.mockResolvedValue({ status: 'ok' });
    await open();
    const button = add();
    await user.click(button);
    await user.click(button);
    expect(server.addCards).toHaveBeenCalledTimes(1);
    expect(server.addCards).toHaveBeenCalledWith({ data: { sentenceId: sentence(1).id } });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('aria-busy')).toBe('true');
    // A releitura depois da resposta traz a frase nos cards.
    server.getStudyText.mockResolvedValue(
      found(study({ variants: [variant(1, { sentences: [sentence(1, { inCards: true }), sentence(2)] })] })),
    );
    await act(async () => answer({ status: 'ok' }));
    await waitFor(() => expect(inCards().getAttribute('aria-pressed')).toBe('true'));
    server.getStudyText.mockResolvedValue(found(study()));
    await user.click(inCards());
    expect(server.removeCards).toHaveBeenCalledWith({ data: { sentenceId: sentence(1).id, confirmed: false } });
    await waitFor(() => expect(add().getAttribute('aria-pressed')).toBe('false'));
  });

  it('C-07: sem rede o botão continua como estava, avisa, e "Tentar de novo" conclui; o aviso é da frase', async () => {
    const user = userEvent.setup();
    server.addCards.mockRejectedValueOnce(new Error('rede')).mockResolvedValue({ status: 'ok' });
    const { container } = await open();
    await user.click(add());
    expect(await screen.findByText('Não foi possível adicionar.')).toBeTruthy();
    expect(add().getAttribute('aria-pressed')).toBe('false');
    expect(await axeViolations(container)).toEqual([]);
    await user.click(next());
    await waitFor(() => expect(screen.queryByText('Não foi possível adicionar.')).toBeNull());
    await user.click(previous());
    server.getStudyText.mockResolvedValue(
      found(study({ variants: [variant(1, { sentences: [sentence(1, { inCards: true }), sentence(2)] })] })),
    );
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(inCards()).toBeTruthy());
    expect(screen.queryByText('Não foi possível adicionar.')).toBeNull();
  });

  it('C-07: falha ao tirar mantém "Nos cards" e diz que não tirou', async () => {
    const user = userEvent.setup();
    server.removeCards.mockRejectedValue(new Error('rede'));
    await open(study({ variants: [variant(1, { sentences: [sentence(1, { inCards: true })] })] }));
    await user.click(inCards());
    expect(await screen.findByText('Não foi possível tirar.')).toBeTruthy();
    expect(inCards().getAttribute('aria-pressed')).toBe('true');
  });

  it('2.1b: card com resposta só sai confirmado; cancelar mantém e devolve o foco', async () => {
    const user = userEvent.setup();
    server.removeCards.mockImplementation(async ({ data }: { data: { confirmed: boolean } }) => ({
      status: data.confirmed ? 'ok' : 'has_reviews',
    }));
    await open(study({ variants: [variant(1, { sentences: [sentence(1, { inCards: true })] })] }));
    await user.click(inCards());
    const dialog = await screen.findByRole('alertdialog', { name: 'Tirar dos cards?' });
    expect(await axeViolations(dialog)).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(server.removeCards).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(document.activeElement).toBe(inCards()));

    server.getStudyText.mockResolvedValue(found(study({ variants: [variant(1, { sentences: [sentence(1)] })] })));
    await user.click(inCards());
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Tirar dos cards' }));
    expect(await screen.findByRole('button', { name: 'Adicionar aos cards' })).toBeTruthy();
    expect(server.removeCards).toHaveBeenLastCalledWith({ data: { sentenceId: sentence(1).id, confirmed: true } });
  });

  it('trocar de frase pela seta mantém o foco no botão, e a resposta atrasada vale para a frase dela', async () => {
    const user = userEvent.setup();
    let answer!: (value: { status: 'ok' }) => void;
    server.addCards.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await open();
    await user.click(add());
    await user.keyboard('{ArrowRight}');
    await screen.findByText('Original 2', { selector: 'p' });
    expect(document.activeElement).toBe(add());
    expect(add().getAttribute('aria-busy')).toBeNull();
    server.getStudyText.mockResolvedValue(
      found(study({ variants: [variant(1, { sentences: [sentence(1, { inCards: true }), sentence(2)] })] })),
    );
    await act(async () => answer({ status: 'ok' }));
    await act(settle);
    expect(add().getAttribute('aria-pressed')).toBe('false');
    await user.keyboard('{ArrowLeft}');
    await screen.findByText('Original 1', { selector: 'p' });
    expect(document.activeElement).toBe(inCards());
  });

  it('a falha que chega depois da troca fica na frase dela; com o foco no "Tentar de novo", a troca o leva ao botão', async () => {
    const user = userEvent.setup();
    let fail!: (error: Error) => void;
    server.addCards.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    await open();
    await user.click(add());
    await user.keyboard('{ArrowRight}');
    await screen.findByText('Original 2', { selector: 'p' });
    await act(async () => fail(new Error('rede')));
    expect(screen.queryByText('Não foi possível adicionar.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
    await user.keyboard('{ArrowLeft}');
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    act(() => retry.focus());
    await user.keyboard('{ArrowRight}');
    await screen.findByText('Original 2', { selector: 'p' });
    await waitFor(() => expect(document.activeElement).toBe(add()));
    expect(server.addCards).toHaveBeenCalledTimes(1);
  });

  it('a falha de outra frase não puxa o foco de quem nunca esteve no aviso', async () => {
    const user = userEvent.setup();
    server.addCards.mockRejectedValue(new Error('rede'));
    await open();
    await user.click(add());
    await screen.findByText('Não foi possível adicionar.');
    act(() => (document.activeElement as HTMLElement).blur());
    await user.keyboard('{ArrowRight}');
    await screen.findByText('Original 2', { selector: 'p' });
    expect(document.activeElement).toBe(document.body);
  });
});
