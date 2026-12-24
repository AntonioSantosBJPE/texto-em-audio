import { describe, expect, it, vi } from 'vitest';
import { PlayerEngine } from './player-engine';
import { PLAYER_STORAGE_KEY } from './player-store';
import { audio, createRig, settle, variantId } from './player-test-kit';

const [ID1, ID2] = [1, 2].map(variantId) as [string, string];
const USER = 'usuario-1';

function setup() {
  const rig = createRig([ID1, ID2].map((id) => audio(id, { durationMs: 36_000 })));
  const engine = new PlayerEngine(rig.deps);
  return { rig, engine, el: rig.element };
}
type Ctx = ReturnType<typeof setup>;

// O que o mini-player tocava antes de a pessoa abrir a marcação.
async function listening(ctx: Ctx, id = ID2, atS = 12) {
  ctx.engine.signIn(USER);
  ctx.engine.prepare(id);
  await settle();
  ctx.engine.play([ID1, ID2], id === ID1 ? 0 : 1);
  ctx.el.loaded();
  ctx.el.startPlayback();
  ctx.el.currentTime = atS;
  await settle();
  ctx.engine.flush();
}

// Entra na sessão e deixa o áudio carregado.
async function marking(ctx: Ctx, rate = 0.75) {
  await listening(ctx);
  ctx.engine.openSession(ID1, { rate, pauseWhenHidden: true, restorePrior: false });
  await settle();
  ctx.el.loaded();
}

const stored = (ctx: Ctx) => JSON.parse(ctx.rig.storage.data.get(PLAYER_STORAGE_KEY) ?? 'null');
const frame = (ctx: Ctx, seconds: number) => {
  ctx.el.advance(seconds);
  ctx.rig.runFrame();
};

