import { describe, expect, it } from 'vitest';
import { extractWords } from './extract';

const terms = (sentence: string) => extractWords(sentence, 'en').map((word) => word.term);

describe('extractWords', () => {
  it('devolve termo em minúscula e posições do texto original', () => {
    expect(extractWords('The cat, THE hat.', 'en')).toEqual([
      { term: 'the', start: 0, end: 3, surface: 'The' },
      { term: 'cat', start: 4, end: 7, surface: 'cat' },
      { term: 'the', start: 9, end: 12, surface: 'THE' },
      { term: 'hat', start: 13, end: 16, surface: 'hat' },
    ]);
  });

  it('mantém apóstrofo e hífen do meio, retos no termo', () => {
    expect(terms("I’m well-known, rock'n'roll and don‘t; co‐op")).toEqual([
      "i'm",
      'well-known',
      "rock'n'roll",
      'and',
      "don't",
      'co-op',
    ]);
  });

  it('tira aspas simples em volta, possessivo plural e hífen solto', () => {
    expect(terms("'Hello' said the students' pre- and post-war ‘boss’ -ish")).toEqual([
      'hello',
      'said',
      'the',
      'students',
      'pre',
      'and',
      'post-war',
      'boss',
      'ish',
    ]);
  });

  it('separa em travessão, reticências, barra e hífen duplo', () => {
    expect(terms('yes—no–maybe… wait...what and/or well--then')).toEqual([
      'yes',
      'no',
      'maybe',
      'wait',
      'what',
      'and',
      'or',
      'well',
      'then',
    ]);
  });

  it('não junta a palavra partida por hífen no fim de linha', () => {
    expect(terms('exam-\nple')).toEqual(['exam', 'ple']);
  });

  it('junta e apaga o hífen invisível', () => {
    expect(terms('exam\u00adple')).toEqual(['example']);
  });

  it('normaliza acento composto sem deslocar as posições', () => {
    const sentence = 'Un cafe\u0301 más';
    const [, cafe, mas] = extractWords(sentence, 'es');
    expect(cafe).toEqual({ term: 'café', start: 3, end: 8, surface: 'cafe\u0301' });
    expect(sentence.slice(mas?.start, mas?.end)).toBe('más');
  });

  it('deixa fora por inteiro o que tem algarismo', () => {
    expect(terms('B2 3rd 31 COVID-19 3-year-old 1990s 9h30 ½ ok')).toEqual(['ok']);
  });

  it('deixa fora e-mail, endereço, @usuário e sigla com pontos, sem mexer nas vizinhas', () => {
    const sentence = 'Mail john.doe@mail.example.co.uk or http://a.io/x?y=z or www.site.fr, ok';
    expect(terms(sentence)).toEqual(['mail', 'or', 'or', 'ok']);
    expect(terms('see example.com/path and uol.com.br by @maria')).toEqual(['see', 'and', 'by']);
    expect(terms('The U.S. team, e.g. at 5 p.m. today')).toEqual(['the', 'team', 'at', 'today']);
    const words = extractWords(sentence, 'en');
    expect(words.map((word) => sentence.slice(word.start, word.end))).toEqual(words.map((word) => word.surface));
  });

  it('não confunde ponto sem espaço com endereço', () => {
    expect(terms('The end.Then go.')).toEqual(['the', 'end', 'then', 'go']);
    expect(terms('end.community')).toEqual(['end', 'community']);
  });

  it('termo com mais de 64 caracteres depois de normalizado não é palavra', () => {
    const fits = 'a'.repeat(64);
    expect(terms(`${fits} ${fits}a ${'b'.repeat(5000)} go`)).toEqual([fits, 'go']);
    // Decomposto ocupa o dobro no texto; o que conta é o termo.
    expect(terms('e\u0301'.repeat(64))).toEqual(['é'.repeat(64)]);
  });
});
