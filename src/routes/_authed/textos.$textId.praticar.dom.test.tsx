import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudySentence, StudyText, StudyTextResult, StudyVariant } from '@/domain/study';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, type Rig, settle, variantId } from '@/shared/audio/player-test-kit';

const server = vi.hoisted(() => ({ getStudyText: vi.fn() }));
vi.mock('@/features/study/study.server', () => server);
const { Route: PracticeRoute } = await import('./textos.$textId.praticar');

const TEXT_ID = '019f0000-0000-7000-8000-00000000aaaa';
let rig: Rig;

function sentence(n: number, overrides: Partial<StudySentence> = {}): StudySentence {
  return {
    id: `019f0000-0000-7000-8000-0000000b${String(n).padStart(4, '0')}`,
    original: `Original ${n}`,
    endsParagraph: n === 2,
    translation: `Tradução ${n}`,
    note: '',
    startMs: (n - 1) * 2000,
    endMs: n * 2000,
    ...overrides,
  };
}

function variant(n: number, overrides: Partial<StudyVariant> = {}): StudyVariant {
  return {
    id: variantId(n),
    label: `Variante ${n}`,
    audioFileId: `arquivo-${n}`,
    audioDurationMs: 36_000,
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
    listens: { total: 23, byPhase: [] },
    defaultPlaybackRate: 0.75,
    variants: [variant(1), variant(2)],
    ...overrides,
  };
}

const found = (text: StudyText): StudyTextResult => ({ status: 'found', text });

async function renderAt(url: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
  const root = createRootRoute({ component: Outlet });
  const practice = createRoute({
    ...(PracticeRoute.options as object),
    getParentRoute: () => root,
    path: '/textos/$textId/praticar',
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      practice,
      createRoute({ getParentRoute: () => root, path: '/textos/$textId', component: () => <p>Detalhe</p> }),
      createRoute({ getParentRoute: () => root, path: '/textos/$textId/desvendar', component: () => <p>Desvendar</p> }),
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

const base = `/textos/${TEXT_ID}/praticar`;
const el = () => rig.element;
const sentenceButton = (n: number) => screen.getByRole('button', { name: `Original ${n}` });
const playButton = () => screen.getByRole('button', { name: /^(Tocar|Pausar|Carregando)$/ });
const loopButton = () => screen.getByRole('button', { name: 'Repetir a frase' });
const speedButton = () => screen.getByRole('button', { name: /^Velocidade / });
const byIndex = (n: number) => document.querySelector(`[data-sentence="${n - 1}"]`);
const lit = () => [1, 2, 3, 4].filter((n) => byIndex(n)?.getAttribute('aria-current') === 'true');
const looped = () => [1, 2, 3, 4].filter((n) => byIndex(n)?.hasAttribute('data-loop'));

beforeEach(() => {
  server.getStudyText.mockReset();
  rig = createRig([1, 2].map((n) => audio(variantId(n), { textId: TEXT_ID })));
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
});
afterEach(() => {
  cleanup();
  resetPlayer();
});

// Abre a tela e deixa o áudio da sessão carregado, pausado no começo.
async function open(text: StudyText = study(), url = base) {
  server.getStudyText.mockResolvedValue(found(text));
  const view = await renderAt(url);
  await act(settle);
  el().loaded();
  await act(settle);
  return view;
}

// O som começa (o navegador respondeu ao `play()`).
async function sound() {
  await act(async () => {
    el().startPlayback();
    await settle();
  });
}

const frame = () => act(async () => rig.runFrame());
const seekTo = async (seconds: number) => {
  el().currentTime = seconds;
  await frame();
};

describe('C-05: o texto, o karaokê e o clique', () => {
  it('mostra o texto em parágrafos, com cada frase marcada como botão e o idioma do texto', async () => {
    await open();
    const paragraphs = document.querySelectorAll('[lang="en"] p');
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]?.textContent?.trim()).toBe('Original 1 Original 2');
    expect(paragraphs[1]?.textContent?.trim()).toBe('Original 3 Original 4');
    expect(screen.getByRole('heading', { level: 1, name: 'A Rainy Saturday' })).toBeTruthy();
    // Parado no começo, nada está aceso.
    expect(lit()).toEqual([]);
  });

  it('clicar numa frase pula para o início dela e toca', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(sentenceButton(3));
    await sound();
    expect(el().currentTime).toBe(4);
    expect(el().paused).toBe(false);
    expect(playButton().getAttribute('aria-label')).toBe('Pausar');
    await frame();
    expect(lit()).toEqual([3]);
  });

  it('a frase acesa acompanha o áudio; no silêncio entre frases a anterior segue acesa', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(playButton());
    await sound();
    await seekTo(0.5);
    expect(lit()).toEqual([1]);
    await seekTo(2.0);
    expect(lit()).toEqual([2]);
    await seekTo(5.9);
    expect(lit()).toEqual([3]);
    await seekTo(6.0);
    expect(lit()).toEqual([4]);
  });

  it('a barra de frases também pula e toca', async () => {
    const user = userEvent.setup();
    await open();
    const segment = document.querySelector('[data-track="1"]') as HTMLElement;
    await user.click(segment);
    await sound();
    expect(el().currentTime).toBe(2);
    expect(el().paused).toBe(false);
    await frame();
    expect(lit()).toEqual([2]);
  });

  it('sem tempo: a frase não é botão, não acende e a barra não pula; o aviso leva a marcar', async () => {
    const sentences = [1, 2, 3, 4].map((n) => (n === 3 ? sentence(n, { startMs: null, endMs: null }) : sentence(n)));
    await open(study({ variants: [variant(1, { sentences })] }));
    expect(screen.queryByRole('button', { name: 'Original 3' })).toBeNull();
    expect(screen.getByText('Original 3')).toBeTruthy();
    expect(document.querySelector('[data-track="2"]')).toBeNull();
    expect(screen.getByRole('note').textContent).toContain('Falta marcar 1 de 4 frases');
    expect(screen.getByRole('link', { name: 'Marcar frases' }).getAttribute('href')).toContain('modo=marcar');
    // Passar pelo trecho sem tempo não acende a frase 3.
    const user = userEvent.setup();
    await user.click(playButton());
    await sound();
    await seekTo(4.5);
    expect(lit()).toEqual([2]);
  });
});

