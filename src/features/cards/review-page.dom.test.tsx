import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configurePlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, variantId } from '@/shared/audio/player-test-kit';
import { rememberRemovedSentence } from '@/shared/cards/removed-sentences';
import { axeViolations } from '@/shared/lib/test/axe';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import { getReviewQueue } from '@/shared/review/review-queue';
import { splitPending } from '@/shared/review/review-waiting';
import { deckCard, deferred, renderRoute, reviewDeck } from './cards-test-utils';

const server = vi.hoisted(() => ({ getReviewDeck: vi.fn(), recordReview: vi.fn() }));
vi.mock('./cards.server', () => server);
const chunk = vi.hoisted(() => ({ loadUnravel: vi.fn(async () => true) }));
vi.mock('./unravel-chunk', () => chunk);

const first = deckCard({ original: 'I am a nurse.', reps: 3 });
const second = deckCard({ original: 'I am British.', reps: 3 });
const press = (key: string, code = key) => fireEvent.keyDown(window, { key, code });
const reveal = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Mostrar resposta' }));
  await screen.findByRole('button', { name: /Bom/ });
};

beforeEach(() => {
  localStorage.clear();
  server.getReviewDeck.mockResolvedValue(reviewDeck([first, second]));
  // Sem rede: as respostas ficam na fila, onde o teste as conta.
  server.recordReview.mockRejectedValue(new Error('rede'));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Sessão de revisão', () => {
  it('2.1b C-03: duplo clique e tecla repetida na nota gravam uma vez', async () => {
    const { container } = await renderRoute('/cards/revisar');
    await reveal();
    expect(await axeViolations(container)).toEqual([]);
    const good = screen.getByRole('button', { name: /Bom/ });
    act(() => {
      good.click();
      good.click();
      press('3');
    });
    expect(getReviewQueue()?.items()).toHaveLength(1);
    expect(await screen.findByText('I am British.')).toBeTruthy();
  });

  it('2.1b C-03: sair no meio e voltar continua de onde parou', async () => {
    const userId = crypto.randomUUID();
    await renderRoute('/cards/revisar', userId);
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Fácil/ }));
    cleanup();
    await renderRoute('/cards/revisar', userId);
    expect(await screen.findByText('I am British.')).toBeTruthy();
    expect(screen.queryByText('I am a nurse.')).toBeNull();
  });

  it.each(['reading', 'listening'] as const)('frase e tradução dizem o idioma ao leitor de tela (%s)', async (kind) => {
    const rig = createRig([audio(variantId(1))]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    // A Escuta só entra na fila com áudio marcado.
    const clip = { variantId: variantId(1), hasAudio: true, startMs: 2000, endMs: 4000 };
    const card = deckCard({ kind, ...clip, language: 'es', translationLanguage: 'fr' });
    server.getReviewDeck.mockResolvedValue(reviewDeck([card]));
    await renderRoute('/cards/revisar');
    await screen.findByRole('button', { name: 'Mostrar resposta' });
    if (kind === 'reading') expect(screen.getByText(card.original).getAttribute('lang')).toBe('es');
    await reveal();
    expect(screen.getByText(card.original).getAttribute('lang')).toBe('es');
    expect(screen.getByText(card.translation).getAttribute('lang')).toBe('fr');
    cleanup();
    resetPlayer();
  });

  it('escuta toca ao aparecer e P recomeça, só o trecho da frase', async () => {
    const rig = createRig([audio(variantId(1))]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    const card = deckCard({ kind: 'listening', variantId: variantId(1), hasAudio: true, startMs: 2000, endMs: 4000 });
    server.getReviewDeck.mockResolvedValue(reviewDeck([card]));
    await renderRoute('/cards/revisar');
    await screen.findByRole('button', { name: 'Ouvir frase' });
    await waitFor(() => expect(rig.element.src).not.toBe(''));
    act(() => rig.element.loaded());
    act(() => rig.element.startPlayback());
    expect(rig.element.paused).toBe(false);
    expect(rig.element.currentTime).toBe(2);
    expect(screen.queryByText(card.original)).toBeNull();
    const bar = () => document.querySelector('progress[aria-hidden]')?.getAttribute('value');
    act(() => {
      rig.element.currentTime = 3;
      rig.runFrame();
    });
    await waitFor(() => expect(bar()).toBe('1000'));
    act(() => void press('p'));
    expect(rig.element.currentTime).toBe(2);
    cleanup();
    expect(rig.element.paused).toBe(true);
    resetPlayer();
  });

  it('áudio que não carrega avisa com "Tentar de novo" e não impede a resposta', async () => {
    const rig = createRig([audio(variantId(1))]);
    rig.failNextFetch();
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    const card = deckCard({ kind: 'listening', variantId: variantId(1), hasAudio: true, startMs: 2000, endMs: 4000 });
    server.getReviewDeck.mockResolvedValue(reviewDeck([card]));
    const { container } = await renderRoute('/cards/revisar');
    expect(await screen.findByText('Não foi possível tocar esta frase.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
    await reveal();
    resetPlayer();
  });

  it('o errado volta na mesma sessão, e o fim conta cards e de novo', async () => {
    server.getReviewDeck.mockResolvedValue(reviewDeck([first]));
    const { container } = await renderRoute('/cards/revisar');
    await reveal();
    act(() => void press('1'));
    expect(await screen.findByRole('button', { name: 'Mostrar resposta' })).toBeTruthy();
    expect(screen.getByText('I am a nurse.')).toBeTruthy();
    act(() => void press(' ', 'Space'));
    await screen.findByRole('button', { name: /Bom/ });
    act(() => void press('4'));
    expect(await screen.findByRole('heading', { name: '1 card revisado' })).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByText('de novo 1')).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('virada do dia com a sessão aberta: a sessão segue e a resposta leva o horário novo', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T02:59:00.000Z') });
    await renderRoute('/cards/revisar');
    await screen.findByText('I am a nurse.');
    vi.setSystemTime(new Date('2026-12-24T03:05:00.000Z'));
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Bom/ }));
    expect(getReviewQueue()?.items()[0]?.reviewedAt).toBe('2026-12-24T03:05:00.000Z');
    expect(await screen.findByText('I am British.')).toBeTruthy();
    vi.useRealTimers();
  });

  it('o tempo da sessão vira estudo no modo cards, sem texto', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00.000Z') });
    configureStudyQueue(() => Promise.reject(new Error('rede')));
    getStudyQueue()?.signIn(crypto.randomUUID());
    await renderRoute('/cards/revisar');
    await screen.findByText('I am a nurse.');
    fireEvent.pointerDown(document);
    vi.setSystemTime(new Date('2026-12-23T12:01:00.000Z'));
    cleanup();
    expect(getStudyQueue()?.items()).toMatchObject([
      { mode: 'cards', textId: null, variantId: null, activeSeconds: 60 },
    ]);
    resetStudyQueue();
    vi.useRealTimers();
  });

  it('sem guardar a resposta, o card fica e a tela avisa', async () => {
    await renderRoute('/cards/revisar');
    await reveal();
    const queue = getReviewQueue();
    if (!queue) throw new Error('sem fila');
    vi.spyOn(queue, 'put').mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: /Bom/ }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('I am a nurse.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Bom/ }));
    expect(await screen.findByText('I am British.')).toBeTruthy();
    expect(queue.items()).toHaveLength(1);
  });

  it('falha ao carregar mostra "Tentar de novo", que carrega a sessão', async () => {
    server.getReviewDeck.mockRejectedValueOnce(new Error('rede'));
    await renderRoute('/cards/revisar');
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.getByText('I am a nurse.')).toBeTruthy());
  });
});

