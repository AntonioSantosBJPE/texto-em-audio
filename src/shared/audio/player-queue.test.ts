import { describe, expect, it } from 'vitest';
import { PlayerEngine } from './player-engine';
import { audio, createRig, settle, variantId } from './player-test-kit';

const [ID1, ID2, ID3, ID4] = [1, 2, 3, 4].map(variantId) as [string, string, string, string];
const USER = 'usuario-1';

function setup(present = [ID1, ID2, ID3, ID4]) {
  const rig = createRig(present.map((id) => audio(id)));
  const engine = new PlayerEngine(rig.deps);
  engine.signIn(USER);
  return { rig, engine, el: rig.element };
}

// Toca a fila a partir de `at`: URL buscada antes, som começado, metadados lidos.
async function playQueue(ctx: ReturnType<typeof setup>, ids: string[], at = 0) {
  const { engine, el } = ctx;
  engine.prepare(ids[at] ?? '');
  await settle();
  engine.play(ids, at);
  el.loaded();
  el.startPlayback();
  await settle();
}

describe('C-05: fila', () => {
  it('guarda a lista e a posição, e busca a URL da próxima antes de a atual acabar', async () => {
    const ctx = setup();
    await playQueue(ctx, [ID1, ID2, ID3]);
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: [ID1, ID2, ID3], index: 0, variantId: ID1 });
    expect(ctx.rig.fetchPlayable.mock.calls).toEqual([[[ID1]], [[ID2]]]);
  });

  it('ao acabar, passa para a próxima e toca no mesmo instante', async () => {
    const ctx = setup();
    await playQueue(ctx, [ID1, ID2, ID3]);
    const { el, engine } = ctx;
    el.finish();
    expect(el.src).toContain(ID2);
    expect(el.playCalls).toBe(2);
    expect(engine.getSnapshot()).toMatchObject({ index: 1, variantId: ID2, ended: false });
    el.loaded();
    el.startPlayback();
    expect(engine.getSnapshot()).toMatchObject({ status: 'playing', index: 1 });
    expect(engine.getSnapshot().current?.title).toBe(`Título ${ID2}`);
  });

  it('o botão "Próximo" avança, e no último não faz nada', async () => {
    const ctx = setup();
    await playQueue(ctx, [ID1, ID2]);
    ctx.engine.next();
    await settle();
    expect(ctx.engine.getSnapshot().index).toBe(1);
    const calls = ctx.el.playCalls;
    ctx.engine.next();
    await settle();
    expect(ctx.engine.getSnapshot().index).toBe(1);
    expect(ctx.el.playCalls).toBe(calls);
  });

  it('"Anterior" com 3 s ou mais tocados volta ao começo; com menos, ao áudio anterior', async () => {
    const ctx = setup();
    await playQueue(ctx, [ID1, ID2, ID3], 1);
    const { el, engine } = ctx;
    el.advance(3);
    engine.previous();
    expect(engine.getSnapshot().index).toBe(1);
    expect(el.currentTime).toBe(0);
    el.advance(2.999);
    engine.previous();
    await settle();
    expect(engine.getSnapshot()).toMatchObject({ index: 0, variantId: ID1 });
    expect(el.src).toContain(ID1);
    expect(el.playCalls).toBe(2);
  });

  it('"Anterior" no primeiro volta ao começo, sem sair dele', async () => {
    const ctx = setup();
    await playQueue(ctx, [ID1, ID2]);
    ctx.el.advance(1);
    ctx.engine.previous();
    expect(ctx.engine.getSnapshot().index).toBe(0);
    expect(ctx.el.currentTime).toBe(0);
  });

  it('no fim da fila, para: continua carregado, pausado e no fim', async () => {
    const ctx = setup();
    await playQueue(ctx, [ID1, ID2], 1);
    const { el, engine } = ctx;
    el.finish();
    expect(engine.getSnapshot()).toMatchObject({ status: 'paused', ended: true, index: 1, variantId: ID2 });
    expect(el.playCalls).toBe(1);
    engine.resume();
    el.startPlayback();
    expect(engine.getSnapshot()).toMatchObject({ status: 'playing', ended: false, index: 1 });
  });

  it('áudio que sumiu no meio é pulado e sai da fila', async () => {
    const ctx = setup([ID1, ID3]);
    await playQueue(ctx, [ID1, ID2, ID3]);
    ctx.el.finish();
    await settle();
    expect(ctx.el.src).toContain(ID3);
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: [ID1, ID3], index: 1, variantId: ID3 });
    ctx.el.loaded();
    ctx.el.startPlayback();
    expect(ctx.engine.getSnapshot().status).toBe('playing');
  });

  it('só sobrou áudio que sumiu depois do atual: acaba no atual', async () => {
    const ctx = setup([ID1]);
    await playQueue(ctx, [ID1, ID2, ID3]);
    ctx.el.finish();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', ended: true, queue: [ID1], index: 0 });
    expect(ctx.engine.getSnapshot().current?.variantId).toBe(ID1);
  });

  it('começar por um áudio que sumiu toca o seguinte, do início', async () => {
    const ctx = setup([ID2]);
    ctx.engine.play([ID1, ID2], 0);
    await settle();
    expect(ctx.el.src).toContain(ID2);
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: [ID2], index: 0 });
    ctx.el.startPlayback();
    expect(ctx.engine.getSnapshot().status).toBe('playing');
  });

  it('todos sumidos ao tocar: o áudio não existe mais', async () => {
    const ctx = setup([]);
    ctx.engine.play([ID1, ID2, ID3]);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'missing', variantId: ID1, current: null });
    expect(ctx.el.playCalls).toBe(0);
    expect(ctx.el.src).toBe('');
  });

  it('"Anterior" pula os que sumiram para trás; sem nenhum antes, fica no atual', async () => {
    const skipping = setup([ID1, ID3]);
    await playQueue(skipping, [ID1, ID2, ID3], 2);
    skipping.engine.previous();
    await settle();
    expect(skipping.engine.getSnapshot()).toMatchObject({ queue: [ID1, ID3], index: 0, variantId: ID1 });

    const none = setup([ID3]);
    await playQueue(none, [ID1, ID2, ID3], 2);
    none.el.advance(1);
    none.engine.previous();
    await settle();
    expect(none.engine.getSnapshot()).toMatchObject({ queue: [ID3], index: 0, variantId: ID3 });
    expect(none.engine.getSnapshot().current?.variantId).toBe(ID3);
    expect(none.el.currentTime).toBe(0);
    none.el.startPlayback();
    expect(none.engine.getSnapshot().status).toBe('playing');
  });

  it('a próxima sem URL em mãos espera a consulta; sem rede, falha nela e "Tentar de novo" volta a ela', async () => {
    const ctx = setup();
    await playQueue(ctx, [ID1, ID2]);
    ctx.rig.advanceClock(13 * 60 * 60 * 1000);
    ctx.rig.failNextFetch();
    ctx.el.finish();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'failed', variantId: ID2, index: 1, current: null });
    ctx.engine.retry();
    await settle();
    expect(ctx.el.src).toContain(ID2);
  });
});

