import { describe, expect, it } from 'vitest';
import { formatDuration, formatTenths } from '@/shared/lib/format-duration';

describe('formatDuration', () => {
  it('formata zero', () => {
    expect(formatDuration(0)).toBe('0:00');
  });

  it('usa m:ss abaixo de 1 hora', () => {
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(3_599_000)).toBe('59:59');
  });

  it('usa h:mm:ss a partir de 1 hora', () => {
    expect(formatDuration(3_600_000)).toBe('1:00:00');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
  });

  it('arredonda os segundos para baixo', () => {
    expect(formatDuration(1_999)).toBe('0:01');
    expect(formatDuration(59_999)).toBe('0:59');
  });
});

describe('formatTenths', () => {
  it('mostra décimos e arredonda ao mais próximo', () => {
    expect(formatTenths(0)).toBe('0:00.0');
    expect(formatTenths(1_700)).toBe('0:01.7');
    expect(formatTenths(67_449)).toBe('1:07.4');
    expect(formatTenths(67_451)).toBe('1:07.5');
  });

  it('não escreve 0:60 quando o arredondamento passa do minuto', () => {
    expect(formatTenths(59_960)).toBe('1:00.0');
  });
});
