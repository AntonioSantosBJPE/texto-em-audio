import { describe, expect, it } from 'vitest';
import type { Language } from '../settings';
import { extractWords } from './extract';
import { suggestBase, suggestIgnore } from './suggest';

const ignore = (term: string, sentences: string[], language: Language = 'en') =>
  suggestIgnore(
    sentences.flatMap((sentence) =>
      extractWords(sentence, language)
        .filter((word) => word.term === term)
        .map((word) => ({ ...word, sentence })),
    ),
    language,
  );

describe('suggestIgnore', () => {
  it('sugere o que só aparece com maiúscula e ao menos uma vez no meio da frase', () => {
    expect(ignore('london', ['London is big.', 'I love London.'])).toBe(true);
    expect(ignore('hill', ['We saw Mr. Hill.'])).toBe(true);
    expect(ignore('smith', ['We saw J. Smith.'])).toBe(true);
    expect(ignore('anna', ['Then, Anna left.'])).toBe(true);
  });

  it('não sugere o que também aparece em minúscula', () => {
    expect(ignore('will', ['Ask Will now.', 'It will rain.'])).toBe(false);
  });

  it.each([
    'Stop it.',
    '“Stop it.”',
    'He said, "Stop it."',
    'He said, “Stop it.”',
    'He said: Stop it.',
    'Wait. Stop it.',
    '"Wait!" Stop it.',
    'So do I. Stop it.',
    '— Stop it.',
    'No - Stop it.',
    'No — Stop it.',
    'No – Stop it.',
    '¿ Stop it?',
    'They yelled « Stop » twice.',
  ])('começo de frase ou de fala não conta: %s', (sentence) => {
    expect(ignore('stop', [sentence])).toBe(false);
  });

  it('não tira conclusão de título todo em maiúsculas', () => {
    expect(ignore('house', ['THE OLD HOUSE'])).toBe(false);
    expect(ignore('house', ['THE OLD HOUSE', 'The house.'])).toBe(false);
    expect(ignore('nasa', ['NASA AT NIGHT', 'We like NASA a lot.'])).toBe(true);
  });

  it('não vale para I e contrações, dias e meses', () => {
    expect(ignore('i', ['Yes, I know.'])).toBe(false);
    expect(ignore("i'm", ["Yes, I'm here."])).toBe(false);
    expect(ignore('monday', ['See you on Monday.'])).toBe(false);
    expect(ignore('mondays', ['I hate Mondays.'])).toBe(false);
    expect(ignore("friday's", ["Read Friday's paper."])).toBe(false);
    expect(ignore('march', ['It ends in March.'])).toBe(false);
    expect(ignore('março', ['Chega em Março.'], 'pt-BR')).toBe(false);
    expect(ignore('lunes', ['El Lunes no.'], 'es')).toBe(false);
  });

  it('não sugere em alemão, nem sem ocorrência', () => {
    expect(ignore('haus', ['Das Haus ist alt.'], 'de')).toBe(false);
    expect(suggestIgnore([], 'en')).toBe(false);
  });
});

const DICTIONARY = new Set(
  (
    'walk like need add stop hop hope fill visit use see die lie tie study carry box glass watch wish go potato care car ' +
    'star run make swim agree free dog john it he let hi new alway the she thi k th r b bu ye yo ha wa do se we fee ' +
    'even morn dur boss clas open play'
  ).split(' '),
);
const base = (term: string) => suggestBase(term, 'en', (candidate) => DICTIONARY.has(candidate));

describe('suggestBase', () => {
  it.each([
    ["john's", 'john'],
    ['dogs', 'dog'],
    ['cares', 'care'],
    ['boxes', 'box'],
    ['glasses', 'glass'],
    ['watches', 'watch'],
    ['wishes', 'wish'],
    ['potatoes', 'potato'],
    ['studies', 'study'],
    ['ties', 'tie'],
    ['walked', 'walk'],
    ['liked', 'like'],
    ['needed', 'need'],
    ['added', 'add'],
    ['stopped', 'stop'],
    ['hopped', 'hop'],
    ['hoped', 'hope'],
    ['filled', 'fill'],
    ['visited', 'visit'],
    ['used', 'use'],
    ['played', 'play'],
    ['opened', 'open'],
    ['agreed', 'agree'],
    ['studied', 'study'],
    ['carried', 'carry'],
    ['died', 'die'],
    ['walking', 'walk'],
    ['making', 'make'],
    ['swimming', 'swim'],
    ['lying', 'lie'],
    ['studying', 'study'],
    ['seeing', 'see'],
    ['cared', 'care'],
  ])('%s → %s', (term, expected) => {
    expect(base(term)).toBe(expected);
  });

  it.each([
    'this',
    'his',
    'its',
    'yes',
    'bus',
    'news',
    'red',
    'bed',
    'shed',
    'king',
    'thing',
    'always',
    'as',
    'us',
    'boss',
    'class',
    'seed',
    'feed',
    'evening',
    'morning',
    'during',
    "it's",
    "he's",
    "let's",
    'cats',
    'walk',
  ])('não sugere nada para %s', (term) => {
    expect(base(term)).toBeNull();
  });

  it('não toma o passado de um verbo por outro de consoante dobrada', () => {
    expect(suggestBase('stared', 'en', (term) => term === 'star')).toBeNull();
    expect(suggestBase('caring', 'en', (term) => term === 'car')).toBeNull();
  });

  it('não sobra base de uma letra, nem "es" onde só cabe "s"', () => {
    expect(suggestBase('as', 'en', () => true)).toBeNull();
    expect(suggestBase('ying', 'en', () => true)).toBeNull();
    expect(suggestBase('cares', 'en', (term) => term === 'car')).toBeNull();
  });

  it('sugere o irregular mesmo sem a base no dicionário', () => {
    const none = () => false;
    expect(suggestBase('was', 'en', none)).toBe('be');
    expect(suggestBase('has', 'en', none)).toBe('have');
    expect(suggestBase('went', 'en', none)).toBe('go');
    expect(suggestBase('children', 'en', none)).toBe('child');
  });

  it('só vale em inglês', () => {
    expect(suggestBase('dogs', 'es', () => true)).toBeNull();
    expect(suggestBase('was', 'pt-BR', () => true)).toBeNull();
  });
});
