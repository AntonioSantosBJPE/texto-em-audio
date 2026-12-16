import { describe, expect, it, vi } from 'vitest';
import { bindMediaSession, type MediaSessionLike } from './media-session';
import { PlayerEngine } from './player-engine';
import { audio, createRig, settle, variantId } from './player-test-kit';

const [ID1, ID2] = [1, 2].map(variantId) as [string, string];

type Details = { seekTime?: number | null | undefined };
class FakeMediaSession implements MediaSessionLike {
  metadata: unknown = null;
  playbackState: 'none' | 'paused' | 'playing' = 'none';
  handlers = new Map<string, ((details: Details) => void) | null>();
  positions: { duration: number; position: number; playbackRate: number }[] = [];
  unsupported = new Set<string>();
  setActionHandler(action: string, handler: ((details: Details) => void) | null) {
    if (this.unsupported.has(action)) throw new TypeError(`ação ${action} não suportada`);
    this.handlers.set(action, handler);
  }
  setPositionState(state: { duration: number; position: number; playbackRate: number }) {
    this.positions.push(state);
  }
  call(action: string, details: Details = {}) {
    const handler = this.handlers.get(action);
    if (!handler) throw new Error(`sem ação ${action}`);
    handler(details);
  }
  has(action: string) {
    return typeof this.handlers.get(action) === 'function';
  }
}

const metadata = (init: { title: string; artist: string }) => ({ kind: 'MediaMetadata', ...init });

function setup(session: MediaSessionLike | null = new FakeMediaSession()) {
  const rig = createRig([audio(ID1, { title: 'Aula 1', variantLabel: 'Lenta' }), audio(ID2)]);
  const engine = new PlayerEngine(rig.deps);
  const unbind = bindMediaSession(engine, session, metadata);
  return { rig, engine, el: rig.element, session, unbind };
}

async function start(ctx: ReturnType<typeof setup>, ids: string[]) {
  ctx.engine.prepare(ids[0] ?? '');
  await settle();
  ctx.engine.play(ids);
  ctx.el.loaded();
  ctx.el.startPlayback();
  await settle();
}

describe('C-09: Media Session', () => {
  it('mostra título e nome da variante, e o estado', async () => {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe('none');
    await start(ctx, [ID1]);
    expect(session.metadata).toEqual({ kind: 'MediaMetadata', title: 'Aula 1', artist: 'Lenta' });
    expect(session.playbackState).toBe('playing');
    ctx.engine.pause();
    expect(session.playbackState).toBe('paused');
    ctx.engine.close();
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe('none');
  });

  it('título e nome novos (refresh) chegam à tela bloqueada sem parar o áudio', async () => {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    await start(ctx, [ID1]);
    ctx.rig.catalog.set(ID1, audio(ID1, { title: 'Aula 1 revista', variantLabel: 'Rápida' }));
    ctx.engine.refresh([ID1]);
    await settle();
    expect(session.metadata).toEqual({ kind: 'MediaMetadata', title: 'Aula 1 revista', artist: 'Rápida' });
    expect(session.playbackState).toBe('playing');
  });

  it('áudio que não existe mais fica como pausado', async () => {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    ctx.rig.catalog.delete(ID1);
    ctx.engine.play([ID1]);
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('missing');
    expect(session.playbackState).toBe('paused');
  });

  it('informa duração e posição, e atualiza ao pular, pausar e trocar', async () => {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    await start(ctx, [ID1]);
    expect(session.positions.at(-1)).toEqual({ duration: 36, position: 0, playbackRate: 1 });
    ctx.engine.seekTo(20_000);
    expect(session.positions.at(-1)).toEqual({ duration: 36, position: 20, playbackRate: 1 });
    ctx.el.advance(0.5);
    ctx.engine.pause();
    expect(session.positions.at(-1)).toEqual({ duration: 36, position: 20.5, playbackRate: 1 });
  });

  it('a posição nunca passa da duração (o navegador recusaria)', async () => {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    await start(ctx, [ID1]);
    ctx.el.advance(40);
    ctx.engine.pause();
    expect(session.positions.at(-1)).toEqual({ duration: 36, position: 36, playbackRate: 1 });
  });

  it('tocar, pausar, ±5 s e ir a um ponto vêm da tela bloqueada e do fone', async () => {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    await start(ctx, [ID1]);
    session.call('pause');
    expect(ctx.engine.getSnapshot().status).toBe('paused');
    session.call('play');
    ctx.el.startPlayback();
    expect(ctx.engine.getSnapshot().status).toBe('playing');
    ctx.el.advance(10);
    session.call('seekforward', { seekOffset: 30 } as Details);
    expect(ctx.el.currentTime).toBe(15);
    session.call('seekbackward');
    session.call('seekbackward');
    expect(ctx.el.currentTime).toBe(5);
    session.call('seekto', { seekTime: 22.5 });
    expect(ctx.el.currentTime).toBe(22.5);
    session.call('seekto', {});
    expect(ctx.el.currentTime).toBe(22.5);
  });

  it('com fila, ganha próxima e anterior; sem fila, não tem', async () => {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    await start(ctx, [ID1]);
    expect(session.has('nexttrack')).toBe(false);
    expect(session.has('previoustrack')).toBe(false);
    expect(session.has('play')).toBe(true);
    ctx.engine.close();

    await start(ctx, [ID1, ID2]);
    expect(session.has('nexttrack')).toBe(true);
    expect(session.has('previoustrack')).toBe(true);
    session.call('nexttrack');
    await settle();
    expect(ctx.engine.getSnapshot().index).toBe(1);
    ctx.el.advance(0.5);
    session.call('previoustrack');
    await settle();
    expect(ctx.engine.getSnapshot().index).toBe(0);
    expect(session.metadata).toMatchObject({ title: 'Aula 1' });
    ctx.engine.close();
    expect(session.has('nexttrack')).toBe(false);
  });

  it('navegador sem Media Session: nada acontece e o resto funciona', async () => {
    const ctx = setup(null);
    await start(ctx, [ID1]);
    expect(ctx.engine.getSnapshot().status).toBe('playing');
    expect(() => ctx.unbind()).not.toThrow();
  });

  it('navegador que recusa uma ação ou um valor não derruba o player', async () => {
    const session = new FakeMediaSession();
    session.unsupported.add('seekto');
    session.setPositionState = () => {
      throw new TypeError('valor inválido');
    };
    const ctx = setup(session);
    await start(ctx, [ID1, ID2]);
    expect(ctx.engine.getSnapshot().status).toBe('playing');
    expect(session.has('play')).toBe(true);
    expect(session.has('nexttrack')).toBe(true);
    ctx.engine.pause();
  });

  it('sem setPositionState no navegador, o resto vale', async () => {
    const session = new FakeMediaSession();
    (session as { setPositionState?: unknown }).setPositionState = undefined;
    const ctx = setup(session);
    await start(ctx, [ID1]);
    expect(session.metadata).toMatchObject({ title: 'Aula 1' });
  });

  it('desligar solta as ações e limpa o que mostrava', async () => {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    await start(ctx, [ID1]);
    ctx.unbind();
    expect(session.has('play')).toBe(false);
    expect(session.metadata).toBeNull();
    const writes = vi.fn();
    session.positions.push = writes;
    ctx.engine.pause();
    expect(writes).not.toHaveBeenCalled();
  });
});

