import { describe, expect, it } from 'vitest';
import {
  afterPass,
  againLabel,
  clockElapsedMs,
  clockSetPlaying,
  defaultRepeatMode,
  doneMessage,
  EMPTY_CLOCK,
  EMPTY_RUN,
  formatClock,
  listensSummary,
  type RepeatMode,
  remainingMs,
  repeatModeFromSearch,
  repeatSearchOf,
  repeatStatus,
  steppedRepeat,
} from './repeat';

const times = (n: number): RepeatMode => ({ kind: 'times', times: n });
const minutes = (n: number): RepeatMode => ({ kind: 'minutes', minutes: n });

describe('C-09: limites e busca', () => {
  it('sem parâmetro é N = 5; valores válidos entram como vieram', () => {
    expect(repeatModeFromSearch({})).toEqual(times(5));
    expect(repeatModeFromSearch({ repetir: 1 })).toEqual(times(1));
    expect(repeatModeFromSearch({ repetir: 20 })).toEqual(times(20));
    expect(repeatModeFromSearch({ minutos: 5 })).toEqual(minutes(5));
    expect(repeatModeFromSearch({ minutos: 60 })).toEqual(minutes(60));
    expect(repeatModeFromSearch({ minutos: 35 })).toEqual(minutes(35));
  });

  it('valor fora do limite, fora do passo ou de outro tipo cai no padrão', () => {
    for (const repetir of [0, 21, -3, 2.5, Number.NaN, '7' as unknown as number]) {
      expect(repeatModeFromSearch({ repetir }), `repetir=${String(repetir)}`).toEqual(times(5));
    }
    for (const minutos of [0, 4, 7, 61, 65, 12.5, -5, Number.NaN, '10' as unknown as number]) {
      expect(repeatModeFromSearch({ minutos }), `minutos=${String(minutos)}`).toEqual(times(5));
    }
  });

  it('os dois juntos: `repetir` válido ganha; inválido deixa `minutos` válido valer', () => {
    expect(repeatModeFromSearch({ repetir: 3, minutos: 30 })).toEqual(times(3));
    expect(repeatModeFromSearch({ repetir: 99, minutos: 30 })).toEqual(minutes(30));
    expect(repeatModeFromSearch({ repetir: 99, minutos: 7 })).toEqual(times(5));
  });

  it('a URL canônica: N = 5 sem parâmetro, N ≠ 5 em `repetir`, X sempre em `minutos`', () => {
    expect(repeatSearchOf(times(5))).toEqual({ repetir: undefined, minutos: undefined });
    expect(repeatSearchOf(times(2))).toEqual({ repetir: 2, minutos: undefined });
    expect(repeatSearchOf(minutes(15))).toEqual({ repetir: undefined, minutos: 15 });
    for (const mode of [times(1), times(5), times(20), minutes(5), minutes(15), minutes(60)]) {
      expect(repeatModeFromSearch(repeatSearchOf(mode))).toEqual(mode);
    }
  });

  it('o padrão de cada tipo', () => {
    expect(defaultRepeatMode('times')).toEqual(times(5));
    expect(defaultRepeatMode('minutes')).toEqual(minutes(15));
  });
});

describe('C-09: passo do − e do +', () => {
  it('as vezes andam de um em um e param em 1 e 20', () => {
    expect(steppedRepeat(times(5), 1)).toEqual(times(6));
    expect(steppedRepeat(times(5), -1)).toEqual(times(4));
    expect(steppedRepeat(times(1), -1)).toEqual(times(1));
    expect(steppedRepeat(times(20), 1)).toEqual(times(20));
    expect(steppedRepeat(times(19), 1)).toEqual(times(20));
  });

  it('os minutos andam de cinco em cinco e param em 5 e 60', () => {
    expect(steppedRepeat(minutes(15), 1)).toEqual(minutes(20));
    expect(steppedRepeat(minutes(15), -1)).toEqual(minutes(10));
    expect(steppedRepeat(minutes(5), -1)).toEqual(minutes(5));
    expect(steppedRepeat(minutes(60), 1)).toEqual(minutes(60));
    expect(steppedRepeat(minutes(55), 1)).toEqual(minutes(60));
  });
});

describe('C-09: relógio só com o áudio tocando', () => {
  it('soma só os trechos tocando; pausar congela', () => {
    let clock = EMPTY_CLOCK;
    expect(clockElapsedMs(clock, 5000)).toBe(0);
    clock = clockSetPlaying(clock, true, 1000);
    expect(clockElapsedMs(clock, 4000)).toBe(3000);
    clock = clockSetPlaying(clock, false, 4000);
    expect(clockElapsedMs(clock, 60_000)).toBe(3000);
    clock = clockSetPlaying(clock, true, 70_000);
    expect(clockElapsedMs(clock, 72_000)).toBe(5000);
  });

  it('avisar duas vezes o mesmo estado não muda o tempo', () => {
    let clock = clockSetPlaying(EMPTY_CLOCK, true, 1000);
    clock = clockSetPlaying(clock, true, 9000);
    expect(clockElapsedMs(clock, 11_000)).toBe(10_000);
    clock = clockSetPlaying(clock, false, 11_000);
    clock = clockSetPlaying(clock, false, 50_000);
    expect(clockElapsedMs(clock, 99_000)).toBe(10_000);
  });

  it('relógio que anda para trás não desconta tempo', () => {
    const clock = clockSetPlaying(EMPTY_CLOCK, true, 5000);
    expect(clockElapsedMs(clock, 4000)).toBe(0);
    expect(clockElapsedMs(clockSetPlaying(clock, false, 3000), 9000)).toBe(0);
  });
});

