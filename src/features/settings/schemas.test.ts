import { describe, expect, it } from 'vitest';
import { PLAYBACK_RATES } from '@/domain/practice';
import { TIMEZONE_NAMES } from '@/domain/timezones';
import { settingsPatch } from './schemas';

describe('velocidade padrão no patch de Ajustes (C-16)', () => {
  it.each(PLAYBACK_RATES)('aceita %s', (rate) => {
    expect(settingsPatch.parse({ defaultPlaybackRate: rate })).toEqual({ defaultPlaybackRate: rate });
  });

  it.each([0, 0.6, 2, -1, Number.NaN, '1', null])('recusa %s', (rate) => {
    expect(settingsPatch.safeParse({ defaultPlaybackRate: rate }).success).toBe(false);
  });
});

describe('C-06: fuso no patch de Ajustes', () => {
  it.each(TIMEZONE_NAMES)('aceita %s', (name) => {
    expect(settingsPatch.parse({ timezone: name })).toEqual({ timezone: name });
  });

  it.each([
    '',
    'UTC',
    'America/Sao_Paulo',
    'america/recife',
    'America/Recife ',
    'Recife',
    'lixo',
    'x'.repeat(65),
    3,
    null,
  ])('recusa %j', (name) => {
    expect(settingsPatch.safeParse({ timezone: name }).success).toBe(false);
  });
});
