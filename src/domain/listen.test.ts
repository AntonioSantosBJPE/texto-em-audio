import { describe, expect, it } from 'vitest';
import { addPlayedSpan, coveredMs, EMPTY_PASS, type ListenPass, type PlayedSpan, passCounts } from './listen';

const DURATION = 10_000;

function played(spans: PlayedSpan[], durationMs = DURATION): ListenPass {
  return spans.reduce((pass, span) => addPlayedSpan(pass, span, durationMs), EMPTY_PASS);
}

describe('C-01: regra dos 80% da escuta', () => {
  it('o limite é exato: 80% conta, um ms abaixo não', () => {
    expect(passCounts(played([{ startMs: 0, endMs: 8000 }]), DURATION)).toBe(true);
    expect(passCounts(played([{ startMs: 0, endMs: 7999 }]), DURATION)).toBe(false);
  });

  it('79,9% não conta e 80,1% conta, com duração que não divide redondo', () => {
    expect(passCounts(played([{ startMs: 0, endMs: 799 }], 1000), 1000)).toBe(false);
    expect(passCounts(played([{ startMs: 0, endMs: 801 }], 1000), 1000)).toBe(true);
    // 80% de 12347 é 9877,6: o limite cai em fração e não pode depender de arredondamento
    expect(passCounts(played([{ startMs: 0, endMs: 9877 }], 12_347), 12_347)).toBe(false);
    expect(passCounts(played([{ startMs: 0, endMs: 9878 }], 12_347), 12_347)).toBe(true);
  });

  it('passada inteira conta; passada sem nada, não', () => {
    expect(passCounts(played([{ startMs: 0, endMs: DURATION }]), DURATION)).toBe(true);
    expect(passCounts(EMPTY_PASS, DURATION)).toBe(false);
  });

  it('trechos sobrepostos contam uma vez só', () => {
    const pass = played([
      { startMs: 0, endMs: 5000 },
      { startMs: 3000, endMs: 6000 },
      { startMs: 0, endMs: 6000 },
    ]);
    expect(coveredMs(pass, DURATION)).toBe(6000);
    expect(passCounts(pass, DURATION)).toBe(false);
  });

  it('o mesmo trecho tocado muitas vezes (laço numa frase) nunca chega a 80%', () => {
    const loop = Array.from({ length: 50 }, () => ({ startMs: 2000, endMs: 3500 }));
    const pass = played(loop);
    expect(coveredMs(pass, DURATION)).toBe(1500);
    expect(passCounts(pass, DURATION)).toBe(false);
  });

  it('laço no meio e o resto até o fim ainda conta o que foi coberto', () => {
    const pass = played([
      { startMs: 0, endMs: 3000 },
      { startMs: 3000, endMs: 4000 },
      { startMs: 3000, endMs: 4000 },
      { startMs: 3000, endMs: 4000 },
      { startMs: 4000, endMs: DURATION },
    ]);
    expect(passCounts(pass, DURATION)).toBe(true);
  });

  it('pular para a frente deixa buraco: tocar o começo e o fim sem o meio não conta', () => {
    const pass = played([
      { startMs: 0, endMs: 3000 },
      { startMs: 8000, endMs: DURATION },
    ]);
    expect(coveredMs(pass, DURATION)).toBe(5000);
    expect(passCounts(pass, DURATION)).toBe(false);
  });

  it('um buraco pequeno ainda deixa passar: 80% com 20% pulado conta', () => {
    const pass = played([
      { startMs: 0, endMs: 4000 },
      { startMs: 6000, endMs: DURATION },
    ]);
    expect(coveredMs(pass, DURATION)).toBe(8000);
    expect(passCounts(pass, DURATION)).toBe(true);
  });

  it('passada que começa no meio só conta o que tocou dali até o fim', () => {
    expect(passCounts(played([{ startMs: 5000, endMs: DURATION }]), DURATION)).toBe(false);
    expect(passCounts(played([{ startMs: 2000, endMs: DURATION }]), DURATION)).toBe(true);
  });

  it('voltar e repetir não soma de novo, mesmo fora de ordem', () => {
    const forward = played([
      { startMs: 6000, endMs: 9000 },
      { startMs: 0, endMs: 2000 },
      { startMs: 1000, endMs: 3000 },
    ]);
    expect(forward).toEqual([
      { startMs: 0, endMs: 3000 },
      { startMs: 6000, endMs: 9000 },
    ]);
  });

  it('trechos que só se tocam viram um só, e um trecho largo engole os de dentro', () => {
    expect(
      played([
        { startMs: 0, endMs: 1000 },
        { startMs: 1000, endMs: 2000 },
      ]),
    ).toEqual([{ startMs: 0, endMs: 2000 }]);
    expect(
      played([
        { startMs: 1000, endMs: 2000 },
        { startMs: 0, endMs: 1000 },
      ]),
    ).toEqual([{ startMs: 0, endMs: 2000 }]);
    expect(
      played([
        { startMs: 1000, endMs: 2000 },
        { startMs: 3000, endMs: 4000 },
        { startMs: 0, endMs: 5000 },
      ]),
    ).toEqual([{ startMs: 0, endMs: 5000 }]);
  });

  it('trecho que une dois vizinhos separados os funde', () => {
    expect(
      played([
        { startMs: 0, endMs: 1000 },
        { startMs: 2000, endMs: 3000 },
        { startMs: 900, endMs: 2100 },
      ]),
    ).toEqual([{ startMs: 0, endMs: 3000 }]);
  });

  it('corta o que passa da duração ou vem antes de zero', () => {
    const pass = played([{ startMs: -500, endMs: DURATION + 900 }]);
    expect(pass).toEqual([{ startMs: 0, endMs: DURATION }]);
    expect(coveredMs(pass, DURATION)).toBe(DURATION);
  });

  it('ignora trecho vazio, invertido e não finito', () => {
    const base = played([{ startMs: 0, endMs: 1000 }]);
    for (const span of [
      { startMs: 5, endMs: 5 },
      { startMs: 9, endMs: 3 },
      { startMs: Number.NaN, endMs: 3 },
      { startMs: 0, endMs: Number.NaN },
      { startMs: 0, endMs: Number.POSITIVE_INFINITY },
      { startMs: DURATION, endMs: DURATION + 100 },
    ]) {
      expect(addPlayedSpan(base, span, DURATION), JSON.stringify(span)).toEqual(base);
    }
  });

  it('duração inválida nunca conta', () => {
    const pass: ListenPass = [{ startMs: 0, endMs: 1000 }];
    expect(passCounts(pass, 0)).toBe(false);
    expect(passCounts(pass, -5)).toBe(false);
    expect(passCounts(pass, Number.NaN)).toBe(false);
  });

  it('não altera a passada recebida', () => {
    const pass: ListenPass = [{ startMs: 0, endMs: 1000 }];
    addPlayedSpan(pass, { startMs: 500, endMs: 2000 }, DURATION);
    expect(pass).toEqual([{ startMs: 0, endMs: 1000 }]);
  });
});
