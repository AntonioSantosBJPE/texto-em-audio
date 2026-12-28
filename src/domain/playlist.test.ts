import { describe, expect, it } from 'vitest';
import { PLAYABLE_MAX_VARIANTS } from './audio';
import {
  buildQueue,
  type Criterion,
  canGoNext,
  criterionKey,
  DEFAULT_CRITERION,
  DEFAULT_OUVIR_SEARCH,
  EMPTY_CRITERION,
  moveItem,
  NO_EDIT,
  type OuvirSearch,
  ouvirSearchParams,
  type PlayableText,
  parseOuvirSearch,
  phaseCounts,
  planPlaylist,
  quickLists,
  removeAt,
  reorderRest,
  selectTexts,
  shuffleWithSeed,
  summarize,
  tagCounts,
} from './playlist';
import type { Phase } from './texts';

let nextId = 0;
function text(number: number, phase: Phase = 'new', tags: string[] = [], durationMs = 1000): PlayableText {
  nextId += 1;
  return {
    textId: `text-${number}-${nextId}`,
    number,
    title: `Texto ${number}`,
    phase,
    tags,
    variantId: `variant-${number}`,
    durationMs,
    listens: 0,
    lastListenedAt: null,
    idleDays: null,
  };
}
const numbers = (items: readonly { number: number }[]) => items.map((item) => item.number);
const crit = (overrides: Partial<Criterion>): Criterion => ({ ...EMPTY_CRITERION, ...overrides });

describe('C-01: selectTexts', () => {
  const texts = [
    text(5, 'done', ['a']),
    text(2, 'mastering', ['b']),
    text(9, 'done', ['a', 'b']),
    text(1, 'new', []),
    text(7, 'practicing', ['c']),
  ];

  it('por fase: junta as fases escolhidas, por número', () => {
    expect(numbers(selectTexts(texts, crit({ mode: 'phase', phases: ['done', 'mastering'] })))).toEqual([2, 5, 9]);
  });

  it('por tags: qualquer uma das tags basta', () => {
    expect(numbers(selectTexts(texts, crit({ mode: 'tags', tags: ['b', 'c'] })))).toEqual([2, 7, 9]);
  });

  it('por textos: só os números escolhidos, e os que não existem somem', () => {
    expect(numbers(selectTexts(texts, crit({ mode: 'texts', numbers: [9, 1, 99] })))).toEqual([1, 9]);
  });

  it('só o modo ativo conta: fases guardadas não valem no modo tags', () => {
    expect(numbers(selectTexts(texts, crit({ mode: 'tags', tags: ['c'], phases: ['done'], numbers: [1] })))).toEqual([
      7,
    ]);
  });

  it('critério vazio não seleciona nada, em cada modo', () => {
    for (const mode of ['phase', 'tags', 'texts'] as const) expect(selectTexts(texts, crit({ mode }))).toEqual([]);
  });

  it('texto com a mesma identidade não entra duas vezes', () => {
    const one = text(3, 'done');
    expect(selectTexts([one, one], crit({ phases: ['done'] }))).toEqual([one]);
  });

  it('não muda a entrada', () => {
    const copy = [...texts];
    selectTexts(texts, crit({ phases: ['done'] }));
    expect(texts).toEqual(copy);
  });
});

