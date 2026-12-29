import { afterEach, describe, expect, it } from 'vitest';
import { hardList, hardRow } from './hard-test-utils';
import { dropHeldList, holdList, matchingList, restoreList } from './held-list';

afterEach(dropHeldList);

describe('4.4 D11: a lista guardada', () => {
  const list = {
    entry: 'entrada',
    userId: 'ana',
    data: hardList([hardRow(0)]),
    shown: 20,
    revealed: new Set<string>(),
    sentenceId: null,
  };

  it('só volta para a mesma conta na mesma entrada do histórico', () => {
    holdList(list);
    expect(matchingList('bia', 'entrada')).toBeNull();
    expect(restoreList('bia', 'entrada')).toBeNull();
    expect(matchingList('ana', 'outra')).toBeNull();
    expect(restoreList('ana', 'entrada')).toEqual(list);
  });
});
