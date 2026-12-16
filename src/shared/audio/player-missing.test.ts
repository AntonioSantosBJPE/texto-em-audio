import { describe, expect, it } from 'vitest';
import { PlayerEngine } from './player-engine';
import { PLAYER_STORAGE_KEY } from './player-store';
import { audio, createRig, settle, variantId } from './player-test-kit';

const [ID1, ID2, ID3, ID4] = [1, 2, 3, 4].map(variantId) as [string, string, string, string];
const USER = 'usuario-1';

function setup(present = [ID1, ID2, ID3, ID4]) {
  const rig = createRig(present.map((id) => audio(id)));
  const engine = new PlayerEngine(rig.deps);
  engine.signIn(USER);
  return { rig, engine, el: rig.element };
}

async function playing(ctx: ReturnType<typeof setup>, ids: string[], at = 0) {
  ctx.engine.prepare(ids[at] ?? '');
  await settle();
  ctx.engine.play(ids, at);
  ctx.el.loaded();
  ctx.el.startPlayback();
  await settle();
}

const stored = (ctx: ReturnType<typeof setup>) => ctx.rig.storage.data.get(PLAYER_STORAGE_KEY) ?? null;

describe('"este áudio não existe mais"', () => {
  it('ao tocar, com todos os da fila sumidos', async () => {
    const ctx = setup([]);
    ctx.rig.storage.data.set(PLAYER_STORAGE_KEY, 'velho');
    ctx.engine.play([ID1, ID2]);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'missing', variantId: ID1, current: null });
    expect(ctx.el.playCalls).toBe(0);
    expect(ctx.el.src).toBe('');
    expect(stored(ctx)).toBeNull();
    // Sair da página não regrava o que acabou de ser apagado.
    ctx.engine.flush();
    expect(stored(ctx)).toBeNull();
  });

  it('ao retomar um pedido que ficou sem URL', async () => {
    const ctx = setup();
    const gate = ctx.rig.hold();
    ctx.engine.play([ID1]);
    ctx.engine.pause();
    gate.release([audio(ID1)]);
    await settle();
    ctx.rig.catalog.delete(ID1);
    ctx.rig.advanceClock(13 * 60 * 60 * 1000);
    ctx.engine.resume();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'missing', variantId: ID1 });
  });

  it('ao tentar de novo: mantém o título que já se conhecia e apaga o guardado', async () => {
    const ctx = setup();
    await playing(ctx, [ID1]);
    ctx.rig.failNextFetch();
    ctx.el.fail();
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('failed');
    expect(stored(ctx)).not.toBeNull();
    ctx.rig.catalog.delete(ID1);
    ctx.engine.retry();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'missing', variantId: ID1 });
    expect(ctx.engine.getSnapshot().current?.title).toBe(`Título ${ID1}`);
    expect(stored(ctx)).toBeNull();
  });

  it('ao tentar de novo com o seguinte da fila ainda existindo, toca o seguinte', async () => {
    const ctx = setup();
    await playing(ctx, [ID1, ID2]);
    ctx.rig.failNextFetch();
    ctx.el.fail();
    await settle();
    ctx.rig.catalog.delete(ID1);
    ctx.engine.retry();
    await settle();
    expect(ctx.el.src).toContain(ID2);
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: [ID2], index: 0, variantId: ID2 });
  });

  it('ao renovar a URL: item sumido no meio da fila pula para o próximo, do início', async () => {
    const ctx = setup();
    await playing(ctx, [ID1, ID2, ID3]);
    ctx.el.advance(12);
    ctx.rig.catalog.delete(ID1);
    ctx.el.fail();
    await settle();
    expect(ctx.el.src).toContain(ID2);
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: [ID2, ID3], index: 0, variantId: ID2 });
    ctx.el.loaded();
    expect(ctx.el.currentTime).toBe(0);
    ctx.el.startPlayback();
    expect(ctx.engine.getSnapshot().status).toBe('playing');
  });

  it('ao renovar a URL: o último da fila que sumiu não existe mais, com título', async () => {
    const ctx = setup();
    await playing(ctx, [ID1, ID2], 1);
    ctx.rig.catalog.delete(ID2);
    ctx.el.fail();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'missing', variantId: ID2 });
    expect(ctx.engine.getSnapshot().current?.title).toBe(`Título ${ID2}`);
    expect(ctx.el.src).toBe('');
  });

  it('só aceita fechar ou tocar outra coisa', async () => {
    const ctx = setup([ID2]);
    ctx.engine.play([ID1]);
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('missing');
    const calls = ctx.rig.fetchPlayable.mock.calls.length;
    ctx.engine.resume();
    ctx.engine.toggle();
    ctx.engine.pause();
    ctx.engine.retry();
    ctx.engine.seekTo(5000);
    ctx.engine.skipForward();
    ctx.engine.next();
    ctx.engine.previous();
    ctx.el.fail();
    ctx.el.emit('playing');
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('missing');
    expect(ctx.rig.fetchPlayable.mock.calls.length).toBe(calls);
    expect(ctx.el.playCalls).toBe(0);

    ctx.engine.play([ID2]);
    await settle();
    ctx.el.startPlayback();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'playing', variantId: ID2 });

    const other = setup([]);
    other.engine.play([ID1]);
    await settle();
    other.engine.close();
    expect(other.engine.getSnapshot().status).toBe('empty');
  });

  it('na restauração ao recarregar, se todos sumiram, fecha em silêncio', async () => {
    const before = setup();
    await playing(before, [ID1, ID2]);
    before.engine.pause();
    const rig = createRig([]);
    for (const [key, value] of before.rig.storage.data) rig.storage.data.set(key, value);
    const engine = new PlayerEngine(rig.deps);
    engine.signIn(USER);
    await settle();
    expect(engine.getSnapshot().status).toBe('empty');
    expect(rig.storage.data.get(PLAYER_STORAGE_KEY)).toBeUndefined();
  });
});