describe('C-01: contagens e rápidas', () => {
  const texts = [
    text(1, 'done', ['x', 'y'], 60_000),
    text(2, 'done', ['x'], 30_000),
    text(3, 'mastering', ['y', 'z'], 10_000),
    text(4, 'new', ['z', 'z', 'w'], 5_000),
  ];

  it('phaseCounts traz todas as fases, com 0', () => {
    expect(phaseCounts(texts)).toEqual({ new: 1, unraveling: 0, practicing: 0, mastering: 1, done: 2 });
  });

  it('tagCounts: mais textos primeiro, empate pelo nome, tag repetida no texto conta uma vez', () => {
    expect(tagCounts(texts)).toEqual([
      { tag: 'x', count: 2 },
      { tag: 'y', count: 2 },
      { tag: 'z', count: 2 },
      { tag: 'w', count: 1 },
    ]);
  });

  it('as contagens batem com a seleção do mesmo critério', () => {
    for (const { tag, count } of tagCounts(texts)) {
      expect(selectTexts(texts, crit({ mode: 'tags', tags: [tag] }))).toHaveLength(count);
    }
    for (const phase of ['new', 'mastering', 'done'] as const) {
      expect(selectTexts(texts, crit({ phases: [phase] }))).toHaveLength(phaseCounts(texts)[phase]);
    }
  });

  it('summarize soma a duração', () => {
    expect(summarize(texts)).toEqual({ count: 4, durationMs: 105_000 });
    expect(summarize([])).toEqual({ count: 0, durationMs: 0 });
  });

  it('rápidas: Concluídos, Dominando e as duas tags com mais textos, com contagem e duração', () => {
    const quick = quickLists(texts);
    expect(quick.map((item) => [item.key, item.label, item.count, item.durationMs])).toEqual([
      ['phase:done', 'Concluídos', 2, 90_000],
      ['oldest', 'Há mais tempo sem ouvir', 2, 90_000],
      ['phase:mastering', 'Dominando', 1, 10_000],
      ['tag:x', 'x', 2, 90_000],
      ['tag:y', 'y', 2, 70_000],
    ]);
    expect(quick[3]?.criterion).toEqual(crit({ mode: 'tags', phases: ['mastering', 'done'], tags: ['x'] }));
    expect(quick[0]?.criterion).toEqual(crit({ mode: 'phase', phases: ['done'] }));
  });

  it('rápida sem texto não sai', () => {
    expect(quickLists([text(1, 'new')])).toEqual([]);
    expect(quickLists([text(1, 'done')]).map((item) => item.key)).toEqual(['phase:done', 'oldest']);
  });
});

