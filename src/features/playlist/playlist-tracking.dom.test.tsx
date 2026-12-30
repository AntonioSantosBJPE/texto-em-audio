import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configurePlayer, getPlayer, resetPlayer } from '@/shared/audio/player';
import type { PlaylistInit } from '@/shared/audio/player-playlist';
import { audio, createRig, type Rig, settle, variantId } from '@/shared/audio/player-test-kit';
import { newId } from '@/shared/lib/id';
import { configureListenQueue, getListenQueue, resetListenQueue } from '@/shared/listen/listen';
import type { QueuedListen } from '@/shared/listen/listen-queue';
import { configureStudyQueue, getStudyQueue, resetStudyQueue } from '@/shared/listen/study-queue';
import type { QueuedStudySession } from '@/shared/listen/study-session-queue';
import { PlaylistTracking } from './playlist-tracking';
import { sessionListens } from './session-listens';

const ME = newId();
const [V1, V2, V3] = [1, 2, 3].map(variantId) as [string, string, string];
const [T1, T2, T3] = [newId(), newId(), newId()];
const T0 = Date.parse('2026-12-16T12:00:00.000Z');
const DURATION = 100_000;

const playlist = (overrides: Partial<PlaylistInit> = {}): PlaylistInit => ({
  origin: 'fase:praticando',
  repeat: false,
  shuffled: false,
  baseOrder: [V1, V2, V3],
  rate: 1,
  ...overrides,
});

let rig: Rig;
let listens: QueuedListen[];
let sessions: Map<string, QueuedStudySession>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: T0 });
  window.localStorage.clear();
  listens = [];
  sessions = new Map();
  sessionListens.reset();
  resetListenQueue();
  resetStudyQueue();
  configureListenQueue(async (item) => {
    listens.push(item);
    return { status: 'recorded' };
  });
  configureStudyQueue(async (item) => {
    sessions.set(item.id, item);
    return { status: 'recorded' };
  });
  getListenQueue()?.signIn(ME);
  getStudyQueue()?.signIn(ME);
  rig = createRig([
    audio(V1, { textId: T1, durationMs: DURATION }),
    audio(V2, { textId: T2, durationMs: DURATION }),
    audio(V3, { textId: T3, durationMs: DURATION }),
  ]);
  configurePlayer(rig.fetchPlayable, { ...rig.deps });
});
afterEach(() => {
  cleanup();
  resetPlayer();
  resetListenQueue();
  vi.useRealTimers();
});

const mount = (interactive = false) => render(<PlaylistTracking interactive={interactive} />);

async function startPlaylist(ids = [V1, V2, V3], options: Partial<PlaylistInit> = {}, at = 0) {
  const player = getPlayer();
  player?.prepare(ids[at] ?? '');
  await act(settle);
  act(() => player?.play(ids, at, { playlist: playlist(options) }));
  act(() => rig.element.loaded());
  act(() => rig.element.startPlayback());
  await act(settle);
}

// Toca `fromS` a `toS` do áudio como o navegador: avança e avisa.
function listenTo(toS: number) {
  act(() => {
    rig.element.currentTime = toS;
    rig.element.emit('timeupdate');
  });
}

// O áudio avança de 2 em 2 segundos (um avanço maior que 2,5 s é salto, não som).
function playThrough(fromS: number, toS: number) {
  for (let at = fromS + 2; at < toS; at += 2) listenTo(at);
  listenTo(toS);
}

async function finishTrack() {
  act(() => rig.element.finish());
  await act(settle);
  act(() => rig.element.loaded());
  act(() => rig.element.startPlayback());
  await act(settle);
}

describe('C-06: a escuta da playlist', () => {
  it('o fim natural com 80% grava uma escuta com origem playlist e o texto da faixa', async () => {
    mount();
    await startPlaylist();
    playThrough(0, 100);
    await finishTrack();
    expect(listens).toHaveLength(1);
    expect(listens[0]).toMatchObject({ textId: T1, variantId: V1, source: 'playlist' });
    expect(sessionListens.get()).toBe(1);
  });

  it('exatamente 80% conta; 78% não conta', async () => {
    mount();
    await startPlaylist();
    playThrough(0, 78);
    rig.element.currentTime = 78;
    await finishTrack();
    // O fim do áudio fecha o trecho até o final: só conta o que de fato tocou, e o salto de 78 a 100 não é som.
    expect(listens).toEqual([]);
    playThrough(0, 80);
    await finishTrack();
    expect(listens).toHaveLength(1);
    expect(listens[0]?.variantId).toBe(V2);
  });

  it('pular a faixa antes do fim não grava, mesmo com 90% tocados', async () => {
    mount();
    await startPlaylist();
    playThrough(0, 90);
    act(() => getPlayer()?.next());
    await act(settle);
    expect(listens).toEqual([]);
    expect(sessionListens.get()).toBe(0);
    // A seguinte, tocada até o fim, conta; a pulada continua sem contar.
    act(() => rig.element.loaded());
    act(() => rig.element.startPlayback());
    playThrough(0, 100);
    await finishTrack();
    expect(listens.map((listen) => listen.variantId)).toEqual([V2]);
    expect(sessionListens.get()).toBe(1);
  });

  it('o que tocou antes de pular e voltar à faixa não soma', async () => {
    mount();
    await startPlaylist();
    playThrough(0, 60);
    act(() => getPlayer()?.next());
    await act(settle);
    act(() => rig.element.loaded());
    act(() => rig.element.startPlayback());
    act(() => getPlayer()?.previous());
    await act(settle);
    act(() => rig.element.loaded());
    act(() => rig.element.startPlayback());
    await act(settle);
    act(() => {
      rig.element.currentTime = 60;
    });
    act(() => getPlayer()?.seekTo(60_000));
    playThrough(60, 90);
    await finishTrack();
    expect(listens).toEqual([]);
  });

  it('repetir a mesma faixa zera a passada: a segunda volta só ouvida em 30% não conta', async () => {
    mount();
    await startPlaylist([V1], { repeat: true, baseOrder: [V1] });
    playThrough(0, 100);
    await finishTrack();
    expect(listens).toHaveLength(1);
    act(() => getPlayer()?.seekTo(70_000));
    playThrough(70, 100);
    await finishTrack();
    expect(listens).toHaveLength(1);
  });

  it('com Praticar assumindo o motor, a playlist não conta nada', async () => {
    mount();
    await startPlaylist();
    act(() => getPlayer()?.openSession(V1, { rate: 1, pauseWhenHidden: false, restorePrior: true }));
    await act(settle);
    act(() => rig.element.loaded());
    act(() => getPlayer()?.playFrom(0));
    act(() => rig.element.startPlayback());
    playThrough(0, 100);
    act(() => rig.element.finish());
    await act(settle);
    expect(listens).toEqual([]);
  });

  it('fora da playlist (fila comum) não grava escuta', async () => {
    mount();
    const player = getPlayer();
    player?.prepare(V1);
    await act(settle);
    act(() => player?.play([V1, V2]));
    act(() => rig.element.loaded());
    act(() => rig.element.startPlayback());
    playThrough(0, 100);
    await finishTrack();
    expect(listens).toEqual([]);
  });
});

