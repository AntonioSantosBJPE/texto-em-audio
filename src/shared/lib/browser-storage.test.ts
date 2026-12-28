import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserStorage } from './browser-storage';

describe('browserStorage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sem localStorage no ambiente, não há onde guardar', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(browserStorage()).toBeNull();
  });

  it('devolve o do navegador', () => {
    const storage = {};
    vi.stubGlobal('localStorage', storage);
    expect(browserStorage()).toBe(storage);
  });

  it('bloqueado, lança só de ser lido: vale como não ter', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('SecurityError');
      },
    });
    try {
      expect(browserStorage()).toBeNull();
    } finally {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });
});
