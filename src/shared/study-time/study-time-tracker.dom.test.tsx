import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextSessionMode } from '@/domain/study-clock';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import { audio, createRig, type Rig, settle, variantId } from '@/shared/audio/player-test-kit';
import { newId } from '@/shared/lib/id';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import type { QueuedStudySession } from '@/shared/listen/study-session-queue';
import { createStudyTimeTracker, type StudyTimeTracker } from './study-time-tracker';

const ME = newId();
const TEXT = newId();
const VARIANT = variantId(1);
const OTHER = variantId(2);
const T0 = Date.parse('2026-12-16T12:00:00.000Z');

let table: Map<string, QueuedStudySession>;
let rig: Rig;
let trackers: StudyTimeTracker[];

const rows = () => [...table.values()];
const second = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
const interact = () => document.dispatchEvent(new Event('pointerdown'));
const PLAYLIST = { origin: 'fase:praticando', repeat: false, shuffled: false, baseOrder: [VARIANT, OTHER], rate: 1 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: T0 });
  window.localStorage.clear();
  table = new Map();
  trackers = [];
  resetStudyQueue();
  configureStudyQueue(async (item) => {
    const row = table.get(item.id);
    table.set(item.id, row && row.activeSeconds >= item.activeSeconds ? row : item);
    return { status: 'recorded' };
  });
  getStudyQueue()?.signIn(ME);
  rig = createRig([VARIANT, OTHER].map((id) => audio(id, { textId: TEXT, durationMs: 120_000 })));
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
});
afterEach(() => {
  for (const tracker of trackers) tracker.dispose();
  cleanup();
  resetPlayer();
  vi.useRealTimers();
});

// O mesmo `isPlaying` da playlist: tocando esta faixa e dentro de uma playlist.
function track(mode: TextSessionMode = 'playlist', variant = VARIANT) {
  const tracker = createStudyTimeTracker({
    textId: TEXT,
    variantId: variant,
    mode,
    isPlaying: (state) => state.status === 'playing' && state.variantId === variant && state.playlist !== null,
  });
  trackers.push(tracker);
  return tracker;
}

async function startPlaying(withPlaylist: boolean) {
  const player = getPlayer();
  player?.prepare(VARIANT);
  await act(settle);
  player?.play([VARIANT, OTHER], 0, withPlaylist ? { playlist: PLAYLIST } : {});
  rig.element.loaded();
  rig.element.startPlayback();
  await act(settle);
}

async function playSeconds(seconds: number) {
  for (let i = 0; i < seconds; i++) {
    rig.element.advance(1);
    rig.element.emit('timeupdate');
    // biome-ignore lint/performance/noAwaitInLoops: o tempo anda um segundo por vez, na ordem
    await second(1);
  }
}

describe('C-07: o rastreador com o `isPlaying` da playlist', () => {
  it('conta o áudio tocando sem nenhuma interação, e grava em modo playlist com o piso de 5 s', async () => {
    const tracker = track();
    await startPlaying(true);
    await playSeconds(6);
    tracker.deliver();
    await act(settle);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ mode: 'playlist', variantId: VARIANT, textId: TEXT, activeSeconds: 6 });
  });

  it('fora da playlist o mesmo áudio não conta', async () => {
    const tracker = track();
    await startPlaying(false);
    await playSeconds(10);
    tracker.deliver();
    await act(settle);
    expect(rows()).toEqual([]);
  });

  it('pausado e sem ouvintes de interação, nada conta', async () => {
    const tracker = track();
    interact();
    await second(20);
    tracker.deliver();
    await act(settle);
    expect(rows()).toEqual([]);
  });

  it('pausado, a interação só conta com `setInteractive(true)`, até 3 min', async () => {
    const tracker = track();
    tracker.setInteractive(true);
    interact();
    await second(200);
    tracker.deliver();
    await act(settle);
    expect(rows()[0]?.activeSeconds).toBe(180);
  });

  it('`setInteractive(false)` solta os ouvintes: interação nova não estende', async () => {
    const tracker = track();
    tracker.setInteractive(true);
    interact();
    await second(10);
    tracker.setInteractive(false);
    await second(300);
    interact();
    await second(30);
    tracker.deliver();
    await act(settle);
    expect(rows()[0]?.activeSeconds).toBe(180);
  });

  it('a faixa de outra variante não pulsa o relógio desta', async () => {
    const tracker = track('playlist', OTHER);
    await startPlaying(true);
    await playSeconds(8);
    tracker.deliver();
    await act(settle);
    expect(rows()).toEqual([]);
  });

  it('`dispose` entrega o que ficou e deixa de contar', async () => {
    const tracker = track();
    await startPlaying(true);
    await playSeconds(7);
    tracker.dispose();
    await act(settle);
    expect(rows()[0]?.activeSeconds).toBe(7);
    // Sem batida, sem ouvinte: nada novo chega à fila mesmo com o áudio tocando e a aba escondida.
    await playSeconds(10);
    await second(60);
    document.dispatchEvent(new Event('visibilitychange'));
    await act(settle);
    expect(rows()[0]?.activeSeconds).toBe(7);
  });

  it('uma sessão por rastreador: dois rastreadores, dois IDs', async () => {
    const first = track();
    await startPlaying(true);
    await playSeconds(6);
    first.dispose();
    await act(settle);
    const second2 = track('playlist', OTHER);
    getPlayer()?.next();
    await act(settle);
    rig.element.loaded();
    rig.element.startPlayback();
    await act(settle);
    await playSeconds(6);
    second2.dispose();
    await act(settle);
    expect(rows().map((row) => row.variantId)).toEqual([VARIANT, OTHER]);
    expect(new Set(rows().map((row) => row.id)).size).toBe(2);
  });
});

describe('2.1b C-07: a revisão de cards', () => {
  it('grava uma sessão sem texto, contando o áudio das variantes que o dono aceita', async () => {
    const tracker = createStudyTimeTracker({
      mode: 'cards',
      countsPulse: (id) => id === VARIANT,
      isPlaying: (state) => state.status === 'playing',
    });
    trackers.push(tracker);
    await startPlaying(false);
    await playSeconds(40);
    tracker.deliver();
    await act(settle);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ mode: 'cards', textId: null, variantId: null, activeSeconds: 40 });
  });
});
