import { describe, expect, it } from 'vitest';
import {
  advanceClock,
  applyClockEvent,
  type ClockEvent,
  type ClockState,
  type ClosedSession,
  createClock,
  INTERACTION_CAP_MS,
  isConsistentSession,
  isRecordableSession,
  readClock,
  SESSION_GAP_MS,
  studySessionMode,
} from './study-clock';

const S = 1000;
const MIN = 60_000;
const T0 = 1_000_000;

type Run = { state: ClockState; closed: ClosedSession[] };

function start(init: { visible?: boolean; playing?: boolean } = {}): Run {
  return {
    state: createClock({ atMs: T0, visible: init.visible ?? true, playing: init.playing ?? false }),
    closed: [],
  };
}

function apply(run: Run, event: ClockEvent): Run {
  const step = applyClockEvent(run.state, event);
  return { state: step.state, closed: step.closed ? [...run.closed, step.closed] : run.closed };
}

function advance(run: Run, toMs: number): Run {
  const step = advanceClock(run.state, toMs);
  return { state: step.state, closed: step.closed ? [...run.closed, step.closed] : run.closed };
}

function seconds(run: Run, atMs: number): number {
  return readClock(advanceClock(run.state, atMs).state).activeSeconds;
}

// pulso de 1 em 1 s, como o motor faz enquanto toca
function playFor(run: Run, fromMs: number, durationMs: number): Run {
  let r = apply(run, { kind: 'audio', atMs: fromMs, playing: true });
  for (let t = fromMs + S; t <= fromMs + durationMs; t += S) r = apply(r, { kind: 'pulse', atMs: t });
  return r;
}

describe('C-01: relógio do tempo de estudo', () => {
  it('áudio com pulsos conta todo o tempo tocado', () => {
    const r = playFor(start(), T0, 40 * S);
    expect(seconds(r, T0 + 40 * S)).toBe(40);
  });

  it('áudio tocando com a aba escondida conta (Dominar com a tela apagada)', () => {
    let r = apply(start(), { kind: 'audio', atMs: T0, playing: true });
    r = apply(r, { kind: 'visibility', atMs: T0 + 2 * S, visible: false });
    for (let t = T0 + 3 * S; t <= T0 + 20 * S; t += S) r = apply(r, { kind: 'pulse', atMs: t });
    expect(seconds(r, T0 + 20 * S)).toBe(20);
  });

  it('parado e visível, conta até 3 min depois da última interação, e nem 1 ms a mais', () => {
    const r = apply(start(), { kind: 'interact', atMs: T0 });
    expect(seconds(r, T0 + INTERACTION_CAP_MS)).toBe(180);
    expect(seconds(r, T0 + INTERACTION_CAP_MS + 1)).toBe(180);
    expect(readClock(advanceClock(r.state, T0 + 10 * MIN).state).activeSeconds).toBe(180);
  });

  it('antes dos 3 min o tempo corre junto com o relógio', () => {
    const r = apply(start(), { kind: 'interact', atMs: T0 });
    expect(seconds(r, T0 + 90 * S)).toBe(90);
  });

  it('nova interação estende o teto', () => {
    let r = apply(start(), { kind: 'interact', atMs: T0 });
    r = apply(r, { kind: 'interact', atMs: T0 + 2 * MIN });
    expect(seconds(r, T0 + 5 * MIN)).toBe(300);
    expect(seconds(r, T0 + 9 * MIN)).toBe(300);
  });

  it('sem nenhuma interação nem áudio não conta nada', () => {
    expect(seconds(start(), T0 + 10 * MIN)).toBe(0);
  });

  it('escondida sem áudio para na hora, sem esperar os 3 min', () => {
    let r = apply(start(), { kind: 'interact', atMs: T0 });
    r = apply(r, { kind: 'visibility', atMs: T0 + 10 * S, visible: false });
    expect(seconds(r, T0 + 2 * MIN)).toBe(10);
  });

  it('mostrar a aba de novo não é interação: só volta o que sobrou dos 3 min', () => {
    let r = apply(start(), { kind: 'interact', atMs: T0 });
    r = apply(r, { kind: 'visibility', atMs: T0 + 10 * S, visible: false });
    r = apply(r, { kind: 'visibility', atMs: T0 + 60 * S, visible: true });
    // 10 s antes de esconder + de 60 s a 180 s depois de mostrar
    expect(seconds(r, T0 + 90 * S)).toBe(10 + 30);
    expect(seconds(r, T0 + 10 * MIN)).toBe(10 + 120);
  });

  it('o áudio que para de dar pulso deixa de contar depois de 5 s', () => {
    let r = apply(start(), { kind: 'audio', atMs: T0, playing: true });
    r = apply(r, { kind: 'pulse', atMs: T0 + S });
    expect(seconds(r, T0 + 6 * S)).toBe(6);
    expect(seconds(r, T0 + 60 * S)).toBe(6);
  });

  it('pausar o áudio para de contar na hora', () => {
    const r = apply(playFor(start(), T0, 10 * S), { kind: 'audio', atMs: T0 + 10 * S, playing: false });
    expect(seconds(r, T0 + MIN)).toBe(10);
  });

  it('áudio já tocando na montagem conta a partir dela', () => {
    const r = start({ playing: true });
    expect(seconds(r, T0 + 4 * S)).toBe(4);
  });

  it('áudio e interação ao mesmo tempo não contam em dobro', () => {
    let r = apply(start(), { kind: 'interact', atMs: T0 });
    r = playFor(r, T0, 30 * S);
    expect(seconds(r, T0 + 30 * S)).toBe(30);
  });

  it('o relógio do aparelho que volta nunca soma tempo negativo nem perde o já contado', () => {
    let r = apply(start(), { kind: 'interact', atMs: T0 });
    r = advance(r, T0 + 20 * S);
    r = advance(r, T0 + 5 * S);
    expect(readClock(r.state).activeSeconds).toBe(20);
    r = apply(r, { kind: 'interact', atMs: T0 + 2 * S });
    expect(seconds(r, T0 + 21 * S)).toBe(21);
  });

  it('o início e o último instante ativo saem em horários do relógio', () => {
    let r = apply(start(), { kind: 'interact', atMs: T0 + 5 * S });
    r = advance(r, T0 + 15 * S);
    expect(readClock(r.state)).toEqual({ startedAtMs: T0 + 5 * S, lastActiveAtMs: T0 + 15 * S, activeSeconds: 10 });
  });

  it('antes de qualquer instante ativo não há início nem fim', () => {
    expect(readClock(start().state)).toEqual({ startedAtMs: null, lastActiveAtMs: null, activeSeconds: 0 });
  });

  it('os segundos saem inteiros, para baixo', () => {
    const r = apply(start(), { kind: 'interact', atMs: T0 });
    expect(seconds(r, T0 + 1999)).toBe(1);
  });

  describe('quebra de sessão aos 30 min', () => {
    it('30 min depois do último instante ativo fecha a sessão, com o fim no último instante ativo', () => {
      let r = apply(start(), { kind: 'interact', atMs: T0 });
      const lastActive = T0 + INTERACTION_CAP_MS;
      r = advance(r, lastActive + SESSION_GAP_MS);
      expect(r.closed).toEqual([{ startedAtMs: T0, lastActiveAtMs: lastActive, activeSeconds: 180 }]);
      expect(readClock(r.state)).toEqual({ startedAtMs: null, lastActiveAtMs: null, activeSeconds: 0 });
    });

    it('29 min 59 s não fecha', () => {
      let r = apply(start(), { kind: 'interact', atMs: T0 });
      r = advance(r, T0 + INTERACTION_CAP_MS + SESSION_GAP_MS - 1);
      expect(r.closed).toEqual([]);
      expect(readClock(r.state).activeSeconds).toBe(180);
    });

    it('a interação que chega depois da quebra abre a sessão seguinte, sem herdar segundos', () => {
      let r = apply(start(), { kind: 'interact', atMs: T0 });
      const later = T0 + 2 * 60 * MIN;
      r = apply(r, { kind: 'interact', atMs: later });
      expect(r.closed).toHaveLength(1);
      expect(seconds(r, later + 10 * S)).toBe(10);
      expect(readClock(advanceClock(r.state, later + 10 * S).state).startedAtMs).toBe(later);
    });

    it('sem nenhum instante ativo não há o que fechar', () => {
      const r = advance(start(), T0 + 5 * 60 * MIN);
      expect(r.closed).toEqual([]);
    });

    it('áudio que dormiu "tocando" não soma a noite: conta 5 s do último pulso e quebra', () => {
      let r = playFor(start(), T0, 10 * S);
      r = advance(r, T0 + 8 * 60 * MIN);
      expect(r.closed).toEqual([{ startedAtMs: T0, lastActiveAtMs: T0 + 15 * S, activeSeconds: 15 }]);
    });
  });
});

