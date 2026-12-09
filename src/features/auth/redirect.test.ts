import { describe, expect, it } from 'vitest';
import { safeRedirect } from './redirect';

describe('safeRedirect', () => {
  it.each(['/', '/textos', '/ouvir?x=1&y=2', '/textos/abc#parte'])('aceita caminho interno %s', (path) => {
    expect(safeRedirect(path)).toBe(path);
  });

  it.each([
    '//evil.com',
    'https://evil.com',
    'http://evil.com/x',
    '/\\evil.com',
    '/\t/evil.com',
    '/\n/evil.com',
    'javascript:alert(1)',
    'textos',
    '',
  ])('ignora %j e volta para a raiz', (path) => {
    expect(safeRedirect(path)).toBe('/');
  });

  it('ignora ausência de valor', () => {
    expect(safeRedirect(undefined)).toBe('/');
    expect(safeRedirect(null)).toBe('/');
  });
});
