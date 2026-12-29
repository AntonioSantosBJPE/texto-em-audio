import { describe, expect, it } from 'vitest';
import { freeSearch, parseScope, type ReviewScope, resolveScope, SCOPE_MAX_TEXTS, scopeParams } from './review-scope';

describe('parseScope', () => {
  it('lê tag com acento, espaço e #, do jeito que a tag é guardada', () => {
    expect(parseScope({ tag: 'inglês' })).toEqual({ kind: 'tag', tag: 'inglês' });
    expect(parseScope({ tag: '#Curso Exemplo' })).toEqual({ kind: 'tag', tag: 'curso-exemplo' });
  });

  it('tag só de números, "true" e "null" chegam do roteador convertidos e continuam tag', () => {
    expect(parseScope({ tag: 2024 })).toEqual({ kind: 'tag', tag: '2024' });
    expect(parseScope({ tag: true })).toEqual({ kind: 'tag', tag: 'true' });
    expect(parseScope({ tag: null })).toEqual({ kind: 'tag', tag: 'null' });
  });

  it('tag e textos juntos: valem os textos; sem texto válido, a tag', () => {
    expect(parseScope({ tag: 'viagem', textos: '14,1' })).toEqual({ kind: 'texts', numbers: [1, 14] });
    expect(parseScope({ tag: 'viagem', textos: 'abc' })).toEqual({ kind: 'tag', tag: 'viagem' });
  });

  it('lista malformada fica só com os números inteiros positivos, sem repetir', () => {
    expect(parseScope({ textos: ' 3,,abc,-2,0,1.5,012,3, 7 ' })).toEqual({ kind: 'texts', numbers: [3, 7] });
    expect(parseScope({ textos: 7 })).toEqual({ kind: 'texts', numbers: [7] });
    for (const raw of [{}, { textos: ',,x' }, { textos: ['1'] }, { tag: '###' }, { tag: {} }]) {
      expect(parseScope(raw)).toEqual({ kind: 'all' });
    }
  });

  it('corta a lista no máximo', () => {
    const textos = Array.from({ length: SCOPE_MAX_TEXTS + 5 }, (_, at) => at + 1).join(',');
    const scope = parseScope({ textos });
    expect(scope.kind === 'texts' && scope.numbers.length).toBe(SCOPE_MAX_TEXTS);
  });
});

describe('scopeParams', () => {
  it('o que sai na URL volta como o mesmo escopo', () => {
    const scopes: ReviewScope[] = [
      { kind: 'all' },
      { kind: 'tag', tag: 'inglês' },
      { kind: 'texts', numbers: [7] },
      { kind: 'texts', numbers: [1, 14] },
    ];
    for (const scope of scopes) {
      expect(parseScope(scopeParams(scope))).toEqual(scope);
    }
    expect(scopeParams({ kind: 'all' })).toEqual({});
    expect(scopeParams({ kind: 'texts', numbers: [7] })).toEqual({ textos: 7 });
    expect(scopeParams({ kind: 'texts', numbers: [1, 14] })).toEqual({ textos: '1,14' });
  });
});

describe('busca do estudo livre', () => {
  it('sem `dificeis`, só os textos valem: a tag é ignorada', () => {
    expect(freeSearch({ textos: '14,1', tag: 'viagem' })).toEqual({ textos: '1,14' });
    expect(freeSearch({ tag: 'viagem' })).toEqual({});
  });

  it('com `dificeis=1`, leva o filtro da lista: tag, textos ou nenhum', () => {
    expect(freeSearch({ dificeis: 1, tag: 'viagem' })).toEqual({ dificeis: 1, tag: 'viagem' });
    expect(freeSearch({ dificeis: '1', textos: 7 })).toEqual({ dificeis: 1, textos: 7 });
    expect(freeSearch({ dificeis: 1 })).toEqual({ dificeis: 1 });
  });

  it('outro valor de `dificeis` é estudo livre comum', () => {
    for (const dificeis of [0, 2, 'sim', true, null]) {
      expect(freeSearch({ dificeis, tag: 'viagem', textos: 3 })).toEqual({ textos: 3 });
    }
  });
});

describe('C-02: resolveScope', () => {
  const texts = [
    { textId: 'a', number: 1, tags: ['viagem'] },
    { textId: 'b', number: 14, tags: ['viagem', 'iniciante'] },
    { textId: 'c', number: 2, tags: [] },
  ];

  it('tag e textos viram os IDs do escopo; "Todos" não filtra', () => {
    expect(resolveScope({ kind: 'tag', tag: 'viagem' }, texts).textIds).toEqual(['a', 'b']);
    expect(resolveScope({ kind: 'texts', numbers: [2, 14] }, texts).textIds).toEqual(['b', 'c']);
    expect(resolveScope({ kind: 'all' }, texts)).toEqual({ scope: { kind: 'all' }, textIds: null });
  });

  it('o que sumiu sai do escopo, e sem sobra cai em "Todos"', () => {
    expect(resolveScope({ kind: 'texts', numbers: [2, 99] }, texts)).toEqual({
      scope: { kind: 'texts', numbers: [2] },
      textIds: ['c'],
    });
    const all = { scope: { kind: 'all' }, textIds: null };
    expect(resolveScope({ kind: 'texts', numbers: [99] }, texts)).toEqual(all);
    expect(resolveScope({ kind: 'tag', tag: 'sumiu' }, texts)).toEqual(all);
  });
});
