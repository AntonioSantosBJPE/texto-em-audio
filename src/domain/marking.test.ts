import { describe, expect, it } from 'vitest';
import {
  adjustEnd,
  adjustStart,
  closeAtLimit,
  currentGap,
  findTimingProblem,
  isStartAdjustable,
  markedCount,
  markNext,
  missingCount,
  restart,
  type Timed,
  undoMark,
} from './marking';

const DURATION = 10_000;
const blank = (count: number): Timed[] => Array.from({ length: count }, () => ({ startMs: null, endMs: null }));
// "0-1000" marcada; "-" sem tempo.
const make = (...spec: (string | null)[]): Timed[] =>
  spec.map((item) => {
    if (item === null) return { startMs: null, endMs: null };
    const [start, end] = item.split('-').map(Number);
    return { startMs: start ?? null, endMs: end ?? null };
  });
const times = (sentences: readonly Timed[]) =>
  sentences.map((s) => (s.startMs === null ? null : `${s.startMs}-${s.endMs}`));
const empty = { startMs: null, endMs: null };
const tap = (positionMs: number, extra: { offsetMs?: number; rate?: number } = {}) => ({
  positionMs,
  offsetMs: extra.offsetMs ?? 0,
  rate: extra.rate ?? 1,
  durationMs: DURATION,
});

describe('C-01: marcar', () => {
  it('marca o fim da frase atual em posição menos o desconto, a 1×', () => {
    const result = markNext(blank(3), [], tap(2150, { offsetMs: 150 }));
    expect(times(result.sentences)).toEqual(['0-2000', null, null]);
    expect(result).toMatchObject({ changed: true, closed: false, index: 0, undo: [0] });
  });

  it('a 0,75× o desconto vale 0,75 do valor: o áudio anda menos no atraso do dedo', () => {
    const slow = markNext(blank(3), [], tap(2150, { offsetMs: 200, rate: 0.75 }));
    expect(slow.sentences[0]?.endMs).toBe(2000);
    const normal = markNext(blank(3), [], tap(2150, { offsetMs: 200, rate: 1 }));
    expect(normal.sentences[0]?.endMs).toBe(1950);
  });

  it('arredonda para ms inteiros', () => {
    const result = markNext(blank(3), [], tap(2000, { offsetMs: 150, rate: 0.75 }));
    expect(result.sentences[0]?.endMs).toBe(1888);
  });

  it('a próxima frase começa onde a anterior terminou', () => {
    const first = markNext(blank(3), [], tap(2000));
    const second = markNext(first.sentences, first.undo, tap(3500));
    expect(times(second.sentences)).toEqual(['0-2000', '2000-3500', null]);
    expect(second.undo).toEqual([0, 1]);
  });

  it('toque a menos de 0,2 s do início da frase não faz nada (segura o toque duplo)', () => {
    const first = markNext(blank(3), [], tap(2000));
    const double = markNext(first.sentences, first.undo, tap(2199));
    expect(double.changed).toBe(false);
    expect(times(double.sentences)).toEqual(['0-2000', null, null]);
    expect(double.undo).toEqual([0]);
    expect(markNext(first.sentences, first.undo, tap(2200)).changed).toBe(true);
  });

  it('toque com desconto que cai antes do mínimo não faz nada', () => {
    expect(markNext(blank(2), [], tap(300, { offsetMs: 150, rate: 1 })).changed).toBe(false);
  });

  it('não deixa a última frase do buraco sem espaço para existir', () => {
    // Duração 10 000, duas frases sem tempo: a primeira pode acabar no máximo em 9 800.
    expect(markNext(blank(2), [], tap(9801)).changed).toBe(false);
    expect(markNext(blank(2), [], tap(9800)).changed).toBe(true);
    // Três frases: a primeira acaba em 9 600 no máximo.
    expect(markNext(blank(3), [], tap(9601)).changed).toBe(false);
    expect(markNext(blank(3), [], tap(9600)).changed).toBe(true);
  });

  it('a última frase do buraco termina no toque, não no limite (corta a vinheta do fim)', () => {
    const first = markNext(blank(2), [], tap(4000));
    const last = markNext(first.sentences, first.undo, tap(7000));
    expect(times(last.sentences)).toEqual(['0-4000', '4000-7000']);
    expect(last.closed).toBe(true);
    expect(markNext(last.sentences, last.undo, tap(9000)).changed).toBe(false);
  });

  it('a última frase com toque depois do limite fica limitada ao limite', () => {
    const first = markNext(blank(2), [], tap(4000));
    const last = markNext(first.sentences, first.undo, tap(DURATION + 500));
    expect(times(last.sentences)).toEqual(['0-4000', `4000-${DURATION}`]);
  });

  it('a última frase não fecha se o buraco restante tem menos de 0,2 s', () => {
    const sentences = make('0-9900', null);
    expect(markNext(sentences, [0], tap(9950)).changed).toBe(false);
  });
});

