import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criterionKey, EMPTY_CRITERION } from '@/domain/playlist';
import { REVIEW_CRITERION, type TodayReviewItem } from '@/domain/today';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, settle } from '@/shared/audio/player-test-kit';
import { MiniPlayer } from '@/shared/components/mini-player';
import { FIRST_SEED, reviewPlan } from './review-plan';
import { renderToday, todayData } from './today-test-utils';

const server = vi.hoisted(() => ({ getToday: vi.fn() }));
vi.mock('./today.server', () => server);

const items: TodayReviewItem[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  textId: `c${n}`,
  number: 20 + n,
  variantId: `cv${n}`,
  durationMs: 60_000,
}));

function setup() {
  server.getToday.mockResolvedValue(todayData({ review: { items, playbackRate: 1.25 } }));
  const rig = createRig(
    items.map((item) =>
      audio(item.variantId, { textId: item.textId, title: `Concluído ${item.number}`, durationMs: item.durationMs }),
    ),
  );
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
  return rig;
}

const playButton = () => screen.getByRole('button', { name: 'Tocar a revisão' });
const pauseButton = () => screen.getByRole('button', { name: 'Pausar a revisão' });
const state = () => {
  const current = getPlayer()?.getSnapshot();
  if (!current) throw new Error('sem motor');
  return current;
};

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  resetPlayer();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('C-05: tocar a revisão na Hoje', () => {
  it('tocar monta a fila embaralhada pela regra da playlist e o botão vira Pausar, sem sair da Hoje', async () => {
    const rig = setup();
    const user = userEvent.setup();
    const { router } = await renderToday(undefined, <MiniPlayer layout="side" />);
    await user.click(playButton());
    await settle();

    const expected = reviewPlan(items, FIRST_SEED, 1.25).plan;
    expect(state().queue).toEqual(expected.variantIds);
    // Embaralhada: a ordem difere da ordem por número (a semente fixa a prova).
    expect(expected.variantIds).not.toEqual(items.map((item) => item.variantId));
    expect(state().playlist).toMatchObject({ origin: criterionKey(REVIEW_CRITERION), shuffled: true, repeat: false });
    expect(rig.element.playCalls).toBeGreaterThan(0);
    expect(pauseButton()).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');
    // O mini-player do casco aparece com a faixa que toca.
    expect(within(screen.getByRole('region', { name: 'Player' })).getByText(/^Concluído \d+$/)).toBeTruthy();
  });

  it('o botão tocado volta à vista quando o player surge; pausar ou voltar à Hoje não rola a tela', async () => {
    setup();
    const shown: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      shown.push(this);
    };
    const user = userEvent.setup();
    await renderToday();
    await user.click(playButton());
    await settle();
    expect(shown).toEqual([pauseButton()]);
    await user.click(pauseButton());
    expect(shown).toHaveLength(1);
    cleanup();
    getPlayer()?.resume();
    await renderToday();
    await settle();
    expect(shown).toHaveLength(1);
  });

  it('a URL da primeira faixa fica em mãos antes do toque', async () => {
    const rig = setup();
    await renderToday();
    await settle();
    const first = reviewPlan(items, FIRST_SEED, 1.25).plan.variantIds[0];
    expect(rig.fetchPlayable).toHaveBeenCalledWith([first]);
  });

  it('Pausar pausa; Tocar de novo retoma a mesma fila, sem embaralhar outra vez', async () => {
    const rig = setup();
    const user = userEvent.setup();
    await renderToday();
    await user.click(playButton());
    await settle();
    const queue = state().queue;

    await user.click(pauseButton());
    expect(state().status).toBe('paused');
    expect(playButton()).toBeTruthy();

    await user.click(playButton());
    await settle();
    expect(state().queue).toEqual(queue);
    expect(state().status).not.toBe('paused');
    expect(rig.element.playCalls).toBeGreaterThan(1);
    expect(pauseButton()).toBeTruthy();
  });

  it('depois do primeiro toque sorteia a próxima semente: fechar e tocar de novo monta outra ordem', async () => {
    setup();
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(((array: Uint32Array) => {
      array[0] = 7;
      return array;
    }) as never);
    const user = userEvent.setup();
    await renderToday();
    await user.click(playButton());
    await settle();
    expect(state().queue).toEqual(reviewPlan(items, FIRST_SEED, 1.25).plan.variantIds);
    getPlayer()?.close();
    await settle();
    await user.click(playButton());
    await settle();
    const second = reviewPlan(items, 7, 1.25).plan.variantIds;
    expect(second).not.toEqual(reviewPlan(items, FIRST_SEED, 1.25).plan.variantIds);
    expect(state().queue).toEqual(second);
  });

  it('uma fila de outro critério no motor não vira "tocando"', async () => {
    const rig = setup();
    await renderToday();
    getPlayer()?.play(['cv1', 'cv2'], 0, {
      playlist: {
        origin: criterionKey({ ...EMPTY_CRITERION, phases: ['mastering'] }),
        repeat: false,
        shuffled: false,
        baseOrder: ['cv1', 'cv2'],
        rate: 1,
      },
    });
    await settle();
    expect(rig.element.playCalls).toBeGreaterThan(0);
    expect(playButton()).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pausar a revisão' })).toBeNull();
  });

  it('o cartão abre Ouvir com o critério na URL e o botão não é um link', async () => {
    setup();
    await renderToday();
    expect(screen.getByRole('link', { name: 'Concluídos' }).getAttribute('href')).toBe('/ouvir?fases=concluido');
    expect(playButton().closest('a')).toBeNull();
    expect(screen.getByText('6 textos · 6 min · embaralhado')).toBeTruthy();
  });
});