describe('C-08: sessão de marcação', () => {
  it('entrar carrega a variante sozinha na fila, pausada e no começo, e o estado diz que há sessão', async () => {
    const ctx = setup();
    await listening(ctx);
    ctx.engine.openSession(ID1, { rate: 0.75, pauseWhenHidden: true, restorePrior: false });
    await settle();
    ctx.el.loaded();
    expect(ctx.el.src).toContain(ID1);
    expect(ctx.el.paused).toBe(true);
    expect(ctx.engine.getSnapshot()).toMatchObject({
      session: true,
      clip: false,
      status: 'paused',
      queue: [ID1],
      index: 0,
      rate: 0.75,
    });
    expect(ctx.engine.getPositionMs()).toBe(0);
  });

  it('entrar com a mesma variante já tocando pausa e volta ao começo', async () => {
    const ctx = setup();
    await listening(ctx, ID1, 12);
    ctx.engine.openSession(ID1, { rate: 1, pauseWhenHidden: true, restorePrior: false });
    expect(ctx.engine.getSnapshot()).toMatchObject({ session: true, status: 'paused', queue: [ID1] });
    expect(ctx.el.paused).toBe(true);
    expect(ctx.engine.getPositionMs()).toBe(0);
  });

  it('tocar a partir de um ponto e ler a posição no instante do toque', async () => {
    const ctx = setup();
    await marking(ctx);
    ctx.engine.playFrom(4000);
    expect(ctx.el.currentTime).toBe(4);
    ctx.el.startPlayback();
    expect(ctx.engine.getSnapshot().status).toBe('playing');
    ctx.el.advance(1.2345);
    expect(ctx.engine.getPositionMs()).toBe(5235);
  });

  it('com limite, para ali e avisa uma vez com a posição lida na hora', async () => {
    const ctx = setup();
    await marking(ctx);
    const reached = vi.fn();
    ctx.engine.playFrom(1000, { limitMs: 5000, onReached: reached });
    ctx.el.startPlayback();
    frame(ctx, 3.9);
    expect(reached).not.toHaveBeenCalled();
    expect(ctx.engine.getSnapshot().status).toBe('playing');
    frame(ctx, 0.12);
    expect(reached).toHaveBeenCalledExactlyOnceWith(5020);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', session: true });
    expect(ctx.el.paused).toBe(true);
    ctx.rig.fireTimeouts();
    expect(reached).toHaveBeenCalledTimes(1);
  });

  it('com a aba escondida o temporizador chega ao limite (a velocidade conta)', async () => {
    const ctx = setup();
    await marking(ctx, 0.75);
    const reached = vi.fn();
    ctx.engine.playFrom(1000, { limitMs: 4000, onReached: reached });
    ctx.el.startPlayback();
    expect(ctx.rig.timeoutDelays()).toEqual([4000]);
    ctx.el.currentTime = 4.01;
    ctx.rig.fireTimeouts();
    expect(reached).toHaveBeenCalledExactlyOnceWith(4010);
    expect(ctx.engine.getSnapshot().status).toBe('paused');
  });

  it('o limite sobrevive a pausar e continuar (tela bloqueada, fone)', async () => {
    const ctx = setup();
    await marking(ctx);
    const reached = vi.fn();
    ctx.engine.playFrom(1000, { limitMs: 5000, onReached: reached });
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.engine.pause();
    expect(ctx.rig.timeoutCount()).toBe(0);
    ctx.engine.resume();
    ctx.el.startPlayback();
    expect(ctx.engine.getPositionMs()).toBe(2000);
    frame(ctx, 3.01);
    expect(reached).toHaveBeenCalledExactlyOnceWith(5010);
  });

  it('sem limite, avisa quando o áudio acaba, com a duração', async () => {
    const ctx = setup();
    await marking(ctx);
    const reached = vi.fn();
    ctx.engine.playFrom(30_000, { onReached: reached });
    ctx.el.startPlayback();
    ctx.el.finish();
    expect(reached).toHaveBeenCalledExactlyOnceWith(36_000);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', session: true });
  });

  it('um playFrom novo troca o limite e o aviso; o do limite antigo não dispara', async () => {
    const ctx = setup();
    await marking(ctx);
    const old = vi.fn();
    const fresh = vi.fn();
    ctx.engine.playFrom(1000, { limitMs: 3000, onReached: old });
    ctx.el.startPlayback();
    ctx.engine.playFrom(1000, { limitMs: 9000, onReached: fresh });
    frame(ctx, 3);
    expect(old).not.toHaveBeenCalled();
    expect(ctx.engine.getSnapshot().status).toBe('playing');
    frame(ctx, 6);
    expect(fresh).toHaveBeenCalledTimes(1);
  });

  it('"Ouvir trecho" usa a velocidade da sessão e volta ao ponto da marcação', async () => {
    const ctx = setup();
    await marking(ctx, 0.75);
    ctx.engine.playFrom(6000);
    ctx.el.startPlayback();
    ctx.engine.playClip(ID1, 1000, 2000);
    expect(ctx.el.playbackRate).toBe(0.75);
    expect(ctx.engine.getSnapshot()).toMatchObject({ clip: true, session: true });
    frame(ctx, 1);
    expect(ctx.engine.getSnapshot()).toMatchObject({ clip: false, status: 'paused' });
    expect(ctx.engine.getPositionMs()).toBe(6000);
  });

  it('"Ouvir trecho" com um limite da sessão armado para no fim do trecho e o limite continua valendo depois', async () => {
    const ctx = setup();
    await marking(ctx, 1);
    const reached = vi.fn();
    ctx.engine.playFrom(1000, { limitMs: 8000, onReached: reached });
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.engine.playClip(ID1, 2000, 3000);
    ctx.el.startPlayback();
    frame(ctx, 0.9);
    expect(ctx.engine.getSnapshot()).toMatchObject({ clip: true, status: 'playing' });
    frame(ctx, 0.12);
    // Parou em 3 s, no fim do trecho, e não no limite de 8 s; voltou ao ponto de antes.
    expect(ctx.engine.getSnapshot()).toMatchObject({ clip: false, status: 'paused', session: true });
    expect(ctx.engine.getPositionMs()).toBe(2000);
    expect(reached).not.toHaveBeenCalled();
    // O limite segue armado: continuar toca até 8 s e só então avisa.
    ctx.engine.resume();
    ctx.el.startPlayback();
    frame(ctx, 5.9);
    expect(reached).not.toHaveBeenCalled();
    frame(ctx, 0.2);
    expect(reached).toHaveBeenCalledExactlyOnceWith(8100);
    expect(ctx.engine.getSnapshot().status).toBe('paused');
  });

  it('"Ouvir trecho" fora da sessão toca a 1×', async () => {
    const ctx = setup();
    await listening(ctx);
    ctx.engine.playClip(ID1, 1000, 2000);
    await settle();
    expect(ctx.el.playbackRate).toBe(1);
    expect(ctx.engine.getSnapshot().rate).toBe(1);
  });

  it('pausar e tocar de novo (fone, tela bloqueada) continuam do ponto em que está', async () => {
    const ctx = setup();
    await marking(ctx);
    ctx.engine.playFrom(3000);
    ctx.el.startPlayback();
    frame(ctx, 2);
    ctx.engine.pause();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', session: true });
    expect(ctx.engine.getPositionMs()).toBe(5000);
    ctx.engine.resume();
    ctx.el.startPlayback();
    expect(ctx.engine.getPositionMs()).toBe(5000);
    expect(ctx.engine.getSnapshot().status).toBe('playing');
  });

  it('esconder a página pausa; mostrar de novo não volta a tocar', async () => {
    const ctx = setup();
    await marking(ctx);
    ctx.engine.playFrom(3000);
    ctx.el.startPlayback();
    ctx.rig.setVisible(false);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', session: true });
    expect(ctx.el.paused).toBe(true);
    ctx.rig.setVisible(true);
    expect(ctx.engine.getSnapshot().status).toBe('paused');
  });

  it('falha de rede na sessão: "Tentar de novo" volta ao ponto pedido', async () => {
    const ctx = setup();
    await listening(ctx);
    ctx.rig.failNextFetch();
    ctx.engine.openSession(ID1, { rate: 0.75, pauseWhenHidden: true, restorePrior: false });
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'failed', session: true });
    ctx.engine.playFrom(7000);
    await settle();
    ctx.el.loaded();
    expect(ctx.el.currentTime).toBe(7);
    ctx.el.startPlayback();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'playing', session: true });
    expect(ctx.el.playbackRate).toBe(0.75);
  });

  it('sair pausa, volta a 1×, fica no começo e grava o novo estado', async () => {
    const ctx = setup();
    await marking(ctx, 0.75);
    ctx.engine.playFrom(9000);
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.engine.closeSession();
    expect(ctx.engine.getSnapshot()).toMatchObject({ session: false, clip: false, status: 'paused', rate: 1 });
    expect(ctx.el.paused).toBe(true);
    expect(ctx.el.playbackRate).toBe(1);
    expect(ctx.el.defaultPlaybackRate).toBe(1);
    expect(ctx.engine.getPositionMs()).toBe(0);
    expect(stored(ctx)).toEqual({ userId: USER, variantIds: [ID1], index: 0, positionMs: 0 });
  });

  it('depois de sair, o motor volta a gravar normalmente', async () => {
    const ctx = setup();
    await marking(ctx);
    ctx.engine.closeSession();
    ctx.engine.seekTo(8000);
    expect(stored(ctx)).toMatchObject({ variantIds: [ID1], positionMs: 8000 });
  });

  it('tocar outra coisa encerra a sessão e devolve a velocidade', async () => {
    const ctx = setup();
    await marking(ctx, 0.75);
    ctx.engine.play([ID2]);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ session: false, rate: 1 });
    expect(ctx.el.playbackRate).toBe(1);
    expect(ctx.el.defaultPlaybackRate).toBe(1);
  });
});

