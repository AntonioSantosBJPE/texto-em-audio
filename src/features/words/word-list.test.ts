import { describe, expect, it } from 'vitest';
import { parseWordSearch, wordSearchParams } from './search';
import { type DictionaryWord, filterWords, wordCounts, wordRows } from './word-list';

function word(term: string, patch: Partial<DictionaryWord> = {}): DictionaryWord {
  return {
    term,
    status: 'new',
    baseTerm: null,
    meaning: '',
    texts: 1,
    sentences: 1,
    createdAt: '2026-12-01T00:00:00Z',
    tags: [],
    ...patch,
  };
}

const words = [
  word('be', { status: 'known', meaning: 'ser, estar', texts: 20, sentences: 214, tags: [0] }),
  word('am', { status: 'known', baseTerm: 'be', meaning: 'sou' }),
  word('are', { status: 'known', baseTerm: 'be' }),
  word('happy', {
    status: 'learning',
    meaning: 'feliz',
    texts: 3,
    sentences: 5,
    tags: [1],
    createdAt: '2026-12-05T00:00:00Z',
  }),
  word('café', { status: 'new', meaning: 'Café da manhã', texts: 3, sentences: 9 }),
  word('wales', { status: 'ignored', texts: 2, sentences: 3 }),
];
const tags = ['aula', 'viagem'];
const list = (patch: Parameters<typeof filterWords>[1] extends infer T ? Partial<T> : never) =>
  filterWords(wordRows(words), { query: '', status: null, tag: null, order: 'frequency', ...patch }, 'en', tags).map(
    (row) => row.term,
  );

describe('lista de palavras', () => {
  it('mostra bases e soltas, sem as formas, com quantas formas a base tem', () => {
    const rows = wordRows(words);
    expect(rows.map((row) => row.term)).toEqual(['be', 'happy', 'café', 'wales']);
    expect(rows.map((row) => row.forms)).toEqual([2, 0, 0, 0]);
  });

  it('buscar uma forma acha a base; a busca vale para termo e significado, sem acento e sem maiúscula', () => {
    expect(list({ query: 'am' })).toEqual(['be']);
    expect(list({ query: 'CAFE' })).toEqual(['café']);
    expect(list({ query: 'manha' })).toEqual(['café']);
    expect(list({ query: 'estar' })).toEqual(['be']);
    // O significado próprio da forma fica escondido enquanto agrupada.
    expect(list({ query: 'sou' })).toEqual([]);
    // Não casa atravessando o fim de uma parte e o começo de outra.
    expect(list({ query: 'be ser' })).toEqual([]);
  });

  it('filtra por status e por tag, e ignora a tag que não existe', () => {
    expect(list({ status: 'learning' })).toEqual(['happy']);
    expect(list({ tag: 'viagem' })).toEqual(['happy']);
    expect(list({ tag: 'aula', status: 'new' })).toEqual([]);
    expect(list({ tag: 'sumiu' })).toHaveLength(4);
  });

  it('ordena por frequência (textos, depois frases), recentes e A–Z', () => {
    expect(list({})).toEqual(['be', 'café', 'happy', 'wales']);
    expect(list({ order: 'recent' })).toEqual(['happy', 'be', 'café', 'wales']);
    expect(list({ order: 'alphabetical' })).toEqual(['be', 'café', 'happy', 'wales']);
  });

  it('conta o grupo uma vez e deixa a ignorada fora da porcentagem', () => {
    expect(wordCounts(wordRows(words))).toMatchObject({
      known: 1,
      learning: 1,
      new: 1,
      ignored: 1,
      total: 3,
      all: 4,
      percent: 33,
    });
  });
});

describe('URL de Palavras', () => {
  it('vai e volta, e só o que difere do padrão entra', () => {
    const params = {
      idioma: 'es',
      q: 'ser',
      status: 'aprendendo',
      tag: 'aula',
      ordem: 'az',
      mostrar: 300,
    } as const;
    expect(wordSearchParams(parseWordSearch(params))).toEqual(params);
    expect(wordSearchParams(parseWordSearch({}))).toEqual({});
  });

  it('lê como texto o que o roteador leu como número ou booleano, e ignora o inválido', () => {
    expect(parseWordSearch({ q: 12, tag: true })).toMatchObject({ query: '12', tag: 'true' });
    expect(parseWordSearch({ idioma: 'xx', status: 'x', ordem: 'frequencia', mostrar: -5 })).toEqual({
      language: null,
      query: '',
      status: null,
      tag: null,
      order: 'frequency',
      shown: 100,
    });
    expect(parseWordSearch({ mostrar: 150 }).shown).toBe(200);
  });
});
