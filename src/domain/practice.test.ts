import { describe, expect, it } from 'vitest';
import {
  currentSentenceIndex,
  firstTimedIndex,
  formatRate,
  neighborSentenceIndex,
  paragraphsOf,
  steppedRate,
  untimedCount,
} from './practice';

const timed = (startMs: number, endMs: number) => ({ startMs, endMs });
const none = { startMs: null, endMs: null };

describe('velocidade', () => {
  it('anda uma opção por vez e para nos limites', () => {
    expect(steppedRate(1, 1)).toBe(1.25);
    expect(steppedRate(1, -1)).toBe(0.9);
    expect(steppedRate(0.9, -1)).toBe(0.75);
    expect(steppedRate(1.25, 1)).toBeNull();
    expect(steppedRate(0.5, -1)).toBeNull();
  });
  it('um valor fora da lista não anda', () => {
    expect(steppedRate(2, 1)).toBeNull();
    expect(steppedRate(2, -1)).toBeNull();
  });
  it('escreve com vírgula', () => {
    expect(formatRate(0.75)).toBe('0,75×');
    expect(formatRate(1)).toBe('1×');
  });
});

describe('frase atual', () => {
  const sentences = [timed(0, 1000), timed(1500, 3000), none, timed(4000, 5000)];
  it('é a última que já começou, e a anterior segue acesa no silêncio', () => {
    expect(currentSentenceIndex(sentences, 0)).toBe(0);
    expect(currentSentenceIndex(sentences, 999)).toBe(0);
    expect(currentSentenceIndex(sentences, 1200)).toBe(0);
    expect(currentSentenceIndex(sentences, 1500)).toBe(1);
    expect(currentSentenceIndex(sentences, 3500)).toBe(1);
    expect(currentSentenceIndex(sentences, 4000)).toBe(3);
  });
  it('antes da primeira marcada não há atual, e sem tempo nunca é a atual', () => {
    expect(currentSentenceIndex([timed(500, 900), none], 100)).toBeNull();
    expect(currentSentenceIndex([none, none], 100)).toBeNull();
  });
  it('não depende da ordem do vetor', () => {
    expect(currentSentenceIndex([timed(2000, 3000), timed(0, 1000)], 500)).toBe(1);
  });
});

describe('vizinhas', () => {
  const sentences = [timed(0, 1000), none, timed(2000, 3000), none];
  it('pulam as sem tempo', () => {
    expect(neighborSentenceIndex(sentences, 0, 1)).toBe(2);
    expect(neighborSentenceIndex(sentences, 2, -1)).toBe(0);
  });
  it('não há além das pontas', () => {
    expect(neighborSentenceIndex(sentences, 0, -1)).toBeNull();
    expect(neighborSentenceIndex(sentences, 2, 1)).toBeNull();
  });
  it('acha a primeira com tempo', () => {
    expect(firstTimedIndex([none, timed(0, 1)])).toBe(1);
    expect(firstTimedIndex([none])).toBeNull();
  });
});

describe('parágrafos e frases sem tempo', () => {
  it('fecha o parágrafo na frase marcada e mantém o resto aberto no fim', () => {
    const marks = [false, true, false, false];
    expect(paragraphsOf(marks.map((endsParagraph) => ({ endsParagraph })))).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });
  it('conta as sem tempo, inclusive fim antes do início', () => {
    expect(untimedCount([timed(0, 10), none, timed(50, 50), timed(60, 40)])).toBe(3);
  });
});
