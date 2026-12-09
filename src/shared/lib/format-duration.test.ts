import { describe, expect, it } from 'vitest';
import { formatDuration } from '@/shared/lib/format-duration';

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