describe('C-01: buracos', () => {
  it('buraco no meio: a última frase fecha no toque, até o início da próxima marcada', () => {
    const sentences = make('0-1000', null, null, '5000-6000');
    expect(currentGap(sentences, DURATION)).toEqual({ first: 1, last: 2, fromMs: 1000, toMs: 5000 });
    const first = markNext(sentences, [], tap(2500));
    expect(times(first.sentences)).toEqual(['0-1000', '1000-2500', null, '5000-6000']);
    expect(first.closed).toBe(false);
    const second = markNext(first.sentences, first.undo, tap(3000));
    expect(times(second.sentences)).toEqual(['0-1000', '1000-2500', '2500-3000', '5000-6000']);
    expect(second.closed).toBe(true);
  });

  it('buraco no meio: a última frase termina no toque e o espaço até a próxima é aceito e ajustável', () => {
    const sentences = make('0-1000', null, '5000-6000');
    const result = markNext(sentences, [], tap(3000));
    expect(times(result.sentences)).toEqual(['0-1000', '1000-3000', '5000-6000']);
    expect(result.closed).toBe(true);
    expect(findTimingProblem(result.sentences, DURATION)).toBeNull();
    expect(isStartAdjustable(result.sentences, 2)).toBe(true);
    expect(adjustStart(result.sentences, 2, -500).changed).toBe(true);
  });

  it('no meio, o toque não passa do limite menos o espaço das que faltam', () => {
    const sentences = make('0-1000', null, null, '5000-6000');
    expect(markNext(sentences, [], tap(4801)).changed).toBe(false);
    expect(markNext(sentences, [], tap(4800)).changed).toBe(true);
  });

  it('buraco no começo: a primeira frase começa em 0 e termina no toque', () => {
    const sentences = make(null, '3000-4000');
    const result = markNext(sentences, [], tap(1000));
    expect(times(result.sentences)).toEqual(['0-1000', '3000-4000']);
    expect(result.closed).toBe(true);
  });

  it('vários buracos: a atual é sempre a primeira sem tempo', () => {
    const sentences = make('0-1000', null, '2000-3000', null, null);
    expect(currentGap(sentences, DURATION)).toEqual({ first: 1, last: 1, fromMs: 1000, toMs: 2000 });
    const afterFirst = markNext(sentences, [], tap(1500));
    expect(afterFirst.closed).toBe(true);
    expect(times(afterFirst.sentences)).toEqual(['0-1000', '1000-1500', '2000-3000', null, null]);
    expect(currentGap(afterFirst.sentences, DURATION)).toEqual({ first: 3, last: 4, fromMs: 3000, toMs: DURATION });
    const next = markNext(afterFirst.sentences, afterFirst.undo, tap(5000));
    expect(times(next.sentences)).toEqual(['0-1000', '1000-1500', '2000-3000', '3000-5000', null]);
  });

  it('tudo marcado: não há frase atual e marcar não faz nada', () => {
    const sentences = make('0-1000', '1000-2000');
    expect(currentGap(sentences, DURATION)).toBeNull();
    expect(markNext(sentences, [], tap(5000)).changed).toBe(false);
    expect(closeAtLimit(sentences, [], DURATION).changed).toBe(false);
  });
});

