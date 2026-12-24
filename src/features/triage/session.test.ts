import { describe, expect, it } from 'vitest';
import type { Word } from '@/domain/words/ops';
import { keepShown, move, nextUndecided, pendingItems, sessionEntries, tally } from './session';

const word = (term: string, extra: Partial<Word> = {}): Word => ({
  term,
  status: 'new',
  baseTerm: null,
  meaning: '',
  ...extra,
});
const items = (...terms: string[]) => terms.map((term) => ({ term }));
const pending = (...terms: string[]) => terms.map((term) => ({ origin: term, term }));

describe('D13: o que entra na triagem', () => {
  it('só as unidades novas, na ordem dos itens', () => {
    const words = [
      word('a', { status: 'known' }),
      word('b'),
      word('c', { baseTerm: 'a', status: 'new' }),
      word('d', { status: 'ignored' }),
      word('e'),
    ];
    expect(pendingItems(items('e', 'a', 'c', 'd', 'b'), words)).toEqual(pending('e', 'b'));
  });

  it('agrupamento ainda não confirmado: entra a base, com a frase do item da forma', () => {
    const words = [word('am', { baseTerm: 'be' }), word('be'), word('is', { baseTerm: 'be' })];
    expect(pendingItems(items('am', 'is'), words)).toEqual([{ origin: 'am', term: 'be' }]);
  });
});

describe('estado vivo dos itens', () => {
  it('status escolhido decide; voltar a "nova" desfaz', () => {
    const [entry] = sessionEntries(pending('a'), [word('a', { status: 'learning' })]);
    expect(entry).toMatchObject({ term: 'a', status: 'learning', decided: true });
    expect(sessionEntries(pending('a'), [word('a')])[0]?.decided).toBe(false);
  });

  it('forma agrupada numa base decidida conta como decidida, com o status da base', () => {
    const words = [word('am', { baseTerm: 'be', status: 'known' }), word('be', { status: 'known' })];
    expect(sessionEntries(pending('am'), words)[0]).toMatchObject({ term: 'am', decided: true, status: 'known' });
  });

  it('base que continua nova toma o lugar da forma e pede decisão (§7, item 3)', () => {
    const words = [word('am', { baseTerm: 'be' }), word('be')];
    expect(sessionEntries(pending('am'), words)[0]).toMatchObject({ origin: 'am', term: 'be', decided: false });
  });

  it('base que já é item não se repete: a forma fica como decidida', () => {
    const words = [word('am', { baseTerm: 'be' }), word('be')];
    const entries = sessionEntries(pending('am', 'be'), words);
    expect(entries.map((entry) => [entry.term, entry.decided])).toEqual([
      ['am', true],
      ['be', false],
    ]);
  });

  it('duas formas da mesma base nova: a base aparece uma vez só', () => {
    const words = [word('am', { baseTerm: 'be' }), word('is', { baseTerm: 'be' }), word('be')];
    const entries = sessionEntries(pending('am', 'is'), words);
    expect(entries.map((entry) => entry.term)).toEqual(['be', 'is']);
    expect(entries.filter((entry) => !entry.decided)).toHaveLength(1);
  });
});

describe('a lista não troca de item durante a visita', () => {
  const grouped = (status: 'new' | 'known') => [word('am', { baseTerm: 'be', status }), word('be', { status })];
  const shownBase = () => keepShown(pending('am'), sessionEntries(pending('am'), grouped('new')));

  it('a base que tomou o lugar da forma continua nele depois de decidida', () => {
    const kept = shownBase();
    expect(sessionEntries(kept, grouped('known'))[0]).toMatchObject({
      term: 'be',
      baseTerm: null,
      status: 'known',
      decided: true,
    });
    expect(keepShown(kept, sessionEntries(kept, grouped('known')))).toBe(kept);
  });

  it('agrupamento desfeito ou recusado: volta a forma', () => {
    expect(sessionEntries(shownBase(), [word('am')])[0]).toMatchObject({ term: 'am', decided: false });
  });

  it('a base mostrada que vira forma de outra decidida segue no lugar, com a base', () => {
    const words = [
      word('am', { baseTerm: 'exist', status: 'known' }),
      word('be', { baseTerm: 'exist', status: 'known' }),
      word('exist', { status: 'known' }),
    ];
    expect(sessionEntries(shownBase(), words)[0]).toMatchObject({ term: 'be', baseTerm: 'exist', decided: true });
  });
});

describe('navegação e contas', () => {
  const words = [word('a', { status: 'known' }), word('b'), word('c', { status: 'learning' }), word('d')];
  const entries = sessionEntries(pending('a', 'b', 'c', 'd'), words);
  const done = sessionEntries(pending('a'), [word('a', { status: 'ignored' })]);

  it('escolher avança para a próxima sem decisão, dando a volta', () => {
    expect(nextUndecided(entries, 0)).toBe(1);
    expect(nextUndecided(entries, 1)).toBe(3);
    expect(nextUndecided(entries, 3)).toBe(1);
    expect(nextUndecided(done, 0)).toBe(1);
  });

  it('as setas param nas pontas; o fim só existe sem pendência', () => {
    expect(move(entries, 0, -1)).toBe(0);
    expect(move(entries, 3, 1)).toBe(3);
    expect(move(done, 0, 1)).toBe(1);
    expect(move(done, 1, -1)).toBe(0);
  });

  it('conta por status só as decididas', () => {
    expect(tally(entries)).toEqual({ total: 4, decided: 2, known: 1, learning: 1, ignored: 0 });
  });
});
