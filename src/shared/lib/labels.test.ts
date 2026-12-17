import { expect, it } from 'vitest';
import { listensLabel, numberLabel, sentencesLabel, textsLabel, totalLabel } from './labels';

it('número com três algarismos', () => {
  expect(numberLabel(3)).toBe('003');
  expect(numberLabel(120)).toBe('120');
  expect(numberLabel(1234)).toBe('1234');
});

it('duração em segundos abaixo de um minuto e meio, depois em minutos', () => {
  expect(totalLabel(45_000)).toBe('45 s');
  expect(totalLabel(89_000)).toBe('89 s');
  expect(totalLabel(90_000)).toBe('2 min');
  expect(totalLabel(8 * 60_000)).toBe('8 min');
});

it('singular com um e plural nos demais', () => {
  expect(textsLabel(1)).toBe('1 texto');
  expect(textsLabel(0)).toBe('0 textos');
  expect(listensLabel(1)).toBe('1 escuta');
  expect(listensLabel(23)).toBe('23 escutas');
  expect(sentencesLabel(1)).toBe('1 frase');
  expect(sentencesLabel(14)).toBe('14 frases');
  expect(sentencesLabel(0)).toBe('sem frases');
});
