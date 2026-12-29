import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudySentence, StudyText, StudyTextResult, StudyVariant } from '@/domain/study';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, type Rig, settle, variantId } from '@/shared/audio/player-test-kit';
import { newId } from '@/shared/lib/id';
import { configureListenQueue, getListenQueue, resetListenQueue } from '@/shared/listen/listen';
import type { QueuedListen } from '@/shared/listen/listen-queue';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import type { QueuedStudySession } from '@/shared/listen/study-session-queue';

const server = vi.hoisted(() => ({ getStudyText: vi.fn() }));
vi.mock('@/features/study/study.server', () => server);
// No teste não há o plugin que escolhe o lado do cookie.
vi.mock('@/shared/lib/word-colors-state', () => ({ readWordColors: () => true }));
// As palavras têm testes próprios (`features/study`): aqui o texto não tem nenhuma.
vi.mock('@/shared/words/words.server', () => ({
  getTextWords: vi.fn(async () => ({ status: 'not-found' })),
  getDictionary: vi.fn(),
  applyWordOp: vi.fn(),
}));
const { Route: PracticeRoute } = await import('./textos.$textId.praticar');

const TEXT_ID = '019f0000-0000-7000-8000-00000000aaaa';
let rig: Rig;
let studySent: QueuedStudySession[];