describe('C-01: fechar ao chegar ao limite e "faltam N"', () => {
  it('com só a última frase faltando, fecha sozinha no limite do áudio', () => {
    const result = closeAtLimit(make('0-4000', null), [0], DURATION);
    expect(times(result.sentences)).toEqual(['0-4000', `4000-${DURATION}`]);
    expect(result).toMatchObject({ changed: true, closed: true, undo: [0, 1] });
  });

  it('fecha no início da marcada seguinte quando o buraco é no meio', () => {
    const result = closeAtLimit(make('0-1000', null, '3000-4000'), [], DURATION);
    expect(times(result.sentences)).toEqual(['0-1000', '1000-3000', '3000-4000']);
  });

  it('fecha com buraco de exatamente 0,2 s e não fecha com 0,199 s', () => {
    expect(times(closeAtLimit(make('0-9800', null), [0], DURATION).sentences)).toEqual(['0-9800', '9800-10000']);
    expect(closeAtLimit(make('0-9801', null), [0], DURATION).changed).toBe(false);
  });

  it('faltando duas ou mais, nada é inventado', () => {
    const sentences = make('0-1000', null, null);
    const result = closeAtLimit(sentences, [0], DURATION);
    expect(result.changed).toBe(false);
    expect(times(result.sentences)).toEqual(['0-1000', null, null]);
    expect(missingCount(sentences)).toBe(2);
    expect(markedCount(sentences)).toBe(1);
  });
});

describe('C-01: desfazer e recomeçar', () => {
  it('desfaz a última marca desta sessão e volta ao início daquela frase', () => {
    const a = markNext(blank(3), [], tap(2000));
    const b = markNext(a.sentences, a.undo, tap(3500));
    const undone = undoMark(b.sentences, b.undo, DURATION);
    expect(times(undone?.sentences ?? [])).toEqual(['0-2000', null, null]);
    expect(undone?.sentences[1]).toEqual(empty);
    expect(undone).toMatchObject({ index: 1, seekMs: 2000, undo: [0] });
  });

  it('repetir desfaz as anteriores, até o começo', () => {
    const a = markNext(blank(3), [], tap(2000));
    const b = markNext(a.sentences, a.undo, tap(3500));
    const first = undoMark(b.sentences, b.undo, DURATION);
    const second = undoMark(first?.sentences ?? [], first?.undo ?? [], DURATION);
    expect(times(second?.sentences ?? [])).toEqual([null, null, null]);
    expect(second?.sentences).toEqual([empty, empty, empty]);
    expect(second).toMatchObject({ index: 0, seekMs: 0, undo: [] });
    expect(undoMark(second?.sentences ?? [], second?.undo ?? [], DURATION)).toBeNull();
  });

  it('desfaz a frase que fechou sozinha no fim', () => {
    const closed = closeAtLimit(make('0-4000', null), [0], DURATION);
    const undone = undoMark(closed.sentences, closed.undo, DURATION);
    expect(times(undone?.sentences ?? [])).toEqual(['0-4000', null]);
    expect(undone?.seekMs).toBe(4000);
  });

  it('sem marca feita agora, apaga a da última frase marcada, e a atual passa a ser a primeira sem tempo', () => {
    const undone = undoMark(make('0-1000', null, '2000-3000', '3000-4000'), [], DURATION);
    expect(times(undone?.sentences ?? [])).toEqual(['0-1000', null, '2000-3000', null]);
    expect(undone?.sentences[3]).toEqual(empty);
    expect(undone).toMatchObject({ index: 1, seekMs: 1000 });
  });

  it('ignora da pilha o que já não está marcado', () => {
    const undone = undoMark(make('0-1000', null), [0, 1], DURATION);
    expect(undone?.sentences).toEqual([empty, empty]);
    expect(undone?.undo).toEqual([]);
  });

  it('nada marcado: nada a desfazer', () => {
    expect(undoMark(blank(2), [], DURATION)).toBeNull();
  });

  it('recomeçar apaga todos os tempos', () => {
    expect(restart(make('0-1000', '1000-2000', null))).toEqual([empty, empty, empty]);
  });
});

