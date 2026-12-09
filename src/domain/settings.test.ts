import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS, isLanguage, isValidGoal, languagesConflict } from './settings';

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
