import { describe, expect, it } from 'vitest';
import { bindPageLifecycle } from './player';
import { PlayerEngine } from './player-engine';
import { PLAYER_STORAGE_KEY } from './player-store';
import { audio, createRig, settle, variantId } from './player-test-kit';

const ID = variantId(1);

describe('C-08: grava ao sair da página', () => {
  async function setup() {
    const rig = createRig([audio(ID)]);
    const engine = new PlayerEngine(rig.deps);
    engine.signIn('usuario-1');
    engine.prepare(ID);
    await settle();
    engine.play([ID]);
    rig.element.loaded();
    rig.element.startPlayback();
    rig.element.advance(17);
    const page = new EventTarget();
    let hidden = false;
    const unbind = bindPageLifecycle(engine, page, () => hidden);
    return { rig, page, setHidden: (value: boolean) => (hidden = value), unbind };
  }
  const position = (rig: ReturnType<typeof createRig>) =>
    JSON.parse(rig.storage.data.get(PLAYER_STORAGE_KEY) ?? 'null')?.positionMs;

  it('ao esconder a página ou sair dela', async () => {
    const { rig, page, setHidden } = await setup();
    expect(position(rig)).toBe(0);
    page.dispatchEvent(new Event('pagehide'));
    expect(position(rig)).toBe(17_000);
    rig.element.advance(3);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(position(rig)).toBe(17_000);
    setHidden(true);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(position(rig)).toBe(20_000);
  });

  it('desligado, não grava mais', async () => {
    const { rig, page, unbind } = await setup();
    unbind();
    page.dispatchEvent(new Event('pagehide'));
    expect(position(rig)).toBe(0);
  });
});
