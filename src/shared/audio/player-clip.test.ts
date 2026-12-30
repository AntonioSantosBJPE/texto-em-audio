import { describe, expect, it } from 'vitest';
import { PlayerEngine } from './player-engine';
import { PLAYER_STORAGE_KEY } from './player-store';
import { audio, createRig, settle, variantId } from './player-test-kit';

const [ID1, ID2, ID3] = [1, 2, 3].map(variantId) as [string, string, string];
const USER = 'usuario-1';

function setup() {
  const rig = createRig([ID1, ID2, ID3].map((id) => audio(id, { durationMs: 36_000 })));
  const engine = new PlayerEngine(rig.deps);
  return { rig, engine, el: rig.element };
}
type Ctx = ReturnType<typeof setup>;

// Toca `ids` a partir do primeiro, no ponto `atS`, e deixa tocando.
async function playing(ctx: Ctx, ids = [ID1, ID2], atS = 10) {
  ctx.engine.signIn(USER);
  ctx.engine.prepare(ids[0] ?? '');
  await settle();
  ctx.engine.play(ids);
  ctx.el.loaded();
  ctx.el.startPlayback();
  ctx.el.currentTime = atS;
  await settle();
}

// O áudio anda `seconds` e um quadro passa.
const frame = (ctx: Ctx, seconds: number) => {
  ctx.el.advance(seconds);
  ctx.rig.runFrame();
};

const stored = (ctx: Ctx) => ctx.rig.storage.data.get(PLAYER_STORAGE_KEY) ?? null;

describe('C-08: trecho com a aba à vista', () => {
  it('toca do início ao fim, para em end_ms e volta pausado ao ponto de antes', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    expect(ctx.el.currentTime).toBe(2);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'playing', clip: true });
    frame(ctx, 2.9);
    expect(ctx.engine.getSnapshot().status).toBe('playing');
    expect(ctx.el.paused).toBe(false);
    frame(ctx, 0.1);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false });
    expect(ctx.el.paused).toBe(true);
    expect(ctx.engine.getPositionMs()).toBe(10_000);
    expect(ctx.rig.pendingFrames()).toBe(0);
  });

  it('volta pausado mesmo se o áudio estava pausado antes, e ao mesmo ponto', async () => {
    const ctx = setup();
    await playing(ctx, [ID1], 7.25);
    ctx.engine.pause();
    ctx.engine.playClip(ID1, 1000, 1500);
    ctx.el.startPlayback();
    frame(ctx, 0.6);
    expect(ctx.engine.getSnapshot().status).toBe('paused');
    expect(ctx.engine.getPositionMs()).toBe(7250);
  });

  it('pausar no meio volta ao ponto de antes', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.engine.pause();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false });
    expect(ctx.engine.getPositionMs()).toBe(10_000);
    // Um quadro ou temporizador que já estava agendado não faz mais nada.
    ctx.rig.fireTimeouts();
    frame(ctx, 5);
    expect(ctx.engine.getSnapshot().status).toBe('paused');
  });

  it('pausa vinda de fora (fone) no meio do trecho também volta ao ponto', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.el.pause();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false });
    expect(ctx.engine.getPositionMs()).toBe(10_000);
  });

  it('um trecho novo durante outro mantém o ponto de volta original', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.engine.playClip(ID1, 20_000, 21_000);
    expect(ctx.el.currentTime).toBe(20);
    frame(ctx, 1.1);
    expect(ctx.engine.getSnapshot().status).toBe('paused');
    expect(ctx.engine.getPositionMs()).toBe(10_000);
  });

  it('com outro áudio tocando, o trecho o substitui como `play` e fica no fim do trecho', async () => {
    const ctx = setup();
    await playing(ctx, [ID2], 4);
    ctx.engine.playClip(ID1, 2000, 5000);
    await settle();
    expect(ctx.el.src).toContain(ID1);
    expect(ctx.engine.getSnapshot()).toMatchObject({ queue: [ID1], variantId: ID1, clip: true });
    ctx.el.loaded();
    expect(ctx.el.currentTime).toBe(2);
    ctx.el.startPlayback();
    frame(ctx, 3);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false, variantId: ID1 });
    expect(ctx.engine.getPositionMs()).toBe(5000);
  });

  it('fim do trecho no fim do áudio vale quando o `ended` chega antes, sem andar a fila', async () => {
    const ctx = setup();
    await playing(ctx, [ID1, ID2], 10);
    ctx.engine.playClip(ID1, 30_000, 36_000);
    ctx.el.startPlayback();
    ctx.el.finish();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false, variantId: ID1, index: 0 });
    expect(ctx.engine.getSnapshot().ended).toBe(false);
    expect(ctx.engine.getPositionMs()).toBe(10_000);
    expect(ctx.el.src).toContain(ID1);
  });

  it('fim do trecho além da duração também termina no fim do áudio', async () => {
    const ctx = setup();
    await playing(ctx, [ID1], 10);
    ctx.engine.playClip(ID1, 30_000, 99_000);
    ctx.el.startPlayback();
    ctx.el.finish();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false });
  });
});

