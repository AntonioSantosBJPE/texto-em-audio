import { defaultParseSearch, defaultStringifySearch } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { DEFAULT_OUVIR_SEARCH, type OuvirSearch, ouvirSearchParams, parseOuvirSearch } from '@/domain/playlist';

const byNumbers = (numbers: number[]): OuvirSearch => ({
  ...DEFAULT_OUVIR_SEARCH,
  criterion: { ...DEFAULT_OUVIR_SEARCH.criterion, mode: 'texts', numbers },
});
const write = (search: OuvirSearch) => defaultStringifySearch(ouvirSearchParams(search));

describe('a URL de /ouvir como o roteador a escreve', () => {
  it('um texto só sai sem aspas, como a lista de vários', () => {
    expect(write(byNumbers([2]))).toBe('?modo=textos&textos=2');
    expect(write(byNumbers([2, 10]))).toBe('?modo=textos&textos=2%2C10');
  });

  it('a URL nova e a antiga (com aspas) voltam ao mesmo critério', () => {
    expect(parseOuvirSearch(defaultParseSearch('?modo=textos&textos=2')).criterion.numbers).toEqual([2]);
    expect(parseOuvirSearch(defaultParseSearch('?modo=textos&textos=%222%22')).criterion.numbers).toEqual([2]);
  });
});
