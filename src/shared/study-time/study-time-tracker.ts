import {
  advanceClock,
  applyClockEvent,
  type ClockEvent,
  type ClockState,
  type ClosedSession,
  createClock,
  isRecordableSession,
  readClock,
  STUDY_SESSION_BEAT_MS,
  type TextSessionMode,
} from '@/domain/study-clock';
import { getPlayer } from '@/shared/audio/player';
import type { PlayerState } from '@/shared/audio/player-types';
import { newId } from '@/shared/lib/id';
import { getStudyQueue } from '@/shared/listen/study-queue';

export type StudyTimeTrackerOptions = {
  // O áudio conta como "tocando" para esta sessão? Cada dono diz (o Praticar: tocando esta variante; a playlist: tocando e
  // dentro de uma playlist; a revisão: tocando o trecho do card).
  isPlaying: (state: PlayerState) => boolean;
  now?: () => number;
} & (
  | { mode: TextSessionMode; textId: string; variantId: string }
  // A revisão mistura textos (spec 2.1b, D10): sem texto, e o dono diz de quais variantes o avanço do áudio conta.
  | { mode: 'cards'; countsPulse: (variantId: string) => boolean }
);

export type StudyTimeTracker = {
  // Uma interação (toque, tecla, rolagem) sustenta o relógio por até 3 min; no máximo uma por segundo.
  interact: () => void;
  // Liga ou desliga os ouvintes de interação do documento.
  setInteractive: (on: boolean) => void;
  // Fecha a conta até agora e põe na fila o que cresceu.
  deliver: () => void;
  // Entrega uma última vez e solta tudo.
  dispose: () => void;
};

// Interação e avanço do áudio chegam em rajada (rolagem, `timeupdate`): um por segundo basta para o teto de 3 min e o pulso de 5 s.
const THROTTLE_MS = 1000;

const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'wheel', 'scroll'] as const;

// O rastreio do tempo de estudo (spec 1.9, arquitetura §5) de uma sessão: uma variante e um modo, ou a revisão de cards. Nada aqui conta tique: o
// tempo sai do relógio puro (`domain/study-clock`), que só recebe horários e eventos. O rastreador liga os eventos do
// navegador e do motor de áudio ao relógio e entrega o total pela fila do aparelho (batida de 30 s, esconder a aba, fechar,
// `dispose`). Quem cria é dono da vida dele: o hook do Desvendar/Praticar/Dominar (um por variante) e o rastreio da playlist
// (um por faixa).
export function createStudyTimeTracker(options: StudyTimeTrackerOptions): StudyTimeTracker {
  const { mode, isPlaying } = options;
  const session =
    options.mode === 'cards'
      ? { mode: options.mode, textId: null, variantId: null }
      : { mode: options.mode, textId: options.textId, variantId: options.variantId };
  const countsPulse = options.mode === 'cards' ? options.countsPulse : (id: string) => id === options.variantId;
  const now = options.now ?? (() => Date.now());
  const player = getPlayer();
  const playingNow = () => {
    const state = player?.getSnapshot();
    return state ? isPlaying(state) : false;
  };
  let clock: ClockState = createClock({
    atMs: now(),
    visible: document.visibilityState === 'visible',
    playing: playingNow(),
  });
  // ID da sessão em curso: nasce na primeira entrega gravável e muda quando o relógio a fecha (30 min parado).
  let sessionId: string | null = null;
  let deliveredSeconds = 0;

  const put = (startedAtMs: number, endedAtMs: number, activeSeconds: number) => {
    sessionId ??= newId();
    getStudyQueue()?.put({
      id: sessionId,
      ...session,
      startedAt: new Date(startedAtMs).toISOString(),
      endedAt: new Date(endedAtMs).toISOString(),
      activeSeconds,
    });
  };

  const closeSession = (closed: ClosedSession | null) => {
    if (closed === null) return;
    if (isRecordableSession(closed.activeSeconds, mode) && closed.activeSeconds > deliveredSeconds) {
      put(closed.startedAtMs, closed.lastActiveAtMs, closed.activeSeconds);
    }
    sessionId = null;
    deliveredSeconds = 0;
  };

  const deliver = () => {
    const step = advanceClock(clock, now());
    clock = step.state;
    closeSession(step.closed);
    const snapshot = readClock(clock);
    if (
      snapshot.startedAtMs !== null &&
      snapshot.lastActiveAtMs !== null &&
      isRecordableSession(snapshot.activeSeconds, mode) &&
      snapshot.activeSeconds > deliveredSeconds
    ) {
      put(snapshot.startedAtMs, snapshot.lastActiveAtMs, snapshot.activeSeconds);
      deliveredSeconds = snapshot.activeSeconds;
    }
  };

  const apply = (event: ClockEvent) => {
    const step = applyClockEvent(clock, event);
    clock = step.state;
    closeSession(step.closed);
  };

  let lastInteraction = Number.NEGATIVE_INFINITY;
  const interact = () => {
    const atMs = now();
    if (atMs - lastInteraction < THROTTLE_MS) return;
    lastInteraction = atMs;
    apply({ kind: 'interact', atMs });
  };
  let interactive = false;
  const setInteractive = (on: boolean) => {
    if (on === interactive) return;
    interactive = on;
    for (const type of INTERACTION_EVENTS) {
      if (on) document.addEventListener(type, interact, { passive: true, capture: true });
      else document.removeEventListener(type, interact, { capture: true });
    }
  };

  let playing = playingNow();
  const stopState = player?.subscribe(() => {
    const next = playingNow();
    if (next === playing) return;
    playing = next;
    apply({ kind: 'audio', atMs: now(), playing: next });
  });
  let lastPulse = Number.NEGATIVE_INFINITY;
  const stopPlayed = player?.subscribePlayed((event) => {
    if (!countsPulse(event.variantId)) return;
    const atMs = now();
    if (atMs - lastPulse < THROTTLE_MS) return;
    lastPulse = atMs;
    apply({ kind: 'pulse', atMs });
  });

  const onVisibility = () => {
    const visible = document.visibilityState === 'visible';
    apply({ kind: 'visibility', atMs: now(), visible });
    if (!visible) deliver();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', deliver);
  // A batida só dispara a entrega; o tempo vem do relógio.
  const beat = setInterval(deliver, STUDY_SESSION_BEAT_MS);

  const dispose = () => {
    deliver();
    clearInterval(beat);
    window.removeEventListener('pagehide', deliver);
    document.removeEventListener('visibilitychange', onVisibility);
    setInteractive(false);
    stopState?.();
    stopPlayed?.();
  };

  return { interact, setInteractive, deliver, dispose };
}
