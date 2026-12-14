import { describe, expect, it, vi } from 'vitest';
import { PlayerEngine } from './player-engine';
import { audio, createRig, settle, variantId } from './player-test-kit';

const ID = variantId(1);

async function practicing(options: { keepPlayingHidden: boolean }) {
  const rig = createRig([audio(ID, { durationMs: 36_000 })]);
  const engine = new PlayerEngine(rig.deps);
  engine.signIn('usuario-1');
  engine.enterMarking(ID, 0.75, options);
  await settle();
  rig.element.loaded();
  return { rig, engine, el: rig.element };
}

describe('sessão do Praticar (mesma da marcação, sem pausar ao esconder)', () => {
  it('a marcação pausa ao esconder a página; o Praticar segue tocando', async () => {
    const marking = await practicing({ keepPlayingHidden: false });
    marking.engine.playFrom(0);
    marking.el.startPlayback();
    marking.rig.setVisible(false);
    expect(marking.engine.getSnapshot().status).toBe('paused');

    const practice = await practicing({ keepPlayingHidden: true });
    practice.engine.playFrom(0);
    practice.el.startPlayback();
    practice.rig.setVisible(false);
    expect(practice.engine.getSnapshot().status).toBe('playing');
    expect(practice.el.paused).toBe(false);
  });

  it('toca na velocidade pedida, com o tom preservado', async () => {
    const { engine, el } = await practicing({ keepPlayingHidden: true });
    expect(el.playbackRate).toBe(0.75);
    expect(el.preservesPitch).toBe(true);
    engine.setMarkingRate(1.25);
    expect(el.playbackRate).toBe(1.25);
    expect(engine.getSnapshot().rate).toBe(1.25);
  });

  it('com a página escondida o limite ainda vale: o temporizador para o áudio e avisa', async () => {
    const { rig, engine, el } = await practicing({ keepPlayingHidden: true });
    const reached = vi.fn();
    engine.playFrom(2000, { limitMs: 3000, onReached: reached });
    el.startPlayback();
    rig.setVisible(false);
    el.currentTime = 3.01;
    rig.fireTimeouts();
    expect(reached).toHaveBeenCalledTimes(1);
    expect(reached).toHaveBeenCalledWith(3010);
    expect(engine.getSnapshot().status).toBe('paused');
  });

  it('`setLimit` troca o limite sem mexer na posição, e `null` o tira', async () => {
    const { rig, engine, el } = await practicing({ keepPlayingHidden: true });
    const first = vi.fn();
    const second = vi.fn();
    engine.playFrom(1000, { limitMs: 2000, onReached: first });
    el.startPlayback();
    el.currentTime = 1.5;
    engine.setLimit(4000, second);
    expect(engine.getPositionMs()).toBe(1500);
    el.currentTime = 2.5;
    rig.runFrame();
    // O limite antigo (2 s) já passou, mas deixou de valer.
    expect(first).not.toHaveBeenCalled();
    expect(engine.getSnapshot().status).toBe('playing');
    el.currentTime = 4.1;
    rig.runFrame();
    expect(second).toHaveBeenCalledWith(4100);
    expect(first).not.toHaveBeenCalled();

    engine.playFrom(0, { limitMs: 1000, onReached: first });
    el.startPlayback();
    engine.setLimit(null);
    el.currentTime = 1.5;
    rig.runFrame();
    expect(first).not.toHaveBeenCalled();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('o fim do áudio avisa uma vez, com o áudio terminado', async () => {
    const { engine, el } = await practicing({ keepPlayingHidden: true });
    const reached = vi.fn(() => engine.getSnapshot().ended);
    engine.playFrom(35_000, { onReached: reached });
    el.startPlayback();
    el.finish();
    expect(reached).toHaveBeenCalledTimes(1);
    expect(reached).toHaveReturnedWith(true);
  });
});