describe('C-09: Media Session na sessão de marcação', () => {
  async function inSession(rate: number) {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    await start(ctx, [ID1, ID2]);
    ctx.engine.openSession(ID1, { rate, pauseWhenHidden: true, restorePrior: false });
    ctx.el.loaded();
    return { ...ctx, session };
  }

  it('informa a velocidade e volta a 1 ao sair', async () => {
    const { engine, el, session } = await inSession(0.75);
    engine.playFrom(3000);
    el.startPlayback();
    expect(session.positions.at(-1)).toMatchObject({ playbackRate: 0.75, position: 3 });
    engine.setSessionRate(1);
    expect(session.positions.at(-1)?.playbackRate).toBe(1);
    engine.setSessionRate(0.75);
    expect(session.positions.at(-1)?.playbackRate).toBe(0.75);
    engine.closeSession();
    expect(session.positions.at(-1)?.playbackRate).toBe(1);
  });

  it('pausar e tocar funcionam; ±5 s, ir para um ponto e próxima/anterior não são oferecidos, e voltam ao sair', async () => {
    const { engine, el, session } = await inSession(0.75);
    for (const action of ['seekbackward', 'seekforward', 'seekto', 'nexttrack', 'previoustrack']) {
      expect(session.has(action)).toBe(false);
    }
    expect(session.has('play') && session.has('pause')).toBe(true);
    engine.playFrom(3000);
    el.startPlayback();
    el.advance(1);
    session.call('pause');
    expect(engine.getSnapshot().status).toBe('paused');
    expect(engine.getPositionMs()).toBe(4000);
    session.call('play');
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
    expect(engine.getPositionMs()).toBe(4000);
    engine.closeSession();
    for (const action of ['seekbackward', 'seekforward', 'seekto']) expect(session.has(action)).toBe(true);
  });

  it('depois da sessão a fila é de um e não oferece próxima; tocar uma fila de dois oferece', async () => {
    const { engine, session } = await inSession(1);
    expect(session.has('nexttrack')).toBe(false);
    engine.closeSession();
    // A sessão deixou uma fila de um: não há para onde ir.
    expect(session.has('nexttrack')).toBe(false);
    engine.play([ID1, ID2]);
    expect(session.has('nexttrack')).toBe(true);
  });

  it('playlist: próxima e anterior valem, e "próxima" na última com repetir volta à primeira', async () => {
    const ctx = setup();
    const session = ctx.session as FakeMediaSession;
    ctx.engine.prepare(ID2);
    await settle();
    ctx.engine.play([ID1, ID2], 1, {
      playlist: { origin: 'fase:praticando', repeat: true, shuffled: false, baseOrder: [ID1, ID2], rate: 1 },
    });
    ctx.el.loaded();
    ctx.el.startPlayback();
    await settle();
    expect(session.has('nexttrack')).toBe(true);
    session.call('nexttrack');
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ index: 0, variantId: ID1 });
    ctx.el.advance(0.5);
    session.call('previoustrack');
    await settle();
    expect(ctx.engine.getSnapshot().index).toBe(0);
  });
});