describe('C-06: repetir a frase', () => {
  it('ao chegar ao fim da frase volta ao início dela, tocando', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(sentenceButton(2));
    await sound();
    await user.click(loopButton());
    expect(loopButton().getAttribute('aria-pressed')).toBe('true');
    expect(looped()).toEqual([2]);
    await seekTo(4.01);
    expect(el().currentTime).toBe(2);
    expect(el().paused).toBe(false);
    await sound();
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  });

  it('anterior, próxima e o clique levam o laço junto; desligar segue o texto', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(sentenceButton(2));
    await sound();
    await user.click(loopButton());
    await user.click(screen.getByRole('button', { name: 'Próxima frase' }));
    expect(looped()).toEqual([3]);
    expect(el().currentTime).toBe(4);
    await user.click(screen.getByRole('button', { name: 'Frase anterior' }));
    expect(looped()).toEqual([2]);
    expect(el().currentTime).toBe(2);
    await user.click(sentenceButton(4));
    expect(looped()).toEqual([4]);
    expect(el().currentTime).toBe(6);
    await user.click(loopButton());
    expect(looped()).toEqual([]);
    expect(loopButton().getAttribute('aria-pressed')).toBe('false');
    // Sem laço, passar do fim da frase 4 (8 s) não volta.
    await seekTo(8.2);
    expect(el().currentTime).toBeCloseTo(8.2);
  });

  it('ligar o laço parado só marca a frase; ao tocar, começa por ela', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(loopButton());
    expect(looped()).toEqual([1]);
    expect(el().paused).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Próxima frase' }));
    expect(looped()).toEqual([2]);
    expect(el().currentTime).toBe(2);
    expect(el().paused).toBe(true);
  });
});

describe('C-07: velocidade', () => {
  it('entra com a de Ajustes, com o tom preservado, e mudar aqui não grava em Ajustes', async () => {
    const user = userEvent.setup();
    await open();
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 0,75×');
    expect(el().playbackRate).toBe(0.75);
    expect(el().preservesPitch).toBe(true);
    await user.click(speedButton());
    await user.click(await screen.findByRole('menuitemradio', { name: '1,25×' }));
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 1,25×');
    expect(el().playbackRate).toBe(1.25);
    // A tela só lê o texto: nenhuma outra chamada ao servidor.
    expect(Object.keys(server)).toEqual(['getStudyText']);
  });

  it('`-` e `+` andam uma opção e param nos limites', async () => {
    const user = userEvent.setup();
    await open(study({ defaultPlaybackRate: 0.5 }));
    await user.keyboard('-');
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 0,5×');
    await user.keyboard('+');
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 0,75×');
    await user.keyboard('++');
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 1×');
    await user.keyboard('{Shift>}={/Shift}');
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 1,25×');
    await user.keyboard('+');
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 1,25×');
    expect(el().playbackRate).toBe(1.25);
  });
});

