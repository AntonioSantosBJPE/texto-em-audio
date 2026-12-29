import { describe, expect, it } from 'vitest';
import {
  nextSentenceIndex,
  previousSentenceIndex,
  resolveSentenceIndex,
  resolveStudyPosition,
  resolveVariantIndex,
  resumeSentenceIndex,
  variantIncompleteReason,
  variantParam,
} from './study';

const marked = { startMs: 0 };
const unmarked = { startMs: null };

describe('C-01: o que falta em uma variante', () => {
  it('completa não falta nada', () => {
    expect(variantIncompleteReason({ audioFileId: 'a', sentences: [marked, marked] })).toBeNull();
  });
  it('sem frases falta frases, mesmo sem áudio', () => {
    expect(variantIncompleteReason({ audioFileId: null, sentences: [] })).toBe('sentences');
    expect(variantIncompleteReason({ audioFileId: 'a', sentences: [] })).toBe('sentences');
  });
  it('com frases e sem áudio falta áudio, antes da marcação', () => {
    expect(variantIncompleteReason({ audioFileId: null, sentences: [unmarked] })).toBe('audio');
  });
  it('com áudio, falta marcação se alguma frase está sem tempo', () => {
    expect(variantIncompleteReason({ audioFileId: 'a', sentences: [marked, unmarked] })).toBe('marking');
    expect(variantIncompleteReason({ audioFileId: 'a', sentences: [unmarked, unmarked] })).toBe('marking');
  });
});

describe('C-01: variante da URL', () => {
  const ids = ['a', 'b', 'c'];
  it('acha a posição do id', () => {
    expect(resolveVariantIndex(ids, 'a')).toBe(0);
    expect(resolveVariantIndex(ids, 'c')).toBe(2);
  });
  it('ausente, inexistente ou apagada cai na primeira', () => {
    expect(resolveVariantIndex(ids, undefined)).toBe(0);
    expect(resolveVariantIndex(ids, 'x')).toBe(0);
    expect(resolveVariantIndex(ids, '')).toBe(0);
  });
  it('sem variantes não há posição', () => {
    expect(resolveVariantIndex([], 'a')).toBeNull();
    expect(resolveVariantIndex([], undefined)).toBeNull();
  });
});

describe('C-01: frase da URL', () => {
  it('o número é de 1 em diante; devolve a posição', () => {
    expect(resolveSentenceIndex(8, 1)).toBe(0);
    expect(resolveSentenceIndex(8, 3)).toBe(2);
    expect(resolveSentenceIndex(8, 8)).toBe(7);
  });
  it('ausente abre a primeira', () => {
    expect(resolveSentenceIndex(8, undefined)).toBe(0);
  });
  it.each([
    ['zero', 0],
    ['negativa', -3],
    ['fracionária', 2.5],
    ['NaN', Number.NaN],
    ['infinito', Number.POSITIVE_INFINITY],
    ['texto', '3'],
    ['nula', null],
    ['booleana', true],
  ])('inválida (%s) abre a primeira', (_name, value) => {
    expect(resolveSentenceIndex(8, value)).toBe(0);
  });
  it('além do fim abre a última', () => {
    expect(resolveSentenceIndex(8, 9)).toBe(7);
    expect(resolveSentenceIndex(8, 9999)).toBe(7);
    expect(resolveSentenceIndex(1, 5)).toBe(0);
  });
  it('sem frases não há posição', () => {
    expect(resolveSentenceIndex(0, 1)).toBeNull();
    expect(resolveSentenceIndex(0, undefined)).toBeNull();
  });
});

describe('C-01: variante e frase juntas', () => {
  const variants = [
    { id: 'a', sentenceCount: 4 },
    { id: 'b', sentenceCount: 10 },
    { id: 'c', sentenceCount: 0 },
  ];
  it('variante conhecida respeita a frase pedida', () => {
    expect(resolveStudyPosition(variants, { variant: 'b', sentence: 7 })).toEqual({
      variantIndex: 1,
      sentenceIndex: 6,
    });
    expect(resolveStudyPosition(variants, { variant: 'a', sentence: 99 })).toEqual({
      variantIndex: 0,
      sentenceIndex: 3,
    });
  });
  it('sem variante na URL, vale a primeira com a frase pedida', () => {
    expect(resolveStudyPosition(variants, { variant: undefined, sentence: 3 })).toEqual({
      variantIndex: 0,
      sentenceIndex: 2,
    });
  });
  it('variante que não existe abre a primeira variante na primeira frase, ignorando o número', () => {
    expect(resolveStudyPosition(variants, { variant: 'apagada', sentence: 3 })).toEqual({
      variantIndex: 0,
      sentenceIndex: 0,
    });
  });
  it('variante sem frases não tem posição de frase', () => {
    expect(resolveStudyPosition(variants, { variant: 'c', sentence: 2 })).toEqual({
      variantIndex: 2,
      sentenceIndex: null,
    });
  });
  it('texto sem variantes não tem posição', () => {
    expect(resolveStudyPosition([], { variant: 'a', sentence: 1 })).toBeNull();
  });
});

describe('C-01: vizinhas e valores da URL', () => {
  it('a próxima, e nenhuma depois da última', () => {
    expect(nextSentenceIndex(0, 3)).toBe(1);
    expect(nextSentenceIndex(1, 3)).toBe(2);
    expect(nextSentenceIndex(2, 3)).toBeNull();
    expect(nextSentenceIndex(0, 1)).toBeNull();
  });
  it('a anterior, e nenhuma antes da primeira', () => {
    expect(previousSentenceIndex(2)).toBe(1);
    expect(previousSentenceIndex(1)).toBe(0);
    expect(previousSentenceIndex(0)).toBeNull();
  });
  it('a URL omite a primeira variante', () => {
    expect(variantParam(['a', 'b'], 'a')).toBeUndefined();
    expect(variantParam(['a', 'b'], 'b')).toBe('b');
  });
  it('o número escrito na URL volta à mesma posição', () => {
    for (const index of [0, 1, 5, 19]) expect(resolveSentenceIndex(20, index + 1)).toBe(index);
  });
});

describe('retomar o Desvendar (4.2)', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const at = (sentenceId: string | null, minute: number) => ({
    sentenceId,
    seenAt: `2026-12-29T12:0${minute}:00.000Z`,
  });

  it('sem posição, no fim do texto ou com frase que não existe mais: a primeira', () => {
    expect(resumeSentenceIndex(ids, null, null)).toBe(0);
    expect(resumeSentenceIndex(ids, at(null, 1), null)).toBe(0);
    expect(resumeSentenceIndex(ids, at('z', 1), null)).toBe(0);
  });

  it('a do servidor ou a do aparelho, a que existir', () => {
    expect(resumeSentenceIndex(ids, at('c', 1), null)).toBe(2);
    expect(resumeSentenceIndex(ids, null, at('b', 1))).toBe(1);
  });

  it('entre as duas vale a vista por último, inclusive quando a última é o fim', () => {
    expect(resumeSentenceIndex(ids, at('c', 1), at('b', 2))).toBe(1);
    expect(resumeSentenceIndex(ids, at('c', 3), at('b', 2))).toBe(2);
    expect(resumeSentenceIndex(ids, at('c', 1), at(null, 2))).toBe(0);
    expect(resumeSentenceIndex(ids, at(null, 3), at('b', 2))).toBe(0);
  });
});
