import { describe, expect, it } from 'vitest';
import { clampSearch, parseSearchTerm, SEARCH_MAX } from './text-search';

describe('C-01: termo de busca', () => {
  it('vazio ou só espaço não busca nada', () => {
    expect(parseSearchTerm('')).toEqual({ kind: 'empty' });
    expect(parseSearchTerm(' \t ')).toEqual({ kind: 'empty' });
  });

  it('só marcas de acento soltas (o banco as tira) também não busca nada', () => {
    expect(parseSearchTerm('\u0301')).toEqual({ kind: 'empty' });
    expect(parseSearchTerm(' \u0300\u0301 ')).toEqual({ kind: 'empty' });
    expect(parseSearchTerm('e\u0301')).toMatchObject({ kind: 'text' });
  });

  it('"#12" e "#012" acham só o número', () => {
    expect(parseSearchTerm('#12')).toEqual({ kind: 'number', number: 12 });
    expect(parseSearchTerm(' #012 ')).toEqual({ kind: 'number', number: 12 });
  });

  it('"12" e "012" acham o número ou o texto com o termo', () => {
    expect(parseSearchTerm('12')).toEqual({ kind: 'text', text: '12', number: 12 });
    expect(parseSearchTerm('012')).toEqual({ kind: 'text', text: '012', number: 12 });
  });

  it('"#abc", "#" e "#12a" são busca comum', () => {
    expect(parseSearchTerm('#abc')).toEqual({ kind: 'text', text: '#abc', number: null });
    expect(parseSearchTerm('#')).toEqual({ kind: 'text', text: '#', number: null });
    expect(parseSearchTerm('#12a')).toEqual({ kind: 'text', text: '#12a', number: null });
  });

  it('número maior que o inteiro do banco não vira número', () => {
    expect(parseSearchTerm('#2147483647')).toEqual({ kind: 'number', number: 2_147_483_647 });
    expect(parseSearchTerm('#2147483648')).toEqual({ kind: 'number', number: null });
    expect(parseSearchTerm('99999999999999999999')).toEqual({
      kind: 'text',
      text: '99999999999999999999',
      number: null,
    });
  });

  it('espaço sobrando colapsa', () => {
    expect(parseSearchTerm('  the   rain \n day ')).toEqual({ kind: 'text', text: 'the rain day', number: null });
  });

  it('corta em 100 caracteres sem partir um par substituto', () => {
    expect(clampSearch('a'.repeat(150))).toHaveLength(SEARCH_MAX);
    const cut = clampSearch(`${'a'.repeat(SEARCH_MAX - 1)}😀`);
    expect(cut).toBe('a'.repeat(SEARCH_MAX - 1));
    expect(clampSearch('😀')).toBe('😀');
  });
});
