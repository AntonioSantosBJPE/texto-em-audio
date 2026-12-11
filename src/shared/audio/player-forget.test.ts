import { describe, expect, it } from 'vitest';
import { PlayerEngine } from './player-engine';
import { PLAYER_STORAGE_KEY } from './player-store';
import { audio, createRig, settle, variantId } from './player-test-kit';

const [ID1, ID2, ID3] = [1, 2, 3].map(variantId) as [string, string, string];
const USER = 'usuario-1';

function setup() {
  const rig = createRig([ID1, ID2, ID3].map((id) => audio(id)));
  const engine = new PlayerEngine(rig.deps);
  engine.signIn(USER);
  return { rig, engine, el: rig.element };
}

async function playing(ctx: ReturnType<typeof setup>, ids = [ID1]) {
  ctx.engine.prepare(ids[0] ?? '');
  await settle();
  ctx.engine.play(ids);
  ctx.el.loaded();
  ctx.el.startPlayback();
  await settle();
}

describe('forget: o áudio mudou ou foi apagado', () => {
  it('descarta a URL em cache das que não tocam: a próxima vez busca de novo', async () => {
    const ctx = setup();
    ctx.engine.prepare(ID2);
    await settle();
    ctx.engine.forget([ID2]);
    ctx.engine.play([ID2]);
    await settle();
    expect(ctx.rig.fetchPlayable).toHaveBeenCalledTimes(2);
  });

  it('se a que toca está entre elas, para e fecha, e o guardado some', async () => {
    const ctx = setup();
    await playing(ctx, [ID1, ID2]);
    expect(ctx.rig.storage.data.get(PLAYER_STORAGE_KEY)).toBeDefined();
    ctx.engine.forget([ID3, ID1]);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'empty', queue: [], current: null });
    expect(ctx.el.src).toBe('');
    expect(ctx.rig.storage.data.get(PLAYER_STORAGE_KEY)).toBeUndefined();
  });

  it('se a que toca não está entre elas, nada muda', async () => {
    const ctx = setup();
    await playing(ctx, [ID1, ID2]);
    const before = ctx.engine.getSnapshot();
    ctx.engine.forget([ID2, ID3]);
    expect(ctx.engine.getSnapshot()).toBe(before);
    expect(ctx.el.paused).toBe(false);
  });

  it('a resposta que já estava a caminho não volta ao cache', async () => {
    const ctx = setup();
    const gate = ctx.rig.hold();
    ctx.engine.prepare(ID2);
    ctx.engine.forget([ID2]);
    gate.release([audio(ID2, { url: 'https://storage.exemplo/velha' })]);
    await settle();
    ctx.engine.play([ID2]);
    await settle();
    expect(ctx.rig.fetchPlayable).toHaveBeenCalledTimes(2);
    expect(ctx.el.src).not.toBe('https://storage.exemplo/velha');
  });

  it('a resposta a caminho de quem tocava não toca depois do forget', async () => {
    const ctx = setup();
    const gate = ctx.rig.hold();
    ctx.engine.play([ID1]);
    ctx.engine.forget([ID1]);
    gate.release([audio(ID1)]);
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('empty');
    expect(ctx.el.src).toBe('');
    expect(ctx.el.playCalls).toBe(0);
  });

  it('a consulta que já estava em voo não é reaproveitada por quem pede depois', async () => {
    const ctx = setup();
    const gate = ctx.rig.hold();
    ctx.engine.prepare(ID2);
    ctx.engine.forget([ID2]);
    ctx.engine.prepare(ID2);
    expect(ctx.rig.fetchPlayable).toHaveBeenCalledTimes(2);
    gate.release([audio(ID2)]);
    await settle();
  });
});

