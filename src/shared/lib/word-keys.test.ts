import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { wordKeys } from './word-keys';

describe('wordKeys', () => {
  it('a raiz alcança todas as consultas de palavras, e cada uma tem a sua', () => {
    const client = new QueryClient();
    const keys = [
      wordKeys.text('a'),
      wordKeys.text('b'),
      wordKeys.dictionary(),
      wordKeys.dictionary('en'),
      wordKeys.detail('en', 'go'),
      wordKeys.detail('es', 'go'),
      wordKeys.sentences('en', 'go', 1),
      wordKeys.sentences('en', 'go', 2),
      wordKeys.triage('a'),
      wordKeys.byText(),
    ];
    for (const key of keys) client.setQueryData(key, 1);
    expect(client.getQueryCache().findAll({ queryKey: wordKeys.all })).toHaveLength(keys.length);
  });
});