describe('fila grande com áudios sumidos: uma consulta para o resto, não uma por item', () => {
  const many = Array.from({ length: 500 }, (_, n) => variantId(1000 + n));

  it('500 sumidos: duas consultas', async () => {
    const ctx = setup([]);
    ctx.engine.play(many);
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('missing');
    expect(ctx.rig.fetchPlayable).toHaveBeenCalledTimes(2);
    expect(ctx.rig.fetchPlayable.mock.calls[1]?.[0]).toHaveLength(499);
  });

  it('só o último existe: duas consultas, toca ele e a fila encolhe', async () => {
    const last = many.at(-1) ?? '';
    const ctx = setup([last]);
    ctx.engine.play(many);
    await settle();
    expect(ctx.rig.fetchPlayable).toHaveBeenCalledTimes(2);
    expect(ctx.el.src).toContain(last);
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: [last], index: 0 });
  });

  it('meio da fila: os que existem ficam, os que sumiram saem, e o seguinte toca', async () => {
    const present = [many[10] ?? '', many[300] ?? ''];
    const ctx = setup(present);
    ctx.engine.play(many, 5);
    await settle();
    expect(ctx.rig.fetchPlayable).toHaveBeenCalledTimes(2);
    expect(ctx.engine.getSnapshot()).toMatchObject({ variantId: present[0], index: 5 });
    expect(ctx.engine.getSnapshot().queue).toHaveLength(5 + 2);
    expect(ctx.engine.getSnapshot().queue.slice(0, 5)).toEqual(many.slice(0, 5));
  });

  it('"Anterior" para trás também consulta o resto de uma vez', async () => {
    const ids = Array.from({ length: 200 }, (_, n) => variantId(2000 + n));
    const keep = [ids[0] ?? '', ids[199] ?? ''];
    const ctx = setup(keep);
    await playing(ctx, ids, 199);
    const before = ctx.rig.fetchPlayable.mock.calls.length;
    ctx.engine.previous();
    await settle();
    expect(ctx.rig.fetchPlayable.mock.calls.length - before).toBe(2);
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: keep, index: 0, variantId: keep[0] });
    expect(ctx.el.src).toContain(keep[0]);
  });
});

describe('C-08: playlist com áudio sumido', () => {
  const playlist = {
    origin: 'fase:praticando',
    repeat: false,
    shuffled: false,
    baseOrder: [ID1, ID2, ID3, ID4],
    rate: 1,
  };

  it('pula o sumido, conta em `skipped` e a fila anda', async () => {
    const ctx = setup([ID1, ID3, ID4]);
    ctx.engine.prepare(ID1);
    await settle();
    ctx.engine.play([ID1, ID2, ID3, ID4], 0, { playlist });
    ctx.el.loaded();
    ctx.el.startPlayback();
    await settle();
    expect(ctx.engine.getSnapshot().skipped).toBe(0);
    ctx.engine.next();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: [ID1, ID3, ID4], index: 1, variantId: ID3, skipped: 1 });
  });

  it('o que sumiu na renovação da URL também conta, e tocar outra fila zera', async () => {
    const ctx = setup();
    await playing(ctx, [ID1, ID2, ID3]);
    ctx.engine.play([ID1, ID2, ID3], 0, { playlist });
    ctx.rig.catalog.delete(ID1);
    ctx.el.fail();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ variantId: ID2, skipped: 1 });
    ctx.engine.play([ID2, ID3]);
    expect(ctx.engine.getSnapshot().skipped).toBe(0);
  });

  it('todos sumidos: `missing`, com o que sumiu contado', async () => {
    const ctx = setup([]);
    ctx.engine.play([ID1, ID2, ID3], 0, { playlist });
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'missing', skipped: 3, playlist: null });
  });

  it('sem playlist nada é contado', async () => {
    const ctx = setup([ID1, ID3]);
    ctx.engine.play([ID1, ID2, ID3]);
    await settle();
    ctx.engine.next();
    await settle();
    expect(ctx.engine.getSnapshot().skipped).toBe(0);
  });
});
