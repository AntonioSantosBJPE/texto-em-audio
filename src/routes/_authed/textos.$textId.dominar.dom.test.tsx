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
import { axeViolations } from '@/shared/lib/test/axe';
import { configureListenQueue, getListenQueue, resetListenQueue } from '@/shared/listen/listen';
import type { QueuedListen } from '@/shared/listen/listen-queue';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import type { QueuedStudySession } from '@/shared/listen/study-session-queue';

const server = vi.hoisted(() => ({ getStudyText: vi.fn() }));
vi.mock('@/features/study/study.server', () => server);
const { Route: DominateRoute } = await import('./textos.$textId.dominar');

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
  const dominate = createRoute({
    ...(DominateRoute.options as object),
    getParentRoute: () => root,
    path: '/textos/$textId/dominar',
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([
      dominate,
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

const base = `/textos/${TEXT_ID}/dominar`;
const el = () => rig.element;
const playButton = () => screen.getByRole('button', { name: /^(Tocar|Pausar|Carregando)$/ });
const speedButton = () => screen.getByRole('button', { name: /^Velocidade / });
const status = () => document.querySelector('[data-repeat-status]')?.textContent;
const value = () => document.querySelector('[data-repeat-value]')?.textContent;
const ringTime = () => document.querySelector('[data-ring-time]')?.textContent;
const counter = () => document.querySelector('header [role="status"]')?.textContent;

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
  vi.restoreAllMocks();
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
const _seekTo = async (seconds: number) => {
  el().currentTime = seconds;
  await frame();
};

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
// Uma vez inteira: ouve os 36 s, chega ao fim e o som da vez seguinte começa (se houver).
async function wholePass() {
  await listenFor(36);
  await finish();
  await sound();
}
async function start(user: ReturnType<typeof userEvent.setup>) {
  await user.click(playButton());
  await sound();
}
const searchOf = (router: { state: { location: { search: unknown } } }) =>
  router.state.location.search as Record<string, unknown>;

describe('C-12: a tela e o valor da repetição na URL', () => {
  it('abre com N = 5, o anel, o seletor de três modos e as escutas do texto', async () => {
    await open(study(), `${base}?variante=${variantId(2)}`);
    expect(screen.getByRole('heading', { level: 1, name: 'A Rainy Saturday' })).toBeTruthy();
    expect(value()).toBe('5vezes');
    expect(status()).toBe('vez 1 de 5');
    expect(ringTime()).toBe('00:00');
    expect(document.body.textContent).toContain('de 00:36');
    expect(counter()).toBe('23escutas');
    const links = [...screen.getByRole('navigation', { name: 'Modo' }).querySelectorAll('a')];
    expect(links.map((link) => link.textContent)).toEqual(['Desvendar', 'Praticar', 'Dominar']);
    expect(links[2]?.getAttribute('aria-current')).toBe('page');
    expect(links[0]?.getAttribute('href')).toBe(`/textos/${TEXT_ID}/desvendar?variante=${variantId(2)}`);
    expect(links[1]?.getAttribute('href')).toBe(`/textos/${TEXT_ID}/praticar?variante=${variantId(2)}`);
    expect(screen.queryByText(/Falta marcar/)).toBeNull();
  });

  it('`repetir` e `minutos` válidos entram; juntos, `repetir` ganha', async () => {
    await open(study(), `${base}?repetir=7`);
    expect(value()).toBe('7vezes');
    cleanup();
    await open(study(), `${base}?minutos=25`);
    expect(value()).toBe('25min');
    expect(status()).toBe('restam 25:00 · 0 vezes');
    cleanup();
    await open(study(), `${base}?repetir=3&minutos=25`);
    expect(value()).toBe('3vezes');
  });

  it.each([
    ['repetir=0'],
    ['repetir=21'],
    ['repetir=abc'],
    ['repetir=2.5'],
    ['minutos=7'],
    ['minutos=65'],
    ['minutos=0'],
  ])('valor inválido (%s) cai no padrão e a URL se corrige', async (query) => {
    const { router } = await open(study(), `${base}?${query}`);
    await act(settle);
    expect(value()).toBe('5vezes');
    expect(searchOf(router).repetir).toBeUndefined();
    expect(searchOf(router).minutos).toBeUndefined();
  });

  it('+ e − escrevem na URL trocando a entrada (Voltar continua saindo), e param em 1 e 20', async () => {
    const user = userEvent.setup();
    const { router } = await open(study(), `${base}?repetir=19`);
    const length = router.history.length;
    await user.click(screen.getByRole('button', { name: 'Mais' }));
    await act(settle);
    expect(searchOf(router).repetir).toBe(20);
    expect(value()).toBe('20vezes');
    await user.click(screen.getByRole('button', { name: 'Mais' }));
    await act(settle);
    expect(value()).toBe('20vezes');
    expect(router.history.length).toBe(length);
    await user.click(screen.getByRole('button', { name: 'Menos' }));
    await act(settle);
    expect(searchOf(router).repetir).toBe(19);
  });

  it('voltar a 5 tira o parâmetro; X minutos vai de 5 em 5 e a URL guarda `minutos`', async () => {
    const user = userEvent.setup();
    const { router } = await open(study(), `${base}?repetir=6`);
    await user.click(screen.getByRole('button', { name: 'Menos' }));
    await act(settle);
    expect(searchOf(router).repetir).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'X minutos' }));
    await act(settle);
    expect(searchOf(router).minutos).toBe(15);
    expect(value()).toBe('15min');
    await user.click(screen.getByRole('button', { name: 'Mais' }));
    await act(settle);
    expect(searchOf(router).minutos).toBe(20);
    for (let step = 0; step < 4; step += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: um clique de cada vez
      await user.click(screen.getByRole('button', { name: 'Menos' }));
      await act(settle);
    }
    expect(searchOf(router).minutos).toBe(5);
    expect(screen.getByRole('button', { name: 'X minutos' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'N vezes' }));
    await act(settle);
    expect(searchOf(router).minutos).toBeUndefined();
    expect(value()).toBe('5vezes');
  });

  it('variante que não existe na URL abre a primeira e a URL se corrige', async () => {
    const { router } = await open(study(), `${base}?variante=${variantId(9)}&repetir=3`);
    await act(settle);
    expect(searchOf(router).variante).toBeUndefined();
    expect(searchOf(router).repetir).toBe(3);
  });
});

describe('C-10: cada vez que o áudio chega ao fim', () => {
  it('tocar até o fim conta uma escuta (fila e contador), soma a vez e já recomeça do zero', async () => {
    const user = userEvent.setup();
    deliver = () => new Promise(() => undefined);
    await open();
    await start(user);
    await wholePass();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ textId: TEXT_ID, variantId: variantId(1) });
    expect(counter()).toBe('24escutas');
    expect(status()).toBe('vez 2 de 5');
    expect(el().paused).toBe(false);
    expect(el().currentTime).toBe(0);
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  });

  it('pular quase tudo chega ao fim e conta a vez, sem escuta', async () => {
    const user = userEvent.setup();
    await open();
    await start(user);
    await listenFor(4);
    el().currentTime = 34;
    await finish();
    await sound();
    expect(sent).toHaveLength(0);
    expect(counter()).toBe('23escutas');
    expect(status()).toBe('vez 2 de 5');
  });

  it('N = 2: para depois de duas vezes, com "Pronto", as escutas somadas e "Ouvir mais 2 vezes"', async () => {
    const user = userEvent.setup();
    // O servidor não responde: o contador é o do aparelho (total + fila), como com a rede fora.
    deliver = () => new Promise(() => undefined);
    await open(study(), `${base}?repetir=2`);
    await start(user);
    await wholePass();
    expect(status()).toBe('vez 2 de 2');
    await listenFor(36);
    await finish();
    expect(screen.getByText('Pronto: 2 de 2 vezes.')).toBeTruthy();
    expect(screen.getByText('+2 escutas neste texto')).toBeTruthy();
    expect(counter()).toBe('25escutas');
    expect(el().paused).toBe(true);
    expect(el().currentTime).toBe(0);
    expect(screen.queryByRole('button', { name: /^(Tocar|Pausar)$/ })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ouvir mais 2 vezes' }));
  });

  it('o "Pronto" soma só as vezes que contaram escuta: uma vez pulada entra na conta, sem escuta', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?repetir=2`);
    await start(user);
    await listenFor(4);
    el().currentTime = 34;
    await finish();
    await sound();
    await listenFor(36);
    await finish();
    expect(screen.getByText('Pronto: 2 de 2 vezes.')).toBeTruthy();
    expect(screen.getByText('+1 escuta neste texto')).toBeTruthy();
  });

  it('pular parado até o fim não conta vez, e tocar parte do começo', async () => {
    const user = userEvent.setup();
    await open();
    for (let step = 0; step < 8; step += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: uma tecla de cada vez
      await user.keyboard('{ArrowRight}');
    }
    expect(el().currentTime).toBe(36);
    expect(status()).toBe('vez 1 de 5');
    await start(user);
    expect(el().currentTime).toBe(0);
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  });

  it('"Ouvir mais" zera a contagem, toca do começo e leva o foco ao botão de tocar', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?repetir=1`);
    await start(user);
    await listenFor(36);
    await finish();
    await user.click(screen.getByRole('button', { name: 'Ouvir mais 1 vez' }));
    await sound();
    expect(status()).toBe('vez 1 de 1');
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
    expect(document.activeElement).toBe(playButton());
    await listenFor(36);
    await finish();
    expect(screen.getByText('+1 escuta neste texto')).toBeTruthy();
  });

  it('no "Pronto" o espaço faz o mesmo que "Ouvir mais"', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?repetir=1`);
    await start(user);
    await listenFor(36);
    await finish();
    await user.keyboard(' ');
    await sound();
    expect(screen.queryByText(/^Pronto/)).toBeNull();
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  });

  it('baixar N abaixo do que já foi só encerra no fim da vez corrente', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?repetir=4`);
    await start(user);
    await wholePass();
    await wholePass();
    expect(status()).toBe('vez 3 de 4');
    for (let step = 0; step < 3; step += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: um clique de cada vez
      await user.click(screen.getByRole('button', { name: 'Menos' }));
      await act(settle);
    }
    expect(value()).toBe('1vezes');
    // Ainda tocando a terceira: nada encerra no meio.
    expect(screen.queryByText(/^Pronto/)).toBeNull();
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
    await listenFor(36);
    await finish();
    expect(screen.getByText('Pronto: 1 de 1 vez.')).toBeTruthy();
    expect(screen.getByText('+3 escutas neste texto')).toBeTruthy();
  });

  it('trocar de modo zera a contagem, mas o áudio segue tocando e a passada não zera', async () => {
    const user = userEvent.setup();
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await open();
    await start(user);
    await wholePass();
    expect(status()).toBe('vez 2 de 5');
    await listenFor(30);
    await user.click(screen.getByRole('button', { name: 'X minutos' }));
    await act(settle);
    expect(status()).toBe('restam 15:00 · 0 vezes');
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
    // A passada em curso (30 s já ouvidos) ainda vale: terminar a vez conta a escuta.
    await listenFor(6);
    await finish();
    await sound();
    expect(sent).toHaveLength(2);
    expect(status()).toBe('restam 15:00 · 1 vez');
  });
});

