import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceDayKey, isDayMarked, markDay } from './device-day';

const DAY = '2026-12-09';
const NEXT = '2026-12-10';

describe('3.2 C-03 e C-04: o dia marcado no aparelho', () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    data.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('guarda uma chave por conta e por coisa, e vale só naquele dia', () => {
    markDay('goal-banner', 'ana', DAY);
    expect([...data]).toEqual([['hoje:meta-batida:ana', DAY]]);
    expect(isDayMarked('goal-banner', 'ana', DAY)).toBe(true);
    expect(isDayMarked('goal-banner', 'ana', NEXT)).toBe(false);
    expect(isDayMarked('goal-banner', 'bia', DAY)).toBe(false);
    expect(isDayMarked('risk-hidden', 'ana', DAY)).toBe(false);
  });

  it('lê o que outra carga da página gravou e sobrescreve no dia seguinte', () => {
    data.set(deviceDayKey('risk-hidden', 'caio'), DAY);
    expect(isDayMarked('risk-hidden', 'caio', DAY)).toBe(true);
    markDay('risk-hidden', 'caio', NEXT);
    expect([...data]).toEqual([['hoje:risco-oculto:caio', NEXT]]);
  });

  it('armazenamento que lança: vale a memória', () => {
    const fail = () => {
      throw new Error('QuotaExceededError');
    };
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail });
    expect(isDayMarked('goal-banner', 'duda', DAY)).toBe(false);
    markDay('goal-banner', 'duda', DAY);
    expect(isDayMarked('goal-banner', 'duda', DAY)).toBe(true);
  });

  it('sem armazenamento nenhum: vale a memória', () => {
    vi.stubGlobal('localStorage', undefined);
    markDay('risk-hidden', 'edu', DAY);
    expect(isDayMarked('risk-hidden', 'edu', DAY)).toBe(true);
  });
});