describe('C-09: velocidade', () => {
  it('vai ao elemento (velocidade, padrão e tom preservado) e a cada áudio carregado depois', async () => {
    const ctx = setup();
    await marking(ctx, 0.75);
    expect(ctx.el.playbackRate).toBe(0.75);
    expect(ctx.el.defaultPlaybackRate).toBe(0.75);
    expect(ctx.el.preservesPitch).toBe(true);
    // A carga zera a velocidade para o padrão; o padrão é o da sessão.
    ctx.engine.openSession(ID2, { rate: 0.75, pauseWhenHidden: true, restorePrior: false });
    await settle();
    expect(ctx.el.src).toContain(ID2);
    expect(ctx.el.playbackRate).toBe(0.75);
    // Renovar a URL depois de um erro também carrega de novo.
    ctx.engine.playFrom(2000);
    ctx.el.loaded();
    ctx.el.startPlayback();
    ctx.el.fail();
    await settle();
    expect(ctx.el.playbackRate).toBe(0.75);
  });

  it('mudar a velocidade na sessão vale na hora e muda a espera do temporizador', async () => {
    const ctx = setup();
    await marking(ctx, 0.75);
    ctx.engine.playFrom(0, { limitMs: 3000, onReached: () => undefined });
    ctx.el.startPlayback();
    expect(ctx.rig.timeoutDelays()).toEqual([4000]);
    ctx.engine.setSessionRate(1);
    expect(ctx.el.playbackRate).toBe(1);
    expect(ctx.el.defaultPlaybackRate).toBe(1);
    expect(ctx.engine.getSnapshot().rate).toBe(1);
    expect(ctx.engine.getRate()).toBe(1);
    expect(ctx.rig.timeoutDelays()).toEqual([3000]);
  });

  it('fora da sessão, pedir velocidade não faz nada', async () => {
    const ctx = setup();
    await listening(ctx);
    ctx.engine.setSessionRate(0.75);
    expect(ctx.el.playbackRate).toBe(1);
  });

  it('a velocidade fica entre 0,5× e 2×', async () => {
    const ctx = setup();
    await marking(ctx, 5);
    expect(ctx.engine.getRate()).toBe(2);
    ctx.engine.setSessionRate(0.1);
    expect(ctx.engine.getRate()).toBe(0.5);
  });
});

