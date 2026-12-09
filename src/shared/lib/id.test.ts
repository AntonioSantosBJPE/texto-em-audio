import { describe, expect, it } from 'vitest';
import { newId } from './id';

const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
  it('devolve UUID v7 válido', () => {
    expect(newId()).toMatch(V7);
  });

  it('ordena pelo tempo de criação', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      ids.push(newId());
      // biome-ignore lint/performance/noAwaitInLoops: a espera entre ids é o ponto do teste
      await new Promise((resolve) => setTimeout(resolve, 3));
    }
    expect([...ids].sort()).toEqual(ids);
  });
});
