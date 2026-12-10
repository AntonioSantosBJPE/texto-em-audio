import { describe, expect, it } from 'vitest';
import {
  divideText,
  editSentence,
  joinSentences,
  mergeWithPrevious,
  removeSentence,
  type SentenceDraft,
  splitSentence,
} from './sentences';

const texts = (input: string) => divideText(input).map((sentence) => sentence.original);

// Texto de exemplo do protótipo (design/telas/cadastro.html), conteúdo fictício.
const SAMPLE =
  'I am Oliver Grant. I am a man and I am 31 years old. I am British. I am from Wales, so I am Welsh. I am a nurse. I am short, thin and calm.\n\nMy sister Emma is a girl: she is 12 years old. She is from Wales too. She is a student, and she is a swimmer. She is very brave. She is short, thin and funny. I am very fond of her!\n\nYou are Italian. You are a teacher, right? You are very polite! I am happy to meet you.';

describe('C-01: divisão em frases', () => {
  it('corta em ponto, exclamação e interrogação seguidos de maiúscula', () => {
    expect(texts('It is late. Go home! Why wait? Fine.')).toEqual(['It is late.', 'Go home!', 'Why wait?', 'Fine.']);
  });

  it('não corta em Mr., Mrs., Dr. e companhia', () => {
    expect(texts('Mr. Smith met Dr. Jones. Mrs. Lee left.')).toEqual(['Mr. Smith met Dr. Jones.', 'Mrs. Lee left.']);
    expect(texts('Prof. Hill saw Ms. Fox vs. Jr. Cole, etc. They left.')).toEqual([
      'Prof. Hill saw Ms. Fox vs. Jr. Cole, etc. They left.',
    ]);
  });

  it('iniciais não cortam, mas "I" é o pronome e corta', () => {
    expect(texts('J. K. Hill wrote it. She read it.')).toEqual(['J. K. Hill wrote it.', 'She read it.']);
    expect(texts('So do I. He left.')).toEqual(['So do I.', 'He left.']);
    expect(texts('I live in the U.S. My sister lives in Spain.')).toEqual([
      'I live in the U.S.',
      'My sister lives in Spain.',
    ]);
  });

  it('a.m. e p.m. cortam antes de maiúscula e não antes de minúscula', () => {
    expect(texts('It opens at 7 a.m. Monday is busy.')).toEqual(['It opens at 7 a.m.', 'Monday is busy.']);
    expect(texts('It opens at 7 a.m. and closes at 9 p.m. today.')).toEqual([
      'It opens at 7 a.m. and closes at 9 p.m. today.',
    ]);
  });

  it('decimais não cortam', () => {
    expect(texts('It costs 3.50 dollars. Pay now.')).toEqual(['It costs 3.50 dollars.', 'Pay now.']);
  });

  it('aspas: fecha na frase; "she asked" em minúscula continua', () => {
    expect(texts('"Where are you?" she asked. "At home," I said.')).toEqual([
      '"Where are you?" she asked.',
      '"At home," I said.',
    ]);
    expect(texts('He said "Go." Then he left.')).toEqual(['He said "Go."', 'Then he left.']);
    expect(texts('(It was late.) Nobody cared.')).toEqual(['(It was late.)', 'Nobody cared.']);
  });

  it('aspas francesas: o espaço antes de » fica na frase, mesmo não separável', () => {
    expect(texts('Il a dit : « Non. » Puis il est parti.')).toEqual(['Il a dit : « Non. »', 'Puis il est parti.']);
    expect(texts('Il a dit : «\u00a0Non.\u00a0» Puis il est parti.')).toEqual([
      'Il a dit : « Non. »',
      'Puis il est parti.',
    ]);
    expect(texts('Il a dit : « Non.» Puis il est parti.')).toEqual(['Il a dit : « Non.»', 'Puis il est parti.']);
    expect(texts('Il a dit : « Non. Puis il est parti. »')).toEqual(['Il a dit : « Non.', 'Puis il est parti. »']);
  });

  it('aspas francesas: dividir, montar e dividir de novo dá as mesmas frases', () => {
    const first = divideText('Il a dit : « Non. » Puis il est parti. « Oui ? » Fin.\nAutre ligne.');
    expect(divideText(joinSentences(first))).toEqual(first);
  });

  it('?! e reticências', () => {
    expect(texts('Really?! Yes. Well... I think so. Well... maybe not.')).toEqual([
      'Really?!',
      'Yes.',
      'Well...',
      'I think so.',
      'Well... maybe not.',
    ]);
    expect(texts('Wait… Stop.')).toEqual(['Wait…', 'Stop.']);
  });

  it('"No. 5" não corta, mas "No." sem número corta', () => {
    expect(texts('Take seat No. 5 now. Sit.')).toEqual(['Take seat No. 5 now.', 'Sit.']);
    expect(texts('She said No. He stayed.')).toEqual(['She said No.', 'He stayed.']);
  });

  it('numeração de lista não corta', () => {
    expect(texts('1. Open the door. 2. Close it.')).toEqual(['1. Open the door.', '2. Close it.']);
  });

  it('toda quebra de linha encerra a frase e o parágrafo', () => {
    expect(divideText('One two\nThree four. Five\r\n\r\nSix')).toEqual([
      { original: 'One two', endsParagraph: true },
      { original: 'Three four.', endsParagraph: false },
      { original: 'Five', endsParagraph: true },
      { original: 'Six', endsParagraph: true },
    ]);
  });

  it('texto vazio ou só espaços não dá frases', () => {
    expect(divideText('')).toEqual([]);
    expect(divideText('  \n \t \n')).toEqual([]);
  });

  it('espaços repetidos viram um só e frases novas não têm ID', () => {
    const [sentence] = divideText('  Hello    there.  ');
    expect(sentence).toEqual({ original: 'Hello there.', endsParagraph: true });
    expect('id' in (sentence ?? {})).toBe(false);
  });
});

