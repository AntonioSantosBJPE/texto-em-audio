import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS, isLanguage, isValidGoal, isValidMarkOffset, languagesConflict } from './settings';

it('a meta vale de 5 a 180, em múltiplos de 5', () => {
  expect([5, 20, 175, 180].map(isValidGoal)).toEqual([true, true, true, true]);
  expect([0, 4, 7, 22, 185, 5.5, -5, Number.NaN].map(isValidGoal)).toEqual(Array(8).fill(false));
});

it('só os idiomas da lista valem', () => {
  expect(['en', 'pt-BR', 'de'].map(isLanguage)).toEqual([true, true, true]);
  expect(['pt', 'EN', 'ja', '', null].map(isLanguage)).toEqual(Array(5).fill(false));
});

it('texto e tradução iguais são conflito', () => {
  expect(languagesConflict({ defaultTextLanguage: 'es', defaultTranslationLanguage: 'es' })).toBe(true);
  expect(languagesConflict(DEFAULT_SETTINGS)).toBe(false);
});

it('o desconto do toque vale de 0 a 500 ms, de 25 em 25, e o padrão é 150', () => {
  expect([0, 25, 150, 475, 500].map(isValidMarkOffset)).toEqual(Array(5).fill(true));
  expect([-25, 10, 110, 525, 150.5, Number.NaN].map(isValidMarkOffset)).toEqual(Array(6).fill(false));
  expect(DEFAULT_SETTINGS.markOffsetMs).toBe(150);
});