describe('C-10: durante a sessão nada é gravado no aparelho', () => {
  it('nem ao entrar, tocar, pausar, pular, a cada 5 s, ao esconder a página nem no flush', async () => {
    const ctx = setup();
    await listening(ctx);
    const before = stored(ctx);
    const writes = ctx.rig.storage.writes;
    ctx.engine.openSession(ID1, { rate: 0.75, pauseWhenHidden: true, restorePrior: false });
    await settle();
    ctx.el.loaded();
    ctx.engine.playFrom(3000, { limitMs: 8000, onReached: () => undefined });
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.rig.tickIntervals();
    ctx.engine.seekTo(1000);
    ctx.engine.skipForward();
    ctx.engine.flush();
    ctx.engine.pause();
    ctx.engine.flush();
    ctx.rig.setVisible(false);
    ctx.engine.flush();
    ctx.rig.setVisible(true);
    ctx.engine.playFrom(0);
    ctx.el.startPlayback();
    ctx.el.finish();
    ctx.engine.playClip(ID1, 1000, 2000);
    ctx.el.startPlayback();
    ctx.engine.flush();
    expect(ctx.rig.storage.writes).toBe(writes);
    expect(stored(ctx)).toEqual(before);
  });

  it('recarregar a página durante a sessão restaura o ponto de antes', async () => {
    const ctx = setup();
    await listening(ctx, ID2, 12);
    ctx.engine.openSession(ID1, { rate: 0.75, pauseWhenHidden: true, restorePrior: false });
    await settle();
    ctx.el.loaded();
    ctx.engine.playFrom(5000);
    ctx.el.startPlayback();
    frame(ctx, 2);
    ctx.engine.flush();
    const reloaded = createRig([ID1, ID2].map((id) => audio(id)));
    reloaded.storage.data.set(PLAYER_STORAGE_KEY, ctx.rig.storage.data.get(PLAYER_STORAGE_KEY) ?? '');
    const engine = new PlayerEngine(reloaded.deps);
    engine.signIn(USER);
    await settle();
    reloaded.element.loaded();
    expect(engine.getSnapshot()).toMatchObject({ variantId: ID2, session: false, status: 'paused' });
    expect(engine.getPositionMs()).toBe(12_000);
  });

  it('a sessão vencida e o logout não gravam o que está na sessão', async () => {
    const ctx = setup();
    await marking(ctx);
    const before = stored(ctx);
    ctx.engine.sessionExpired();
    expect(stored(ctx)).toEqual(before);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'empty', session: false });
  });
});