describe('C-09: fim da vez', () => {
  it('N: cada chegada ao fim soma a vez; para exatamente ao completar N', () => {
    let run = EMPTY_RUN;
    for (let pass = 1; pass <= 3; pass += 1) {
      const result = afterPass(times(3), run, true, 0);
      run = result.run;
      expect(run.passes).toBe(pass);
      expect(result.done).toBe(pass === 3);
    }
  });

  it('a escuta só soma quando a vez contou; pular conta a vez sem escuta', () => {
    const skipped = afterPass(times(5), EMPTY_RUN, false, 0);
    expect(skipped.run).toEqual({ passes: 1, listens: 0 });
    const counted = afterPass(times(5), skipped.run, true, 0);
    expect(counted.run).toEqual({ passes: 2, listens: 1 });
  });

  it('N = 1 acaba na primeira vez', () => {
    expect(afterPass(times(1), EMPTY_RUN, true, 0).done).toBe(true);
  });

  it('baixar N abaixo do que já foi acaba no fim da vez, não antes', () => {
    const run = { passes: 5, listens: 5 };
    expect(afterPass(times(3), run, true, 0).done).toBe(true);
  });

  it('X: só acaba quando a vez termina e o tempo tocado já chegou nos minutos', () => {
    const limit = 5 * 60_000;
    expect(afterPass(minutes(5), EMPTY_RUN, true, limit - 1).done).toBe(false);
    expect(afterPass(minutes(5), EMPTY_RUN, true, limit).done).toBe(true);
    expect(afterPass(minutes(5), EMPTY_RUN, true, limit + 20_000).done).toBe(true);
  });

  it('X: o número de vezes não decide o fim', () => {
    expect(afterPass(minutes(5), { passes: 40, listens: 40 }, true, 1000).done).toBe(false);
  });
});

describe('C-09: textos de estado', () => {
  it('o que resta nos X minutos; sem valor nas vezes', () => {
    expect(remainingMs(minutes(15), 60_000)).toBe(14 * 60_000);
    expect(remainingMs(minutes(5), 10 * 60_000)).toBe(0);
    expect(remainingMs(times(5), 60_000)).toBeNull();
  });

  it('mm:ss', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(14 * 60_000 + 20_000 + 999)).toBe('14:20');
    expect(formatClock(-5)).toBe('00:00');
    expect(formatClock(61 * 60_000)).toBe('61:00');
  });

  it('a linha de estado: vez, restam e tempo acabou', () => {
    expect(repeatStatus(times(5), { passes: 2, listens: 2 }, 0)).toBe('vez 3 de 5');
    expect(repeatStatus(times(3), { passes: 5, listens: 5 }, 0)).toBe('vez 3 de 3');
    expect(repeatStatus(minutes(15), { passes: 3, listens: 3 }, 40_000)).toBe('restam 14:20 · 3 vezes');
    expect(repeatStatus(minutes(15), { passes: 1, listens: 1 }, 0)).toBe('restam 15:00 · 1 vez');
    expect(repeatStatus(minutes(5), { passes: 7, listens: 7 }, 5 * 60_000)).toBe(
      'tempo acabou · termina esta vez · 7 vezes',
    );
  });

  it('o fim: mensagem, escutas e botão, com o singular', () => {
    expect(doneMessage(times(5), { passes: 5, listens: 5 })).toBe('Pronto: 5 de 5 vezes.');
    expect(doneMessage(times(1), { passes: 1, listens: 1 })).toBe('Pronto: 1 de 1 vez.');
    expect(doneMessage(minutes(15), { passes: 7, listens: 6 })).toBe('Pronto: 7 vezes em 15 minutos.');
    expect(doneMessage(minutes(5), { passes: 1, listens: 1 })).toBe('Pronto: 1 vez em 5 minutos.');
    expect(listensSummary({ passes: 7, listens: 6 })).toBe('+6 escutas neste texto');
    expect(listensSummary({ passes: 1, listens: 1 })).toBe('+1 escuta neste texto');
    expect(againLabel(times(2))).toBe('Ouvir mais 2 vezes');
    expect(againLabel(times(1))).toBe('Ouvir mais 1 vez');
    expect(againLabel(minutes(15))).toBe('Ouvir mais 15 minutos');
  });
});
