import { describe, expect, it } from 'vitest';
import { countVocabulary, type WordStatus } from './count';
import { applyWordOps, vocabularyOf, type Word, type WordOp } from './ops';

type TextWord = Word & { inText: boolean; note?: string };

const word = (term: string, status: WordStatus = 'new', baseTerm: string | null = null, meaning = ''): TextWord => ({
  term,
  status,
  baseTerm,
  meaning,
  inText: true,
});

type OpBody = WordOp extends infer O
  ? O extends WordOp
    ? Omit<O, 'id' | 'at' | 'source' | 'language'>
    : never
  : never;
const op = (body: OpBody) =>
  ({ id: 'x', at: '2026-12-24T00:00:00.000Z', source: 'words', language: 'en', ...body }) as WordOp;

const run = (words: TextWord[], ...ops: OpBody[]) => applyWordOps(words, ops.map(op));
const summary = (words: TextWord[]) => words.map((w) => `${w.term}:${w.status}:${w.baseTerm ?? '-'}:${w.meaning}`);

describe('applyWordOps', () => {
  it('muda o status da unidade inteira, a partir da base ou de uma forma', () => {
    const words = [word('be'), word('was', 'new', 'be'), word('cat')];
    for (const term of ['be', 'was']) {
      expect(summary(run(words, { kind: 'status', terms: [term], status: 'known' }))).toEqual([
        'be:known:-:',
        'was:known:be:',
        'cat:new:-:',
      ]);
    }
  });

  it('alcança as formas de uma base que não está na lista', () => {
    const words = [word('was', 'new', 'be'), word('is', 'new', 'be')];
    expect(run(words, { kind: 'status', terms: ['was'], status: 'known' }).map((w) => w.status)).toEqual([
      'known',
      'known',
    ]);
  });

  it('aplica na ordem: a última escolha vale', () => {
    const [cat] = run(
      [word('cat')],
      { kind: 'status', terms: ['cat'], status: 'known' },
      { kind: 'status', terms: ['cat'], status: 'ignored' },
    );
    expect(cat?.status).toBe('ignored');
  });

  it('agrupa: a forma e as formas dela vão para a base, com o status da base', () => {
    const words = [word('walk', 'known'), word('walks'), word('walkses', 'new', 'walks')];
    expect(summary(run(words, { kind: 'group', term: 'walks', baseTerm: 'walk' }))).toEqual([
      'walk:known:-:',
      'walks:known:walk:',
      'walkses:known:walk:',
    ]);
  });

  it('um nível só: escolher uma forma leva à base dela', () => {
    const words = [word('be', 'learning'), word('was', 'learning', 'be'), word('were')];
    expect(run(words, { kind: 'group', term: 'were', baseTerm: 'was' })[2]).toMatchObject({
      baseTerm: 'be',
      status: 'learning',
    });
  });

  it('não agrupa sob si mesma nem sob uma forma sua', () => {
    const words = [word('be'), word('was', 'new', 'be')];
    expect(run(words, { kind: 'group', term: 'be', baseTerm: 'was' })).toEqual(words);
    expect(run(words, { kind: 'group', term: 'be', baseTerm: 'be' })).toEqual(words);
  });

  it('cria a base que não existe, com o status e o significado da forma, fora do texto', () => {
    const next = run([word('went', 'learning', null, 'foi')], { kind: 'group', term: 'went', baseTerm: 'go' });
    expect(next[1]).toEqual({ term: 'go', status: 'learning', baseTerm: null, meaning: 'foi', inText: false });
    expect(next[0]).toMatchObject({ baseTerm: 'go', status: 'learning' });
  });

  it('usa o status que o aparelho sabe da base que não está na lista', () => {
    const next = run([word('went')], { kind: 'group', term: 'went', baseTerm: 'go', baseStatus: 'known' });
    expect(next.map((w) => w.status)).toEqual(['known', 'known']);
  });

  it('base sem significado herda o da forma; com significado, fica o dela', () => {
    const group: OpBody = { kind: 'group', term: 'went', baseTerm: 'go' };
    expect(run([word('go'), word('went', 'new', null, 'foi')], group)[0]?.meaning).toBe('foi');
    expect(run([word('go', 'new', null, 'ir'), word('went', 'new', null, 'foi')], group)[0]?.meaning).toBe('ir');
  });

  it('separa com o status que a base tem, e a forma volta a contar sozinha', () => {
    const words = [word('be', 'known'), word('was', 'known', 'be', 'era')];
    const next = run(words, { kind: 'ungroup', term: 'was' }, { kind: 'status', terms: ['be'], status: 'ignored' });
    expect(summary(next)).toEqual(['be:ignored:-:', 'was:known:-:era']);
  });

  it('significado e anotação são da base', () => {
    const words = [
      { ...word('be'), note: '' },
      { ...word('was', 'new', 'be', 'era'), note: '' },
    ];
    const next = run(words, { kind: 'meaning', term: 'was', value: 'ser' }, { kind: 'note', term: 'was', value: 'n' });
    expect(next.map((w) => [w.meaning, w.note])).toEqual([
      ['ser', 'n'],
      ['era', ''],
    ]);
  });

  it('anotação não aparece numa lista que não a tem', () => {
    const words = [word('cat')];
    expect(run(words, { kind: 'note', term: 'cat', value: 'n' })[0]).toBe(words[0]);
  });

  it('não toca no que não mudou nem na lista original', () => {
    const words = [word('cat'), word('dog')];
    const next = run(words, { kind: 'status', terms: ['cat'], status: 'known' });
    expect(next[1]).toBe(words[1]);
    expect(words[0]?.status).toBe('new');
  });
});

describe('vocabularyOf', () => {
  it('conta o grupo uma vez e deixa fora a base que não está no texto', () => {
    const words = [
      { ...word('go', 'known'), inText: false },
      word('went', 'known', 'go'),
      word('gone', 'known', 'go'),
      { ...word('be', 'known'), inText: false },
      word('cat'),
    ];
    expect(countVocabulary(vocabularyOf(words))).toMatchObject({ known: 1, new: 1, total: 2, percent: 50 });
  });
});