describe('C-05: limiar de 30 s', () => {
  it.each(['unravel', 'practice', 'master'] as const)('%s: 29 s não grava e 30 s grava', (mode) => {
    expect(isRecordableSession(29, mode)).toBe(false);
    expect(isRecordableSession(30, mode)).toBe(true);
    expect(isRecordableSession(0, mode)).toBe(false);
  });

  it('playlist: o piso é de 5 s (spec 1.10, decisão 1)', () => {
    expect(isRecordableSession(4, 'playlist')).toBe(false);
    expect(isRecordableSession(5, 'playlist')).toBe(true);
  });
});

describe('isConsistentSession (entrada da batida)', () => {
  it('aceita o tempo que cabe e 1 s de folga', () => {
    expect(isConsistentSession({ startedAtMs: 0, endedAtMs: 60_000, activeSeconds: 60 })).toBe(true);
    expect(isConsistentSession({ startedAtMs: 0, endedAtMs: 60_000, activeSeconds: 61 })).toBe(true);
    expect(isConsistentSession({ startedAtMs: 0, endedAtMs: 60_000, activeSeconds: 62 })).toBe(false);
  });

  it('arredonda o intervalo para cima', () => {
    expect(isConsistentSession({ startedAtMs: 0, endedAtMs: 59_001, activeSeconds: 61 })).toBe(true);
    expect(isConsistentSession({ startedAtMs: 0, endedAtMs: 59_001, activeSeconds: 62 })).toBe(false);
  });

  it('recusa fim antes do início e segundos negativos', () => {
    expect(isConsistentSession({ startedAtMs: 10, endedAtMs: 9, activeSeconds: 0 })).toBe(false);
    expect(isConsistentSession({ startedAtMs: 0, endedAtMs: 5000, activeSeconds: -1 })).toBe(false);
  });

  it('início igual ao fim com 0 e 1 s', () => {
    expect(isConsistentSession({ startedAtMs: 5, endedAtMs: 5, activeSeconds: 0 })).toBe(true);
    expect(isConsistentSession({ startedAtMs: 5, endedAtMs: 5, activeSeconds: 1 })).toBe(true);
    expect(isConsistentSession({ startedAtMs: 5, endedAtMs: 5, activeSeconds: 2 })).toBe(false);
  });
});

describe('studySessionMode', () => {
  it('o dominar do domínio vira master no banco', () => {
    expect(studySessionMode('unravel')).toBe('unravel');
    expect(studySessionMode('practice')).toBe('practice');
    expect(studySessionMode('dominate')).toBe('master');
  });
});
