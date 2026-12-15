import { describe, expect, it } from 'vitest';
import { PLAYBACK_RATES } from '@/domain/practice';
import { settingsPatch } from './schemas';

describe('velocidade padrão no patch de Ajustes (C-16)', () => {
  it.each(PLAYBACK_RATES)('aceita %s', (rate) => {
    expect(settingsPatch.parse({ defaultPlaybackRate: rate })).toEqual({ defaultPlaybackRate: rate });
  });

  it.each([0, 0.6, 2, -1, Number.NaN, '1', null])('recusa %s', (rate) => {
    expect(settingsPatch.safeParse({ defaultPlaybackRate: rate }).success).toBe(false);
  });
});