describe('C-05 e C-07: pedido atrasado na fila', () => {
  it('resposta de "Próximo" que chega depois de fechar não reabre nada, nem com o áudio sumido', async () => {
    const ctx = setup([ID1]);
    await playQueue(ctx, [ID1, ID2, ID3]);
    ctx.rig.advanceClock(13 * 60 * 60 * 1000);
    const gate = ctx.rig.hold();
    ctx.engine.next();
    ctx.engine.close();
    gate.release([]);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'empty', queue: [] });
  });

  it('"Próximo" duas vezes seguidas: só vale a segunda', async () => {
    const ctx = setup();
    await playQueue(ctx, [ID1, ID2, ID3, ID4]);
    ctx.rig.advanceClock(13 * 60 * 60 * 1000);
    const first = ctx.rig.hold();
    ctx.engine.next();
    const second = ctx.rig.hold();
    ctx.engine.play([ID1, ID2, ID3, ID4], 3);
    second.release([audio(ID4)]);
    await settle();
    first.release([audio(ID2)]);
    await settle();
    expect(ctx.el.src).toContain(ID4);
    expect(ctx.engine.getSnapshot()).toMatchObject({ index: 3, variantId: ID4 });
  });
});

describe('C-09 da 1.11b: "Próximo" e "Anterior" com a faixa sem URL', () => {
  // A faixa 2 (ou `at`) fica carregando (resposta retida) ou falha (sem rede).
  async function stuck(how: 'loading' | 'failed', at = 1, ids = [ID1, ID2, ID3]) {
    const ctx = setup();
    const gate = how === 'loading' ? ctx.rig.hold() : null;
    if (how === 'failed') ctx.rig.failNextFetch();
    ctx.engine.play(ids, at);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: how, index: at, current: null });
    return { ...ctx, gate };
  }

  for (const how of ['loading', 'failed'] as const) {
    it(`${how}: "Próximo" toca a seguinte, e a resposta atrasada não volta`, async () => {
      const { engine, el, gate } = await stuck(how);
      engine.next();
      await settle();
      gate?.release([audio(ID2)]);
      await settle();
      expect(el.src).toContain(ID3);
      expect(engine.getSnapshot()).toMatchObject({ index: 2, variantId: ID3 });
    });

    it(`${how}: "Anterior" antes de 3 s vai ao áudio de trás`, async () => {
      const { engine, el } = await stuck(how);
      engine.previous();
      await settle();
      expect(el.src).toContain(ID1);
      expect(engine.getSnapshot()).toMatchObject({ index: 0, variantId: ID1 });
    });

    it(`${how}: "Anterior" no primeiro busca o atual de novo, do começo`, async () => {
      const { rig, engine, el } = await stuck(how, 0);
      engine.previous();
      await settle();
      expect(el.src).toContain(ID1);
      expect(rig.fetchPlayable.mock.calls.filter(([ids]) => ids[0] === ID1)).toHaveLength(2);
      el.loaded();
      el.startPlayback();
      expect(engine.getSnapshot()).toMatchObject({ status: 'playing', index: 0 });
    });
  }

  it('"Anterior" depois de 3 s, falha no meio: busca o atual de novo, do começo', async () => {
    const ctx = setup();
    await playQueue(ctx, [ID1, ID2, ID3], 1);
    const { rig, engine, el } = ctx;
    el.advance(12);
    rig.failNextFetch();
    el.fail();
    await settle();
    expect(engine.getSnapshot().status).toBe('failed');
    engine.previous();
    await settle();
    expect(engine.getSnapshot()).toMatchObject({ index: 1, variantId: ID2 });
    el.loaded();
    expect(el.currentTime).toBe(0);
    expect(engine.getPositionMs()).toBe(0);
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('"Anterior" depois de 3 s, ainda carregando o ponto guardado: recomeça do zero', async () => {
    const rig = createRig([audio(ID1), audio(ID2)]);
    rig.deps.store.save({ userId: USER, variantIds: [ID1, ID2], index: 1, positionMs: 20_000 });
    const gate = rig.hold();
    const engine = new PlayerEngine(rig.deps);
    engine.signIn(USER);
    expect(engine.getPositionMs()).toBe(20_000);
    engine.previous();
    await settle();
    gate.release([audio(ID2)]);
    await settle();
    const el = rig.element;
    el.loaded();
    expect(el.src).toContain(ID2);
    expect(el.currentTime).toBe(0);
    expect(engine.getPositionMs()).toBe(0);
  });

  it('"Próximo" sem nenhuma outra que exista recarrega a atual', async () => {
    const ctx = setup([ID1]);
    const gate = ctx.rig.hold();
    ctx.engine.play([ID1, ID2, ID3], 0);
    ctx.engine.next();
    await settle();
    gate.release([audio(ID1)]);
    await settle();
    expect(ctx.el.src).toContain(ID1);
    expect(ctx.el.playCalls).toBe(1);
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: [ID1], index: 0, variantId: ID1 });
  });

  it('"Próximo" quando a atual também sumiu: não existe mais', async () => {
    const ctx = setup([]);
    const gate = ctx.rig.hold();
    ctx.engine.play([ID1, ID2], 0);
    ctx.engine.next();
    await settle();
    gate.release([]);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'missing', variantId: ID1 });
  });
});