describe('C-09: X minutos conta só o tempo tocando e termina a vez em curso', () => {
  let now: number;
  beforeEach(() => {
    now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  it('com o tempo esgotado no meio da vez, a vez termina; só então aparece "Pronto: N vezes em X minutos"', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?minutos=5`);
    await start(user);
    now += 298_000;
    await listenFor(36);
    await finish();
    await sound();
    expect(screen.queryByText(/^Pronto/)).toBeNull();
    expect(status()).toBe('restam 00:02 · 1 vez');
    // Os 5 minutos acabam no meio da segunda vez: ela segue e só termina no fim.
    now += 5000;
    await listenFor(10);
    await user.keyboard('+');
    expect(status()).toBe('tempo acabou · termina esta vez · 1 vez');
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
    await listenFor(26);
    await finish();
    expect(screen.getByText('Pronto: 2 vezes em 5 minutos.')).toBeTruthy();
    expect(screen.getByText('+2 escutas neste texto')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ouvir mais 5 minutos' })).toBeTruthy();
    expect(el().currentTime).toBe(0);
  });

  it('pausar congela o que resta: o tempo parado não conta', async () => {
    const user = userEvent.setup();
    await open(study(), `${base}?minutos=5`);
    await start(user);
    now += 10_000;
    await user.click(playButton());
    expect(el().paused).toBe(true);
    now += 3_600_000;
    await user.click(playButton());
    await sound();
    now += 1000;
    await listenFor(36);
    await finish();
    await sound();
    expect(screen.queryByText(/^Pronto/)).toBeNull();
    expect(status()).toBe('restam 04:49 · 1 vez');
  });
});

describe('C-11: controles e teclado', () => {
  it('avançar e voltar 5 s; não passa do começo', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Avançar 5 segundos' }));
    expect(el().currentTime).toBe(5);
    await user.click(screen.getByRole('button', { name: 'Avançar 5 segundos' }));
    expect(el().currentTime).toBe(10);
    await user.click(screen.getByRole('button', { name: 'Voltar 5 segundos' }));
    expect(el().currentTime).toBe(5);
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(el().currentTime).toBe(0);
    await user.keyboard('{ArrowRight}');
    expect(el().currentTime).toBe(5);
  });

  it('a velocidade entra com a de Ajustes, muda pelo menu e por - e +, e não grava em Ajustes', async () => {
    const user = userEvent.setup();
    await open();
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 0,75×');
    expect(el().playbackRate).toBe(0.75);
    await user.click(speedButton());
    await user.click(await screen.findByRole('menuitemradio', { name: '1,25×' }));
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 1,25×');
    expect(el().playbackRate).toBe(1.25);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    await user.keyboard('-');
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 1×');
    await user.keyboard('{Shift>}={/Shift}');
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 1,25×');
    expect(Object.keys(server)).toEqual(['getStudyText']);
  });

  it('espaço toca e pausa com o foco em vários botões, sem apertar o botão focado', async () => {
    const user = userEvent.setup();
    await open();
    for (const target of [
      screen.getByRole('button', { name: 'Mais' }),
      screen.getByRole('button', { name: 'X minutos' }),
      speedButton(),
    ]) {
      target.focus();
      // biome-ignore lint/performance/noAwaitInLoops: um botão de cada vez, com o som conferido entre as teclas
      await user.keyboard(' ');
      await sound();
      expect(getPlayer()?.getSnapshot().status).toBe('playing');
      await user.keyboard(' ');
      expect(el().paused).toBe(true);
    }
    expect(value()).toBe('5vezes');
    expect(screen.getByRole('button', { name: 'N vezes' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('as teclas não valem com Ctrl, Alt ou Meta', async () => {
    await open();
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey'] as const) {
      fireEvent.keyDown(window, { key: 'ArrowRight', [modifier]: true });
      fireEvent.keyDown(window, { key: '+', [modifier]: true });
      fireEvent.keyDown(window, { code: 'Space', key: ' ', [modifier]: true });
    }
    expect(el().currentTime).toBe(0);
    expect(speedButton().getAttribute('aria-label')).toBe('Velocidade 0,75×');
    expect(el().paused).toBe(true);
  });

  it('com a lista de velocidade aberta as teclas não valem, e fechada voltam a valer', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(speedButton());
    await screen.findByRole('menu');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    expect(el().currentTime).toBe(0);
    expect(el().playCalls).toBe(0);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    await user.keyboard('{ArrowRight}');
    expect(el().currentTime).toBe(5);
  });
});

describe('C-14: entrar e sair', () => {
  it('sair tocando para o som', async () => {
    const user = userEvent.setup();
    await open();
    await start(user);
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
    cleanup();
    await act(settle);
    expect(el().paused).toBe(true);
    expect(getPlayer()?.getSnapshot().session).toBe(false);
  });
});

describe('C-15: textos incompletos e outras telas', () => {
  it('sem áudio: aviso com "Enviar áudio" na variante da URL e sem controles de som', async () => {
    await open(study({ variants: [variant(1, { audioFileId: null, audioDurationMs: null })] }));
    expect(screen.getByRole('heading', { name: 'Este texto ainda não tem áudio.' })).toBeTruthy();
    expect(screen.getByText('Para ouvir no Dominar, envie o áudio.')).toBeTruthy();
    expect(counter()).toBeUndefined();
    expect(screen.getByRole('link', { name: 'Enviar áudio' }).getAttribute('href')).toBe(
      `/textos/${TEXT_ID}/editar?passo=3`,
    );
    expect(screen.queryByRole('button', { name: /^(Tocar|Pausar)$/ })).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Modo' })).toBeTruthy();
    expect(getPlayer()?.getSnapshot().session).toBe(false);
  });

  it('marcação parcial ou nenhuma: toca e conta, sem aviso de marcar', async () => {
    const user = userEvent.setup();
    const sentences = [1, 2, 3, 4].map((n) => sentence(n, n < 3 ? { startMs: null, endMs: null } : {}));
    await open(study({ variants: [variant(1, { sentences })] }));
    expect(screen.queryByText(/Falta marcar/)).toBeNull();
    await start(user);
    await wholePass();
    expect(sent).toHaveLength(1);
  });

  it('sem frases também toca: o Dominar só exige o áudio', async () => {
    const user = userEvent.setup();
    await open(study({ variants: [variant(1, { sentences: [] })] }));
    await start(user);
    expect(getPlayer()?.getSnapshot().status).toBe('playing');
  });

  it('não encontrado (inexistente ou de outra conta): o aviso e o caminho de volta', async () => {
    server.getStudyText.mockResolvedValue({ status: 'not-found' });
    await renderAt(base);
    expect(await screen.findByText('Texto não encontrado')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar para Textos' })).toBeTruthy();
    expect(getPlayer()?.getSnapshot().session).toBe(false);
  });

  it('a lateral do computador diz a fase, a divisão das escutas e onde a fase muda', async () => {
    await open(
      study({
        phase: 'mastering',
        listens: {
          total: 64,
          byPhase: [
            { phase: 'practicing', count: 23 },
            { phase: 'mastering', count: 41 },
          ],
        },
      }),
    );
    const side = screen.getByRole('complementary', { name: 'Neste texto' });
    expect(within(side).getByText('Dominar')).toBeTruthy();
    expect(within(side).getByText('Praticar: 23 · Dominar: 41')).toBeTruthy();
    expect(within(side).getByText(/em “Mudar de fase”/)).toBeTruthy();
  });
});

describe('C-16: falha e demora', () => {
  it('o texto falhando: aviso, "Tentar de novo" busca outra vez e mostra a tela', async () => {
    server.getStudyText.mockRejectedValueOnce(new Error('sem rede'));
    server.getStudyText.mockResolvedValue(found(study()));
    await renderAt(base);
    expect(await screen.findByText('Não foi possível carregar o texto')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('button', { name: 'Mais' })).toBeTruthy();
    expect(server.getStudyText).toHaveBeenCalledTimes(2);
  });

  it('o texto demorando: o esqueleto, nunca página vazia, e depois a tela', async () => {
    let release: (result: StudyTextResult) => void = () => undefined;
    server.getStudyText.mockReturnValue(new Promise<StudyTextResult>((resolve) => (release = resolve)));
    const queryClient = new QueryClient();
    const root = createRootRoute({ component: Outlet });
    const route = createRoute({
      ...(DominateRoute.options as object),
      getParentRoute: () => root,
      path: '/textos/$textId/dominar',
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
    expect(await screen.findByRole('button', { name: 'Mais' })).toBeTruthy();
    expect(screen.queryByRole('status', { name: 'Carregando o texto' })).toBeNull();
  });

  it('o áudio falhando: aviso, a tela segue lá e "Tentar de novo" carrega, com o foco no botão de tocar', async () => {
    const user = userEvent.setup();
    rig.failNextFetch();
    await open();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível tocar. Confira a conexão.');
    expect(screen.getByRole('button', { name: 'Mais' })).toBeTruthy();
    await user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    el().loaded();
    await sound();
    expect(screen.queryByRole('alert')).toBeNull();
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
    expect(screen.getByRole('button', { name: 'Mais' })).toBeTruthy();
    await act(async () => {
      slow.release([audio(variantId(1), { textId: TEXT_ID })]);
      await settle();
    });
    el().loaded();
    await sound();
    expect(playButton().getAttribute('aria-label')).toBe('Pausar');
  });

  it('áudio apagado: aviso sem "Tentar de novo"', async () => {
    const user = userEvent.setup();
    rig = createRig([]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    await open();
    await user.click(playButton());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Este áudio não existe mais.');
    expect(within(alert).queryByRole('button')).toBeNull();
  });
});

describe('acessibilidade (axe) nos estados principais', () => {
  it('parado, tocando e pronto (fim da última vez)', async () => {
    const user = userEvent.setup();
    const { container } = await open();
    expect(await axeViolations(container)).toEqual([]);
    await start(user);
    await listenFor(6);
    expect(await axeViolations(container)).toEqual([]);
    await listenFor(30);
    await finish();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('sem áudio', async () => {
    const { container } = await open(study({ variants: [variant(1, { audioFileId: null, audioDurationMs: null })] }));
    expect(await axeViolations(container)).toEqual([]);
  });

  it('falha ao carregar o áudio', async () => {
    rig.failNextFetch();
    const { container } = await open();
    await screen.findByRole('alert');
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('C-13: tela escondida (sem laço de quadros)', () => {
  it('a vez continua medida e conta, e a seguinte recomeça, sem nenhum quadro', async () => {
    const user = userEvent.setup();
    await open();
    await start(user);
    await listenFor(6);
    rig.setVisible(false);
    await listenFor(30);
    expect(rig.pendingFrames()).toBe(0);
    await finish();
    await sound();
    expect(sent).toHaveLength(1);
    expect(status()).toBe('vez 2 de 5');
  });
});

describe('C-02: tempo de estudo na tela', () => {
  it('interagir por 35 s e sair entrega uma sessão do modo "master" desta variante pela fila', async () => {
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
      mode: 'master',
      activeSeconds: 35,
    });
  });
});
