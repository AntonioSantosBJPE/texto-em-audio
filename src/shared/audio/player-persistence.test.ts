import { describe, expect, it } from 'vitest';
import { PlayerEngine } from './player-engine';
import { PLAYER_STORAGE_KEY } from './player-store';
import { audio, createRig, settle, variantId } from './player-test-kit';

const [ID1, ID2, ID3] = [1, 2, 3].map(variantId) as [string, string, string];
const USER = 'usuario-1';
const IDS = [ID1, ID2, ID3];

function setup(present = IDS) {
  const rig = createRig(present.map((id) => audio(id)));
  const engine = new PlayerEngine(rig.deps);
  return { rig, engine, el: rig.element };
}
const stored = (rig: ReturnType<typeof createRig>) => {
  const raw = rig.storage.data.get(PLAYER_STORAGE_KEY);
  return raw === undefined ? null : JSON.parse(raw);
};

async function playing(ctx = setup(), at = 0) {
  ctx.engine.signIn(USER);
  ctx.engine.prepare(IDS[at] ?? '');
  await settle();
  ctx.engine.play(IDS, at);
  ctx.el.loaded();
  ctx.el.startPlayback();
  await settle();
  return ctx;
}

describe('C-08: quando o motor grava', () => {
  it('ao trocar de áudio', async () => {
    const { rig } = await playing();
    expect(stored(rig)).toEqual({ userId: USER, variantIds: IDS, index: 0, positionMs: 0 });
  });

  it('ao pausar, com o ponto exato', async () => {
    const { rig, engine, el } = await playing();
    el.advance(7.5);
    engine.pause();
    expect(stored(rig)).toMatchObject({ index: 0, positionMs: 7500 });
  });

  it('ao pular de ponto e ao ir para a próxima', async () => {
    const { rig, engine, el } = await playing();
    engine.seekTo(20_000);
    expect(stored(rig)).toMatchObject({ index: 0, positionMs: 20_000 });
    engine.next();
    await settle();
    expect(stored(rig)).toMatchObject({ index: 1, positionMs: 0 });
    expect(el.src).toContain(ID2);
  });

  it('pausa vinda de fora (fone, sistema) também grava', async () => {
    const { rig, el } = await playing();
    el.advance(3);
    el.pause();
    expect(stored(rig)).toMatchObject({ positionMs: 3000 });
  });

  it('a cada 5 s enquanto toca, e o temporizador some ao pausar', async () => {
    const { rig, engine, el } = await playing();
    expect(rig.intervalCount()).toBe(1);
    const before = rig.storage.writes;
    el.advance(5);
    rig.tickIntervals();
    expect(stored(rig)).toMatchObject({ positionMs: 5000 });
    expect(rig.storage.writes).toBe(before + 1);
    engine.pause();
    expect(rig.intervalCount()).toBe(0);
  });

  it('grava também com a página escondida (o áudio segue tocando)', async () => {
    const { rig, el } = await playing();
    rig.setVisible(false);
    expect(rig.pendingFrames()).toBe(0);
    expect(rig.intervalCount()).toBe(1);
    el.advance(5);
    rig.tickIntervals();
    expect(stored(rig)).toMatchObject({ positionMs: 5000 });
  });

  it('ao sair da página (flush)', async () => {
    const { rig, engine, el } = await playing();
    el.advance(11);
    engine.flush();
    expect(stored(rig)).toMatchObject({ positionMs: 11_000 });
  });

  it('ao falhar, guarda o ponto de onde parou', async () => {
    const { rig, el } = await playing();
    el.advance(9);
    rig.failNextFetch();
    el.fail();
    await settle();
    expect(stored(rig)).toMatchObject({ positionMs: 9000 });
  });

  it('o fim da fila guarda o início do último, não o fim dele', async () => {
    const { rig, el } = await playing(setup(), 2);
    el.finish();
    expect(stored(rig)).toMatchObject({ index: 2, positionMs: 0 });
  });

  it('sem usuário na sessão, não grava nada', async () => {
    const ctx = setup();
    ctx.engine.prepare(ID1);
    await settle();
    ctx.engine.play(IDS);
    ctx.engine.pause();
    expect(ctx.rig.storage.writes).toBe(0);
  });

  it('o que fica no aparelho não leva URL nem título', async () => {
    const { rig, engine } = await playing();
    engine.pause();
    const everything = JSON.stringify([...rig.storage.data.entries()]);
    expect(everything).not.toContain('storage.exemplo');
    expect(everything).not.toContain('segredo');
    expect(everything).not.toContain('Título');
  });

  it('armazenamento bloqueado: o player funciona do mesmo jeito', async () => {
    const ctx = setup();
    ctx.rig.storage.blocked = true;
    await playing(ctx);
    ctx.engine.pause();
    ctx.engine.resume();
    ctx.el.startPlayback();
    ctx.engine.next();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'loading', index: 1 });
    ctx.engine.close();
    expect(ctx.engine.getSnapshot().status).toBe('empty');
  });
});

