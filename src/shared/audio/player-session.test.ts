import { describe, expect, it } from 'vitest';
import { PlayerEngine } from './player-engine';
import { PLAYER_STORAGE_KEY } from './player-store';
import { audio, createRig, settle, variantId } from './player-test-kit';

const [A, B] = [variantId(1), variantId(2)] as [string, string];

async function listening() {
  const rig = createRig([A, B].map((id) => audio(id, { durationMs: 36_000 })));
  const engine = new PlayerEngine(rig.deps);
  engine.signIn('usuario-1');
  engine.prepare(B);
  await settle();
  engine.play([A, B], 1);
  rig.element.loaded();
  rig.element.startPlayback();
  rig.element.currentTime = 12;
  await settle();
  engine.pause();
  engine.flush();
  return { rig, engine, el: rig.element };
}

const stored = (rig: Awaited<ReturnType<typeof listening>>['rig']) =>
  JSON.parse(rig.storage.data.get(PLAYER_STORAGE_KEY) ?? 'null');

describe('opções da sessão do motor, uma por vez', () => {
  it('(a) restorePrior com pauseWhenHidden: esconder pausa e o áudio de antes ainda volta', async () => {
    const { rig, engine, el } = await listening();
    engine.openSession(A, { rate: 1, pauseWhenHidden: true, restorePrior: true });
    await settle();
    el.loaded();
    engine.playFrom(0);
    el.startPlayback();
    rig.setVisible(false);
    expect(engine.getSnapshot().status).toBe('paused');
    rig.setVisible(true);
    engine.closeSession();
    engine.flush();
    expect(stored(rig)).toMatchObject({ variantIds: [A, B], index: 1, positionMs: 12_000 });

    const other = await listening();
    other.engine.openSession(A, { rate: 1, pauseWhenHidden: true, restorePrior: true });
    await settle();
    other.el.loaded();
    other.engine.closeSession();
    await settle();
    other.el.loaded();
    expect(other.engine.getSnapshot()).toMatchObject({ variantId: B, status: 'paused', session: false });
    expect(other.engine.getPositionMs()).toBe(12_000);
  });

  it('(b) pauseWhenHidden desligado sem restorePrior: segue tocando escondida e não devolve o de antes', async () => {
    const { rig, engine, el } = await listening();
    engine.openSession(A, { rate: 1, pauseWhenHidden: false, restorePrior: false });
    await settle();
    el.loaded();
    engine.playFrom(0);
    el.startPlayback();
    rig.setVisible(false);
    expect(engine.getSnapshot().status).toBe('playing');
    rig.setVisible(true);
    engine.pause();
    engine.closeSession();
    await settle();
    expect(engine.getSnapshot()).toMatchObject({ variantId: A, queue: [A], session: false });

    const other = await listening();
    other.engine.openSession(A, { rate: 1, pauseWhenHidden: false, restorePrior: false });
    await settle();
    other.el.loaded();
    other.engine.closeSession();
    await settle();
    expect(other.engine.getSnapshot()).toMatchObject({ variantId: A, queue: [A] });
  });

  it('(c) fechar sem ter aberto não faz nada', async () => {
    const { engine } = await listening();
    const before = engine.getSnapshot();
    const position = engine.getPositionMs();
    engine.closeSession();
    expect(engine.getSnapshot()).toEqual(before);
    expect(engine.getPositionMs()).toBe(position);
  });
});
