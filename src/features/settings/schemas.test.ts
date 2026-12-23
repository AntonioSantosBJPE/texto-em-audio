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

describe('2.1c D10: configurações dos cards', () => {
  const accepts = (patch: unknown) => settingsPatch.safeParse(patch).success;

  it('aceita as pontas das faixas, as duas ordens e os tipos', () => {
    for (const patch of [
      { newCardsPerDay: 0 },
      { newCardsPerDay: 100 },
      { reviewsPerDay: 25 },
      { reviewsPerDay: 1000 },
      { newCardOrder: 'mixed' },
      { newCardOrder: 'last' },
      { listeningCards: false },
      { readingCards: true },
    ]) {
      expect(accepts(patch), JSON.stringify(patch)).toBe(true);
    }
  });

  it('recusa fora da faixa, fora do passo e tipo errado', () => {
    for (const patch of [
      { newCardsPerDay: -5 },
      { newCardsPerDay: 105 },
      { newCardsPerDay: 3 },
      { reviewsPerDay: 0 },
      { reviewsPerDay: 1025 },
      { reviewsPerDay: 40 },
      { newCardOrder: 'first' },
      { listeningCards: 'false' },
    ]) {
      expect(accepts(patch), JSON.stringify(patch)).toBe(false);
    }
  });
});
