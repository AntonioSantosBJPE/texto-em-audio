import { describe, expect, it } from 'vitest';
import { normalizeTag, normalizeTags, TAG_MAX_LENGTH } from './tags';

describe('C-04: tags', () => {
  it('"#Vida Diária" vira "vida-diária"', () => {
    expect(normalizeTag('#Vida Diária')).toBe('vida-diária');
  });

  it('tira símbolos, junta espaços e hífens e apara as pontas', () => {
    expect(normalizeTag('  ##Curso   Exemplo!  ')).toBe('curso-exemplo');
    expect(normalizeTag('a - b')).toBe('a-b');
    expect(normalizeTag('-x-')).toBe('x');
    expect(normalizeTag('nível 2')).toBe('nível-2');
  });

  it('corta em 30 caracteres sem deixar hífen no fim', () => {
    expect(normalizeTag('a'.repeat(50))).toHaveLength(TAG_MAX_LENGTH);
    expect(normalizeTag(`${'a'.repeat(29)} bcd`)).toBe('a'.repeat(29));
  });

  it('forma decomposta e composta dão a mesma tag', () => {
    expect(normalizeTag('Café')).toBe(normalizeTag('Café'));
  });

  it('repetidas, vazias e a 11ª não entram', () => {
    expect(normalizeTags(['#A', 'a', ' ', '###', 'b'])).toEqual(['a', 'b']);
    const many = Array.from({ length: 12 }, (_, index) => `t${index}`);
    expect(normalizeTags(many)).toEqual(many.slice(0, 10));
  });
});
