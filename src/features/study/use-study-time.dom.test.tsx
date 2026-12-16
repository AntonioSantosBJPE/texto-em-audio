import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, type Rig, settle, variantId } from '@/shared/audio/player-test-kit';
import { newId } from '@/shared/lib/id';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import { type QueuedStudySession, STUDY_QUEUE_KEY_PREFIX } from '@/shared/listen/study-session-queue';
import { useStudyTime } from './use-study-time';

const ME = newId();
const TEXT = newId();
const VARIANT = variantId(1);
const OTHER_VARIANT = variantId(2);
const T0 = Date.parse('2026-12-16T12:00:00.000Z');

let sent: QueuedStudySession[];
// O servidor falso guarda o maior total por ID, como o `greatest` do banco.
let table: Map<string, QueuedStudySession>;
let online: boolean;
let rig: Rig;

const stored = (): QueuedStudySession[] =>
  JSON.parse(window.localStorage.getItem(`${STUDY_QUEUE_KEY_PREFIX}${ME}`) ?? '[]');
const rows = () => [...table.values()];
const second = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
const interact = () => document.dispatchEvent(new Event('pointerdown'));
const setVisibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  // Só o relógio e o intervalo são falsos: o resto (promessas, `setTimeout` do `settle`) segue real.
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: T0 });
  window.localStorage.clear();
  sent = [];
  table = new Map();
  online = true;
  resetStudyQueue();
  configureStudyQueue(async (item) => {
    if (!online) throw new Error('rede fora');
    sent.push(item);
    const row = table.get(item.id);
    table.set(item.id, row && row.activeSeconds >= item.activeSeconds ? row : item);
    return { status: 'recorded' };
  });
  getStudyQueue()?.signIn(ME);
  rig = createRig([VARIANT, OTHER_VARIANT].map((id) => audio(id, { textId: TEXT, durationMs: 120_000 })));
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
});
afterEach(() => {
  setVisibility('visible');
  cleanup();
  resetPlayer();
  vi.useRealTimers();
});

// O áudio avança um segundo por vez, com o pulso do elemento, e o relógio falso anda junto.
async function playSeconds(seconds: number) {
  for (let i = 0; i < seconds; i++) {
    rig.element.advance(1);
    rig.element.emit('timeupdate');
    // biome-ignore lint/performance/noAwaitInLoops: o tempo anda um segundo por vez, na ordem
    await second(1);
  }
}

function mount(mode: 'unravel' | 'practice' | 'dominate' = 'practice', variant = VARIANT) {
  return renderHook((props: { variant: string }) => useStudyTime({ textId: TEXT, variantId: props.variant, mode }), {
    initialProps: { variant },
  });
}

describe('C-02: o hook rastreia a sessão e entrega pela fila', () => {
  it('a batida de 30 s põe na fila o total, o modo, a variante e o fim da sessão', async () => {
    mount('dominate');
    interact();
    await second(30);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({
      textId: TEXT,
      variantId: VARIANT,
      mode: 'master',
      activeSeconds: 30,
      startedAt: '2026-12-16T12:00:00.000Z',
      endedAt: '2026-12-16T12:00:30.000Z',
    });
  });

  it.each([
    ['unravel', 'unravel'],
    ['practice', 'practice'],
    ['dominate', 'master'],
  ] as const)('a tela %s grava o modo %s', async (mode, expected) => {
    mount(mode);
    interact();
    await second(30);
    expect(rows().map((item) => item.mode)).toEqual([expected]);
  });

  it('batidas seguintes são a mesma sessão: um item só, com o total maior', async () => {
    mount();
    interact();
    await second(30);
    const [first] = rows();
    await second(30);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.id).toBe(first?.id);
    expect(rows()[0]?.activeSeconds).toBe(60);
  });

  it('só interação conta: mover o mouse não abre sessão', async () => {
    mount();
    document.dispatchEvent(new Event('pointermove'));
    document.dispatchEvent(new Event('mousemove'));
    await second(40);
    expect(rows()).toEqual([]);
  });

  it('a interação sustenta no máximo 3 min; outra interação estende', async () => {
    mount();
    interact();
    await second(200);
    expect(rows()[0]?.activeSeconds).toBe(180);
    interact();
    await second(10);
    expect(rows()[0]?.activeSeconds).toBe(190);
  });

  it('trocar de variante entrega a anterior na hora e abre outra sessão, com outro ID', async () => {
    const view = mount();
    interact();
    vi.setSystemTime(T0 + 35_000);
    view.rerender({ variant: OTHER_VARIANT });
    await act(settle);
    expect(rows().map((item) => [item.variantId, item.activeSeconds])).toEqual([[VARIANT, 35]]);
    interact();
    await second(31);
    expect(rows().map((item) => item.variantId)).toEqual([VARIANT, OTHER_VARIANT]);
    expect(new Set(rows().map((item) => item.id)).size).toBe(2);
  });

  it('trocar de variante com menos de 30 s não grava nada', async () => {
    const view = mount();
    interact();
    vi.setSystemTime(T0 + 20_000);
    view.rerender({ variant: OTHER_VARIANT });
    await act(settle);
    expect(rows()).toEqual([]);
  });

  it('30 min sem atividade fecham a sessão e a seguinte é outra, com outro ID', async () => {
    mount();
    interact();
    await second(34 * 60);
    expect(rows()).toHaveLength(1);
    const [first] = rows();
    expect(first?.activeSeconds).toBe(180);
    expect(first?.endedAt).toBe('2026-12-16T12:03:00.000Z');
    interact();
    await second(40);
    expect(rows()).toHaveLength(2);
    expect(rows()[1]?.id).not.toBe(first?.id);
    expect(rows()[1]?.activeSeconds).toBe(30);
  });
});