describe('C-02: texto completo', () => {
  it('o texto de exemplo dá 16 frases em 3 parágrafos', () => {
    const sentences = divideText(SAMPLE);
    expect(sentences).toHaveLength(16);
    expect(sentences.filter((sentence) => sentence.endsParagraph)).toHaveLength(3);
    expect(sentences[3]?.original).toBe('I am from Wales, so I am Welsh.');
  });

  it('montar e dividir de novo dá as mesmas frases e parágrafos', () => {
    const sentences = divideText(SAMPLE);
    const joined = joinSentences(sentences);
    expect(joined).toBe(SAMPLE);
    expect(divideText(joined)).toEqual(sentences);
  });

  it('texto montado tem linha em branco só entre parágrafos', () => {
    const joined = joinSentences([
      { original: 'A b.', endsParagraph: false },
      { original: 'C d.', endsParagraph: true },
      { original: 'E f.', endsParagraph: true },
    ]);
    expect(joined).toBe('A b. C d.\n\nE f.');
  });
});

describe('C-03: operações nas frases', () => {
  const base: SentenceDraft[] = [
    { id: 'a', original: 'One two three.', endsParagraph: false },
    { id: 'b', original: 'Four five.', endsParagraph: true },
    { id: 'c', original: 'Six seven.', endsParagraph: true },
  ];

  it('juntar mantém o ID da primeira e o fim de parágrafo da segunda', () => {
    const result = mergeWithPrevious(base, 1);
    expect(result).toEqual([
      { id: 'a', original: 'One two three. Four five.', endsParagraph: true },
      { id: 'c', original: 'Six seven.', endsParagraph: true },
    ]);
  });

  it('juntar a primeira (sem anterior) ou índice fora não faz nada', () => {
    expect(mergeWithPrevious(base, 0)).toEqual(base);
    expect(mergeWithPrevious(base, 9)).toEqual(base);
  });

  it('dividir: a primeira parte conserva o ID, a segunda é nova e herda o parágrafo', () => {
    const result = splitSentence(base, 1, 'Four'.length);
    expect(result).toEqual([
      base[0],
      { id: 'b', original: 'Four', endsParagraph: false },
      { original: 'five.', endsParagraph: true },
      base[2],
    ]);
    expect('id' in (result[2] ?? {})).toBe(false);
  });

  it('dividir numa ponta ou fora da frase não faz nada', () => {
    expect(splitSentence(base, 0, 0)).toEqual(base);
    expect(splitSentence(base, 0, 999)).toEqual(base);
    expect(splitSentence(base, 7, 3)).toEqual(base);
  });

  it('editar conserva ID e parágrafo; texto em branco não apaga a frase', () => {
    expect(editSentence(base, 1, '  Four   and  five. ')[1]).toEqual({
      id: 'b',
      original: 'Four and five.',
      endsParagraph: true,
    });
    expect(editSentence(base, 1, '   ')).toEqual(base);
  });

  it('apagar a última do parágrafo passa o fim para a anterior', () => {
    expect(removeSentence(base, 1)).toEqual([
      { id: 'a', original: 'One two three.', endsParagraph: true },
      { id: 'c', original: 'Six seven.', endsParagraph: true },
    ]);
  });

  it('apagar do meio do parágrafo não mexe nos outros', () => {
    const three: SentenceDraft[] = [
      { id: 'a', original: 'A.', endsParagraph: false },
      { id: 'b', original: 'B.', endsParagraph: false },
      { id: 'c', original: 'C.', endsParagraph: true },
    ];
    expect(removeSentence(three, 1)).toEqual([three[0], three[2]]);
  });

  it('apagar a primeira frase do texto não tem anterior para herdar', () => {
    expect(removeSentence(base, 0)).toEqual([base[1], base[2]]);
  });

  it('não altera a lista recebida', () => {
    const copy = structuredClone(base);
    mergeWithPrevious(base, 1);
    splitSentence(base, 0, 3);
    editSentence(base, 0, 'x');
    removeSentence(base, 1);
    expect(base).toEqual(copy);
  });
});
