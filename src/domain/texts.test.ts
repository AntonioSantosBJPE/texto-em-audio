import { describe, expect, it } from 'vitest';
import { normalizeSourceUrl, variantLabelProblems } from './texts';

describe('fonte', () => {
  it('vazia vira null', () => {
    expect(normalizeSourceUrl('')).toBeNull();
    expect(normalizeSourceUrl('   ')).toBeNull();
  });

  it('sem protocolo completa com https://', () => {
    expect(normalizeSourceUrl('exemplo.com/a')).toBe('https://exemplo.com/a');
    expect(normalizeSourceUrl('localhost:3000/x')).toBe('https://localhost:3000/x');
  });

  it('http e https passam como estão', () => {
    expect(normalizeSourceUrl(' http://exemplo.com/a ')).toBe('http://exemplo.com/a');
    expect(normalizeSourceUrl('https://exemplo.com')).toBe('https://exemplo.com');
  });

  it('outros protocolos e lixo não valem', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JavaScript:1',
      'ftp://exemplo.com',
      'data:text/html,x',
      'a b',
      'https://',
    ]) {
      expect(normalizeSourceUrl(bad)).toBeUndefined();
    }
  });
});

describe('nomes de variante', () => {
  it('uma variante pode ficar sem nome', () => {
    expect(variantLabelProblems([''])).toEqual([]);
  });

  it('com várias, nome vazio ou repetido é problema', () => {
    expect(variantLabelProblems(['A', ' ', 'a', 'B'])).toEqual([
      { index: 1, problem: 'empty' },
      { index: 2, problem: 'repeated' },
    ]);
    expect(variantLabelProblems(['A', 'B'])).toEqual([]);
  });
});