describe('T10 da 1.11b: "Próximo" e "Anterior" mantêm tocando ou pausado', () => {
  // Ponto guardado em 20 s no primeiro áudio, com a URL ainda por chegar; o segundo já não existe.
  async function restoring(playing: boolean) {
    const rig = createRig([audio(ID1)]);
    rig.deps.store.save({ userId: USER, variantIds: [ID1, ID2], index: 0, positionMs: 20_000 });
    const gate = rig.hold();
    const engine = new PlayerEngine(rig.deps);
    engine.signIn(USER);
    if (playing) engine.resume();
    engine.next();
    await settle();
    gate.release([audio(ID1)]);
    await settle();
    rig.element.loaded();
    return { engine, el: rig.element };
  }

  for (const playing of [true, false]) {
    const name = playing ? 'tocando, toca' : 'pausado, segue pausado';
    it(`"Próximo" sem URL e sem outra que exista: ${name} no ponto guardado`, async () => {
      const { engine, el } = await restoring(playing);
      expect(el.src).toContain(ID1);
      expect(el.playCalls).toBe(playing ? 1 : 0);
      expect(el.currentTime).toBe(20);
      expect(engine.getSnapshot()).toMatchObject({ status: playing ? 'loading' : 'paused', index: 0 });
    });
  }

  it('"Anterior" numa faixa que falhou na restauração (estava pausada) toca', async () => {
    const rig = createRig([audio(ID1), audio(ID2)]);
    rig.deps.store.save({ userId: USER, variantIds: [ID1, ID2], index: 0, positionMs: 20_000 });
    rig.failNextFetch();
    const engine = new PlayerEngine(rig.deps);
    engine.signIn(USER);
    await settle();
    expect(engine.getSnapshot().status).toBe('failed');
    engine.previous();
    await settle();
    const el = rig.element;
    el.loaded();
    expect(el.src).toContain(ID1);
    expect(el.playCalls).toBe(1);
    expect(el.currentTime).toBe(0);
  });
});
