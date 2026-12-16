import { describe, expect, it } from 'vitest';
import { PlayerEngine } from './player-engine';
import type { PlaylistInit } from './player-playlist';
import { audio, createRig, settle, variantId } from './player-test-kit';

const [ID1, ID2, ID3, ID4] = [1, 2, 3, 4].map(variantId) as [string, string, string, string];
const IDS = [ID1, ID2, ID3];
const USER = 'usuario-1';

const init = (overrides: Partial<PlaylistInit> = {}): PlaylistInit => ({
  origin: 'fase:praticando',
  repeat: false,
  shuffled: false,
  baseOrder: IDS,
  rate: 1,
  ...overrides,
});

function setup(present = [ID1, ID2, ID3, ID4]) {
  const rig = createRig(present.map((id) => audio(id, { textId: `texto-de-${id}` })));
  const engine = new PlayerEngine(rig.deps);
  engine.signIn(USER);
  return { rig, engine, el: rig.element };
}

async function playList(ctx: ReturnType<typeof setup>, ids = IDS, playlist = init(), at = 0) {
  ctx.engine.prepare(ids[at] ?? '');
  await settle();
  ctx.engine.play(ids, at, { playlist });
  ctx.el.loaded();
  ctx.el.startPlayback();
  await settle();
}

// O áudio acaba e o seguinte já começa a tocar.
async function finishAndStart(ctx: ReturnType<typeof setup>) {
  ctx.el.finish();
  await settle();
  ctx.el.loaded();
  ctx.el.startPlayback();
  await settle();
}

describe('C-02: fila de playlist', () => {
  it('o estado diz que é playlist, e tocar sem o modo desliga', async () => {
    const ctx = setup();
    await playList(ctx, IDS, init({ repeat: true, shuffled: true }));
    expect(ctx.engine.getSnapshot().playlist).toEqual({ origin: 'fase:praticando', repeat: true, shuffled: true });
    ctx.engine.play([ID4]);
    expect(ctx.engine.getSnapshot().playlist).toBeNull();
  });

  it('com repetir, o fim da fila volta à primeira e continua tocando', async () => {
    const ctx = setup();
    await playList(ctx, IDS, init({ repeat: true }), 2);
    await finishAndStart(ctx);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'playing', index: 0, variantId: ID1, ended: false });
    expect(ctx.engine.getSnapshot().queue).toEqual(IDS);
  });

  it('sem repetir, o fim da fila para com "ended"', async () => {
    const ctx = setup();
    await playList(ctx, IDS, init(), 2);
    ctx.el.finish();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', index: 2, ended: true });
  });

  it('fila de uma faixa com repetir toca a mesma de novo', async () => {
    const ctx = setup();
    await playList(ctx, [ID1], init({ repeat: true, baseOrder: [ID1] }));
    const plays = ctx.el.playCalls;
    await finishAndStart(ctx);
    expect(ctx.el.playCalls).toBe(plays + 1);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'playing', index: 0, variantId: ID1 });
  });

  it('"Próximo" na última com repetir vai à primeira; sem repetir não faz nada', async () => {
    const ctx = setup();
    await playList(ctx, IDS, init({ repeat: true }), 2);
    ctx.engine.next();
    await settle();
    expect(ctx.engine.getSnapshot().index).toBe(0);
    ctx.engine.setRepeat(false);
    ctx.engine.next();
    await settle();
    ctx.engine.next();
    await settle();
    expect(ctx.engine.getSnapshot().index).toBe(2);
    const plays = ctx.el.playCalls;
    ctx.engine.next();
    await settle();
    expect(ctx.engine.getSnapshot().index).toBe(2);
    expect(ctx.el.playCalls).toBe(plays);
  });

  it('setRepeat muda só o estado: nada recarrega', async () => {
    const ctx = setup();
    await playList(ctx);
    const src = ctx.el.src;
    const plays = ctx.el.playCalls;
    ctx.engine.setRepeat(true);
    expect(ctx.engine.getSnapshot().playlist?.repeat).toBe(true);
    expect(ctx.el.src).toBe(src);
    expect(ctx.el.playCalls).toBe(plays);
  });

  it('setQueue reordena e tira sem recarregar a faixa atual', async () => {
    const ctx = setup();
    await playList(ctx, [ID1, ID2, ID3, ID4], init({ baseOrder: [ID1, ID2, ID3, ID4] }), 1);
    ctx.el.advance(9);
    const src = ctx.el.src;
    const plays = ctx.el.playCalls;
    const fetches = ctx.rig.fetchPlayable.mock.calls.length;
    ctx.engine.setQueue([ID4, ID2, ID1], { shuffled: true });
    const state = ctx.engine.getSnapshot();
    expect(state).toMatchObject({ queue: [ID4, ID2, ID1], index: 1, variantId: ID2, status: 'playing' });
    expect(state.playlist?.shuffled).toBe(true);
    expect(ctx.el.src).toBe(src);
    expect(ctx.el.playCalls).toBe(plays);
    expect(ctx.engine.getPositionMs()).toBe(9000);
    // A URL da próxima já foi pedida.
    expect(ctx.rig.fetchPlayable.mock.calls.length).toBeGreaterThan(fetches);
    expect(ctx.rig.fetchPlayable.mock.calls.at(-1)).toEqual([[ID1]]);
  });

  it('setQueue sem a faixa atual é ignorada; fora da playlist também', async () => {
    const ctx = setup();
    await playList(ctx);
    ctx.engine.setQueue([ID2, ID3]);
    expect(ctx.engine.getSnapshot().queue).toEqual(IDS);
    ctx.engine.play(IDS);
    ctx.engine.setQueue([ID3, ID1]);
    expect(ctx.engine.getSnapshot().queue).toEqual(IDS);
  });

  it('a fila reordenada é a que anda no fim da faixa', async () => {
    const ctx = setup();
    await playList(ctx);
    ctx.engine.setQueue([ID1, ID3, ID2]);
    await finishAndStart(ctx);
    expect(ctx.engine.getSnapshot()).toMatchObject({ variantId: ID3, index: 1 });
  });
});