describe('C-05: o limiar de 30 s', () => {
  it('29 s ativos e sair: nada na fila', async () => {
    const view = mount();
    interact();
    await second(29);
    view.unmount();
    expect(rows()).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('30 s ativos e sair: um item', async () => {
    const view = mount();
    interact();
    // Sai sem esperar a batida: o desmonte entrega.
    await act(() => vi.advanceTimersByTimeAsync(29_999));
    vi.setSystemTime(T0 + 30_000);
    view.unmount();
    await act(settle);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.activeSeconds).toBe(30);
  });
});

describe('C-02: aba escondida e fechar', () => {
  it('esconder a aba sem áudio entrega na hora e para de contar', async () => {
    mount();
    interact();
    vi.setSystemTime(T0 + 40_000);
    setVisibility('hidden');
    await act(settle);
    expect(rows()[0]?.activeSeconds).toBe(40);
    await second(100);
    expect(rows()[0]?.activeSeconds).toBe(40);
  });

  it('fechar a aba (pagehide) entrega o que tem', async () => {
    mount();
    interact();
    vi.setSystemTime(T0 + 45_000);
    window.dispatchEvent(new Event('pagehide'));
    await act(settle);
    expect(rows()[0]?.activeSeconds).toBe(45);
  });

  it('áudio desta variante tocando conta com a aba escondida; sem avanço do áudio, para em 5 s', async () => {
    mount('dominate');
    const player = getPlayer();
    player?.openSession(VARIANT, { rate: 1, pauseWhenHidden: false, restorePrior: false });
    await act(settle);
    rig.element.loaded();
    player?.playFrom(0);
    await act(async () => {
      rig.element.startPlayback();
      await settle();
    });
    setVisibility('hidden');
    await playSeconds(40);
    window.dispatchEvent(new Event('pagehide'));
    await act(settle);
    expect(rows()[0]?.activeSeconds).toBeGreaterThanOrEqual(39);
    // O áudio segue "tocando" no motor, mas sem avançar: só 5 s a mais.
    await second(100);
    vi.setSystemTime(Date.now());
    window.dispatchEvent(new Event('pagehide'));
    await act(settle);
    expect(rows()[0]?.activeSeconds).toBeLessThanOrEqual(46);
  });

  it('áudio de outra variante tocando não conta', async () => {
    mount();
    const player = getPlayer();
    player?.openSession(OTHER_VARIANT, { rate: 1, pauseWhenHidden: false, restorePrior: false });
    await act(settle);
    rig.element.loaded();
    player?.playFrom(0);
    await act(async () => {
      rig.element.startPlayback();
      await settle();
    });
    await playSeconds(40);
    expect(rows()).toEqual([]);
  });
});

describe('C-04: rede fora', () => {
  it('a sessão fica no aparelho e, ao voltar a rede, sai uma vez só', async () => {
    online = false;
    mount();
    interact();
    await second(30);
    await second(30);
    expect(sent).toEqual([]);
    expect(stored()).toHaveLength(1);

    online = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await getStudyQueue()?.flush();
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.activeSeconds).toBe(60);
    expect(stored()).toEqual([]);

    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await getStudyQueue()?.flush();
    });
    expect(sent).toHaveLength(1);
  });
});