describe('C-08: ao recarregar', () => {
  // Uma "página nova": motor novo sobre o mesmo aparelho (o storage e o catálogo seguem).
  function reload(previous: ReturnType<typeof setup>, present = IDS) {
    const rig = createRig(present.map((id) => audio(id)));
    for (const [key, value] of previous.rig.storage.data) rig.storage.data.set(key, value);
    const engine = new PlayerEngine(rig.deps);
    return { rig, engine, el: rig.element };
  }

  it('volta pausado no mesmo ponto, com título e URL buscados de novo', async () => {
    const before = await playing(setup(), 1);
    before.el.advance(14);
    before.engine.pause();
    const after = reload(before);
    after.engine.signIn(USER);
    expect(after.engine.getSnapshot()).toMatchObject({ status: 'loading', variantId: ID2, index: 1, current: null });
    await settle();
    expect(after.rig.fetchPlayable.mock.calls[0]).toEqual([[ID2]]);
    after.el.loaded();
    expect(after.el.currentTime).toBe(14);
    expect(after.engine.getSnapshot()).toMatchObject({ status: 'paused', queue: IDS, index: 1 });
    expect(after.engine.getSnapshot().current?.title).toBe(`Título ${ID2}`);
    expect(after.el.playCalls).toBe(0);
    expect(after.engine.getPositionMs()).toBe(14_000);
  });

  it('sem nada guardado, continua vazio', () => {
    const ctx = setup();
    ctx.engine.signIn(USER);
    expect(ctx.engine.getSnapshot().status).toBe('empty');
    expect(ctx.rig.fetchPlayable).not.toHaveBeenCalled();
  });

  it('o que é de outro usuário não volta e é apagado', async () => {
    const before = await playing();
    before.engine.pause();
    const after = reload(before);
    after.engine.signIn('outro-usuario');
    await settle();
    expect(after.engine.getSnapshot().status).toBe('empty');
    expect(after.rig.fetchPlayable).not.toHaveBeenCalled();
    expect(stored(after.rig)).toBeNull();
  });

  it('dado inválido é ignorado e o player funciona', async () => {
    const ctx = setup();
    ctx.rig.storage.data.set(PLAYER_STORAGE_KEY, '{"userId":"usuario-1","variantIds":["x"],"index":0,"positionMs":1}');
    ctx.engine.signIn(USER);
    expect(ctx.engine.getSnapshot().status).toBe('empty');
    ctx.engine.prepare(ID1);
    await settle();
    ctx.engine.play([ID1]);
    ctx.el.startPlayback();
    expect(ctx.engine.getSnapshot().status).toBe('playing');
  });

  it('armazenamento bloqueado ao recarregar: começa vazio', () => {
    const ctx = setup();
    ctx.rig.storage.blocked = true;
    ctx.engine.signIn(USER);
    expect(ctx.engine.getSnapshot().status).toBe('empty');
  });

  it('o áudio guardado que sumiu: o seguinte volta pausado, do início', async () => {
    const before = await playing(setup(), 0);
    before.el.advance(30);
    before.engine.pause();
    const after = reload(before, [ID2, ID3]);
    after.engine.signIn(USER);
    await settle();
    after.el.loaded();
    expect(after.engine.getSnapshot()).toMatchObject({ status: 'paused', queue: [ID2, ID3], index: 0, variantId: ID2 });
    expect(after.el.currentTime).toBe(0);
  });

  it('tudo o que estava guardado sumiu: vazio, e o guardado é apagado', async () => {
    const before = await playing();
    before.engine.pause();
    const after = reload(before, []);
    after.engine.signIn(USER);
    await settle();
    expect(after.engine.getSnapshot().status).toBe('empty');
    expect(stored(after.rig)).toBeNull();
  });

  it('sem rede ao recarregar: falha na fila guardada, e tentar de novo volta ao ponto', async () => {
    const before = await playing();
    before.el.advance(8);
    before.engine.pause();
    const after = reload(before);
    after.rig.failNextFetch();
    after.engine.signIn(USER);
    await settle();
    expect(after.engine.getSnapshot()).toMatchObject({ status: 'failed', variantId: ID1 });
    after.engine.retry();
    await settle();
    after.el.loaded();
    expect(after.el.currentTime).toBe(8);
  });
});

