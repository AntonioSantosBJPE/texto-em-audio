import { describe, expect, it } from 'vitest';
import { countDistinctSentences, countVocabulary, type WordStatus } from './count';

const entries = (...statuses: WordStatus[]) => statuses.map((status, index) => ({ group: String(index), status }));

describe('countVocabulary', () => {
  it('calcula conhecidas sobre as que contam, para baixo, sem as ignoradas', () => {
    const count = countVocabulary(entries('known', 'known', 'learning', 'new', 'new', 'new', 'ignored'));
    expect(count).toEqual({ known: 2, learning: 1, new: 3, ignored: 1, total: 6, percent: 33 });
    expect(countVocabulary(entries('known', 'known', 'new')).percent).toBe(66);
  });

  it('conta o grupo uma vez', () => {
    const count = countVocabulary([
      { group: 'be', status: 'known' },
      { group: 'be', status: 'known' },
      { group: 'cat', status: 'new' },
    ]);
    expect(count).toMatchObject({ known: 1, total: 2, percent: 50 });
  });

  it('sem palavra que conte não há porcentagem', () => {
    expect(countVocabulary([]).percent).toBeNull();
    expect(countVocabulary(entries('ignored'))).toMatchObject({ total: 0, percent: null });
    expect(countVocabulary(entries('new')).percent).toBe(0);
  });
});

describe('countDistinctSentences', () => {
  it('conta uma vez a frase repetida entre variantes', () => {
    expect(countDistinctSentences(["It's a café.", ' It’s  a cafe\u0301. ', 'Other.', ''])).toBe(2);
  });

  it('distingue maiúsculas e pontuação', () => {
    expect(countDistinctSentences(['Go.', 'go.', 'Go!'])).toBe(3);
  });
});
