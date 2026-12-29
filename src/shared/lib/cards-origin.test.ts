import { describe, expect, it } from 'vitest';
import { cardsOriginOf } from './cards-origin';

describe('origem dos cards no histórico', () => {
  it('aceita os três tipos, sem levar campos a mais', () => {
    expect(cardsOriginOf({ cardsOrigin: { kind: 'review', sentenceId: 'a', extra: 1 } })).toEqual({
      kind: 'review',
      sentenceId: 'a',
    });
    expect(cardsOriginOf({ cardsOrigin: { kind: 'free', sentenceId: 'a' }, fromList: true })?.kind).toBe('free');
    expect(cardsOriginOf({ cardsOrigin: { kind: 'hard', sentenceId: 'a' } })?.kind).toBe('hard');
  });

  it.each([
    undefined,
    null,
    'texto',
    {},
    { cardsOrigin: null },
    { cardsOrigin: true },
    { cardsOrigin: { kind: 'review' } },
    { cardsOrigin: { sentenceId: 'a' } },
    { cardsOrigin: { kind: 'outro', sentenceId: 'a' } },
    { cardsOrigin: { kind: 'free', sentenceId: 3 } },
    { cardsOrigin: { kind: 'free', sentenceId: '' } },
  ])('estado estranho não vale: %j', (state) => {
    expect(cardsOriginOf(state)).toBeNull();
  });
});