describe('Sessão igual ao protótipo', () => {
  it('a dica de teclas muda depois de revelar, e o fim mantém sair, progresso e contador', async () => {
    server.getReviewDeck.mockResolvedValue(reviewDeck([first]));
    await renderRoute('/cards/revisar');
    const hint = () => screen.getByText('espaço').parentElement?.textContent;
    await screen.findByText('I am a nurse.');
    expect(hint()).toBe('espaço revelar');
    await reveal();
    expect(hint()).toBe('espaço —');
    act(() => void press('4'));
    await screen.findByRole('heading', { name: '1 card revisado' });
    expect(screen.getByRole('link', { name: 'Sair da sessão' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Progresso da sessão' }).getAttribute('value')).toBe('1');
    expect(screen.getByText(/^1\/1 · \d\d:\d\d$/)).toBeTruthy();
  });
});

describe('2.1b C-02 e C-07: o instante da resposta e o fim do relógio', () => {
  const at = (time: string) => vi.setSystemTime(new Date(`2026-12-23T${time}Z`));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00.000Z') });
    configureStudyQueue(() => Promise.reject(new Error('rede')));
    getStudyQueue()?.signIn(crypto.randomUUID());
  });
  afterEach(() => {
    resetStudyQueue();
    vi.useRealTimers();
  });

  it('o gravado é o instante da revelação, o mesmo dos intervalos nos botões, não o do clique', async () => {
    await renderRoute('/cards/revisar');
    await screen.findByText('I am a nurse.');
    at('12:00:10.000');
    await reveal();
    at('12:05:00.000');
    fireEvent.click(screen.getByRole('button', { name: /Bom/ }));
    const [item] = splitPending(getReviewQueue()?.items() ?? []).answers;
    expect([item?.reviewedAt, item?.next.lastReviewAt]).toEqual([
      '2026-12-23T12:00:10.000Z',
      '2026-12-23T12:00:10.000Z',
    ]);
  });

  it('na tela de fim o relógio de estudo para', async () => {
    server.getReviewDeck.mockResolvedValue(reviewDeck([first]));
    await renderRoute('/cards/revisar');
    await screen.findByText('I am a nurse.');
    fireEvent.pointerDown(document);
    at('12:01:00.000');
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Fácil/ }));
    await screen.findByRole('heading', { name: '1 card revisado' });
    at('12:02:30.000');
    fireEvent.pointerDown(document);
    at('12:03:30.000');
    fireEvent.pointerDown(document);
    cleanup();
    expect(getStudyQueue()?.items()).toMatchObject([{ mode: 'cards', activeSeconds: 60 }]);
  });

  it('sem nada para revisar, o relógio de estudo nem liga', async () => {
    server.getReviewDeck.mockResolvedValue(reviewDeck([]));
    await renderRoute('/cards/revisar');
    await screen.findByRole('heading', { name: 'Nada para revisar agora.' });
    fireEvent.pointerDown(document);
    at('12:01:00.000');
    fireEvent.pointerDown(document);
    cleanup();
    expect(getStudyQueue()?.items()).toEqual([]);
  });

  const focused = () => document.activeElement as HTMLElement;
  const queued = () => getReviewQueue()?.items() ?? [];

  it('foco: ao entrar vai ao começo do card, com tipo e posição, sem a resposta', async () => {
    await renderRoute('/cards/revisar');
    await screen.findByText('I am a nurse.');
    await waitFor(() => expect(focused().textContent).toBe('Leitura, card 1 de 2'));
  });

  it('foco: ao revelar vai à resposta, e a mesma tecla de novo não dá nota', async () => {
    const user = userEvent.setup();
    await renderRoute('/cards/revisar');
    screen.getByRole('button', { name: 'Mostrar resposta' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('button', { name: /Bom/ });
    await waitFor(() => expect(screen.getByRole('region', { name: 'Eu sou enfermeiro.' })).toBe(focused()));
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(queued()).toHaveLength(0);
    press('3');
    expect(queued()).toHaveLength(1);
  });

  it('foco: na escuta o nome da resposta traz a frase e a tradução', async () => {
    server.getReviewDeck.mockResolvedValue(
      reviewDeck([deckCard({ kind: 'listening', hasAudio: true, startMs: 0, endMs: 1000 })]),
    );
    await renderRoute('/cards/revisar');
    await reveal();
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'I am a nurse. Eu sou enfermeiro.' })).toBe(focused()),
    );
  });

  it('foco: cada resposta leva ao começo do card seguinte, e a última ao título do fim', async () => {
    await renderRoute('/cards/revisar');
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Fácil$/ }));
    await waitFor(() => expect(focused().textContent).toBe('Leitura, card 2 de 2'));
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Fácil$/ }));
    await waitFor(() => expect(focused()).toBe(screen.getByRole('heading', { name: '2 cards revisados' })));
  });

  it('foco: a releitura do baralho não puxa o foco de outro controle', async () => {
    const { queryClient } = await renderRoute('/cards/revisar');
    await screen.findByText('I am a nurse.');
    const leave = screen.getByRole('link', { name: 'Sair da sessão' });
    leave.focus();
    const reads = server.getReviewDeck.mock.calls.length;
    server.getReviewDeck.mockResolvedValue(reviewDeck([second], { totalCards: 9 }));
    // O Query avisa a tela numa tarefa seguinte: sem a espera, a asserção passaria antes do redesenho.
    await act(async () => {
      await queryClient.invalidateQueries();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(server.getReviewDeck.mock.calls.length).toBeGreaterThan(reads);
    expect(focused()).toBe(leave);
  });

  it('foco: sem nada para revisar vai ao título', async () => {
    server.getReviewDeck.mockResolvedValue(reviewDeck([]));
    await renderRoute('/cards/revisar');
    const heading = await screen.findByRole('heading', { name: 'Nada para revisar agora.' });
    await waitFor(() => expect(focused()).toBe(heading));
  });
});