describe('C-02: shuffleWithSeed', () => {
  const items = Array.from({ length: 20 }, (_, index) => index);

  it('a mesma semente dá a mesma ordem; outra semente, outra', () => {
    expect(shuffleWithSeed(items, 42)).toEqual(shuffleWithSeed(items, 42));
    expect(shuffleWithSeed(items, 42)).not.toEqual(shuffleWithSeed(items, 43));
  });

  it('é uma permutação e não muda a entrada', () => {
    const copy = [...items];
    const shuffled = shuffleWithSeed(items, 7);
    expect(items).toEqual(copy);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(items);
    expect(shuffled).not.toEqual(items);
  });

  it('valores conhecidos (guarda o algoritmo: a ordem salva no aparelho depende dele)', () => {
    expect(shuffleWithSeed([1, 2, 3, 4, 5], 1)).toEqual([5, 3, 2, 1, 4]);
    expect(shuffleWithSeed([1, 2, 3, 4, 5], 0)).toEqual([5, 3, 4, 1, 2]);
  });

  it('valores conhecidos numa lista maior (calculados à parte, com o mesmo mulberry32)', () => {
    expect(shuffleWithSeed(items, 42)).toEqual([13, 0, 19, 4, 6, 1, 9, 16, 14, 17, 5, 10, 18, 3, 7, 2, 11, 15, 8, 12]);
    expect(shuffleWithSeed(items, 2026)).toEqual([
      6, 7, 15, 4, 8, 1, 13, 17, 18, 12, 0, 14, 16, 19, 3, 2, 10, 11, 5, 9,
    ]);
  });

  it('vazio e um item voltam iguais; semente grande e negativa funcionam', () => {
    expect(shuffleWithSeed([], 5)).toEqual([]);
    expect(shuffleWithSeed([1], 5)).toEqual([1]);
    expect(shuffleWithSeed(items, -1)).toEqual(shuffleWithSeed(items, 0xffffffff));
  });

  it('todas as posições podem receber qualquer item (sem viés de borda)', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 200; seed += 1) seen.add(shuffleWithSeed([0, 1, 2, 3], seed)[3] as number);
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe('C-01/C-02: buildQueue', () => {
  const selected = [text(3), text(1), text(2), text(4)];

  it('sem embaralhar e sem edição: número ascendente', () => {
    expect(numbers(buildQueue(selected, NO_EDIT, { shuffle: false, seed: 1 }).items)).toEqual([1, 2, 3, 4]);
  });

  it('tira os removidos', () => {
    const { items } = buildQueue(selected, { removed: [2, 9], order: null }, { shuffle: false, seed: 1 });
    expect(numbers(items)).toEqual([1, 3, 4]);
  });

  it('usa a ordem manual; o que ela não cita vai ao fim por número; número da ordem que não existe é ignorado', () => {
    const { items } = buildQueue(selected, { removed: [], order: [4, 99, 2] }, { shuffle: false, seed: 1 });
    expect(numbers(items)).toEqual([4, 2, 1, 3]);
  });

  it('vários textos fora da ordem manual ficam no fim, por número', () => {
    const many = [text(6), text(5), text(4), text(3), text(2), text(1)];
    const { items } = buildQueue(many, { removed: [], order: [5] }, { shuffle: false, seed: 1 });
    expect(numbers(items)).toEqual([5, 1, 2, 3, 4, 6]);
  });

  it('a ordem manual não ressuscita o removido', () => {
    const { items } = buildQueue(selected, { removed: [4], order: [4, 3] }, { shuffle: false, seed: 1 });
    expect(numbers(items)).toEqual([3, 1, 2]);
  });

  it('embaralhado: sorteia o que sobrou e ignora a ordem manual; a semente decide', () => {
    const edit = { removed: [1], order: [4, 3, 2] };
    const a = buildQueue(selected, edit, { shuffle: true, seed: 5 }).items;
    expect(numbers(a)).toEqual(
      numbers(shuffleWithSeed([text(1), text(2), text(3), text(4)], 5).filter((item) => item.number !== 1)),
    );
    expect(numbers(buildQueue(selected, edit, { shuffle: true, seed: 5 }).items)).toEqual(numbers(a));
    expect([...numbers(a)].sort()).toEqual([2, 3, 4]);
  });

  it('embaralhado, tirar um texto não muda a ordem dos outros (a prévia não se reembaralha)', () => {
    const all = Array.from({ length: 12 }, (_, index) => text(index + 1));
    const full = numbers(buildQueue(all, NO_EDIT, { shuffle: true, seed: 11 }).items);
    const out = full[4] as number;
    const without = numbers(buildQueue(all, { removed: [out], order: null }, { shuffle: true, seed: 11 }).items);
    expect(without).toEqual(full.filter((number) => number !== out));
  });

  it('seleção vazia dá fila vazia, sem corte', () => {
    expect(buildQueue([], NO_EDIT, { shuffle: true, seed: 1 })).toEqual({ items: [], truncated: false });
  });

  it('corta em 500 e avisa; 500 exatos não cortam', () => {
    const many = Array.from({ length: PLAYABLE_MAX_VARIANTS + 1 }, (_, index) => text(index + 1));
    const cut = buildQueue(many, NO_EDIT, { shuffle: false, seed: 1 });
    expect(cut.items).toHaveLength(PLAYABLE_MAX_VARIANTS);
    expect(cut.truncated).toBe(true);
    expect(numbers(cut.items).at(-1)).toBe(PLAYABLE_MAX_VARIANTS);
    const exact = buildQueue(many.slice(0, PLAYABLE_MAX_VARIANTS), NO_EDIT, { shuffle: true, seed: 1 });
    expect(exact.items).toHaveLength(PLAYABLE_MAX_VARIANTS);
    expect(exact.truncated).toBe(false);
  });

  it('o corte vem depois do sorteio', () => {
    const many = Array.from({ length: PLAYABLE_MAX_VARIANTS + 5 }, (_, index) => text(index + 1));
    const { items } = buildQueue(many, NO_EDIT, { shuffle: true, seed: 3 });
    expect(numbers(items)).toEqual(numbers(shuffleWithSeed(many, 3).slice(0, PLAYABLE_MAX_VARIANTS)));
  });

  it('não muda a entrada', () => {
    const copy = [...selected];
    buildQueue(selected, NO_EDIT, { shuffle: true, seed: 1 });
    expect(selected).toEqual(copy);
  });
});

describe('C-03: moveItem e removeAt', () => {
  it('moveItem para frente, para trás e nos extremos', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c', 'd'], 1, 1)).toEqual(['a', 'b', 'c', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 2, 3)).toEqual(['a', 'b', 'd', 'c']);
  });

  it('índice fora da lista (ou fracionado) não muda nada, e a entrada não muda', () => {
    const list = ['a', 'b', 'c'];
    for (const [from, to] of [
      [-1, 1],
      [3, 0],
      [0, 3],
      [0, -1],
      [0.5, 1],
      [0, 1.5],
    ] as const) {
      expect(moveItem(list, from, to)).toEqual(['a', 'b', 'c']);
    }
    expect(moveItem(list, 0, 2)).not.toBe(list);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('removeAt tira o item; fora da lista não muda; a entrada não muda', () => {
    const list = ['a', 'b', 'c'];
    expect(removeAt(list, 0)).toEqual(['b', 'c']);
    expect(removeAt(list, 2)).toEqual(['a', 'b']);
    expect(removeAt(list, 3)).toEqual(['a', 'b', 'c']);
    expect(removeAt(list, -1)).toEqual(['a', 'b', 'c']);
    expect(removeAt(list, 0.5)).toEqual(['a', 'b', 'c']);
    expect(list).toEqual(['a', 'b', 'c']);
  });
});

describe('C-02: reorderRest', () => {
  const base = ['a', 'b', 'c', 'd', 'e', 'f'];

  it('ligado: mantém do início à atual e sorteia só as seguintes', () => {
    const queue = ['c', 'a', 'e', 'b', 'd', 'f'];
    const next = reorderRest(queue, 2, base, { shuffle: true, seed: 9 });
    expect(next.slice(0, 3)).toEqual(['c', 'a', 'e']);
    expect(next.slice(3)).toEqual(shuffleWithSeed(['b', 'd', 'f'], 9));
  });

  it('desligado: as seguintes voltam à ordem-base; as anteriores ficam', () => {
    const queue = ['c', 'a', 'e', 'f', 'd', 'b'];
    expect(reorderRest(queue, 1, base, { shuffle: false, seed: 9 })).toEqual(['c', 'a', 'b', 'd', 'e', 'f']);
  });

  it('desligado: o que a base não cita vai ao fim na ordem em que estava', () => {
    expect(reorderRest(['a', 'z', 'y', 'c', 'b'], 0, ['a', 'b', 'c'], { shuffle: false, seed: 1 })).toEqual([
      'a',
      'b',
      'c',
      'z',
      'y',
    ]);
  });

  it('desligado: vários fora da base ficam no fim, sem trocar de lugar entre si', () => {
    expect(reorderRest(['a', 'z', 'y', 'x', 'w', 'b'], 0, ['a', 'b'], { shuffle: false, seed: 1 })).toEqual([
      'a',
      'b',
      'z',
      'y',
      'x',
      'w',
    ]);
  });

  it('na última faixa não há o que reordenar; no começo (índice 0) a atual fica', () => {
    expect(reorderRest(['x', 'y', 'z'], 2, base, { shuffle: true, seed: 1 })).toEqual(['x', 'y', 'z']);
    expect(reorderRest(['x', 'y', 'z'], 0, ['z', 'y', 'x'], { shuffle: false, seed: 1 })).toEqual(['x', 'z', 'y']);
  });

  it('não muda a entrada', () => {
    const queue = ['c', 'a', 'e', 'b'];
    reorderRest(queue, 0, base, { shuffle: true, seed: 2 });
    expect(queue).toEqual(['c', 'a', 'e', 'b']);
  });
});

describe('criterionKey', () => {
  it('ignora a ordem de escolha e só vale o modo ativo', () => {
    expect(criterionKey(crit({ mode: 'phase', phases: ['done', 'new'] }))).toBe(
      criterionKey(crit({ mode: 'phase', phases: ['new', 'done'], tags: ['x'], numbers: [3] })),
    );
    expect(criterionKey(crit({ mode: 'tags', tags: ['b', 'a'] }))).toBe(
      criterionKey(crit({ mode: 'tags', tags: ['a', 'b'] })),
    );
    expect(criterionKey(crit({ mode: 'texts', numbers: [9, 2, 14] }))).toBe(
      criterionKey(crit({ mode: 'texts', numbers: [2, 14, 9] })),
    );
  });

  it('critérios diferentes têm chaves diferentes, inclusive entre modos', () => {
    const keys = [
      crit({ mode: 'phase', phases: ['done'] }),
      crit({ mode: 'phase', phases: ['mastering'] }),
      crit({ mode: 'phase', phases: ['done', 'mastering'] }),
      crit({ mode: 'tags', tags: ['done'] }),
      crit({ mode: 'tags', tags: ['a', 'b'] }),
      crit({ mode: 'tags', tags: ['a,b'] }),
      crit({ mode: 'texts', numbers: [1] }),
      crit({ mode: 'texts', numbers: [1, 2] }),
      crit({ mode: 'texts', numbers: [12] }),
      crit({ mode: 'phase' }),
      crit({ mode: 'tags' }),
      crit({ mode: 'texts' }),
    ].map(criterionKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('as fases saem na ordem das fases, não na da escolha', () => {
    expect(criterionKey(crit({ phases: ['done', 'new', 'practicing'] }))).toBe('phase:new,practicing,done');
  });
});

describe('C-05: canGoNext', () => {
  const queue = ['a', 'b', 'c'];
  it('há próxima enquanto não é a última', () => {
    expect(canGoNext({ index: 0, queue, playlist: null })).toBe(true);
    expect(canGoNext({ index: 1, queue, playlist: { repeat: false } })).toBe(true);
  });
  it('na última, só com repetir', () => {
    expect(canGoNext({ index: 2, queue, playlist: null })).toBe(false);
    expect(canGoNext({ index: 2, queue, playlist: { repeat: false } })).toBe(false);
    expect(canGoNext({ index: 2, queue, playlist: { repeat: true } })).toBe(true);
  });
  it('repetir numa fila de uma faixa não habilita "Próximo"; fila vazia também não', () => {
    expect(canGoNext({ index: 0, queue: ['a'], playlist: { repeat: true } })).toBe(false);
    expect(canGoNext({ index: 0, queue: [], playlist: { repeat: true } })).toBe(false);
  });
});

describe('C-04: URL de /ouvir', () => {
  const parse = (raw: Record<string, unknown>) => parseOuvirSearch(raw);

  it('sem parâmetros: os padrões (modo fase, embaralhar ligado, repetir desligado)', () => {
    expect(parse({})).toEqual(DEFAULT_OUVIR_SEARCH);
    expect(ouvirSearchParams(DEFAULT_OUVIR_SEARCH)).toEqual({});
  });

  it('lê cada parâmetro', () => {
    expect(
      parse({
        modo: 'tags',
        fases: 'praticando,dominando',
        tags: 'a,b',
        textos: '1,9,14',
        embaralhar: 'nao',
        repetir: 'sim',
      }),
    ).toEqual({
      criterion: { mode: 'tags', phases: ['practicing', 'mastering'], tags: ['a', 'b'], numbers: [1, 9, 14] },
      shuffle: false,
      repeat: true,
      order: 'number',
    });
    expect(parse({ modo: 'textos' }).criterion.mode).toBe('texts');
    expect(parse({ modo: 'fase' }).criterion.mode).toBe('phase');
  });

  it('o roteador entrega um número só como número: continua valendo', () => {
    expect(parse({ textos: 7 }).criterion.numbers).toEqual([7]);
  });

  it('2.1c: número de texto repetido conta uma vez, na ordem em que veio', () => {
    expect(parse({ textos: ' 14 ,1,14, 1' }).criterion.numbers).toEqual([14, 1]);
  });

  it('valor inválido é ignorado', () => {
    const parsed = parse({
      modo: 'outro',
      fases: 'nada,concluido,',
      tags: ' , ,a,a,',
      textos: '0,-1,2.5,abc,3,3,007x,5',
      embaralhar: 'sim',
      repetir: 'nao',
    });
    expect(parsed).toEqual({
      criterion: { mode: 'phase', phases: ['done'], tags: ['a'], numbers: [3, 5] },
      shuffle: true,
      repeat: false,
      order: 'number',
    });
    expect(parse({ fases: ['x'], modo: {}, textos: null, tags: true })).toEqual(DEFAULT_OUVIR_SEARCH);
  });

  it('sem `fases` na URL valem Dominando e Concluídos; `fases=` vazio é nenhuma fase e volta na ida e volta', () => {
    expect(parse({}).criterion.phases).toEqual(['mastering', 'done']);
    expect(parse({ fases: '' }).criterion.phases).toEqual([]);
    const none: OuvirSearch = { ...DEFAULT_OUVIR_SEARCH, criterion: crit({ phases: [] }) };
    expect(ouvirSearchParams(none)).toEqual({ fases: '' });
    expect(parse(ouvirSearchParams(none))).toEqual(none);
    expect(ouvirSearchParams({ ...DEFAULT_OUVIR_SEARCH, criterion: crit({ phases: ['done', 'mastering'] }) })).toEqual(
      {},
    );
  });

  it('fases saem na ordem das fases, sem repetir', () => {
    expect(parse({ fases: 'concluido,novo,concluido' }).criterion.phases).toEqual(['new', 'done']);
  });

  it('limites: 50 tags e 500 textos; o que passa é ignorado', () => {
    const tags = Array.from({ length: 51 }, (_, index) => `t${index}`);
    expect(parse({ tags: tags.join(',') }).criterion.tags).toEqual(tags.slice(0, 50));
    const exact = Array.from({ length: 500 }, (_, index) => index + 1);
    expect(parse({ textos: exact.join(',') }).criterion.numbers).toHaveLength(500);
    expect(parse({ textos: [...exact, 501].join(',') }).criterion.numbers).toEqual(exact);
  });

  it('número gigante é ignorado', () => {
    expect(parse({ textos: '1234567890,12' }).criterion.numbers).toEqual([12]);
    expect(parse({ textos: '123456789' }).criterion.numbers).toEqual([123456789]);
  });

  it('escreve só o que difere do padrão', () => {
    const search: OuvirSearch = {
      criterion: { mode: 'texts', phases: ['done', 'new'], tags: ['b', 'a'], numbers: [14, 1, 9] },
      shuffle: false,
      repeat: true,
      order: 'number',
    };
    expect(ouvirSearchParams(search)).toEqual({
      modo: 'textos',
      fases: 'novo,concluido',
      tags: 'b,a',
      textos: '1,9,14',
      embaralhar: 'nao',
      repetir: 'sim',
    });
    expect(ouvirSearchParams({ ...DEFAULT_OUVIR_SEARCH, shuffle: false })).toEqual({ embaralhar: 'nao' });
    expect(ouvirSearchParams({ ...DEFAULT_OUVIR_SEARCH, repeat: true })).toEqual({ repetir: 'sim' });
    expect(ouvirSearchParams({ ...DEFAULT_OUVIR_SEARCH, criterion: { ...DEFAULT_CRITERION, mode: 'tags' } })).toEqual({
      modo: 'tags',
    });
  });

  it('escrever e ler devolve o mesmo (ida e volta)', () => {
    const search: OuvirSearch = {
      criterion: { mode: 'tags', phases: ['unraveling', 'done'], tags: ['b', 'a'], numbers: [3, 20] },
      shuffle: false,
      repeat: true,
      order: 'number',
    };
    expect(parse(ouvirSearchParams(search))).toEqual({
      ...search,
      criterion: { ...search.criterion, numbers: [3, 20] },
    });
  });
});

describe('C-05: planPlaylist', () => {
  const texts = [text(3, 'done'), text(1, 'done'), text(2, 'mastering'), text(4, 'done')];
  const done: Criterion = { ...EMPTY_CRITERION, phases: ['done'] };
  const base = { criterion: done, edit: NO_EDIT, shuffle: false, repeat: false, seed: 7, rate: 1.25 };

  it('sem embaralhar: só o critério, por número, e a ordem-base é a mesma', () => {
    const plan = planPlaylist(texts, base);
    expect(plan.variantIds).toEqual(['variant-1', 'variant-3', 'variant-4']);
    expect(plan.init).toEqual({
      origin: criterionKey(done),
      repeat: false,
      shuffled: false,
      baseOrder: ['variant-1', 'variant-3', 'variant-4'],
      rate: 1.25,
    });
    expect(plan.truncated).toBe(false);
  });

  it('embaralhado: a fila segue a semente e a ordem-base continua por número', () => {
    const plan = planPlaylist(texts, { ...base, shuffle: true, repeat: true });
    const expected = shuffleWithSeed(['variant-1', 'variant-3', 'variant-4'], 7);
    expect(plan.variantIds).toEqual(expected);
    expect(plan.init).toMatchObject({
      shuffled: true,
      repeat: true,
      baseOrder: ['variant-1', 'variant-3', 'variant-4'],
    });
    expect(planPlaylist(texts, { ...base, shuffle: true }).variantIds).toEqual(expected);
  });

  it('a edição tira os removidos e vale a ordem manual quando não embaralha', () => {
    const plan = planPlaylist(texts, { ...base, edit: { removed: [1], order: [4, 3] } });
    expect(plan.variantIds).toEqual(['variant-4', 'variant-3']);
    expect(plan.init.baseOrder).toEqual(['variant-4', 'variant-3']);
  });

  it('nada casa: fila vazia', () => {
    const plan = planPlaylist(texts, { ...base, criterion: { ...EMPTY_CRITERION, phases: ['new'] } });
    expect(plan.variantIds).toEqual([]);
  });

  it('passa de 500: corta e avisa', () => {
    const many = Array.from({ length: PLAYABLE_MAX_VARIANTS + 3 }, (_, i) => text(i + 1, 'done'));
    const plan = planPlaylist(many, base);
    expect(plan.variantIds).toHaveLength(PLAYABLE_MAX_VARIANTS);
    expect(plan.truncated).toBe(true);
  });
});

describe('há mais tempo sem ouvir', () => {
  const heard = (number: number, lastListenedAt: string | null): PlayableText => ({
    ...text(number, 'done'),
    lastListenedAt,
  });
  const items = [
    heard(1, '2026-03-05T10:00:00.000Z'),
    heard(2, null),
    heard(3, '2026-01-02T10:00:00.000Z'),
    heard(4, null),
    heard(5, '2026-01-02T10:00:00.000Z'),
  ];

  it('nunca ouvido primeiro, depois a escuta mais antiga; empate pelo número', () => {
    const options = { shuffle: false, seed: 1, order: 'oldest' as const };
    expect(numbers(buildQueue(items, { removed: [], order: null }, options).items)).toEqual([2, 4, 3, 5, 1]);
  });

  it('a ordem vai e volta pela URL', () => {
    const search: OuvirSearch = { ...DEFAULT_OUVIR_SEARCH, shuffle: false, order: 'oldest' };
    expect(ouvirSearchParams(search)).toEqual({ embaralhar: 'nao', ordem: 'antigos' });
    expect(parseOuvirSearch({ embaralhar: 'nao', ordem: 'antigos' })).toEqual(search);
    expect(parseOuvirSearch({ ordem: 'outra' }).order).toBe('number');
  });
});
