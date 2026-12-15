import { describe, expect, it } from 'vitest';
import { PlayerEngine } from './player-engine';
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

describe('opções da sessão do motor, uma por vez', () => {
  it('fechar sem ter aberto não faz nada', async () => {
    const { engine } = await listening();
    const before = engine.getSnapshot();
    const position = engine.getPositionMs();
    engine.exitMarking();
    expect(engine.getSnapshot()).toEqual(before);
    expect(engine.getPositionMs()).toBe(position);
  });

  it('sem guardar o de antes, sair da sessão não devolve o áudio que tocava', async () => {
    const { engine, el } = await listening();
    engine.enterMarking(A, 1);
    await settle();
    el.loaded();
    engine.exitMarking();
    await settle();
    expect(engine.getSnapshot()).toMatchObject({ variantId: A, queue: [A], marking: false });
  });

  it('sem pausar ao esconder, a sessão segue tocando e guarda o de antes', async () => {
    const { rig, engine, el } = await listening();
    engine.enterMarking(A, 1, { keepPlayingHidden: true });
    await settle();
    el.loaded();
    engine.playFrom(0);
    el.startPlayback();
    rig.setVisible(false);
    expect(engine.getSnapshot().status).toBe('playing');
    engine.pause();
    engine.exitMarking();
    expect(engine.getSnapshot()).toMatchObject({ variantId: A });
  });
});