describe('C-08: trecho com a aba escondida', () => {
  it('sem quadros, o temporizador para o trecho, com a espera de acordo com a velocidade', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.openSession(ID1, { rate: 0.75, pauseWhenHidden: true, restorePrior: false });
    ctx.rig.setVisible(false);
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.el.startPlayback();
    // O que falta (3 s de áudio) a 0,75× são 4 s de relógio.
    expect(ctx.rig.timeoutDelays()).toEqual([4000]);
    expect(ctx.rig.pendingFrames()).toBe(0);
    ctx.el.currentTime = 5;
    ctx.rig.fireTimeouts();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false, session: true });
    expect(ctx.el.paused).toBe(true);
    expect(ctx.rig.timeoutCount()).toBe(0);
  });

  it('na sessão de marcação, esconder a página no meio do trecho o pausa e volta ao ponto', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.openSession(ID1, { rate: 1, pauseWhenHidden: true, restorePrior: false });
    ctx.engine.playFrom(8000);
    ctx.el.startPlayback();
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.rig.setVisible(false);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false, session: true });
    expect(ctx.engine.getPositionMs()).toBe(8000);
  });

  it('o temporizador olha o que falta de verdade: áudio carregando não é cortado e o temporizador se rearma', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.el.startPlayback();
    ctx.rig.setVisible(false);
    expect(ctx.rig.timeoutDelays()).toEqual([3000]);
    // Passaram 3 s de relógio, mas o áudio travou em 3,5 s: faltam 1,5 s.
    ctx.el.currentTime = 3.5;
    ctx.rig.fireTimeouts();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'playing', clip: true });
    expect(ctx.el.paused).toBe(false);
    expect(ctx.rig.timeoutDelays()).toEqual([1500]);
    ctx.el.currentTime = 5.004;
    ctx.rig.fireTimeouts();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false });
    expect(ctx.engine.getPositionMs()).toBe(10_000);
  });

  it('esconder a página no meio do trecho não o deixa sem parada', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.rig.setVisible(false);
    expect(ctx.rig.pendingFrames()).toBe(0);
    ctx.el.currentTime = 5;
    ctx.rig.fireTimeouts();
    expect(ctx.engine.getSnapshot().status).toBe('paused');
  });

  it('o temporizador não corta um trecho que espera o áudio carregar', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    // `waiting`: o áudio parou de andar no meio.
    ctx.el.startPlayback();
    ctx.el.emit('waiting');
    expect(ctx.engine.getSnapshot().status).toBe('loading');
    ctx.el.currentTime = 2.4;
    ctx.rig.fireTimeouts();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'loading', clip: true });
    expect(ctx.rig.timeoutDelays()).toEqual([2600]);
  });
});

