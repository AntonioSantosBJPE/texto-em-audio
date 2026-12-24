import { describe, expect, it } from 'vitest';
import type { Word } from '@/domain/words/ops';
import { marksOf, statusOfMark, timesInText, tokensOf, wordsByTerm } from './reading-words';

const word = (term: string, status: Word['status']): Word => ({ term, status, baseTerm: null, meaning: '' });

describe('leitura com cores', () => {
  it('marca cada palavra pelo status do termo, sem marca para a que não está no dicionário', () => {
    const [tokens] = tokensOf([{ original: 'The CAT ran off.' }], 'en');
    const words = wordsByTerm([word('the', 'known'), word('cat', 'learning'), word('ran', 'ignored')]);
    const marks = marksOf(tokens ?? [], words);
    expect([...marks].map(statusOfMark)).toEqual(['known', 'learning', 'ignored', undefined]);
    expect(marksOf(tokens ?? [], wordsByTerm([word('off', 'new')]))).toBe('---n');
  });

  it('conta as vezes no texto sem repetir a frase igual de outra variante', () => {
    const variants = [
      { sentences: [{ original: 'I am here. I am.' }, { original: 'No.' }] },
      { sentences: [{ original: 'I  am here. I am.' }, { original: 'I am there.' }] },
    ];
    expect(timesInText(variants, 'en', 'am')).toBe(3);
  });
});
