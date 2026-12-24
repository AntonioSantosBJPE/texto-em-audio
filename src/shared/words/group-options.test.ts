import { describe, expect, it } from 'vitest';
import type { Word } from '@/domain/words/ops';
import { groupOptions, MATCH_LIMIT } from './group-options';

const word = (term: string, extra: Partial<Word> = {}): Word => ({
  term,
  status: 'new',
  baseTerm: null,
  meaning: '',
  ...extra,
});
const words = [
  word('am'),
  word('be', { status: 'known' }),
  word('is', { baseTerm: 'be' }),
  word('are', { baseTerm: 'be' }),
  word('bee'),
  word('abet'),
];
const terms = (options: ReturnType<typeof groupOptions>) => options.choices.map((choice) => choice.word.term);

describe('"Agrupar com…"', () => {
  it('sem digitar, só a sugestão, com o número de formas', () => {
    const options = groupOptions(words, 'am', '', 'be', 'en');
    expect(options.choices).toEqual([{ word: words[1], forms: 2 }]);
    expect(options.create).toBeNull();
    expect(groupOptions(words, 'am', '', null, 'en')).toEqual({ choices: [], create: null });
  });

  it('sugestão que não existe vira "Criar"', () => {
    expect(groupOptions(words, 'was', '', 'go', 'en')).toEqual({ choices: [], create: 'go' });
  });

  it('a busca leva a forma à base, sem repetir, e o exato vem primeiro', () => {
    expect(terms(groupOptions(words, 'am', 'be', null, 'en'))).toEqual(['be', 'bee', 'abet']);
    expect(terms(groupOptions(words, 'am', 'ar', null, 'en'))).toEqual(['be']);
  });

  it('não oferece a própria palavra, as formas dela nem a base atual', () => {
    expect(terms(groupOptions(words, 'be', 'be', null, 'en'))).toEqual(['bee', 'abet']);
    expect(terms(groupOptions(words, 'is', 'be', null, 'en'))).toEqual(['bee', 'abet']);
  });

  it('só oferece criar o que é uma palavra e não existe', () => {
    expect(groupOptions(words, 'am', 'Bea', null, 'en').create).toBe('bea');
    expect(groupOptions(words, 'am', 'be', null, 'en').create).toBeNull();
    expect(groupOptions(words, 'am', 'am', null, 'en').create).toBeNull();
    expect(groupOptions(words, 'am', 'two words', null, 'en').create).toBeNull();
    expect(groupOptions(words, 'am', 'ab1', null, 'en').create).toBeNull();
  });

  it('limita as opções', () => {
    const many = Array.from({ length: MATCH_LIMIT + 3 }, (_, index) => word(`ca${'x'.repeat(index)}`));
    expect(groupOptions(many, 'am', 'ca', null, 'en').choices).toHaveLength(MATCH_LIMIT);
  });
});
