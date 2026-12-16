import { useEffect } from 'react';
import type { StudyMode } from '@/domain/phase';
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
  studySessionMode,
} from '@/domain/study-clock';
import { getPlayer } from '@/shared/audio/player';
import { newId } from '@/shared/lib/id';
import { getStudyQueue } from '@/shared/listen/study-queue';

type Options = { textId: string; variantId: string; mode: StudyMode };

// Interação e avanço do áudio chegam em rajada (rolagem, `timeupdate`): um por segundo basta para o teto de 3 min e o pulso de 5 s.
const THROTTLE_MS = 1000;

const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'wheel', 'scroll'] as const;

// O rastreio do tempo de estudo (spec 1.9), uma chamada em cada `Session`. Nada aqui conta tique: o tempo sai do relógio puro
// (`domain/study-clock`), que só recebe horários e eventos. O hook liga os eventos do navegador e do motor de áudio ao relógio e
// entrega o total pela fila do aparelho (batida de 30 s, esconder a aba, fechar, sair da tela). A `Session` é remontada por
// variante, então trocar de texto, modo ou variante entrega a sessão e abre outra.
export function useStudyTime({ textId, variantId, mode }: Options): void {
  useEffect(() => {
    const player = getPlayer();
    const isPlaying = () => {
      const state = player?.getSnapshot();
      return state?.status === 'playing' && state.variantId === variantId;
    };
    let clock: ClockState = createClock({
      atMs: Date.now(),
      visible: document.visibilityState === 'visible',
      playing: isPlaying() ?? false,
    });
    // ID da sessão em curso: nasce na primeira entrega gravável e muda quando o relógio a fecha (30 min parado).
    let sessionId: string | null = null;
    let deliveredSeconds = 0;

    const put = (startedAtMs: number, endedAtMs: number, activeSeconds: number) => {
      sessionId ??= newId();
      getStudyQueue()?.put({
        id: sessionId,
        textId,
        variantId,
        mode: studySessionMode(mode),
        startedAt: new Date(startedAtMs).toISOString(),
        endedAt: new Date(endedAtMs).toISOString(),
        activeSeconds,
      });
    };

    const closeSession = (closed: ClosedSession | null) => {
      if (closed === null) return;
      if (
        isRecordableSession(closed.activeSeconds, studySessionMode(mode)) &&
        closed.activeSeconds > deliveredSeconds
      ) {
        put(closed.startedAtMs, closed.lastActiveAtMs, closed.activeSeconds);
      }
      sessionId = null;
      deliveredSeconds = 0;
    };

    // A entrega, uma só para batida, esconder, fechar e sair: fecha a conta até agora e põe na fila o que cresceu.
    const deliver = () => {
      const step = advanceClock(clock, Date.now());
      clock = step.state;
      closeSession(step.closed);
      const snapshot = readClock(clock);
      if (
        snapshot.startedAtMs !== null &&
        snapshot.lastActiveAtMs !== null &&
        isRecordableSession(snapshot.activeSeconds, studySessionMode(mode)) &&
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
    const onInteract = () => {
      const atMs = Date.now();
      if (atMs - lastInteraction < THROTTLE_MS) return;
      lastInteraction = atMs;
      apply({ kind: 'interact', atMs });
    };
    for (const type of INTERACTION_EVENTS)
      document.addEventListener(type, onInteract, { passive: true, capture: true });

    let playing = isPlaying() ?? false;
    const stopState = player?.subscribe(() => {
      const next = isPlaying() ?? false;
      if (next === playing) return;
      playing = next;
      apply({ kind: 'audio', atMs: Date.now(), playing: next });
    });
    let lastPulse = Number.NEGATIVE_INFINITY;
    const stopPlayed = player?.subscribePlayed((event) => {
      if (event.variantId !== variantId) return;
      const atMs = Date.now();
      if (atMs - lastPulse < THROTTLE_MS) return;
      lastPulse = atMs;
      apply({ kind: 'pulse', atMs });
    });

    const onVisibility = () => {
      const visible = document.visibilityState === 'visible';
      apply({ kind: 'visibility', atMs: Date.now(), visible });
      if (!visible) deliver();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', deliver);
    // A batida só dispara a entrega; o tempo vem do relógio.
    const beat = setInterval(deliver, STUDY_SESSION_BEAT_MS);

    return () => {
      deliver();
      clearInterval(beat);
      window.removeEventListener('pagehide', deliver);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const type of INTERACTION_EVENTS) document.removeEventListener(type, onInteract, { capture: true });
      stopState?.();
      stopPlayed?.();
    };
  }, [textId, variantId, mode]);
}
