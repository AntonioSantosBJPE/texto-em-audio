import { describe, expect, it } from 'vitest';
import { PlayerEngine } from './player-engine';
import { audio, createRig, settle } from './player-test-kit';

const A = audio('a');

function setup() {
  const rig = createRig([A]);
  const engine = new PlayerEngine(rig.deps);
  const statuses: string[] = [];
  engine.subscribe(() => statuses.push(engine.getSnapshot().status));
  return { rig, engine, el: rig.element, statuses };
}

// O navegador rejeita o `play()` pendente com AbortError quando pausa ou troca a fonte. Isso não é falha: se fosse, pausar
// logo depois de tocar renovaria a URL à toa e podia acabar em "Falha ao tocar".
describe('C-04: play() interrompido por pause()', () => {
  it('pausar com a promessa do play() pendente deixa pausado, sem nova consulta', async () => {
    const { engine, el, rig, statuses } = setup();
    engine.prepare('a');
    await settle();
    engine.play(['a']);
    expect(el.playCalls).toBe(1);
    engine.pause();
    await settle();
    expect(engine.getSnapshot().status).toBe('paused');
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(1);
    expect(statuses).not.toContain('failed');
    expect(el.playCalls).toBe(1);
  });

  it('tocar, pausar, tocar, pausar rápido nunca vira falha nem renova', async () => {
    const { engine, el, rig, statuses } = setup();
    engine.prepare('a');
    await settle();
    engine.play(['a']);
    engine.pause();
    engine.resume();
    engine.pause();
    await settle();
    expect(engine.getSnapshot().status).toBe('paused');
    expect(statuses).not.toContain('failed');
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(1);
    expect(el.playCalls).toBe(2);
    // E ainda toca depois de tudo isso.
    engine.resume();
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('trocar o áudio com o play() pendente também não é falha', async () => {
    const { engine, rig, statuses } = setup();
    rig.catalog.set('b', audio('b'));
    engine.prepare('a');
    engine.prepare('b');
    await settle();
    engine.play(['a']);
    engine.play(['b']);
    await settle();
    expect(statuses).not.toContain('failed');
    expect(engine.getSnapshot()).toMatchObject({ variantId: 'b', status: 'loading' });
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(2);
  });
});
