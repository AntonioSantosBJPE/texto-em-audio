import { describe, expect, it, vi } from 'vitest';
import { PlayerEngine } from './player-engine';
import { audio, createRig, settle } from './player-test-kit';

const A = audio('a');
const B = audio('b');

function setup(catalog = [A, B]) {
  const rig = createRig(catalog);
  const engine = new PlayerEngine(rig.deps);
  return { rig, engine, el: rig.element };
}

// Toca A de ponta a ponta: URL já buscada, som começou, metadados lidos.
async function playing(overrides: ReturnType<typeof setup> = setup()) {
  const { engine, el } = overrides;
  engine.prepare('a');
  await settle();
  engine.play(['a']);
  el.loaded();
  el.startPlayback();
  await settle();
  return overrides;
}

describe('C-04: estados', () => {
  it('começa vazio, sem posição, sem tocar nada', () => {
    const { engine, el } = setup();
    expect(engine.getSnapshot()).toMatchObject({
      status: 'empty',
      variantId: null,
      current: null,
      queue: [],
      index: -1,
    });
    expect(engine.getPositionMs()).toBe(0);
    expect(el.playCalls).toBe(0);
    expect(el.src).toBe('');
  });

  it('com a URL já buscada, tocar chama play() no mesmo instante (o gesto do Safari)', async () => {
    const { engine, el, rig } = setup();
    engine.prepare('a');
    await settle();
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(1);
    engine.play(['a']);
    // Sem nenhum await entre o toque e o play: é isto que o Safari exige.
    expect(el.playCalls).toBe(1);
    expect(el.src).toBe(A.url);
    expect(engine.getSnapshot().status).toBe('loading');
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(1);
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('sem a URL, vai a "carregando", busca e só então toca', async () => {
    const { engine, el, rig } = setup();
    const gate = rig.hold();
    engine.play(['a']);
    expect(engine.getSnapshot()).toMatchObject({ status: 'loading', variantId: 'a', current: null });
    expect(el.src).toBe('');
    gate.release([A]);
    await settle();
    expect(el.src).toBe(A.url);
    expect(el.playCalls).toBe(1);
    expect(engine.getSnapshot().current).toEqual({
      variantId: 'a',
      textId: 'texto-a',
      title: 'Título a',
      variantLabel: 'Variante a',
      audioFileId: 'arquivo-a',
      durationMs: 36_000,
    });
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('o navegador recusar tocar deixa pausado, sem falha', async () => {
    const { engine, el } = setup();
    engine.prepare('a');
    await settle();
    el.rejectPlayWith = 'NotAllowedError';
    engine.play(['a']);
    await settle();
    expect(engine.getSnapshot().status).toBe('paused');
    expect(engine.getSnapshot().current?.variantId).toBe('a');
    el.loaded();
    expect(engine.getSnapshot().status).toBe('paused');
  });

  it('pausar, retomar, buffering e pausa vinda de fora', async () => {
    const { engine, el } = await playing();
    expect(engine.getSnapshot().status).toBe('playing');
    engine.pause();
    expect(engine.getSnapshot().status).toBe('paused');
    expect(el.paused).toBe(true);
    engine.resume();
    expect(engine.getSnapshot().status).toBe('loading');
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
    el.emit('waiting');
    expect(engine.getSnapshot().status).toBe('loading');
    el.emit('playing');
    expect(engine.getSnapshot().status).toBe('playing');
    // Fone, ligação ou sistema pausam o elemento sozinhos.
    el.pause();
    expect(engine.getSnapshot().status).toBe('paused');
  });

  it('toggle alterna entre tocar e pausar', async () => {
    const { engine, el } = await playing();
    engine.toggle();
    expect(engine.getSnapshot().status).toBe('paused');
    engine.toggle();
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
    engine.toggle();
    expect(engine.getSnapshot().status).toBe('paused');
  });

  it('pausar enquanto espera a URL cancela o pedido: a resposta que chega depois não toca', async () => {
    const { engine, el, rig } = setup();
    const gate = rig.hold();
    engine.play(['a']);
    engine.pause();
    expect(engine.getSnapshot().status).toBe('paused');
    gate.release([A]);
    await settle();
    expect(el.src).toBe('');
    expect(el.playCalls).toBe(0);
    expect(engine.getSnapshot().status).toBe('paused');
  });

  it('o fim para, continua carregado e tocar de novo recomeça', async () => {
    const { engine, el } = await playing();
    el.advance(20);
    el.finish();
    expect(engine.getSnapshot()).toMatchObject({ status: 'paused', ended: true });
    expect(engine.getSnapshot().current?.variantId).toBe('a');
    engine.resume();
    expect(engine.getSnapshot().ended).toBe(false);
    expect(el.currentTime).toBe(0);
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('o fim não passa por "pausado sem ter acabado" (o navegador pausa antes do ended)', async () => {
    const { engine, el } = await playing();
    const seen: string[] = [];
    engine.subscribe(() => {
      const { status, ended } = engine.getSnapshot();
      seen.push(`${status}${ended ? ':fim' : ''}`);
    });
    el.finish();
    expect(seen).toEqual(['paused:fim']);
  });

  it('tocar o áudio que já é o atual só retoma, sem recarregar', async () => {
    const { engine, el, rig } = await playing();
    engine.pause();
    const before = rig.fetchPlayable.mock.calls.length;
    engine.play(['a']);
    el.startPlayback();
    expect(el.playCalls).toBe(2);
    expect(rig.fetchPlayable.mock.calls.length).toBe(before);
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('fechar vira vazio e solta a fonte; evento tardio do elemento não reabre nada', async () => {
    const { engine, el } = await playing();
    engine.close();
    expect(engine.getSnapshot()).toMatchObject({ status: 'empty', current: null, queue: [], index: -1 });
    expect(el.src).toBe('');
    expect(el.paused).toBe(true);
    el.fail();
    el.emit('playing');
    expect(engine.getSnapshot().status).toBe('empty');
  });

  it('o estado muda de referência só quando algo muda, e nunca leva a URL', async () => {
    const { engine, el } = await playing();
    const before = engine.getSnapshot();
    el.emit('playing');
    el.emit('timeupdate');
    expect(engine.getSnapshot()).toBe(before);
    expect(JSON.stringify(before)).not.toContain('storage.exemplo');
    expect(JSON.stringify(before)).not.toContain('segredo');
  });
});

describe('C-04: posição e ±5 s', () => {
  it('lê a posição do elemento', async () => {
    const { engine, el } = await playing();
    el.advance(12.345);
    expect(engine.getPositionMs()).toBe(12_345);
  });

  it('avança e volta 5 s', async () => {
    const { engine, el } = await playing();
    el.advance(10);
    engine.skipForward();
    expect(el.currentTime).toBe(15);
    engine.skipBack();
    engine.skipBack();
    expect(el.currentTime).toBe(5);
  });

  it('nos limites: não passa de 0 nem da duração', async () => {
    const { engine, el } = await playing();
    el.advance(3);
    engine.skipBack();
    expect(el.currentTime).toBe(0);
    engine.skipBack();
    expect(el.currentTime).toBe(0);
    engine.seekTo(34_000);
    engine.skipForward();
    expect(el.currentTime).toBe(36);
    engine.seekTo(-1);
    expect(el.currentTime).toBe(0);
    engine.seekTo(999_999);
    expect(el.currentTime).toBe(36);
  });

  it('pular antes de os metadados chegarem vale na hora em que chegam', async () => {
    const { engine, el } = setup();
    engine.prepare('a');
    await settle();
    engine.play(['a']);
    engine.seekTo(7000);
    expect(engine.getPositionMs()).toBe(7000);
    el.loaded();
    expect(el.currentTime).toBe(7);
    expect(engine.getPositionMs()).toBe(7000);
  });

  it('sem nada carregado, pular não faz nada', () => {
    const { engine, el } = setup();
    engine.skipForward();
    engine.seekTo(5000);
    expect(el.currentTime).toBe(0);
    expect(engine.getSnapshot().status).toBe('empty');
  });
});

describe('C-04: laço de quadros', () => {
  it('só roda tocando; parado ao pausar, falhar e fechar', async () => {
    const { engine, el, rig } = setup();
    engine.prepare('a');
    await settle();
    engine.play(['a']);
    expect(rig.pendingFrames()).toBe(0);
    el.startPlayback();
    expect(rig.pendingFrames()).toBe(1);
    engine.pause();
    expect(rig.pendingFrames()).toBe(0);
    engine.resume();
    el.startPlayback();
    expect(rig.pendingFrames()).toBe(1);
    engine.close();
    expect(rig.pendingFrames()).toBe(0);
  });

  it('só roda com a página visível e volta a rodar ao reaparecer', async () => {
    const { rig } = await playing();
    expect(rig.pendingFrames()).toBe(1);
    rig.setVisible(false);
    expect(rig.pendingFrames()).toBe(0);
    rig.setVisible(true);
    expect(rig.pendingFrames()).toBe(1);
  });

  it('cada quadro avisa quem lê a posição, e não quem lê o estado', async () => {
    const { engine, el, rig } = await playing();
    const onState = vi.fn();
    const onPosition = vi.fn();
    engine.subscribe(onState);
    engine.subscribePosition(onPosition);
    for (let frame = 0; frame < 5; frame++) {
      el.advance(0.016);
      rig.runFrame();
    }
    expect(onPosition).toHaveBeenCalledTimes(5);
    expect(onState).not.toHaveBeenCalled();
    expect(rig.pendingFrames()).toBe(1);
  });

  it('quem deixa de ouvir não é mais avisado', async () => {
    const { engine, rig } = await playing();
    const onPosition = vi.fn();
    const stop = engine.subscribePosition(onPosition);
    stop();
    rig.runFrame();
    expect(onPosition).not.toHaveBeenCalled();
  });

  it('dispose solta os ouvintes do elemento', () => {
    const { engine, el } = setup();
    expect(el.listenerCount()).toBeGreaterThan(0);
    engine.dispose();
    expect(el.listenerCount()).toBe(0);
  });
});

describe('C-06: falha, renovação e "Tentar de novo"', () => {
  const REFRESHED = audio('a', { url: 'https://storage.exemplo/a?nova=1' });

  it('URL vencida: renova uma vez, volta ao mesmo ponto e segue tocando', async () => {
    const { engine, el, rig } = await playing();
    el.advance(12);
    rig.catalog.set('a', REFRESHED);
    el.fail();
    expect(engine.getSnapshot().status).toBe('loading');
    await settle();
    expect(el.src).toBe(REFRESHED.url);
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(2);
    expect(el.playCalls).toBe(2);
    expect(engine.getPositionMs()).toBe(12_000);
    el.loaded();
    expect(el.currentTime).toBe(12);
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('renova já pausado: volta ao ponto, sem tocar', async () => {
    const { engine, el, rig } = await playing();
    el.advance(9);
    engine.pause();
    rig.catalog.set('a', REFRESHED);
    el.fail();
    await settle();
    expect(el.src).toBe(REFRESHED.url);
    expect(el.playCalls).toBe(1);
    el.loaded();
    expect(el.currentTime).toBe(9);
    expect(engine.getSnapshot().status).toBe('paused');
  });

  it('se a segunda tentativa também falha, mostra o erro e guarda o ponto', async () => {
    const { engine, el, rig } = await playing();
    el.advance(12);
    rig.catalog.set('a', REFRESHED);
    el.fail();
    await settle();
    el.fail();
    expect(engine.getSnapshot().status).toBe('failed');
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(2);
    expect(engine.getPositionMs()).toBe(12_000);
    expect(engine.getSnapshot().current?.variantId).toBe('a');
  });

  it('renovar de novo só depois de tocar de verdade (uma vez por falha)', async () => {
    const { engine, el, rig } = await playing();
    el.fail();
    await settle();
    el.loaded();
    el.startPlayback();
    el.fail();
    await settle();
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(3);
    expect(engine.getSnapshot().status).not.toBe('failed');
  });

  it('sem rede na renovação: falha', async () => {
    const { engine, el, rig } = await playing();
    el.advance(4);
    rig.failNextFetch();
    el.fail();
    await settle();
    expect(engine.getSnapshot().status).toBe('failed');
    expect(engine.getPositionMs()).toBe(4000);
  });

  it('áudio que sumiu na renovação: não existe mais, com o título que já se conhecia', async () => {
    const { engine, el, rig } = await playing();
    rig.catalog.delete('a');
    el.fail();
    await settle();
    expect(engine.getSnapshot()).toMatchObject({ status: 'missing', variantId: 'a' });
    expect(engine.getSnapshot().current?.title).toBe('Título a');
  });

  it('erro do elemento e promessa do play() rejeitada juntos renovam uma vez só', async () => {
    const { engine, el, rig } = setup();
    engine.prepare('a');
    await settle();
    el.rejectPlayWith = 'NotSupportedError';
    engine.play(['a']);
    const gate = rig.hold();
    el.fail();
    await settle();
    // A segunda notícia da mesma falha não esgota a renovação que já está a caminho.
    expect(engine.getSnapshot().status).toBe('loading');
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(2);
    gate.release([A]);
    await settle();
    expect(engine.getSnapshot().status).toBe('loading');
    expect(el.playCalls).toBe(2);
  });

  it('"Tentar de novo" busca URL nova e volta ao mesmo ponto', async () => {
    const { engine, el, rig } = await playing();
    el.advance(21);
    rig.failNextFetch();
    el.fail();
    await settle();
    expect(engine.getSnapshot().status).toBe('failed');
    rig.catalog.set('a', REFRESHED);
    engine.retry();
    expect(engine.getSnapshot().status).toBe('loading');
    await settle();
    expect(el.src).toBe(REFRESHED.url);
    el.loaded();
    expect(el.currentTime).toBe(21);
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('retomar com falha também tenta de novo, e falhar logo depois do "Tentar de novo" não renova sozinho', async () => {
    const { engine, el, rig } = await playing();
    rig.failNextFetch();
    el.fail();
    await settle();
    engine.resume();
    await settle();
    const calls = rig.fetchPlayable.mock.calls.length;
    el.fail();
    await settle();
    expect(engine.getSnapshot().status).toBe('failed');
    expect(rig.fetchPlayable.mock.calls.length).toBe(calls);
  });

  it('sem rede ao buscar a primeira vez: falha sem título, e tentar de novo funciona', async () => {
    const { engine, el, rig } = setup();
    rig.failNextFetch();
    engine.play(['a']);
    await settle();
    expect(engine.getSnapshot()).toMatchObject({ status: 'failed', variantId: 'a', current: null });
    engine.retry();
    await settle();
    expect(el.src).toBe(A.url);
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('a URL com menos de 5 min de validade não é reaproveitada', async () => {
    const { engine, rig } = setup();
    engine.prepare('a');
    await settle();
    rig.advanceClock(12 * 60 * 60 * 1000 - 4 * 60 * 1000);
    engine.play(['a']);
    await settle();
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(2);
  });
});

describe('C-07 da 1.11b: o que a pessoa faz durante a renovação vale', () => {
  const REFRESHED = audio('a', { url: 'https://storage.exemplo/a?nova=1' });

  // Toca, anda 12 s e perde a URL; a resposta da renovação fica retida.
  async function renewing() {
    const ctx = await playing();
    ctx.el.advance(12);
    const gate = ctx.rig.hold();
    ctx.el.fail();
    return { ...ctx, gate };
  }

  it('pausar na espera deixa pausado, no mesmo ponto, quando a resposta chega', async () => {
    const { engine, el, gate } = await renewing();
    engine.pause();
    gate.release([REFRESHED]);
    await settle();
    el.loaded();
    expect(el.src).toBe(REFRESHED.url);
    expect(el.playCalls).toBe(1);
    expect(el.paused).toBe(true);
    expect(engine.getSnapshot().status).toBe('paused');
    expect(el.currentTime).toBe(12);
  });

  it('buscar outra posição na espera vale', async () => {
    const { engine, el, gate } = await renewing();
    engine.seekTo(30_000);
    expect(engine.getPositionMs()).toBe(30_000);
    gate.release([REFRESHED]);
    await settle();
    el.loaded();
    expect(el.currentTime).toBe(30);
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('a falha da renovação guarda o ponto buscado na espera', async () => {
    const { engine, gate } = await renewing();
    engine.seekTo(30_000);
    gate.reject();
    await settle();
    expect(engine.getSnapshot().status).toBe('failed');
    expect(engine.getPositionMs()).toBe(30_000);
  });

  it('pausar e o áudio ter sido apagado: segue para o próximo, pausado', async () => {
    const { rig, engine, el } = setup();
    engine.prepare('a');
    await settle();
    engine.play(['a', 'b']);
    el.loaded();
    el.startPlayback();
    await settle();
    const gate = rig.hold();
    el.fail();
    engine.pause();
    gate.release([]);
    await settle();
    expect(el.src).toBe(B.url);
    expect(el.playCalls).toBe(1);
    expect(engine.getSnapshot()).toMatchObject({ status: 'paused', variantId: 'b' });
  });
});

describe('C-08 da 1.11b: pausa vinda de fora durante o carregamento', () => {
  it('deixa pausado, e um toque volta a tocar', async () => {
    const { engine, el } = setup();
    engine.prepare('a');
    await settle();
    engine.play(['a']);
    expect(engine.getSnapshot().status).toBe('loading');
    el.pause();
    await settle();
    expect(engine.getSnapshot().status).toBe('paused');
    engine.toggle();
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });

  it('vale também na renovação da URL: a resposta não volta a tocar', async () => {
    const { engine, el, rig } = await playing();
    const gate = rig.hold();
    el.fail();
    el.pause();
    gate.release([A]);
    await settle();
    expect(engine.getSnapshot().status).toBe('paused');
    expect(el.playCalls).toBe(1);
  });

  it('a pausa atrasada do próprio motor, com o play() já chamado, não pausa', async () => {
    const { engine, el } = await playing();
    engine.pause();
    engine.resume();
    // O navegador entrega o `pause` depois; o elemento já voltou a tocar.
    el.emit('pause');
    expect(engine.getSnapshot().status).toBe('loading');
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });
});

describe('C-07: só o último pedido vale', () => {
  it('tocar A e depois B: a resposta atrasada de A não toca', async () => {
    const { engine, el, rig } = setup();
    const gateA = rig.hold();
    engine.play(['a']);
    engine.play(['b']);
    await settle();
    expect(el.src).toBe(B.url);
    gateA.release([A]);
    await settle();
    expect(el.src).toBe(B.url);
    expect(el.playCalls).toBe(1);
    expect(engine.getSnapshot()).toMatchObject({ variantId: 'b' });
    expect(engine.getSnapshot().current?.variantId).toBe('b');
  });

  it('fechar com a resposta pendente: ela não reabre nada', async () => {
    const { engine, el, rig } = setup();
    const gate = rig.hold();
    engine.play(['a']);
    engine.close();
    gate.release([A]);
    await settle();
    expect(engine.getSnapshot().status).toBe('empty');
    expect(el.src).toBe('');
    expect(el.playCalls).toBe(0);
  });

  it('trocar de usuário com a resposta pendente: a resposta do antigo é ignorada e não vai ao cache', async () => {
    const { engine, el, rig } = setup();
    engine.signIn('usuario-1');
    const gate = rig.hold();
    engine.play(['a']);
    engine.signIn('usuario-2');
    expect(engine.getSnapshot().status).toBe('empty');
    gate.release([A]);
    await settle();
    expect(engine.getSnapshot().status).toBe('empty');
    expect(el.src).toBe('');
    expect(el.playCalls).toBe(0);
    // O novo usuário busca a sua própria URL: a do antigo não foi guardada nem foi emprestada pela consulta em voo.
    engine.play(['a']);
    await settle();
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(2);
  });

  it('a resposta atrasada do usuário antigo não apaga a consulta em voo do novo', async () => {
    const { engine, el, rig } = setup();
    engine.signIn('usuario-1');
    const gateOld = rig.hold();
    engine.play(['a']);
    engine.signIn('usuario-2');
    const gateNew = rig.hold();
    engine.play(['a']);
    gateOld.release([A]);
    await settle();
    // A consulta do usuário novo segue em voo e é reaproveitada, não repetida.
    engine.prepare('a');
    expect(rig.fetchPlayable).toHaveBeenCalledTimes(2);
    gateNew.release([A]);
    await settle();
    expect(el.src).toBe(A.url);
    expect(el.playCalls).toBe(1);
  });

  it('sair da conta com a resposta pendente: ignorada', async () => {
    const { engine, el, rig } = setup();
    engine.signIn('usuario-1');
    const gate = rig.hold();
    engine.play(['a']);
    engine.signOut();
    gate.release([A]);
    await settle();
    expect(engine.getSnapshot().status).toBe('empty');
    expect(el.playCalls).toBe(0);
  });

  it('sessão vencida com a resposta pendente: ignorada', async () => {
    const { engine, el, rig } = setup();
    engine.signIn('usuario-1');
    const gate = rig.hold();
    engine.play(['a']);
    engine.sessionExpired();
    gate.release([A]);
    await settle();
    expect(engine.getSnapshot().status).toBe('empty');
    expect(el.playCalls).toBe(0);
  });

  it('entrar com o mesmo usuário não derruba o que toca', async () => {
    const { engine } = setup();
    engine.signIn('usuario-1');
    engine.prepare('a');
    await settle();
    engine.play(['a']);
    engine.signIn('usuario-1');
    expect(engine.getSnapshot().status).toBe('loading');
    expect(engine.getSnapshot().variantId).toBe('a');
  });

  it('renovação pendente de um áudio que foi trocado: a resposta velha é ignorada', async () => {
    const { engine, el, rig } = await playing();
    const gate = rig.hold();
    el.fail();
    engine.play(['b']);
    await settle();
    expect(el.src).toBe(B.url);
    gate.release([A]);
    await settle();
    expect(el.src).toBe(B.url);
    expect(engine.getSnapshot().current?.variantId).toBe('b');
  });

  it('renovação pendente de um áudio fechado: ignorada', async () => {
    const { engine, el, rig } = await playing();
    const gate = rig.hold();
    el.fail();
    engine.close();
    gate.release([A]);
    await settle();
    expect(engine.getSnapshot().status).toBe('empty');
    expect(el.src).toBe('');
  });

  it('falha de rede de um pedido velho não derruba o novo', async () => {
    const { engine, el, rig } = setup();
    const gateA = rig.hold();
    engine.play(['a']);
    engine.play(['b']);
    await settle();
    gateA.reject();
    await settle();
    expect(engine.getSnapshot().status).toBe('loading');
    el.startPlayback();
    expect(engine.getSnapshot().status).toBe('playing');
  });
});