describe('verificação da fase 2: guardado, carga pendente e velocidade', () => {
  // Um trecho que substituiu o áudio acaba: o guardado segue o de antes até a pessoa agir de verdade.
  async function afterSubstitutingClip(ctx: Ctx) {
    await listening(ctx, ID2, 12);
    ctx.engine.playClip(ID1, 2000, 5000);
    await settle();
    ctx.el.loaded();
    ctx.el.startPlayback();
    frame(ctx, 3);
    expect(ctx.engine.getSnapshot()).toMatchObject({ clip: false, status: 'paused', variantId: ID1 });
    expect(stored(ctx)).toMatchObject({ variantIds: [ID1, ID2], index: 1, positionMs: 12_000 });
  }

  it('entrar e sair da marcação depois desse trecho grava o novo estado ao sair', async () => {
    const ctx = setup();
    await afterSubstitutingClip(ctx);
    ctx.engine.openSession(ID1, { rate: 0.75, pauseWhenHidden: true, restorePrior: false });
    ctx.engine.closeSession();
    expect(stored(ctx)).toEqual({ userId: USER, variantIds: [ID1], index: 0, positionMs: 0 });
  });

  it('entrar na marcação de outra variante depois desse trecho e sair também libera', async () => {
    const ctx = setup();
    await afterSubstitutingClip(ctx);
    ctx.engine.openSession(ID2, { rate: 1, pauseWhenHidden: true, restorePrior: false });
    await settle();
    ctx.el.loaded();
    ctx.engine.closeSession();
    expect(stored(ctx)).toEqual({ userId: USER, variantIds: [ID2], index: 0, positionMs: 0 });
  });

  it('tocar o mesmo áudio (já carregado e tocando) durante outro trecho libera o guardado', async () => {
    const ctx = setup();
    await afterSubstitutingClip(ctx);
    ctx.engine.playClip(ID1, 1000, 8000);
    ctx.el.startPlayback();
    ctx.engine.play([ID1, ID2], 0);
    ctx.engine.pause();
    ctx.engine.flush();
    expect(stored(ctx)).toMatchObject({ variantIds: [ID1, ID2], index: 0 });
  });

  it('áudio que sumiu na sessão ou no trecho não apaga o ponto guardado de outro áudio', async () => {
    const ctx = setup();
    await listening(ctx, ID2, 12);
    const before = stored(ctx);
    ctx.rig.catalog.delete(ID1);
    ctx.engine.openSession(ID1, { rate: 0.75, pauseWhenHidden: true, restorePrior: false });
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'missing', session: true, rate: 0.75 });
    expect(stored(ctx)).toEqual(before);
    // O estado e o elemento dizem a mesma velocidade.
    expect(ctx.el.playbackRate).toBe(0.75);
    expect(ctx.el.defaultPlaybackRate).toBe(0.75);
    ctx.engine.closeSession();
    expect(ctx.engine.getSnapshot()).toMatchObject({ session: false, clip: false, rate: 1 });
    expect(ctx.el.playbackRate).toBe(1);
    expect(ctx.el.defaultPlaybackRate).toBe(1);
    expect(stored(ctx)).toEqual(before);
  });

  it('trecho de um áudio que sumiu também não apaga o guardado', async () => {
    const ctx = setup();
    await listening(ctx, ID2, 12);
    const before = stored(ctx);
    ctx.rig.catalog.delete(ID1);
    ctx.engine.playClip(ID1, 1000, 2000);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'missing', clip: false });
    expect(stored(ctx)).toEqual(before);
  });

  it('o áudio que sumiu fora de sessão e de trecho continua apagando o guardado', async () => {
    const ctx = setup();
    await listening(ctx, ID2, 12);
    ctx.rig.catalog.delete(ID1);
    ctx.engine.play([ID1]);
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('missing');
    expect(stored(ctx)).toBeNull();
  });

  it('áudio que tinha terminado (guardado em 0) volta a terminado depois do trecho, e o guardado fica 0', async () => {
    const ctx = setup();
    ctx.engine.signIn(USER);
    ctx.engine.prepare(ID1);
    await settle();
    ctx.engine.play([ID1]);
    ctx.el.loaded();
    ctx.el.startPlayback();
    ctx.el.finish();
    expect(stored(ctx)).toMatchObject({ positionMs: 0 });
    ctx.engine.playClip(ID1, 1000, 2000);
    ctx.el.startPlayback();
    frame(ctx, 1);
    expect(ctx.engine.getSnapshot()).toMatchObject({ clip: false, status: 'paused', ended: true });
    ctx.engine.flush();
    expect(stored(ctx)).toMatchObject({ positionMs: 0 });
  });

  it('duas chamadas a playFrom com a carga pendente: vale o segundo ponto, com o limite do segundo', async () => {
    const ctx = setup();
    ctx.engine.signIn(USER);
    const slow = ctx.rig.hold();
    ctx.engine.openSession(ID1, { rate: 0.75, pauseWhenHidden: true, restorePrior: false });
    const first = vi.fn();
    const second = vi.fn();
    ctx.engine.playFrom(1000, { limitMs: 2000, onReached: first });
    ctx.engine.playFrom(5000, { limitMs: 9000, onReached: second });
    slow.release([audio(ID1, { durationMs: 36_000 })]);
    await settle();
    ctx.el.loaded();
    ctx.el.startPlayback();
    expect(ctx.el.currentTime).toBe(5);
    frame(ctx, 4.01);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledExactlyOnceWith(9010);
  });

  it('o `ended` depois do limite não avisa de novo', async () => {
    const ctx = setup();
    await marking(ctx);
    const reached = vi.fn();
    ctx.engine.playFrom(1000, { limitMs: 3000, onReached: reached });
    ctx.el.startPlayback();
    frame(ctx, 2.01);
    expect(reached).toHaveBeenCalledTimes(1);
    ctx.el.ended = true;
    ctx.el.emit('ended');
    expect(reached).toHaveBeenCalledTimes(1);
  });

  const leaves: [string, (ctx: Ctx) => void][] = [
    ['fechar', (ctx) => ctx.engine.close()],
    ['sair da conta', (ctx) => ctx.engine.signOut()],
  ];
  for (const [name, leave] of leaves) {
    it(`${name} devolve o elemento a 1×`, async () => {
      const ctx = setup();
      await marking(ctx, 0.75);
      expect(ctx.el.playbackRate).toBe(0.75);
      leave(ctx);
      expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'empty', session: false, rate: 1 });
      expect(ctx.el.playbackRate).toBe(1);
      expect(ctx.el.defaultPlaybackRate).toBe(1);
    });
  }
});