describe('C-08: teclado', () => {
  it('espaço toca e pausa com o foco em vários botões, sem apertar o botão focado', async () => {
    const user = userEvent.setup();
    await open();
    for (const target of [loopButton(), sentenceButton(2), speedButton()]) {
      target.focus();
      // biome-ignore lint/performance/noAwaitInLoops: um botão de cada vez, com o som conferido entre as teclas
      await user.keyboard(' ');
      await sound();
      expect(getPlayer()?.getSnapshot().status).toBe('playing');
      await user.keyboard(' ');
      expect(el().paused).toBe(true);
    }
    // O botão de laço focado não foi apertado pelo espaço.
    expect(loopButton().getAttribute('aria-pressed')).toBe('false');
  });

  it('setas trocam de frase, R repete, e as teclas não valem com Ctrl, Alt ou Meta', async () => {
    const user = userEvent.setup();
    await open();
    await user.keyboard('r');
    expect(looped()).toEqual([1]);
    await user.keyboard('{ArrowRight}');
    expect(looped()).toEqual([2]);
    expect(el().currentTime).toBe(2);
    await user.keyboard('{ArrowLeft}');
    expect(looped()).toEqual([1]);
    await user.keyboard('R');
    expect(looped()).toEqual([]);
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey'] as const) {
      fireEvent.keyDown(window, { key: 'ArrowRight', [modifier]: true });
      fireEvent.keyDown(window, { key: 'r', [modifier]: true });
      fireEvent.keyDown(window, { key: '+', [modifier]: true });
      fireEvent.keyDown(window, { code: 'Space', key: ' ', [modifier]: true });
    }
    expect(el().currentTime).toBe(0);
    expect(looped()).toEqual([]);
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 0,75×');
    expect(el().paused).toBe(true);
  });

  it('com a lista de velocidade aberta as teclas não valem, e fechada voltam a valer', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(speedButton());
    await screen.findByRole('menu');
    fireEvent.keyDown(window, { key: 'r' });
    fireEvent.keyDown(window, { key: '-' });
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    expect(looped()).toEqual([]);
    expect(el().playCalls).toBe(0);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    // Escolher a velocidade só pelo menu aberto não mudou nada além do pedido; agora `-` vale.
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 0,75×');
    await user.keyboard('-');
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 0,5×');
  });
});

describe('C-10: modos e saída', () => {
  it('o seletor leva ao Desvendar na mesma variante; o Praticar está marcado', async () => {
    await open(study(), `${base}?variante=${variantId(2)}`);
    const nav = screen.getByRole('navigation', { name: 'Modo' });
    const links = [...nav.querySelectorAll('a')];
    expect(links.map((link) => link.textContent)).toEqual(['Desvendar', 'Praticar']);
    expect(links[0]?.getAttribute('href')).toBe(`/textos/${TEXT_ID}/desvendar?variante=${variantId(2)}`);
    expect(links[1]?.getAttribute('aria-current')).toBe('page');
    expect(links[0]?.hasAttribute('aria-current')).toBe(false);
    expect(screen.getByRole('link', { name: 'Voltar ao texto' }).getAttribute('href')).toBe(
      `/textos/${TEXT_ID}?variante=${variantId(2)}`,
    );
  });

  it('entrar pausa o que tocava, guardando o ponto; a sessão é só deste áudio', async () => {
    const OTHER = variantId(7);
    rig = createRig([audio(OTHER, { textId: 'outro-texto' }), audio(variantId(1), { textId: TEXT_ID })]);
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
    expect(player?.getSnapshot().status).toBe('playing');
    await open();
    expect(el().paused).toBe(true);
    expect(getPlayer()?.getSnapshot()).toMatchObject({ marking: true, variantId: variantId(1), queue: [variantId(1)] });
  });

  it('sair tocando para o som', async () => {
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(playButton());
    await sound();
    expect(el().paused).toBe(false);
    await act(async () => {
      await router.navigate({ to: '/textos' });
    });
    expect(el().paused).toBe(true);
    expect(getPlayer()?.getSnapshot().status).not.toBe('playing');
    expect(getPlayer()?.getSnapshot().marking).toBe(false);
  });

  it('o contador mostra o total de escutas do texto', async () => {
    await open();
    expect(screen.getByRole('status').textContent).toBe('23escutas');
  });
});