function sentence(n: number, overrides: Partial<StudySentence> = {}): StudySentence {
  return {
    id: `019f0000-0000-7000-8000-0000000b${String(n).padStart(4, '0')}`,
    original: `Original ${n}`,
    endsParagraph: n === 2,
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
    audioDurationMs: 36_000,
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
    listens: { total: 23, byPhase: [] },
    createdAt: '2026-12-01T09:00:00.000Z',
    phaseChanges: [],
    defaultPlaybackRate: 0.75,
    timezone: 'America/Recife',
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
// Com as cores, quem leva o `aria-current` é o botão de tocar dentro da frase.
const lit = () =>
  [1, 2, 3, 4].filter((n) => {
    const line = byIndex(n);
    return line?.getAttribute('aria-current') === 'true' || line?.querySelector('[aria-current="true"]') != null;
  });
const looped = () => [1, 2, 3, 4].filter((n) => byIndex(n)?.hasAttribute('data-loop'));

let sent: QueuedListen[];
let deliver: () => Promise<{ status: 'recorded' | 'rejected' | 'wrong_account' }>;

beforeEach(() => {
  server.getStudyText.mockReset();
  // A fila de escutas: guarda no aparelho e envia pelo que o teste decidir (rede fora, resposta pendente).
  window.localStorage.clear();
  resetListenQueue();
  sent = [];
  deliver = async () => ({ status: 'recorded' });
  configureListenQueue(async (item) => {
    sent.push(item);
    return deliver();
  });
  getListenQueue()?.signIn('usuario-1');
  // A fila de sessões de estudo (spec 1.9): guarda no aparelho e envia pelo fake.
  resetStudyQueue();
  studySent = [];
  configureStudyQueue(async (item) => {
    studySent.push(item);
    return { status: 'recorded' };
  });
  getStudyQueue()?.signIn('usuario-1');
  rig = createRig([1, 2].map((n) => audio(variantId(n), { textId: TEXT_ID })));
  rig.element.durationSeconds = 36;
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
});
afterEach(() => {
  vi.useRealTimers();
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
  it('o seletor leva ao Desvendar e ao Dominar na mesma variante; o Praticar está marcado', async () => {
    await open(study(), `${base}?variante=${variantId(2)}`);
    const nav = screen.getByRole('navigation', { name: 'Modo' });
    const links = [...nav.querySelectorAll('a')];
    expect(links.map((link) => link.textContent)).toEqual(['Desvendar', 'Praticar', 'Dominar']);
    expect(links[2]?.getAttribute('href')).toBe(`/textos/${TEXT_ID}/dominar?variante=${variantId(2)}`);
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
    expect(getPlayer()?.getSnapshot()).toMatchObject({ session: true, variantId: variantId(1), queue: [variantId(1)] });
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
    expect(getPlayer()?.getSnapshot().session).toBe(false);
  });

  it('o contador mostra o total de escutas do texto', async () => {
    await open();
    expect(listenCount()).toBe('23escutas');
  });
});

// Faz o áudio andar como o navegador: de 2 em 2 s, com um `timeupdate` por passo (nunca por quadro).
async function listenFor(seconds: number) {
  for (let done = 0; done < seconds; done += 2) {
    el().advance(Math.min(2, seconds - done));
    el().emit('timeupdate');
  }
  await act(settle);
}
const finish = () =>
  act(async () => {
    el().finish();
    await settle();
  });
const position = () => getPlayer()?.getPositionMs() ?? -1;
// O aviso de armazenamento deixa a região viva dele montada e vazia; o contador é a outra.
const listenCount = () => screen.getAllByRole('status').find((region) => region.textContent !== '')?.textContent;

async function start(user: ReturnType<typeof userEvent.setup>) {
  await user.click(playButton());
  await sound();
}

describe('C-04: a passada vira escuta', () => {
  it('tocar até o fim conta uma escuta (a 0,75× também): sobe o contador, envia uma vez e volta ao começo parado', async () => {
    const user = userEvent.setup();
    deliver = () => new Promise(() => undefined);
    await open();
    await start(user);
    await listenFor(36);
    await finish();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ textId: TEXT_ID, variantId: variantId(1) });
    expect(listenCount()).toBe('24escutas');
    expect(position()).toBe(0);
    expect(el().paused).toBe(true);
    expect(playButton().getAttribute('aria-label')).toBe('Tocar');
    expect(lit()).toEqual([]);
  });

  it('a 1× também; a passada seguinte parte do zero e conta de novo, sem somar com a anterior', async () => {
    const user = userEvent.setup();
    deliver = () => new Promise(() => undefined);
    await open(study({ defaultPlaybackRate: 1 }));
    await start(user);
    await listenFor(36);
    await finish();
    expect(sent).toHaveLength(1);
    // Segunda passada: só 10 s tocados, menos de 80%. O que a primeira cobriu não vale aqui.
    await start(user);
    await listenFor(10);
    await finish();
    expect(sent).toHaveLength(1);
    expect(listenCount()).toBe('24escutas');
  });

  it('com a maior parte pulada não conta', async () => {
    const user = userEvent.setup();
    await open();
    await start(user);
    await listenFor(4);
    await act(async () => getPlayer()?.seekTo(30_000));
    await listenFor(6);
    await finish();
    expect(sent).toHaveLength(0);
    expect(listenCount()).toBe('23escutas');
    expect(position()).toBe(0);
  });

  it('com o laço ligado o tempo todo não conta, e a passada só termina quando a pessoa o desliga e segue até o fim', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(sentenceButton(2));
    await sound();
    await user.click(loopButton());
    for (let round = 0; round < 6; round++) {
      // biome-ignore lint/performance/noAwaitInLoops: cada volta do laço depende da anterior
      await listenFor(2);
      await seekTo(4.01);
      await sound();
    }
    expect(sent).toHaveLength(0);
    await user.click(loopButton());
    // O laço cobriu só a frase 2: pular para perto do fim e terminar não chega aos 80%.
    await act(async () => getPlayer()?.seekTo(30_000));
    await listenFor(6);
    await finish();
    expect(sent).toHaveLength(0);
  });

  it('laço ligado só no meio conta (D16): o que foi coberto vale, repetir não soma de novo', async () => {
    const user = userEvent.setup();
    await open();
    await start(user);
    await listenFor(4);
    await user.keyboard('r');
    expect(looped()).toEqual([3]);
    for (let round = 0; round < 3; round++) {
      // biome-ignore lint/performance/noAwaitInLoops: cada volta do laço depende da anterior
      await listenFor(2);
      await seekTo(6.01);
      await sound();
    }
    await user.keyboard('r');
    expect(looped()).toEqual([]);
    await listenFor(30);
    await finish();
    expect(sent).toHaveLength(1);
  });

  it('a escuta mora na fila do aparelho: sem rede ela sobe no contador e fica guardada', async () => {
    const user = userEvent.setup();
    deliver = async () => {
      throw new Error('sem rede');
    };
    await open();
    await start(user);
    await listenFor(36);
    await finish();
    expect(listenCount()).toBe('24escutas');
    const stored = Object.entries(window.localStorage).find(([key]) => key.includes('listen-queue'));
    expect(JSON.parse(stored?.[1] ?? '[]')).toHaveLength(1);
    // O aviso discreto só vem com mais de 1 h na fila.
    expect(screen.getAllByRole('status').filter((region) => region.textContent !== '')).toHaveLength(1);
  });
});

