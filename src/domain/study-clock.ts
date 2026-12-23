// Relógio do tempo de estudo (spec 1.9, arquitetura §5). Puro: o horário entra sempre como `atMs` injetado e nada conta
// ticks. O estado guarda horários; os segundos saem de integrar os intervalos entre dois horários, em que o estado é constante.
import type { StudyMode } from './phase';

// Teto do tempo que uma interação (toque, clique, tecla, rolagem) sustenta sozinha.
export const INTERACTION_CAP_MS = 3 * 60_000;
// Sem nenhum instante ativo por este tempo, a sessão fecha e a seguinte abre outra.
export const SESSION_GAP_MS = 30 * 60_000;
// Quanto o áudio "tocando" vale depois do último avanço: se o aparelho dorme com o motor em `playing`, a noite não soma.
export const AUDIO_PULSE_GRACE_MS = 5_000;
// Abaixo disto a sessão não é gravada (D6).
export const STUDY_SESSION_MIN_SECONDS = 30;
// Na playlist cada faixa é uma sessão e muitas duram menos de 30 s (spec 1.10, decisão 1): o piso é menor.
export const PLAYLIST_SESSION_MIN_SECONDS = 5;
// Intervalo da batida que reenvia o total.
export const STUDY_SESSION_BEAT_MS = 30_000;

export type ClockState = {
  readonly cursorMs: number;
  readonly visible: boolean;
  readonly playing: boolean;
  readonly lastInteractionMs: number | null;
  readonly lastPulseMs: number | null;
  readonly startedAtMs: number | null;
  readonly lastActiveAtMs: number | null;
  readonly activeMs: number;
};

export type ClockEvent =
  | { kind: 'audio'; atMs: number; playing: boolean }
  | { kind: 'pulse'; atMs: number }
  | { kind: 'interact'; atMs: number }
  | { kind: 'visibility'; atMs: number; visible: boolean };

export type ClockSnapshot = {
  startedAtMs: number | null;
  lastActiveAtMs: number | null;
  activeSeconds: number;
};

export type ClosedSession = { startedAtMs: number; lastActiveAtMs: number; activeSeconds: number };

export type ClockStep = { state: ClockState; closed: ClosedSession | null };

export function createClock(init: { atMs: number; visible: boolean; playing: boolean }): ClockState {
  return {
    cursorMs: init.atMs,
    visible: init.visible,
    playing: init.playing,
    lastInteractionMs: null,
    lastPulseMs: init.playing ? init.atMs : null,
    startedAtMs: null,
    lastActiveAtMs: null,
    activeMs: 0,
  };
}

function emptySession(state: ClockState, atMs: number): ClockState {
  return { ...state, cursorMs: atMs, startedAtMs: null, lastActiveAtMs: null, activeMs: 0 };
}

// Fecha a conta até `toMs`. Ativo é a união de dois intervalos que começam no cursor: o do áudio (até o último avanço + 5 s)
// e o da interação (até a última + 3 min, só com a aba visível). Um `toMs` anterior ao cursor vale o cursor: o relógio do
// aparelho voltou e nunca se soma tempo negativo.
export function advanceClock(state: ClockState, toMs: number): ClockStep {
  const to = Math.max(toMs, state.cursorMs);
  const from = state.cursorMs;
  const audioEnd =
    state.playing && state.lastPulseMs !== null ? Math.min(to, state.lastPulseMs + AUDIO_PULSE_GRACE_MS) : from;
  const interactionEnd =
    state.visible && state.lastInteractionMs !== null
      ? Math.min(to, state.lastInteractionMs + INTERACTION_CAP_MS)
      : from;
  const activeEnd = Math.max(from, audioEnd, interactionEnd);

  let next: ClockState = { ...state, cursorMs: to };
  if (activeEnd > from) {
    next = {
      ...next,
      startedAtMs: state.startedAtMs ?? from,
      lastActiveAtMs: activeEnd,
      activeMs: state.activeMs + (activeEnd - from),
    };
  }

  if (next.lastActiveAtMs !== null && next.startedAtMs !== null && to - next.lastActiveAtMs >= SESSION_GAP_MS) {
    const closed: ClosedSession = {
      startedAtMs: next.startedAtMs,
      lastActiveAtMs: next.lastActiveAtMs,
      activeSeconds: Math.floor(next.activeMs / 1000),
    };
    return { state: emptySession(next, to), closed };
  }
  return { state: next, closed: null };
}

export function applyClockEvent(state: ClockState, event: ClockEvent): ClockStep {
  const step = advanceClock(state, event.atMs);
  const at = step.state.cursorMs;
  switch (event.kind) {
    case 'interact':
      return { ...step, state: { ...step.state, lastInteractionMs: at } };
    case 'pulse':
      return { ...step, state: { ...step.state, lastPulseMs: at } };
    case 'audio':
      return {
        ...step,
        state: { ...step.state, playing: event.playing, lastPulseMs: event.playing ? at : step.state.lastPulseMs },
      };
    case 'visibility':
      return { ...step, state: { ...step.state, visible: event.visible } };
  }
}

// O que a batida envia; chame `advanceClock` até agora antes.
export function readClock(state: ClockState): ClockSnapshot {
  return {
    startedAtMs: state.startedAtMs,
    lastActiveAtMs: state.lastActiveAtMs,
    activeSeconds: Math.floor(state.activeMs / 1000),
  };
}

// Cliente e servidor usam a mesma função (D6): a partir de 30 s, e de 5 s no modo `playlist`.
export function isRecordableSession(activeSeconds: number, mode: StudySessionMode): boolean {
  return activeSeconds >= (mode === 'playlist' ? PLAYLIST_SESSION_MIN_SECONDS : STUDY_SESSION_MIN_SECONDS);
}

// Conferência da entrada: o tempo ativo não passa do que cabe entre o início e o fim (1 s de folga do arredondamento).
export function isConsistentSession(input: { startedAtMs: number; endedAtMs: number; activeSeconds: number }): boolean {
  if (input.endedAtMs < input.startedAtMs) return false;
  if (input.activeSeconds < 0) return false;
  return input.activeSeconds <= Math.ceil((input.endedAtMs - input.startedAtMs) / 1000) + 1;
}

// O domínio chama o terceiro modo `dominate`; a tabela guarda `master` (spec 1.9). `playlist` é da tela Ouvir (spec 1.10).
// `cards` é a revisão (spec 2.1b): a única sessão sem texto.
export type TextSessionMode = 'unravel' | 'practice' | 'master' | 'playlist';
export type StudySessionMode = TextSessionMode | 'cards';

export function studySessionMode(mode: StudyMode): TextSessionMode {
  return mode === 'dominate' ? 'master' : mode;
}
