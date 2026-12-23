import type { AnyRouter } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { chunksLoaded, watchRouteChunks } from './route-chunks';

const preload = async () => undefined;

function watch(options: Record<string, unknown>) {
  watchRouteChunks({ routesById: { '/tela': { options } } } as unknown as AnyRouter);
}

describe('pedaços das telas', () => {
  it('uma peça por carregar segura a troca; sem `preload`, ela está na memória', () => {
    watch({ component: { preload } });
    expect(chunksLoaded(['/tela'])).toBe(false);
    watch({ component: {} });
    expect(chunksLoaded(['/tela'])).toBe(true);
  });

  it('a peça que falha no lugar (`failsInPlace`) não segura, mas as outras da rota seguem valendo', () => {
    watch({ component: { preload, failsInPlace: true } });
    expect(chunksLoaded(['/tela'])).toBe(true);
    watch({ component: { preload, failsInPlace: true }, errorComponent: { preload } });
    expect(chunksLoaded(['/tela'])).toBe(false);
  });

  it('rota desconhecida vale como não carregada', () => {
    watch({});
    expect(chunksLoaded(['/outra'])).toBe(false);
  });
});