describe('D6: aviso da fila parada', () => {
  // Uma escuta deste texto que não saiu há `ageMs` (a rede está fora, então ela continua na fila).
  async function openWithStuckListen(ageMs: number) {
    deliver = async () => {
      throw new Error('sem rede');
    };
    getListenQueue()?.signOut();
    window.localStorage.setItem(
      'tea.listen-queue.v1.usuario-1',
      JSON.stringify([
        {
          id: newId(),
          textId: TEXT_ID,
          variantId: variantId(1),
          listenedAt: new Date(Date.now() - ageMs).toISOString(),
        },
      ]),
    );
    getListenQueue()?.signIn('usuario-1');
    await open();
  }

  it('com uma escuta esperando há mais de 1 h, a tela avisa quantas faltam enviar', async () => {
    await openWithStuckListen(61 * 60 * 1000);
    expect(screen.getByText(/1 escuta ainda não foi enviada\./)).toBeTruthy();
  });

  it('com menos de 1 h na fila, nenhum aviso', async () => {
    await openWithStuckListen(59 * 60 * 1000);
    expect(screen.queryByText(/ainda não foi enviada/)).toBeNull();
  });
});

describe('C-09: tela bloqueada (a página escondida, sem laço de quadros)', () => {
  it('a passada continua sendo medida e conta, mesmo sem nenhum quadro', async () => {
    const user = userEvent.setup();
    await open();
    await start(user);
    await listenFor(6);
    rig.setVisible(false);
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
    await listenFor(30);
    expect(rig.pendingFrames()).toBe(0);
    await finish();
    expect(sent).toHaveLength(1);
  });
});

