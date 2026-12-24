import { describe, expect, it, vi } from 'vitest';
import { PlayerEngine } from './player-engine';
import { PLAYER_STORAGE_KEY } from './player-store';
import { audio, createRig, settle, variantId } from './player-test-kit';

const ID = variantId(1);

async function practicing(options: { pauseWhenHidden: boolean; restorePrior: boolean }) {
  const rig = createRig([audio(ID, { durationMs: 36_000 })]);
  const engine = new PlayerEngine(rig.deps);
  engine.signIn('usuario-1');
  engine.openSession(ID, { rate: 0.75, ...options });
  await settle();
  rig.element.loaded();
  return { rig, engine, el: rig.element };
}

describe('sessão do Praticar (mesma da marcação, sem pausar ao esconder)', () => {
  it('a marcação pausa ao esconder a página; o Praticar segue tocando', async () => {
    const marking = await practicing({ pauseWhenHidden: true, restorePrior: false });
    marking.engine.playFrom(0);
    marking.el.startPlayback();
    marking.rig.setVisible(false);
    expect(marking.engine.getSnapshot().status).toBe('paused');

    const practice = await practicing({ pauseWhenHidden: false, restorePrior: true });
    practice.engine.playFrom(0);
    practice.el.startPlayback();
    practice.rig.setVisible(false);
    expect(practice.engine.getSnapshot().status).toBe('playing');
    expect(practice.el.paused).toBe(false);
  });

  it('toca na velocidade pedida, com o tom preservado', async () => {
    const { engine, el } = await practicing({ pauseWhenHidden: false, restorePrior: true });
    expect(el.playbackRate).toBe(0.75);
    expect(el.preservesPitch).toBe(true);
    engine.setSessionRate(1.25);
    expect(el.playbackRate).toBe(1.25);
    expect(engine.getSnapshot().rate).toBe(1.25);
  });

  it('com a página escondida o limite ainda vale: o temporizador para o áudio e avisa', async () => {
    const { rig, engine, el } = await practicing({ pauseWhenHidden: false, restorePrior: true });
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
    const { rig, engine, el } = await practicing({ pauseWhenHidden: false, restorePrior: true });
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
    const { engine, el } = await practicing({ pauseWhenHidden: false, restorePrior: true });
    const reached = vi.fn(() => engine.getSnapshot().ended);
    engine.playFrom(35_000, { onReached: reached });
    el.startPlayback();
    el.finish();
    expect(reached).toHaveBeenCalledTimes(1);
    expect(reached).toHaveReturnedWith(true);
  });
});

