import { describe, expect, it } from 'vitest';
import type { WordStatus } from '../words/count';
import { type WordEvent, wordsCurve } from './words-curve';

const status = (wordId: string, to: WordStatus, day = '2027-01-10'): WordEvent => ({
  wordId,
  kind: 'status',
  to,
  baseWordId: null,
  day,
});
const group = (wordId: string, baseWordId: string, to: WordStatus, day = '2027-01-10'): WordEvent => ({
  wordId,
  kind: 'group',
  to,
  baseWordId,
  day,
});
const ungroup = (wordId: string, to: WordStatus, day = '2027-01-10'): WordEvent => ({
  wordId,
  kind: 'ungroup',
  to,
  // O evento guarda a base de onde a palavra saiu.
  baseWordId: 'antiga',
  day,
});
const last = (events: WordEvent[], members?: string[]) =>
  wordsCurve(events, '2027-01-10', members && new Set(members)).at(-1)?.known;

describe('curva de palavras conhecidas', () => {
  it('sem evento não há curva', () => {
    expect(wordsCurve([], '2027-01-10')).toEqual([]);
  });

  it('um ponto por dia, do primeiro evento até hoje, repetindo os dias sem mudança', () => {
    const events = [
      status('a', 'known', '2027-02-27'),
      status('b', 'known', '2027-03-01'),
      status('a', 'learning', '2027-03-01'),
      status('a', 'known', '2027-03-02'),
    ];
    expect(wordsCurve(events, '2027-03-03')).toEqual([
      { day: '2027-02-27', known: 1 },
      { day: '2027-02-28', known: 1 },
      { day: '2027-03-01', known: 1 },
      { day: '2027-03-02', known: 2 },
      { day: '2027-03-03', known: 2 },
    ]);
  });

  it('evento com dia depois de hoje entra em hoje', () => {
    expect(wordsCurve([status('a', 'known', '2027-01-11')], '2027-01-10')).toEqual([{ day: '2027-01-10', known: 1 }]);
    const events = [status('a', 'known', '2027-01-09'), status('b', 'known', '2027-01-11')];
    expect(wordsCurve(events, '2027-01-10')).toEqual([
      { day: '2027-01-09', known: 1 },
      { day: '2027-01-10', known: 2 },
    ]);
  });

  it('ignorada e aprendendo não contam, e voltar atrás desconta', () => {
    const events = [status('a', 'known'), status('b', 'known'), status('c', 'learning'), status('a', 'ignored')];
    expect(last(events)).toBe(1);
  });

  it('o grupo conta uma vez, e a forma que era conhecida deixa de contar por si', () => {
    const events = [status('gone', 'known'), status('go', 'known'), group('gone', 'go', 'known')];
    expect(last(events)).toBe(1);
    expect(last([...events, status('go', 'new')])).toBe(0);
  });

  it('agrupar numa base que nasce conhecida: o evento da base pode vir depois do da forma', () => {
    const events = [status('went', 'known'), group('went', 'go', 'known'), status('go', 'known')];
    expect(last(events)).toBe(1);
  });

  it('a base leva as formas para outra base', () => {
    const events = [
      status('a', 'known'),
      group('b', 'a', 'known'),
      status('c', 'learning'),
      group('a', 'c', 'learning'),
      group('b', 'c', 'learning'),
    ];
    expect(last(events)).toBe(0);
    expect(last([...events, status('c', 'known')])).toBe(1);
  });

  it('separada, a forma conta sozinha com o status que espelhava', () => {
    const events = [status('go', 'known'), group('went', 'go', 'known'), ungroup('went', 'known')];
    expect(last(events)).toBe(2);
    expect(last([...events, status('go', 'new')])).toBe(1);
  });

  it('com tag, só as palavras dela; a base de uma delas conta mesmo fora do texto', () => {
    const events = [status('go', 'known'), status('out', 'known'), group('went', 'go', 'known')];
    expect(last(events, ['went'])).toBe(1);
    expect(last(events, ['out'])).toBe(1);
    expect(last(events, [])).toBe(0);
    // Separada de novo, a base que está fora já não conta.
    expect(last([...events, ungroup('went', 'known')], ['went'])).toBe(1);
    expect(last([...events, ungroup('went', 'new')], ['went'])).toBe(0);
  });

  it('duas formas da tag na mesma base contam uma vez', () => {
    const events = [status('go', 'known'), group('went', 'go', 'known'), group('gone', 'go', 'known')];
    expect(last(events, ['went', 'gone'])).toBe(1);
  });
});
