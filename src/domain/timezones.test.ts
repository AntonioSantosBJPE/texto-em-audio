import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TIMEZONE,
  deviceTimezone,
  formatUtcOffset,
  isTimezone,
  localDay,
  TIMEZONE_NAMES,
  TIMEZONES,
  timezoneLabel,
  timezoneOffsetMinutes,
} from './timezones';

const DEC = Date.UTC(2026, 11, 15, 12);
const JUL = Date.UTC(2026, 6, 15, 12);

describe('C-06: fusos do Brasil', () => {
  it('são quatro, ordenados do mais a leste ao mais a oeste, com a cidade', () => {
    expect(TIMEZONES).toEqual([
      { name: 'America/Noronha', city: 'Fernando de Noronha' },
      { name: 'America/Recife', city: 'Recife' },
      { name: 'America/Manaus', city: 'Manaus' },
      { name: 'America/Rio_Branco', city: 'Rio Branco' },
    ]);
    expect(TIMEZONE_NAMES.map((name) => timezoneOffsetMinutes(name, DEC))).toEqual([-120, -180, -240, -300]);
  });

  it('o padrão é Recife e está na lista', () => {
    expect(DEFAULT_TIMEZONE).toBe('America/Recife');
    expect(isTimezone(DEFAULT_TIMEZONE)).toBe(true);
  });

  it('isTimezone aceita só os quatro, com a grafia exata', () => {
    for (const name of TIMEZONE_NAMES) expect(isTimezone(name)).toBe(true);
    for (const bad of [
      '',
      'UTC',
      'America/Sao_Paulo',
      'america/recife',
      'America/Recife ',
      'Recife',
      'x'.repeat(65),
      3,
      null,
      undefined,
    ]) {
      expect(isTimezone(bad)).toBe(false);
    }
  });

  it('o deslocamento não muda no verão do hemisfério norte (o Brasil não tem horário de verão)', () => {
    for (const name of TIMEZONE_NAMES) {
      expect(timezoneOffsetMinutes(name, JUL)).toBe(timezoneOffsetMinutes(name, DEC));
    }
  });

  it('formatUtcOffset usa o menos tipográfico, meia hora e o zero', () => {
    expect(formatUtcOffset(-180)).toBe('UTC−3');
    expect(formatUtcOffset(-120)).toBe('UTC−2');
    expect(formatUtcOffset(330)).toBe('UTC+5:30');
    expect(formatUtcOffset(-210)).toBe('UTC−3:30');
    expect(formatUtcOffset(0)).toBe('UTC±0');
  });

  it('o rótulo traz a cidade e o deslocamento', () => {
    expect(timezoneLabel('America/Recife', DEC)).toBe('Recife (UTC−3)');
    expect(timezoneLabel('America/Noronha', DEC)).toBe('Fernando de Noronha (UTC−2)');
    expect(timezoneLabel('America/Manaus', DEC)).toBe('Manaus (UTC−4)');
    expect(timezoneLabel('America/Rio_Branco', DEC)).toBe('Rio Branco (UTC−5)');
  });

  describe('localDay (o dia de cada sessão, D10)', () => {
    it('a virada do dia muda com o fuso', () => {
      const at = '2026-12-06T02:30:00.000Z';
      expect(localDay(at, 'America/Noronha')).toBe('2026-12-06');
      expect(localDay(at, 'America/Recife')).toBe('2026-12-05');
      expect(localDay(at, 'America/Rio_Branco')).toBe('2026-12-05');
    });

    it('a virada do ano', () => {
      expect(localDay('2027-01-01T02:30:00.000Z', 'America/Noronha')).toBe('2027-01-01');
      expect(localDay('2027-01-01T02:30:00.000Z', 'America/Recife')).toBe('2026-12-31');
      expect(localDay('2027-01-01T03:00:00.000Z', 'America/Recife')).toBe('2027-01-01');
    });

    it('meia-noite exata local pertence ao dia que começa', () => {
      expect(localDay('2026-12-06T03:00:00.000Z', 'America/Recife')).toBe('2026-12-06');
      expect(localDay('2026-12-06T02:59:59.999Z', 'America/Recife')).toBe('2026-12-05');
    });
  });

  describe('deviceTimezone', () => {
    afterEach(() => vi.restoreAllMocks());

    const pretend = (timeZone: string) => {
      const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
      vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
        this: Intl.DateTimeFormat,
      ) {
        return { ...resolved.call(this), timeZone };
      });
    };

    it('devolve o do aparelho quando é um dos quatro', () => {
      pretend('America/Manaus');
      expect(deviceTimezone()).toBe('America/Manaus');
    });

    it('devolve null quando o aparelho está em outro fuso', () => {
      pretend('Europe/Lisbon');
      expect(deviceTimezone()).toBeNull();
      vi.restoreAllMocks();
      pretend('America/Sao_Paulo');
      expect(deviceTimezone()).toBeNull();
    });
  });
});