describe('C-08: nenhuma parada atrasada pausa o áudio seguinte', () => {
  // Cada ação que cancela o trecho; depois o áudio segue tocando além do fim antigo.
  const cancels: [string, (ctx: Ctx) => void | Promise<void>][] = [
    ['tocar outra coisa', (ctx) => ctx.engine.play([ID1, ID2])],
    ['próxima da fila', (ctx) => ctx.engine.next()],
    ['pular de ponto', (ctx) => ctx.engine.seekTo(20_000)],
    ['voltar 5 s', (ctx) => ctx.engine.skipBack()],
  ];
  for (const [name, act] of cancels) {
    it(`${name}: o fim antigo não pausa o que segue`, async () => {
      const ctx = setup();
      await playing(ctx);
      ctx.engine.playClip(ID1, 2000, 5000);
      ctx.el.startPlayback();
      frame(ctx, 1);
      await act(ctx);
      await settle();
      expect(ctx.engine.getSnapshot().clip).toBe(false);
      ctx.el.loaded();
      ctx.el.startPlayback();
      ctx.el.currentTime = 6;
      ctx.rig.fireTimeouts();
      ctx.rig.runFrame();
      expect(ctx.engine.getSnapshot().status).toBe('playing');
      expect(ctx.el.paused).toBe(false);
    });
  }

  const ends: [string, (ctx: Ctx) => void][] = [
    ['fechar', (ctx) => ctx.engine.close()],
    ['esquecer a variante', (ctx) => ctx.engine.forget([ID1])],
    ['mudar de usuário', (ctx) => ctx.engine.signIn('usuario-2')],
  ];
  for (const [name, act] of ends) {
    it(`${name} limpa a parada e o áudio seguinte não herda o fim`, async () => {
      const ctx = setup();
      await playing(ctx);
      ctx.engine.playClip(ID1, 2000, 5000);
      ctx.el.startPlayback();
      act(ctx);
      expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'empty', clip: false });
      expect(ctx.rig.timeoutCount()).toBe(0);
      ctx.engine.play([ID3]);
      await settle();
      ctx.el.loaded();
      ctx.el.startPlayback();
      ctx.el.currentTime = 6;
      ctx.rig.fireTimeouts();
      ctx.rig.runFrame();
      expect(ctx.engine.getSnapshot().status).toBe('playing');
    });
  }

  it('resposta atrasada de um trecho que já foi trocado não o traz de volta', async () => {
    const ctx = setup();
    await playing(ctx, [ID1], 10);
    const slow = ctx.rig.hold();
    ctx.engine.playClip(ID2, 2000, 5000);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'loading', clip: true });
    // A primeira chamada segue pendente; a segunda a substitui.
    ctx.engine.play([ID3]);
    await settle();
    ctx.el.loaded();
    ctx.el.startPlayback();
    slow.release([audio(ID2)]);
    await settle();
    expect(ctx.el.src).toContain(ID3);
    expect(ctx.engine.getSnapshot()).toMatchObject({ variantId: ID3, clip: false });
    ctx.el.currentTime = 6;
    ctx.rig.fireTimeouts();
    ctx.rig.runFrame();
    expect(ctx.engine.getSnapshot().status).toBe('playing');
  });
});

describe('C-08: falha de rede no trecho', () => {
  it('a mesma regra do motor: uma renovação; depois falha e "Tentar de novo" recomeça o trecho', async () => {
    const ctx = setup();
    await playing(ctx, [ID2], 4);
    ctx.rig.failNextFetch();
    ctx.engine.playClip(ID1, 2000, 5000);
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'failed', clip: true });
    expect(ctx.rig.timeoutCount()).toBe(0);
    ctx.engine.retry();
    await settle();
    ctx.el.loaded();
    expect(ctx.el.currentTime).toBe(2);
    ctx.el.startPlayback();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'playing', clip: true });
    frame(ctx, 3);
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'paused', clip: false });
  });

  it('erro do elemento no meio do trecho: renova do mesmo ponto; a segunda falha é definitiva e o retry volta ao início', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.el.fail();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'loading', clip: true });
    ctx.el.loaded();
    expect(ctx.el.currentTime).toBe(3);
    ctx.el.fail();
    await settle();
    expect(ctx.engine.getSnapshot()).toMatchObject({ status: 'failed', clip: true });
    ctx.engine.retry();
    await settle();
    ctx.el.loaded();
    expect(ctx.el.currentTime).toBe(2);
  });
});