describe('o que tocou, medido pelo elemento de áudio', () => {
  async function listening() {
    const ctx = await practicing({ pauseWhenHidden: false, restorePrior: true });
    const played: { startMs: number; endMs: number }[] = [];
    ctx.engine.subscribePlayed((event) => {
      expect(event.variantId).toBe(ID);
      expect(event.durationMs).toBe(36_000);
      played.push(event.span);
    });
    return { ...ctx, played };
  }
  // O navegador avança o áudio e avisa com `timeupdate`.
  const play = (el: ReturnType<typeof createRig>['element'], seconds: number) => {
    el.advance(seconds);
    el.emit('timeupdate');
  };

  it('cada `timeupdate` soma o trecho que andou, mesmo sem nenhum quadro (aba escondida)', async () => {
    const { rig, engine, el, played } = await listening();
    engine.playFrom(0);
    el.startPlayback();
    rig.setVisible(false);
    play(el, 0.25);
    play(el, 0.25);
    play(el, 0.25);
    expect(rig.pendingFrames()).toBe(0);
    expect(played).toEqual([
      { startMs: 0, endMs: 250 },
      { startMs: 250, endMs: 500 },
      { startMs: 500, endMs: 750 },
    ]);
  });

  it('pular não soma: o trecho seguinte parte do ponto novo (buraco), pelo pedido ou pelo evento do navegador', async () => {
    const { engine, el, played } = await listening();
    engine.playFrom(0);
    el.startPlayback();
    play(el, 0.25);
    engine.seekTo(10_000);
    play(el, 0.25);
    // O navegador também avisa `seeking` quando o salto vem de fora (mini-player, fone).
    el.currentTime = 20;
    el.emit('seeking');
    play(el, 0.25);
    expect(played).toEqual([
      { startMs: 0, endMs: 250 },
      { startMs: 10_000, endMs: 10_250 },
      { startMs: 20_000, endMs: 20_250 },
    ]);
  });

  it('um salto sem `seeking` (maior que o avanço possível) também não conta', async () => {
    const { engine, el, played } = await listening();
    engine.playFrom(0);
    el.startPlayback();
    play(el, 0.25);
    play(el, 12);
    play(el, 0.25);
    expect(played).toEqual([
      { startMs: 0, endMs: 250 },
      { startMs: 12_250, endMs: 12_500 },
    ]);
  });

  it('pausar soma o resto, e parado nada soma', async () => {
    const { engine, el, played } = await listening();
    engine.playFrom(1000);
    el.startPlayback();
    el.advance(0.4);
    engine.pause();
    expect(played).toEqual([{ startMs: 1000, endMs: 1400 }]);
    el.emit('timeupdate');
    el.advance(1);
    el.emit('timeupdate');
    expect(played).toHaveLength(1);
  });

  it('o fim do áudio soma o último trecho antes de avisar que acabou', async () => {
    const { engine, el, played } = await listening();
    const seen: number[] = [];
    engine.playFrom(35_500, { onReached: () => seen.push(played.length) });
    el.startPlayback();
    play(el, 0.25);
    el.finish();
    expect(played.at(-1)?.endMs).toBeGreaterThanOrEqual(35_750);
    // O aviso do fim já encontra o trecho contado.
    expect(seen).toEqual([played.length]);
  });

  // Mantido o `recordPlayed` do `ended`: um navegador que o emitisse sem `pause` antes perderia o trecho final.
  it('um `ended` sem `pause` antes ainda conta o trecho final', async () => {
    const { engine, el, played } = await listening();
    const seen: number[] = [];
    engine.playFrom(35_500, { onReached: () => seen.push(played.length) });
    el.startPlayback();
    play(el, 0.25);
    const before = played.length;
    el.currentTime = 36;
    el.ended = true;
    el.emit('ended');
    expect(played.length).toBe(before + 1);
    expect(played.at(-1)).toEqual({ startMs: 35_750, endMs: 36_000 });
    expect(seen).toEqual([played.length]);
  });

  it('um `ended` atrasado, com o pulo já feito, não encerra a passada nem para o áudio', async () => {
    const { engine, el, played } = await listening();
    const reached = vi.fn();
    engine.playFrom(35_500, { onReached: reached });
    el.startPlayback();
    // O fim chegou e os eventos ainda estão na fila quando o usuário pula.
    el.currentTime = 36;
    el.ended = true;
    el.paused = true;
    engine.playFrom(2000, { onReached: reached });
    el.emit('pause');
    el.emit('ended');
    // O `play()` foi pedido de novo.
    expect(el.paused).toBe(false);
    el.startPlayback();
    expect(reached).not.toHaveBeenCalled();
    expect(engine.getSnapshot()).toMatchObject({ status: 'playing', ended: false });
    expect(engine.getPositionMs()).toBe(2000);
    expect(played.every((range) => range.endMs <= 36_000 && range.startMs >= 0)).toBe(true);
  });

  it('o laço soma só o que tocou dentro da frase', async () => {
    const { rig, engine, el, played } = await listening();
    engine.playFrom(2000, { limitMs: 3000, onReached: () => engine.playFrom(2000, { limitMs: 3000 }) });
    el.startPlayback();
    play(el, 0.5);
    play(el, 0.5);
    el.currentTime = 3.02;
    rig.runFrame();
    el.startPlayback();
    play(el, 0.5);
    const covered = played.reduce((sum, span) => sum + (span.endMs - span.startMs), 0);
    expect(covered).toBeLessThanOrEqual(1020 + 500 + 20);
    expect(Math.min(...played.map((span) => span.startMs))).toBeGreaterThanOrEqual(2000);
    expect(Math.max(...played.map((span) => span.endMs))).toBeLessThanOrEqual(3020);
  });
});

// O mini-player tocava o áudio 2 a 12 s e a tela o pausou (como `useScreenAudio`); depois entra o Praticar no áudio 1.
describe('áudio de antes ao entrar e sair do Praticar', () => {
  const [A, B] = [variantId(1), variantId(2)] as [string, string];
  const stored = (rig: ReturnType<typeof createRig>) => JSON.parse(rig.storage.data.get(PLAYER_STORAGE_KEY) ?? 'null');

  async function enteredAfterListening() {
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
    engine.openSession(A, { rate: 1, pauseWhenHidden: false, restorePrior: true });
    await settle();
    rig.element.loaded();
    return { rig, engine, el: rig.element };
  }

  it('entrar e sair sem tocar devolve o áudio de antes, no mesmo ponto', async () => {
    const { rig, engine, el } = await enteredAfterListening();
    engine.closeSession();
    await settle();
    el.loaded();
    expect(engine.getSnapshot()).toMatchObject({ status: 'paused', variantId: B, session: false });
    expect(engine.getPositionMs()).toBe(12_000);
    expect(stored(rig)).toMatchObject({ variantIds: [A, B], index: 1, positionMs: 12_000 });
  });

  it('se tocou, o ponto guardado segue o de antes (como o trecho do Desvendar)', async () => {
    const { rig, engine, el } = await enteredAfterListening();
    engine.playFrom(0);
    el.startPlayback();
    engine.pause();
    engine.closeSession();
    engine.flush();
    expect(stored(rig)).toMatchObject({ variantIds: [A, B], index: 1, positionMs: 12_000 });
  });

  it('se tocou, o áudio da sessão fica no lugar do de antes (não volta o do mini-player)', async () => {
    const { engine, el } = await enteredAfterListening();
    engine.playFrom(0);
    el.startPlayback();
    engine.pause();
    engine.closeSession();
    expect(engine.getSnapshot()).toMatchObject({ variantId: A, session: false });
  });
});