describe('velocidade da playlist', () => {
  it('toca na velocidade da playlist e volta a 1 ao tocar outra coisa', async () => {
    const ctx = setup();
    await playList(ctx, IDS, init({ rate: 1.5 }));
    expect(ctx.el.playbackRate).toBe(1.5);
    expect(ctx.engine.getSnapshot().rate).toBe(1.5);
    await finishAndStart(ctx);
    expect(ctx.el.playbackRate).toBe(1.5);
    ctx.engine.play([ID4]);
    await settle();
    expect(ctx.el.playbackRate).toBe(1);
  });
});

describe('fim natural da faixa', () => {
  it('avisa com o texto e a duração, só quando acaba por si', async () => {
    const ctx = setup();
    const ended: unknown[] = [];
    ctx.engine.subscribeTrackEnded((event) => ended.push(event));
    await playList(ctx);
    ctx.engine.next();
    await settle();
    ctx.engine.skipForward();
    expect(ended).toEqual([]);
    ctx.el.loaded();
    ctx.el.startPlayback();
    await settle();
    ctx.el.finish();
    expect(ended).toEqual([{ variantId: ID2, textId: `texto-de-${ID2}`, durationMs: 36_000 }]);
  });

  it('fora da playlist não avisa', async () => {
    const ctx = setup();
    const ended: unknown[] = [];
    ctx.engine.subscribeTrackEnded((event) => ended.push(event));
    ctx.engine.prepare(ID1);
    await settle();
    ctx.engine.play(IDS);
    ctx.el.loaded();
    ctx.el.startPlayback();
    await settle();
    ctx.el.finish();
    expect(ended).toEqual([]);
  });

  it('o evento de trecho tocado leva o texto', async () => {
    const ctx = setup();
    const played: string[] = [];
    ctx.engine.subscribePlayed((event) => played.push(event.textId));
    await playList(ctx);
    ctx.el.advance(1);
    ctx.el.emit('timeupdate');
    expect(played).toEqual([`texto-de-${ID1}`]);
  });
});

describe('Praticar por cima da playlist', () => {
  it('a sessão desliga a playlist e, sem tocar nada, a devolve ao fechar', async () => {
    const ctx = setup();
    await playList(ctx, IDS, init({ repeat: true }), 1);
    ctx.el.advance(4);
    ctx.engine.pause();
    ctx.engine.openSession(ID3, { rate: 1, pauseWhenHidden: false, restorePrior: true });
    await settle();
    expect(ctx.engine.getSnapshot().playlist).toBeNull();
    ctx.engine.closeSession();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: IDS, index: 1 });
    expect(ctx.engine.getSnapshot().playlist).toEqual({ origin: 'fase:praticando', repeat: true, shuffled: false });
  });
});