describe('4.5 C-06: desfazer na revisão', () => {
  const third = deckCard({ original: 'I am a student.', reps: 3 });
  const undoButton = () => screen.queryByRole('button', { name: /^Desfazer/ });
  const rate = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`${name}$`) }));
  const counter = (text: string) => screen.findByText(new RegExp(`^${text} · `));
  const items = () => getReviewQueue()?.items() ?? [];
  const announced = () => screen.queryByText('Resposta desfeita.');

  beforeEach(() => {
    server.getReviewDeck.mockResolvedValue(reviewDeck([first, second, third]));
  });

  it('depois do "De novo" o card volta na frente, revelado, sem a cópia do fim, e só uma vez', async () => {
    const { container } = await renderRoute('/cards/revisar');
    await reveal();
    expect(undoButton()).toBeNull();
    rate('De novo');
    await counter('2/4');
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer “De novo”' }));
    await counter('1/3');
    expect(screen.getByText('I am a nurse.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Eu sou enfermeiro.'));
    expect(announced()).toBeTruthy();
    expect(undoButton()).toBeNull();
    const [answered, undo] = items();
    expect(undo).toMatchObject({ undo: answered?.id, previous: { reps: 3, lastReviewAt: first.lastReviewAt } });
    // A nova nota entra atrás, na mesma rodada, e o anúncio sai.
    rate('Bom');
    await counter('2/3');
    expect(announced()).toBeNull();
    expect(items()).toHaveLength(3);
    expect(items()[2]).toMatchObject({ rating: 3, round: 3, previousReviewAt: first.lastReviewAt });
  });

  it('o horário e os intervalos são os de agora, não os da revelação desfeita', async () => {
    await renderRoute('/cards/revisar');
    await screen.findByText('I am a nurse.');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-23T12:00:00.000Z') });
    await reveal();
    rate('Bom');
    vi.setSystemTime(Date.parse('2026-12-23T12:07:00.000Z'));
    fireEvent.click(await screen.findByRole('button', { name: 'Desfazer “Bom”' }));
    await counter('1/3');
    rate('Bom');
    expect(items()[2]).toMatchObject({ reviewedAt: '2026-12-23T12:07:00.000Z' });
    vi.useRealTimers();
  });

  it('no meio de três, com o seguinte já revelado, a tecla Z volta um passo, uma vez', async () => {
    await renderRoute('/cards/revisar');
    await reveal();
    rate('Bom');
    await counter('2/3');
    await reveal();
    rate('Fácil');
    await counter('3/3');
    await reveal();
    expect(screen.getByText('desfazer')).toBeTruthy();
    act(() => {
      press('z', 'KeyZ');
      press('z', 'KeyZ');
    });
    await counter('2/3');
    expect(screen.getByText('I am British.')).toBeTruthy();
    expect(screen.queryByText('I am a student.')).toBeNull();
    expect(items()).toHaveLength(3);
    act(() => void press('z', 'KeyZ'));
    expect(items()).toHaveLength(3);
    expect(screen.queryByText('desfazer')).toBeNull();
  });

  it('na tela de fim volta ao último card, e o espaço não é tomado', async () => {
    server.getReviewDeck.mockResolvedValue(reviewDeck([first]));
    await renderRoute('/cards/revisar');
    await reveal();
    rate('Fácil');
    const heading = await screen.findByRole('heading', { name: '1 card revisado' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    const leave = screen.getByRole('link', { name: 'Voltar para Hoje' });
    const button = screen.getByRole('button', { name: 'Desfazer “Fácil”' });
    expect(leave.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(fireEvent.keyDown(button, { key: ' ', code: 'Space' })).toBe(true);
    fireEvent.click(button);
    await counter('1/1');
    expect(screen.getByRole('button', { name: /Fácil$/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: '1 card revisado' })).toBeNull();
  });

  it('sem guardar o desfazer, avisa e deixa tentar de novo', async () => {
    await renderRoute('/cards/revisar');
    await reveal();
    rate('Bom');
    await counter('2/3');
    const queue = getReviewQueue();
    if (!queue) throw new Error('sem fila');
    vi.spyOn(queue, 'put').mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer “Bom”' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível desfazer. Tente de novo.');
    expect(screen.getByText('I am British.')).toBeTruthy();
    expect(announced()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer “Bom”' }));
    await counter('1/3');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('o card de escuta que volta não toca sozinho, e P ainda toca', async () => {
    const rig = createRig([audio(variantId(1))]);
    configurePlayer(rig.fetchPlayable, { ...rig.deps });
    const card = deckCard({ kind: 'listening', variantId: variantId(1), hasAudio: true, startMs: 2000, endMs: 4000 });
    server.getReviewDeck.mockResolvedValue(reviewDeck([card]));
    await renderRoute('/cards/revisar');
    await screen.findByRole('button', { name: 'Ouvir frase' });
    await waitFor(() => expect(rig.element.src).not.toBe(''));
    act(() => rig.element.loaded());
    act(() => rig.element.startPlayback());
    await reveal();
    rate('Fácil');
    await screen.findByRole('heading', { name: '1 card revisado' });
    const play = vi.spyOn(rig.element, 'play');
    fireEvent.click(screen.getByRole('button', { name: /^Desfazer/ }));
    // O foco na resposta sai dos efeitos do card que voltou, junto do toque automático e do atalho P. O botão aparece antes
    // deles: tocar a tecla só por ele perdia o toque quando os efeitos atrasavam.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region')));
    expect(play).not.toHaveBeenCalled();
    act(() => void press('p'));
    await waitFor(() => expect(play).toHaveBeenCalled());
    cleanup();
    resetPlayer();
  });
});

describe('4.5 C-09 e C-12: abrir a frase no texto', () => {
  const link = () => screen.queryByRole('button', { name: /^Abrir no texto/ });
  const openText = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Abrir no texto: #001 · Oliver Grant · frase 05' }));
    await screen.findByText('/textos/$textId/desvendar');
  };
  // Dentro do dia do baralho: depois dele a sessão guardada vence.
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00.000Z') }));
  afterEach(() => vi.useRealTimers());

  it('o link só existe revelado e leva a frase e a variante do card; a volta mostra o mesmo card, sem reler', async () => {
    const { router } = await renderRoute('/cards/revisar');
    await screen.findByText('I am a nurse.');
    expect(link()).toBeNull();
    await reveal();
    await openText();
    expect(router.state.location.pathname).toBe(`/textos/${first.textId}/desvendar`);
    expect(router.state.location.search).toEqual({ variante: first.variantId });
    expect(router.state.location.state).toMatchObject({
      cardsOrigin: { kind: 'review', sentenceId: first.sentenceId },
    });
    server.getReviewDeck.mockClear();
    act(() => router.history.back());
    expect(await screen.findByText('I am a nurse.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Bom$/ })).toBeTruthy();
    expect(server.getReviewDeck).not.toHaveBeenCalled();
  });

  it('o card tirado na consulta não volta, e o seguinte aparece sem revelar', async () => {
    const { router } = await renderRoute('/cards/revisar');
    await reveal();
    await openText();
    rememberRemovedSentence(first.sentenceId);
    act(() => router.history.back());
    expect(await screen.findByText('I am British.')).toBeTruthy();
    expect(screen.queryByText('I am a nurse.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Mostrar resposta' })).toBeTruthy();
  });

  it('o segundo toque, já a caminho do texto, não perde a sessão nem empilha outra entrada', async () => {
    const trip = deferred();
    const { router } = await renderRoute('/cards/revisar', undefined, '', () => trip.promise);
    await reveal();
    fireEvent.click(screen.getByRole('button', { name: /Fácil$/ }));
    await reveal();
    const name = 'Abrir no texto: #001 · Oliver Grant · frase 05';
    fireEvent.click(screen.getByRole('button', { name }));
    fireEvent.click(screen.getByRole('button', { name }));
    await act(async () => undefined);
    expect(router.history.location.pathname).toBe(`/textos/${second.textId}/desvendar`);
    fireEvent.click(screen.getByRole('button', { name }));
    await act(async () => trip.resolve());
    await screen.findByText('/textos/$textId/desvendar');
    act(() => router.history.back());
    expect(await screen.findByText('I am British.')).toBeTruthy();
    expect(router.history.location.pathname).toBe('/cards/revisar');
    expect(screen.getByText(/^2\/2 · /)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Bom$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Desfazer “Fácil”' })).toBeTruthy();
  });

  it.each([
    ['responder', () => fireEvent.click(screen.getByRole('button', { name: /Fácil$/ })), '/cards/revisar'],
    ['"Sair"', () => fireEvent.click(screen.getByRole('link', { name: 'Sair da sessão' })), '/cards'],
  ])('com o Desvendar ainda baixando, %s não deixa o toque levar para lá depois', async (_name, leave, stays) => {
    const download = deferred<boolean>();
    const { router } = await renderRoute('/cards/revisar');
    await reveal();
    chunk.loadUnravel.mockReturnValueOnce(download.promise);
    fireEvent.click(screen.getByRole('button', { name: /^Abrir no texto/ }));
    await act(async () => void leave());
    await act(async () => download.resolve(true));
    expect(router.history.location.pathname).toBe(stays);
  });

  it('entrar de novo na revisão, sem ser voltando, começa outra sessão', async () => {
    const { router } = await renderRoute('/cards/revisar');
    await reveal();
    await openText();
    await act(() => router.navigate({ to: '/cards/revisar' }));
    expect(await screen.findByRole('button', { name: 'Mostrar resposta' })).toBeTruthy();
  });
});