describe('C-08: sair da conta, trocar de conta e sessão vencida', () => {
  it('sair da conta para o áudio e apaga o guardado', async () => {
    const { rig, engine, el } = await playing();
    engine.signOut();
    expect(engine.getSnapshot().status).toBe('empty');
    expect(el.src).toBe('');
    expect(stored(rig)).toBeNull();
    // Entrar de novo, mesmo a mesma conta, não traz nada de volta.
    engine.signIn(USER);
    expect(engine.getSnapshot().status).toBe('empty');
  });

  it('entrar com outra conta para o áudio e apaga o guardado', async () => {
    const { rig, engine } = await playing();
    engine.signIn('outro-usuario');
    expect(engine.getSnapshot().status).toBe('empty');
    expect(stored(rig)).toBeNull();
  });

  it('sessão vencida para o áudio e mantém o guardado, com o ponto de agora', async () => {
    const { rig, engine, el } = await playing();
    el.advance(33);
    engine.sessionExpired();
    expect(engine.getSnapshot().status).toBe('empty');
    expect(el.src).toBe('');
    expect(stored(rig)).toEqual({ userId: USER, variantIds: IDS, index: 0, positionMs: 33_000 });
  });

  it('depois de a sessão vencer, o mesmo usuário volta pausado ao ponto', async () => {
    const { rig, engine, el } = await playing();
    el.advance(33);
    engine.sessionExpired();
    engine.signIn(USER);
    await settle();
    el.loaded();
    expect(engine.getSnapshot()).toMatchObject({ status: 'paused', index: 0 });
    expect(el.currentTime).toBe(33);
    expect(rig.fetchPlayable).toHaveBeenCalled();
  });

  it('depois de a sessão vencer, outra conta não herda o guardado', async () => {
    const { rig, engine } = await playing();
    engine.sessionExpired();
    engine.signIn('outro-usuario');
    await settle();
    expect(engine.getSnapshot().status).toBe('empty');
    expect(stored(rig)).toBeNull();
  });

  it('fechar no "x" apaga o guardado: recarregar não traz o player de volta', async () => {
    const { rig, engine } = await playing();
    engine.close();
    expect(stored(rig)).toBeNull();
  });

  it('o ponto do restaurado não vira o do áudio seguinte se ele foi pulado', async () => {
    const before = await playing();
    before.el.advance(20);
    before.engine.pause();
    const after = createRig([audio(ID2), audio(ID3)]);
    for (const [key, value] of before.rig.storage.data) after.storage.data.set(key, value);
    const engine = new PlayerEngine(after.deps);
    engine.signIn(USER);
    await settle();
    expect(engine.getPositionMs()).toBe(0);
  });
});

describe('C-04: a playlist no aparelho', () => {
  const playlist = { origin: 'fase:praticando', repeat: true, shuffled: true, baseOrder: IDS, rate: 1.25 };

  it('grava a playlist com a fila e a devolve pausada ao recarregar', async () => {
    const before = setup();
    before.engine.signIn(USER);
    before.engine.prepare(ID2);
    await settle();
    before.engine.play([ID3, ID2, ID1], 1, { playlist });
    before.el.loaded();
    before.el.startPlayback();
    await settle();
    before.el.advance(6);
    before.engine.pause();
    expect(stored(before.rig)).toEqual({
      userId: USER,
      variantIds: [ID3, ID2, ID1],
      index: 1,
      positionMs: 6000,
      playlist,
    });

    const after = createRig(IDS.map((id) => audio(id)));
    for (const [key, value] of before.rig.storage.data) after.storage.data.set(key, value);
    const engine = new PlayerEngine(after.deps);
    engine.signIn(USER);
    await settle();
    after.element.loaded();
    expect(engine.getSnapshot()).toMatchObject({ status: 'paused', index: 1, queue: [ID3, ID2, ID1] });
    expect(engine.getSnapshot().playlist).toEqual({ origin: 'fase:praticando', repeat: true, shuffled: true });
    expect(after.element.currentTime).toBe(6);
    expect(after.element.playbackRate).toBe(1.25);
  });

  it('repetir ligado no meio da reprodução é guardado', async () => {
    const ctx = setup();
    ctx.engine.signIn(USER);
    ctx.engine.prepare(ID1);
    await settle();
    ctx.engine.play(IDS, 0, { playlist: { ...playlist, repeat: false } });
    ctx.el.loaded();
    ctx.el.startPlayback();
    await settle();
    ctx.engine.setRepeat(true);
    expect(stored(ctx.rig).playlist.repeat).toBe(true);
  });

  it('o dado antigo, sem playlist, continua válido e restaura sem playlist', async () => {
    const before = await playing();
    before.engine.pause();
    expect(stored(before.rig)).not.toHaveProperty('playlist');
    const after = createRig(IDS.map((id) => audio(id)));
    for (const [key, value] of before.rig.storage.data) after.storage.data.set(key, value);
    const engine = new PlayerEngine(after.deps);
    engine.signIn(USER);
    await settle();
    expect(engine.getSnapshot()).toMatchObject({ status: 'paused', playlist: null });
  });

  it('playlist guardada com velocidade fora do limite invalida o guardado', async () => {
    const before = await playing();
    before.engine.pause();
    const bad = { ...stored(before.rig), playlist: { ...playlist, rate: 9 } };
    const after = createRig(IDS.map((id) => audio(id)));
    after.storage.data.set(PLAYER_STORAGE_KEY, JSON.stringify(bad));
    const engine = new PlayerEngine(after.deps);
    engine.signIn(USER);
    await settle();
    expect(engine.getSnapshot().status).toBe('empty');
  });
});
