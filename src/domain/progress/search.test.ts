import { describe, expect, it } from 'vitest';
import { parseProgressSearch, progressSearchParams } from './search';

describe('C-03: período, agrupamento e tag na URL', () => {
  const empty = { period: '30d', grouping: null, tag: null };

  it('valor inválido cai no padrão', () => {
    expect(parseProgressSearch({})).toEqual(empty);
    expect(parseProgressSearch({ periodo: '1d', por: 'mes', tag: '  ' })).toEqual(empty);
  });

  it('lê o que foi escolhido, inclusive tag que o roteador lê como número', () => {
    expect(parseProgressSearch({ periodo: '7d', por: 'semana', tag: 2027 })).toEqual({
      period: '7d',
      grouping: 'week',
      tag: '2027',
    });
  });

  it('só o que difere do padrão entra na URL', () => {
    expect(progressSearchParams({ period: '30d', grouping: 'day', tag: null })).toEqual({});
    expect(progressSearchParams({ period: '90d', grouping: 'week', tag: null })).toEqual({ periodo: '90d' });
    expect(progressSearchParams({ period: '90d', grouping: 'day', tag: 'viagem' })).toEqual({
      periodo: '90d',
      por: 'dia',
      tag: 'viagem',
    });
    expect(progressSearchParams({ period: 'tudo', grouping: 'day', tag: null })).toEqual({ periodo: 'tudo' });
    expect(parseProgressSearch({ periodo: 'tudo', por: 'dia' }).grouping).toBeNull();
  });
});
