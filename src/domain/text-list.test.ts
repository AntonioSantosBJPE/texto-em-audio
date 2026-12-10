import { describe, expect, it } from 'vitest';
import {
  filterTexts,
  incompleteReason,
  isIncomplete,
  type ListFilters,
  listSearchParams,
  NO_FILTERS,
  parseListSearch,
  sortTexts,
} from './text-list';
import type { Phase } from './texts';

type Item = { id: string; number: number; title: string; phase: Phase; tags: string[]; createdAt: string };
const item = (id: string, overrides: Partial<Item> = {}): Item => ({
  id,
  number: 1,
  title: id,
  phase: 'new',
  tags: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('C-01: incompleto', () => {
  it('alguma variante sem frase deixa o texto incompleto', () => {
    expect(isIncomplete([3])).toBe(false);
    expect(isIncomplete([3, 0])).toBe(true);
    expect(isIncomplete([0])).toBe(true);
    expect(isIncomplete([2, 5, 1])).toBe(false);
    expect(isIncomplete([])).toBe(true);
  });
});

describe('C-01: motivo do incompleto', () => {
  const complete = { sentenceCount: 3, hasAudio: true };
  const noAudio = { sentenceCount: 3, hasAudio: false };
  const noSentences = { sentenceCount: 0, hasAudio: false };

  it('texto com frases e áudio em todas as variantes não é incompleto', () => {
    expect(incompleteReason([complete])).toBeNull();
    expect(incompleteReason([complete, complete])).toBeNull();
  });

  it('falta áudio em alguma variante com frases', () => {
    expect(incompleteReason([noAudio])).toBe('audio');
    expect(incompleteReason([complete, noAudio])).toBe('audio');
  });

  it('faltam frases em alguma variante, com ou sem áudio', () => {
    expect(incompleteReason([noSentences])).toBe('sentences');
    expect(incompleteReason([{ sentenceCount: 0, hasAudio: true }])).toBe('sentences');
    expect(incompleteReason([complete, noSentences])).toBe('sentences');
  });

  it('um só motivo, o primeiro que falta: frases antes de áudio', () => {
    expect(incompleteReason([noAudio, noSentences])).toBe('sentences');
    expect(incompleteReason([noSentences, noAudio])).toBe('sentences');
  });

  it('texto sem variante falta frases', () => {
    expect(incompleteReason([])).toBe('sentences');
  });
});

describe('C-01: filtros', () => {
  const texts = [
    item('a', { phase: 'new', tags: ['casa', 'rotina'] }),
    item('b', { phase: 'practicing', tags: ['casa'] }),
    item('c', { phase: 'practicing', tags: ['rotina', 'casa', 'x'] }),
    item('d', { phase: 'done', tags: [] }),
  ];
  const ids = (list: Item[]) => list.map((entry) => entry.id);

  it('sem filtro devolve tudo', () => {
    expect(ids(filterTexts(texts, { phase: null, tags: [] }))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('uma fase por vez', () => {
    expect(ids(filterTexts(texts, { phase: 'practicing', tags: [] }))).toEqual(['b', 'c']);
  });

  it('várias tags somam (E), em qualquer ordem', () => {
    expect(ids(filterTexts(texts, { phase: null, tags: ['rotina', 'casa'] }))).toEqual(['a', 'c']);
    expect(ids(filterTexts(texts, { phase: null, tags: ['casa', 'rotina'] }))).toEqual(['a', 'c']);
  });

  it('fase e tags juntas', () => {
    expect(ids(filterTexts(texts, { phase: 'practicing', tags: ['rotina'] }))).toEqual(['c']);
    expect(ids(filterTexts(texts, { phase: 'done', tags: ['casa'] }))).toEqual([]);
  });
});

describe('C-01: ordem', () => {
  it('recentes: cadastro mais novo primeiro; empate pelo número maior', () => {
    const list = [
      item('velho', { number: 1, createdAt: '2026-01-01T00:00:00.000Z' }),
      item('novo', { number: 2, createdAt: '2026-03-01T00:00:00.000Z' }),
      item('empate-1', { number: 3, createdAt: '2026-02-01T00:00:00.000Z' }),
      item('empate-2', { number: 4, createdAt: '2026-02-01T00:00:00.000Z' }),
    ];
    expect(sortTexts(list, 'recent').map((entry) => entry.id)).toEqual(['novo', 'empate-2', 'empate-1', 'velho']);
  });

  it('número: crescente', () => {
    const list = [item('x', { number: 10 }), item('y', { number: 2 }), item('z', { number: 7 })];
    expect(sortTexts(list, 'number').map((entry) => entry.number)).toEqual([2, 7, 10]);
  });

  it('título: A a Z sem diferenciar acento nem caixa; empate pelo número', () => {
    const list = [
      item('1', { number: 1, title: 'zebra' }),
      item('2', { number: 2, title: 'Água' }),
      item('3', { number: 3, title: 'abelha' }),
      item('4', { number: 4, title: 'agua' }),
      item('5', { number: 5, title: 'Árvore' }),
    ];
    expect(sortTexts(list, 'title').map((entry) => entry.title)).toEqual(['abelha', 'Água', 'agua', 'Árvore', 'zebra']);
  });

  it('não altera a lista recebida', () => {
    const list = [item('x', { number: 2 }), item('y', { number: 1 })];
    sortTexts(list, 'number');
    expect(list.map((entry) => entry.id)).toEqual(['x', 'y']);
  });
});

describe('C-01: URL', () => {
  it('lê os valores em português', () => {
    expect(parseListSearch({ busca: 'rain', fase: 'praticando', tags: 'casa,rotina', ordem: 'titulo' })).toEqual({
      search: 'rain',
      phase: 'practicing',
      tags: ['casa', 'rotina'],
      order: 'title',
    });
    expect(parseListSearch({ fase: 'desvendando' }).phase).toBe('unraveling');
    expect(parseListSearch({ fase: 'dominando' }).phase).toBe('mastering');
    expect(parseListSearch({ fase: 'concluido' }).phase).toBe('done');
    expect(parseListSearch({ fase: 'novo' }).phase).toBe('new');
    expect(parseListSearch({ ordem: 'numero' }).order).toBe('number');
  });

  it('sem nada é o padrão', () => {
    expect(parseListSearch({})).toEqual(NO_FILTERS);
  });

  it('valor inválido é ignorado', () => {
    expect(parseListSearch({ fase: 'practicing', ordem: 'recent', tags: ',, ,', busca: '' })).toEqual(NO_FILTERS);
    expect(parseListSearch({ fase: 7, ordem: ['numero'], tags: { a: 1 }, busca: { a: 1 } })).toEqual(NO_FILTERS);
    expect(parseListSearch({ ordem: 'recentes' }).order).toBe('recent');
  });

  it('tags: corta espaço, tira vazias e repetidas', () => {
    expect(parseListSearch({ tags: ' casa, ,rotina,casa,' }).tags).toEqual(['casa', 'rotina']);
  });

  it('busca que o roteador leu como número volta a ser texto', () => {
    expect(parseListSearch({ busca: 12 }).search).toBe('12');
    expect(parseListSearch({ tags: 5 }).tags).toEqual(['5']);
    expect(parseListSearch({ busca: Number.NaN }).search).toBe('');
  });

  it('"true" e "null" escritos à mão são texto, não campo vazio; número reescrito fica como o leitor o deu', () => {
    expect(parseListSearch({ busca: true }).search).toBe('true');
    expect(parseListSearch({ busca: false }).search).toBe('false');
    expect(parseListSearch({ busca: null }).search).toBe('null');
    expect(parseListSearch({ busca: 1000 }).search).toBe('1000');
  });

  it('busca em branco depois da normalização (só espaço ou só acento solto) vale como sem busca, na leitura e na escrita', () => {
    expect(parseListSearch({ busca: '   ' }).search).toBe('');
    expect(parseListSearch({ busca: '\u0301' }).search).toBe('');
    expect(parseListSearch({ busca: ' \u0301\u0300 ' }).search).toBe('');
    expect(parseListSearch({ busca: 'a\u0301' }).search).toBe('a\u0301');
    expect(listSearchParams({ ...NO_FILTERS, search: '   ' })).toEqual({});
    expect(listSearchParams({ ...NO_FILTERS, search: '\u0301' })).toEqual({});
  });

  it('zeros à esquerda e o "#" ficam como vieram; a busca é cortada em 100', () => {
    expect(parseListSearch({ busca: '012' }).search).toBe('012');
    expect(parseListSearch({ busca: '#012' }).search).toBe('#012');
    expect(parseListSearch({ busca: 'a'.repeat(300) }).search).toHaveLength(100);
  });

  it('escreve só o que difere do padrão', () => {
    expect(listSearchParams(NO_FILTERS)).toEqual({});
    const filters: ListFilters = { search: '012', phase: 'mastering', tags: ['a', 'b'], order: 'number' };
    expect(listSearchParams(filters)).toEqual({ busca: '012', fase: 'dominando', tags: 'a,b', ordem: 'numero' });
    expect(listSearchParams({ ...NO_FILTERS, order: 'title' })).toEqual({ ordem: 'titulo' });
  });

  it('escrever e ler de volta dá os mesmos filtros', () => {
    const filters: ListFilters = { search: '007', phase: 'done', tags: ['x'], order: 'title' };
    expect(parseListSearch(listSearchParams(filters))).toEqual(filters);
  });
});