describe('C-01: ajuste do fim nos limites', () => {
  const sentences = make('0-1000', '1000-2000', '2000-3000');

  it('empurra o início da seguinte quando estão encostadas', () => {
    const result = adjustEnd(sentences, 0, 100, DURATION);
    expect(times(result.sentences)).toEqual(['0-1100', '1100-2000', '2000-3000']);
    expect(result.changed).toBe(true);
    expect(times(adjustEnd(sentences, 0, -100, DURATION).sentences)).toEqual(['0-900', '900-2000', '2000-3000']);
  });

  it('a frase não fica com menos de 0,2 s, nem a vizinha empurrada', () => {
    expect(adjustEnd(sentences, 0, -800, DURATION).changed).toBe(true);
    expect(adjustEnd(sentences, 0, -801, DURATION).changed).toBe(false);
    expect(adjustEnd(sentences, 0, 800, DURATION).changed).toBe(true);
    expect(adjustEnd(sentences, 0, 801, DURATION).changed).toBe(false);
  });

  it('não ultrapassa o início da seguinte quando há espaço entre elas', () => {
    const spaced = make('0-1000', '1500-2500');
    expect(times(adjustEnd(spaced, 0, 500, DURATION).sentences)).toEqual(['0-1500', '1500-2500']);
    expect(adjustEnd(spaced, 0, 501, DURATION).changed).toBe(false);
    expect(adjustEnd(spaced, 0, 600, DURATION).changed).toBe(false);
  });

  it('a última frase acaba no máximo na duração', () => {
    const last = make('0-9900');
    expect(adjustEnd(last, 0, 100, DURATION).changed).toBe(true);
    expect(adjustEnd(last, 0, 200, DURATION).changed).toBe(false);
  });

  it('deixa o mínimo para as frases sem tempo que vêm depois', () => {
    const withHole = make('0-1000', null, null, '3000-4000');
    expect(adjustEnd(withHole, 0, 1600, DURATION).changed).toBe(true);
    expect(adjustEnd(withHole, 0, 1601, DURATION).changed).toBe(false);
  });

  it('frase sem tempo não se ajusta', () => {
    expect(adjustEnd(make(null), 0, 100, DURATION).changed).toBe(false);
    expect(adjustEnd(sentences, 9, 100, DURATION).changed).toBe(false);
  });
});

describe('C-01: ajuste do início nos limites', () => {
  it('só a primeira frase e a que vem depois de um espaço têm início ajustável', () => {
    const sentences = make('500-1000', '1000-2000', null, '3000-4000', '4500-5000');
    expect(sentences.map((_, index) => isStartAdjustable(sentences, index))).toEqual([true, false, false, true, true]);
  });

  it('a primeira frase pula uma introdução, de 0 até 0,2 s antes do fim', () => {
    const sentences = make('0-1000', '1000-2000');
    expect(times(adjustStart(sentences, 0, 800).sentences)).toEqual(['800-1000', '1000-2000']);
    expect(adjustStart(sentences, 0, 801).changed).toBe(false);
    expect(adjustStart(sentences, 0, -100).changed).toBe(false);
  });

  it('depois de um espaço, não passa do fim da marcada anterior mais o mínimo das sem tempo', () => {
    const sentences = make('0-1000', null, '3000-4000');
    expect(adjustStart(sentences, 2, -1800).changed).toBe(true);
    expect(adjustStart(sentences, 2, -1801).changed).toBe(false);
  });

  it('encostado na anterior não se ajusta', () => {
    expect(adjustStart(make('0-1000', '1000-2000'), 1, 100).changed).toBe(false);
  });
});

describe('C-04: tempo que o servidor recusa', () => {
  const t = (...spec: (string | null)[]) => make(...spec);
  it('aceita sem tempo, pela metade da lista e tudo marcado', () => {
    expect(findTimingProblem(t(null, null))).toBeNull();
    expect(findTimingProblem(t('0-1000', null, '2000-3000'))).toBeNull();
    expect(findTimingProblem(t('0-1000', '1000-2000'), 2000)).toBeNull();
  });
  it('recusa um tempo só, fora de ordem, sobreposto e além da duração', () => {
    expect(findTimingProblem([{ startMs: 0, endMs: null }])).toBe('half');
    expect(findTimingProblem([{ startMs: null, endMs: 10 }])).toBe('half');
    expect(findTimingProblem(t('500-500'))).toBe('order');
    expect(findTimingProblem(t('500-400'))).toBe('order');
    expect(findTimingProblem([{ startMs: -1, endMs: 5 }])).toBe('order');
    expect(findTimingProblem(t('0-1000', '999-2000'))).toBe('overlap');
    expect(findTimingProblem(t('1000-2000', '0-500'))).toBe('overlap');
    expect(findTimingProblem(t('0-1000', '1000-2001'), 2000)).toBe('duration');
  });
});
