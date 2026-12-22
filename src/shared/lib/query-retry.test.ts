import { describe, expect, it } from 'vitest';
import { retryQuery } from './query-retry';

describe('nova tentativa de leitura', () => {
  it('a sessão recusada não é tentada de novo; o resto, até três vezes', () => {
    expect(retryQuery(0, new Response('', { status: 401 }))).toBe(false);
    expect(retryQuery(0, new Response('', { status: 500 }))).toBe(true);
    expect(retryQuery(2, new Error('sem rede'))).toBe(true);
    expect(retryQuery(3, new Error('sem rede'))).toBe(false);
  });
});