describe('refresh: título ou nome da variante mudaram', () => {
  it('atualiza o que a tela mostra sem mexer na reprodução', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.el.advance(9);
    const plays = ctx.el.playCalls;
    const src = ctx.el.src;
    ctx.rig.catalog.set(ID1, audio(ID1, { title: 'Novo título', variantLabel: 'Novo nome' }));
    ctx.engine.refresh([ID1]);
    await settle();
    const snapshot = ctx.engine.getSnapshot();
    expect(snapshot.current).toMatchObject({ title: 'Novo título', variantLabel: 'Novo nome', variantId: ID1 });
    expect(snapshot.status).toBe('playing');
    expect(ctx.el.src).toBe(src);
    expect(ctx.el.playCalls).toBe(plays);
    expect(ctx.el.currentTime).toBe(9);
    expect(ctx.el.paused).toBe(false);
  });

  it('de uma que não toca, só descarta o cache', async () => {
    const ctx = setup();
    await playing(ctx, [ID1, ID2]);
    const before = ctx.engine.getSnapshot();
    const calls = ctx.rig.fetchPlayable.mock.calls.length;
    ctx.engine.refresh([ID2]);
    await settle();
    expect(ctx.rig.fetchPlayable.mock.calls.length).toBe(calls);
    expect(ctx.engine.getSnapshot()).toBe(before);
    ctx.engine.next();
    await settle();
    expect(ctx.rig.fetchPlayable.mock.calls.length).toBe(calls + 1);
  });

  it('sem mudança de título ou nome, o estado não muda de referência', async () => {
    const ctx = setup();
    await playing(ctx);
    const before = ctx.engine.getSnapshot();
    ctx.engine.refresh([ID1]);
    await settle();
    expect(ctx.engine.getSnapshot()).toBe(before);
  });

  it('a falha da busca é ignorada', async () => {
    const ctx = setup();
    await playing(ctx);
    const before = ctx.engine.getSnapshot();
    ctx.rig.failNextFetch();
    ctx.engine.refresh([ID1]);
    await settle();
    expect(ctx.engine.getSnapshot()).toBe(before);
    expect(ctx.el.paused).toBe(false);
  });

  it('a resposta que chega depois de fechar não reabre nem atualiza nada', async () => {
    const ctx = setup();
    await playing(ctx);
    const gate = ctx.rig.hold();
    ctx.engine.refresh([ID1]);
    ctx.engine.close();
    gate.release([audio(ID1, { title: 'Novo' })]);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'empty', current: null });
  });
});

describe('forgetText: o texto foi apagado', () => {
  it('para e fecha se a que toca é do texto, e some do guardado', async () => {
    const ctx = setup();
    await playing(ctx, [ID1, ID2]);
    ctx.engine.forgetText(`texto-${ID1}`);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'empty', queue: [], current: null });
    expect(ctx.rig.storage.data.get(PLAYER_STORAGE_KEY)).toBeUndefined();
  });

  it('se a que toca é de outro texto, nada muda; e o cache do texto apagado é descartado', async () => {
    const ctx = setup();
    ctx.engine.prepare(ID2);
    await settle();
    await playing(ctx, [ID1]);
    const before = ctx.engine.getSnapshot();
    ctx.engine.forgetText(`texto-${ID2}`);
    expect(ctx.engine.getSnapshot()).toBe(before);
    expect(ctx.el.paused).toBe(false);
    ctx.engine.play([ID2]);
    await settle();
    expect(ctx.rig.fetchPlayable).toHaveBeenCalledTimes(3);
  });

  it('ainda carregando, sem saber o texto: apagado, a resposta antiga não toca', async () => {
    const ctx = setup();
    const gate = ctx.rig.hold();
    ctx.engine.play([ID1]);
    ctx.rig.catalog.delete(ID1);
    ctx.engine.forgetText(`texto-${ID1}`);
    await settle();
    gate.release([audio(ID1)]);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'empty', queue: [], current: null });
    expect(ctx.el.src).toBe('');
    expect(ctx.el.playCalls).toBe(0);
  });

  it('falho sem título: apagado o texto, fecha; de outro texto, segue falho', async () => {
    const ctx = setup();
    ctx.rig.failNextFetch();
    ctx.engine.play([ID1]);
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('failed');
    ctx.engine.forgetText(`texto-${ID2}`);
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('failed');
    ctx.rig.catalog.delete(ID1);
    ctx.engine.forgetText(`texto-${ID1}`);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'empty', queue: [], current: null });
  });
});
