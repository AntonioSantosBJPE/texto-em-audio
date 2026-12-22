import { describe, expect, it } from 'vitest';
import { normalizeMultiline, normalizeSourceUrl, normalizeTranslation, variantLabelProblems } from './texts';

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

describe('normalização de tradução e nota', () => {
  it('tradução da frase: quebra vira espaço e só espaços é vazio', () => {
    expect(normalizeTranslation('Um\ndois')).toBe('Um dois');
    expect(normalizeTranslation('Um \r\n\n  dois  ')).toBe('Um dois');
    expect(normalizeTranslation(' \n \t ')).toBe('');
  });

  it('nota e tradução completa: as quebras ficam e só espaços é vazio', () => {
    expect(normalizeMultiline('a\n\nb')).toBe('a\n\nb');
    expect(normalizeMultiline('a\r\nb')).toBe('a\nb');
    expect(normalizeMultiline('  \n  ')).toBe('');
  });
});

describe('C-02: normalização da tradução em tempo linear', () => {
  it.each([
    '',
    'a',
    '  a  b  ',
    'a  \n  b',
    'a \r\n\r\n b\rc',
    '\n\n',
    'a\t\n\u00a0b',
    'a    b\nc',
    ' \n a \n ',
    'a\u2028b  c',
  ])('dá o mesmo resultado de antes para %j', (raw) => {
    expect(normalizeTranslation(raw)).toBe(raw.replace(/\s*[\r\n]+\s*/g, ' ').trim());
  });

  it('1 MB de espaços é avaliado em menos de 100 ms', () => {
    const raw = `a${' '.repeat(1_000_000)}b`;
    const start = performance.now();
    normalizeTranslation(raw);
    expect(performance.now() - start).toBeLessThan(100);
  });
});