describe('C-11: textos incompletos e outras telas', () => {
  it('sem áudio: aviso com "Enviar áudio" na variante da URL, sem controles de som e sem mexer no motor', async () => {
    await open(study({ variants: [variant(1, { audioFileId: null, audioDurationMs: null })] }));
    expect(screen.getByRole('heading', { name: 'Este texto ainda não tem áudio' })).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Enviar áudio' });
    expect(link.getAttribute('href')).toBe(`/textos/${TEXT_ID}/editar?passo=3`);
    expect(screen.queryByRole('button', { name: /^(Tocar|Pausar)$/ })).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Modo' })).toBeTruthy();
    expect(getPlayer()?.getSnapshot().session).toBe(false);
    expect(rig.fetchPlayable).not.toHaveBeenCalled();
  });

  it('marcação parcial: toca e conta; a frase sem tempo não acende', async () => {
    const user = userEvent.setup();
    const sentences = [1, 2, 3, 4].map((n) => (n === 4 ? sentence(n, { startMs: null, endMs: null }) : sentence(n)));
    await open(study({ variants: [variant(1, { sentences })] }));
    expect(screen.getByRole('note').textContent).toContain('Falta marcar 1 de 4 frases');
    await start(user);
    await listenFor(36);
    await finish();
    expect(sent).toHaveLength(1);
  });

  it('uma frase só: toca, acende e conta', async () => {
    const user = userEvent.setup();
    rig = createRig([audio(variantId(1), { textId: TEXT_ID, durationMs: 8000 })]);
    rig.element.durationSeconds = 8;
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    await open(study({ variants: [variant(1, { audioDurationMs: 8000, sentences: [sentence(1, { endMs: 8000 })] })] }));
    expect(screen.getAllByRole('button', { name: 'Original 1' })).toHaveLength(1);
    await start(user);
    await listenFor(2);
    await frame();
    expect(lit()).toEqual([1]);
    await listenFor(6);
    await finish();
    expect(sent).toHaveLength(1);
    // Sem outra frase, "próxima" não faz nada.
    await user.keyboard('{ArrowRight}');
    expect(position()).toBe(0);
  });

  it('sem frases: o aviso com "Adicionar frases"', async () => {
    await open(study({ variants: [variant(1, { sentences: [] })] }));
    expect(screen.getByRole('link', { name: 'Adicionar frases' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tocar' })).toBeNull();
  });

  it('não encontrado: o aviso e o caminho de volta; o que tocava para', async () => {
    server.getStudyText.mockResolvedValue({ status: 'not-found' });
    await renderAt(base);
    expect(await screen.findByText('Texto não encontrado')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar para Textos' })).toBeTruthy();
    expect(getPlayer()?.getSnapshot().session).toBe(false);
  });

  it('variante que não existe na URL abre a primeira e a URL se corrige', async () => {
    const { router } = await open(study(), `${base}?variante=${variantId(9)}`);
    await act(settle);
    expect((router.state.location.search as { variante?: string }).variante).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Original 1' })).toBeTruthy();
  });
});

describe('C-12: falha e demora', () => {
  it('o texto falhando: aviso, "Tentar de novo" busca outra vez e mostra a tela', async () => {
    server.getStudyText.mockRejectedValueOnce(new Error('sem rede'));
    server.getStudyText.mockResolvedValue(found(study()));
    await renderAt(base);
    expect(await screen.findByText('Não foi possível carregar o texto')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('button', { name: 'Original 1' })).toBeTruthy();
    expect(server.getStudyText).toHaveBeenCalledTimes(2);
  });

  it('o texto demorando: o esqueleto no formato da tela, nunca página vazia, e depois a tela', async () => {
    let release: (result: StudyTextResult) => void = () => undefined;
    server.getStudyText.mockReturnValue(new Promise<StudyTextResult>((resolve) => (release = resolve)));
    const queryClient = new QueryClient();
    const root = createRootRoute({ component: Outlet });
    const route = createRoute({
      ...(PracticeRoute.options as object),
      getParentRoute: () => root,
      path: '/textos/$textId/praticar',
      pendingMs: 0,
    } as never);
    const router = createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory({ initialEntries: [base] }),
      context: { queryClient },
    } as never);
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('status', { name: 'Carregando o texto' })).toBeTruthy();
    await act(async () => release(found(study())));
    expect(await screen.findByRole('button', { name: 'Original 1' })).toBeTruthy();
    expect(screen.queryByRole('status', { name: 'Carregando o texto' })).toBeNull();
  });

  it('o áudio falhando: aviso, o texto segue lá e "Tentar de novo" carrega, com o foco no botão de tocar', async () => {
    const user = userEvent.setup();
    rig.failNextFetch();
    await open();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível tocar. Confira a conexão.');
    expect(screen.getByRole('button', { name: 'Original 3' })).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    el().loaded();
    await sound();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
    expect(document.activeElement).toBe(playButton());
  });

  it('2.1f: o áudio falhando outra vez depois do "Tentar de novo": o foco fica no botão de tocar', async () => {
    const user = userEvent.setup();
    rig.failNextFetch();
    await open();
    const retry = within(await screen.findByRole('alert')).getByRole('button', { name: 'Tentar de novo' });
    retry.focus();
    rig.failNextFetch();
    await user.keyboard('{Enter}');
    await act(settle);
    expect(screen.getByRole('alert').textContent).toContain('Não foi possível tocar.');
    expect(document.activeElement).toBe(playButton());
  });

  it('o áudio demorando: o botão só mostra "Carregando" depois de 0,3 s, e o resto da tela segue', async () => {
    await open();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const slow = rig.hold();
    await user.click(playButton());
    expect(playButton().getAttribute('aria-busy')).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(380));
    expect(playButton().getAttribute('aria-label')).toBe('Carregando');
    expect(screen.getByRole('button', { name: 'Original 2' })).toBeTruthy();
    await act(async () => {
      slow.release([audio(variantId(1), { textId: TEXT_ID })]);
      await settle();
    });
    el().loaded();
    await sound();
    expect(playButton().getAttribute('aria-label')).toBe('Pausar');
  });

  it('áudio apagado: aviso sem "Tentar de novo", o texto continua', async () => {
    const user = userEvent.setup();
    rig = createRig([]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    await open();
    await user.click(playButton());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Este áudio não existe mais.');
    expect(within(alert).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Original 2' })).toBeTruthy();
  });
});

describe('C-02: tempo de estudo na tela', () => {
  it('interagir por 35 s e sair entrega uma sessão do modo "practice" desta variante pela fila', async () => {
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
      mode: 'practice',
      activeSeconds: 35,
    });
  });
});