describe('C-07: o tempo de estudo da playlist, por faixa', () => {
  const seconds = async (n: number) => {
    for (let i = 0; i < n; i++) {
      rig.element.advance(1);
      rig.element.emit('timeupdate');
      // biome-ignore lint/performance/noAwaitInLoops: o tempo anda um segundo por vez, na ordem
      await act(() => vi.advanceTimersByTimeAsync(1000));
    }
  };

  it('cada faixa é uma sessão do texto, em modo playlist, entregue ao trocar de faixa', async () => {
    mount();
    await startPlaylist();
    await seconds(8);
    act(() => getPlayer()?.next());
    await act(settle);
    act(() => rig.element.loaded());
    act(() => rig.element.startPlayback());
    await seconds(6);
    // Sai da playlist: entrega a segunda.
    act(() => getPlayer()?.close());
    await act(settle);
    const rows = [...sessions.values()];
    expect(rows.map((row) => [row.textId, row.variantId, row.mode, row.activeSeconds])).toEqual([
      [T1, V1, 'playlist', 8],
      [T2, V2, 'playlist', 6],
    ]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(2);
  });

  it('Praticar assumindo o motor entrega e solta o rastreador da playlist', async () => {
    mount();
    await startPlaylist();
    await seconds(9);
    act(() => getPlayer()?.openSession(V1, { rate: 1, pauseWhenHidden: false, restorePrior: true }));
    await act(settle);
    await seconds(20);
    expect([...sessions.values()].map((row) => row.activeSeconds)).toEqual([9]);
  });

  it('a faixa que segue tocando fora da playlist deixa de contar no mesmo instante', async () => {
    mount();
    await startPlaylist();
    await seconds(8);
    // Na mesma rodada, antes de o React soltar o rastreador: a mesma faixa passa a tocar fora da playlist.
    act(() => {
      getPlayer()?.play([V1], 0);
      rig.element.loaded();
      rig.element.startPlayback();
      vi.advanceTimersByTime(5000);
    });
    await act(settle);
    expect([...sessions.values()].map((row) => row.activeSeconds)).toEqual([8]);
  });

  it('pausado fora da tela Ouvir, a interação não conta; na tela Ouvir, conta até 3 min', async () => {
    const view = mount(false);
    await startPlaylist();
    act(() => getPlayer()?.pause());
    document.dispatchEvent(new Event('pointerdown'));
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect([...sessions.values()]).toEqual([]);
    view.rerender(<PlaylistTracking interactive />);
    document.dispatchEvent(new Event('pointerdown'));
    await act(() => vi.advanceTimersByTimeAsync(200_000));
    expect([...sessions.values()].map((row) => row.activeSeconds)).toEqual([180]);
  });
});

describe('C-08: o aviso de áudio pulado', () => {
  it('avisa com o número de áudios que sumiram', async () => {
    mount();
    rig.catalog.delete(V2);
    rig.catalog.delete(V3);
    await startPlaylist([V1, V2, V3]);
    act(() => getPlayer()?.next());
    await act(settle);
    expect(document.querySelector('[aria-live="polite"]')?.textContent ?? 'sem região').toBe(
      '2 áudios não existem mais e foram pulados',
    );
  });

  it('um só: no singular', async () => {
    mount();
    rig.catalog.delete(V2);
    await startPlaylist([V1, V2, V3]);
    act(() => getPlayer()?.next());
    await act(settle);
    expect(document.querySelector('[aria-live="polite"]')?.textContent ?? 'sem região').toBe(
      '1 áudio não existe mais e foi pulado',
    );
  });

  it('sem aviso quando nada sumiu', async () => {
    mount();
    await startPlaylist();
    act(() => getPlayer()?.next());
    await act(settle);
    expect(document.querySelector('[aria-live="polite"]')?.textContent ?? 'sem região').toBe('');
  });
});