describe('C-10: o clip não grava no aparelho', () => {
  it('nem ao tocar, pausar, pular, a cada 5 s, ao esconder a página nem ao dar flush', async () => {
    const ctx = setup();
    await playing(ctx);
    const before = stored(ctx);
    const writes = ctx.rig.storage.writes;
    ctx.engine.playClip(ID1, 2000, 9000);
    ctx.el.startPlayback();
    frame(ctx, 1);
    ctx.rig.tickIntervals();
    ctx.engine.flush();
    ctx.rig.setVisible(false);
    ctx.engine.flush();
    ctx.rig.setVisible(true);
    expect(ctx.rig.storage.writes).toBe(writes);
    ctx.engine.pause();
    // Acabado o trecho, o ponto que vale é o de antes, não o do trecho.
    expect(ctx.rig.storage.writes).toBe(writes);
    expect(stored(ctx)).toBe(before);
    ctx.engine.flush();
    expect(JSON.parse(stored(ctx) ?? '{}')).toMatchObject({ variantIds: [ID1, ID2], index: 0, positionMs: 10_000 });
  });

  it('com outro áudio substituído, o ponto guardado continua o de antes mesmo depois do trecho', async () => {
    const ctx = setup();
    await playing(ctx, [ID2], 4);
    const before = JSON.parse(stored(ctx) ?? '{}');
    expect(before).toMatchObject({ variantIds: [ID2] });
    ctx.engine.playClip(ID1, 2000, 5000);
    await settle();
    ctx.el.loaded();
    ctx.el.startPlayback();
    frame(ctx, 3);
    ctx.engine.flush();
    expect(JSON.parse(stored(ctx) ?? '{}')).toEqual(before);
  });

  it('um pulo do usuário depois do trecho volta a gravar', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.el.startPlayback();
    frame(ctx, 3);
    const writes = ctx.rig.storage.writes;
    ctx.engine.seekTo(15_000);
    expect(ctx.rig.storage.writes).toBeGreaterThan(writes);
    expect(JSON.parse(stored(ctx) ?? '{}')).toMatchObject({ positionMs: 15_000 });
  });
});

describe('C-08: o temporizador não gira com o áudio travado', () => {
  it('a 1 ms do fim sem andar, a espera de rearme sobe para 50 ms; andando, fica no mínimo', async () => {
    const ctx = setup();
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, 5000);
    ctx.el.startPlayback();
    ctx.el.currentTime = 4.999;
    ctx.rig.fireTimeouts();
    // O áudio andou desde que o temporizador foi armado: confere logo.
    expect(ctx.rig.timeoutDelays()).toEqual([5]);
    ctx.rig.fireTimeouts();
    expect(ctx.engine.getSnapshot().clip).toBe(true);
    // Agora não andou: não gira de 5 em 5 ms.
    expect(ctx.rig.timeoutDelays()).toEqual([50]);
    ctx.rig.fireTimeouts();
    expect(ctx.rig.timeoutDelays()).toEqual([50]);
    ctx.el.currentTime = 5;
    ctx.rig.fireTimeouts();
    expect(ctx.engine.getSnapshot().clip).toBe(false);
  });
});

describe('4.3 C-08: o aviso de trecho ouvido inteiro', () => {
  async function clip(ctx: Ctx, endMs = 5000) {
    let reached = 0;
    await playing(ctx);
    ctx.engine.playClip(ID1, 2000, endMs, { onReached: () => (reached += 1) });
    ctx.el.startPlayback();
    return () => reached;
  }

  it('chega ao fim: avisa uma vez', async () => {
    const ctx = setup();
    const reached = await clip(ctx);
    frame(ctx, 2.9);
    expect(reached()).toBe(0);
    frame(ctx, 0.1);
    frame(ctx, 1);
    expect(reached()).toBe(1);
  });

  it('o trecho que vai até o fim do arquivo avisa pelo fim do áudio', async () => {
    const ctx = setup();
    const reached = await clip(ctx, 36_000);
    ctx.el.finish();
    expect(reached()).toBe(1);
    expect(ctx.engine.getSnapshot().clip).toBe(false);
  });

  it('pausa, pular dentro do trecho e outro trecho não avisam', async () => {
    for (const interrupt of [
      (ctx: Ctx) => ctx.engine.pause(),
      (ctx: Ctx) => ctx.el.pause(),
      (ctx: Ctx) => ctx.engine.seekTo(4000),
      (ctx: Ctx) => ctx.engine.playClip(ID1, 6000, 7000),
    ]) {
      const ctx = setup();
      // biome-ignore lint/performance/noAwaitInLoops: um motor por caso
      const reached = await clip(ctx);
      frame(ctx, 1);
      interrupt(ctx);
      frame(ctx, 10);
      expect(reached()).toBe(0);
    }
  });

  it('falha no meio não avisa; "Tentar de novo" mantém o trecho e o aviso', async () => {
    const ctx = setup();
    const reached = await clip(ctx);
    ctx.el.fail();
    await settle();
    ctx.el.loaded();
    ctx.el.fail();
    await settle();
    expect(ctx.engine.getSnapshot().status).toBe('failed');
    expect(reached()).toBe(0);
    ctx.engine.retry();
    await settle();
    ctx.el.loaded();
    ctx.el.startPlayback();
    frame(ctx, 3.1);
    expect(reached()).toBe(1);
  });
});
