import { describe, expect, it } from 'vitest';
import { formatSize, formatWholeMb } from './format-size';

describe('tamanho do arquivo', () => {
  it('usa uma casa decimal em MB, com vírgula, e KB abaixo de 1 MB', () => {
    expect(formatSize(1.2 * 1024 * 1024)).toBe('1,2 MB');
    expect(formatSize(50 * 1024 * 1024)).toBe('50,0 MB');
    expect(formatSize(300 * 1024)).toBe('300 KB');
    expect(formatSize(1)).toBe('1 KB');
  });

  it('arredonda para cima o tamanho de um arquivo grande demais', () => {
    expect(formatWholeMb(72 * 1024 * 1024)).toBe('72 MB');
    expect(formatWholeMb(50 * 1024 * 1024 + 1)).toBe('51 MB');
  });
});
