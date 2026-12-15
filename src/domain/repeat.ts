// Regras puras da repetição do Dominar (spec 1.8, D3 a D5): quantas vezes ou por quanto tempo ouvir, quando acaba e o que a
// tela diz. O áudio e o relógio de parede ficam no hook; aqui tudo recebe o tempo de fora.

export const REPEAT_TIMES = { min: 1, max: 20, default: 5 } as const;
export const REPEAT_MINUTES = { min: 5, max: 60, step: 5, default: 15 } as const;

export type RepeatMode = { kind: 'times'; times: number } | { kind: 'minutes'; minutes: number };

// O que a URL guarda (`?repetir=` ou `?minutos=`); o que não vale cai no padrão.
export type RepeatSearch = { repetir?: number | undefined; minutos?: number | undefined };

function validTimes(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= REPEAT_TIMES.min && value <= REPEAT_TIMES.max;
}

function validMinutes(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= REPEAT_MINUTES.min &&
    value <= REPEAT_MINUTES.max &&
    value % REPEAT_MINUTES.step === 0
  );
}

export function defaultRepeatMode(kind: RepeatMode['kind']): RepeatMode {
  return kind === 'times'
    ? { kind: 'times', times: REPEAT_TIMES.default }
    : { kind: 'minutes', minutes: REPEAT_MINUTES.default };
}

// `repetir` válido ganha de `minutos`; só `minutos` válido dá X minutos; o resto é N = 5.
export function repeatModeFromSearch({ repetir, minutos }: RepeatSearch): RepeatMode {
  if (validTimes(repetir)) return { kind: 'times', times: repetir };
  if (validMinutes(minutos)) return { kind: 'minutes', minutes: minutos };
  return defaultRepeatMode('times');
}

// A URL canônica: N = 5 sem parâmetro, N ≠ 5 em `repetir`, X sempre em `minutos` (é o que marca o modo).
export function repeatSearchOf(mode: RepeatMode): RepeatSearch {
  if (mode.kind === 'minutes') return { repetir: undefined, minutos: mode.minutes };
  return { repetir: mode.times === REPEAT_TIMES.default ? undefined : mode.times, minutos: undefined };
}

// `−` e `+`: um a um nas vezes, de cinco em cinco nos minutos, parando nos limites.
export function steppedRepeat(mode: RepeatMode, direction: 1 | -1): RepeatMode {
  if (mode.kind === 'times') {
    const times = Math.min(REPEAT_TIMES.max, Math.max(REPEAT_TIMES.min, mode.times + direction));
    return { kind: 'times', times };
  }
  const minutes = Math.min(
    REPEAT_MINUTES.max,
    Math.max(REPEAT_MINUTES.min, mode.minutes + direction * REPEAT_MINUTES.step),
  );
  return { kind: 'minutes', minutes };
}

// Tempo de ouvir de verdade: soma só o que passou com o áudio tocando, com o relógio injetado (nada de contar quadros).
export type PlayClock = { readonly accumulatedMs: number; readonly playingSince: number | null };

export const EMPTY_CLOCK: PlayClock = { accumulatedMs: 0, playingSince: null };

// Avisa se está tocando agora; repetir o mesmo estado não muda nada.
export function clockSetPlaying(clock: PlayClock, playing: boolean, nowMs: number): PlayClock {
  if (playing) return clock.playingSince === null ? { ...clock, playingSince: nowMs } : clock;
  if (clock.playingSince === null) return clock;
  return { accumulatedMs: clock.accumulatedMs + Math.max(0, nowMs - clock.playingSince), playingSince: null };
}

export function clockElapsedMs(clock: PlayClock, nowMs: number): number {
  return clock.accumulatedMs + (clock.playingSince === null ? 0 : Math.max(0, nowMs - clock.playingSince));
}

// Quantas vezes o áudio chegou ao fim e quantas delas contaram escuta (a mesma regra do Praticar).
export type RepeatRun = { readonly passes: number; readonly listens: number };

export const EMPTY_RUN: RepeatRun = { passes: 0, listens: 0 };

// Só aqui se decide o fim, quando a vez termina: nunca no meio dela (D4), nem se o valor baixou depois.
export function afterPass(
  mode: RepeatMode,
  run: RepeatRun,
  counted: boolean,
  elapsedMs: number,
): { run: RepeatRun; done: boolean } {
  const next = { passes: run.passes + 1, listens: run.listens + (counted ? 1 : 0) };
  const done = mode.kind === 'times' ? next.passes >= mode.times : elapsedMs >= mode.minutes * 60_000;
  return { run: next, done };
}

// O que resta nos X minutos; `null` no modo por vezes.
export function remainingMs(mode: RepeatMode, elapsedMs: number): number | null {
  return mode.kind === 'minutes' ? Math.max(0, mode.minutes * 60_000 - elapsedMs) : null;
}

// "mm:ss" (o anel e o que resta).
export function formatClock(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const minutes = Math.floor(total / 60);
  return `${String(minutes).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function timesLabel(count: number): string {
  return `${count} ${count === 1 ? 'vez' : 'vezes'}`;
}

// A linha de estado sob o anel enquanto repete: "vez 3 de 5", "restam 14:20 · 3 vezes", "tempo acabou · termina esta vez · 7 vezes".
export function repeatStatus(mode: RepeatMode, run: RepeatRun, elapsedMs: number): string {
  if (mode.kind === 'times') return `vez ${Math.min(run.passes + 1, mode.times)} de ${mode.times}`;
  const remaining = remainingMs(mode, elapsedMs) ?? 0;
  const passes = timesLabel(run.passes);
  return remaining > 0 ? `restam ${formatClock(remaining)} · ${passes}` : `tempo acabou · termina esta vez · ${passes}`;
}

// A mensagem do fim: "Pronto: 5 de 5 vezes." ou "Pronto: 7 vezes em 15 minutos.".
export function doneMessage(mode: RepeatMode, run: RepeatRun): string {
  if (mode.kind === 'times') return `Pronto: ${mode.times} de ${mode.times} ${mode.times === 1 ? 'vez' : 'vezes'}.`;
  return `Pronto: ${timesLabel(run.passes)} em ${mode.minutes} minutos.`;
}

// "+6 escutas neste texto".
export function listensSummary(run: RepeatRun): string {
  return `+${run.listens} ${run.listens === 1 ? 'escuta' : 'escutas'} neste texto`;
}

// O botão do fim: "Ouvir mais 5 vezes", "Ouvir mais 15 minutos".
export function againLabel(mode: RepeatMode): string {
  return mode.kind === 'times'
    ? `Ouvir mais ${mode.times} ${mode.times === 1 ? 'vez' : 'vezes'}`
    : `Ouvir mais ${mode.minutes} minutos`;
}
