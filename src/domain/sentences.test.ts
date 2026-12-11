import { describe, expect, it } from 'vitest';
import {
  type DistributeSentence,
  distributeTranslation,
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
      { original: 'One two', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
      { original: 'Three four.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
      { original: 'Five', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
      { original: 'Six', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
    ]);
  });

  it('texto vazio ou só espaços não dá frases', () => {
    expect(divideText('')).toEqual([]);
    expect(divideText('  \n \t \n')).toEqual([]);
  });

  it('espaços repetidos viram um só e frases novas não têm ID', () => {
    const [sentence] = divideText('  Hello    there.  ');
    expect(sentence).toEqual({
      original: 'Hello there.',
      endsParagraph: true,
      translation: '',
      note: '',
      startMs: null,
      endMs: null,
    });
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
      { original: 'A b.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
      { original: 'C d.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
      { original: 'E f.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
    ]);
    expect(joined).toBe('A b. C d.\n\nE f.');
  });
});

describe('C-03: operações nas frases', () => {
  const base: SentenceDraft[] = [
    {
      id: 'a',
      original: 'One two three.',
      endsParagraph: false,
      translation: '',
      note: '',
      startMs: null,
      endMs: null,
    },
    { id: 'b', original: 'Four five.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
    { id: 'c', original: 'Six seven.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
  ];

  it('juntar mantém o ID da primeira e o fim de parágrafo da segunda', () => {
    const result = mergeWithPrevious(base, 1);
    expect(result).toEqual([
      {
        id: 'a',
        original: 'One two three. Four five.',
        endsParagraph: true,
        translation: '',
        note: '',
        startMs: null,
        endMs: null,
      },
      { id: 'c', original: 'Six seven.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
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
      { id: 'b', original: 'Four', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
      { original: 'five.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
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
      translation: '',
      note: '',
      startMs: null,
      endMs: null,
    });
    expect(editSentence(base, 1, '   ')).toEqual(base);
  });

  it('apagar a última do parágrafo passa o fim para a anterior', () => {
    expect(removeSentence(base, 1)).toEqual([
      {
        id: 'a',
        original: 'One two three.',
        endsParagraph: true,
        translation: '',
        note: '',
        startMs: null,
        endMs: null,
      },
      { id: 'c', original: 'Six seven.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
    ]);
  });

  it('apagar do meio do parágrafo não mexe nos outros', () => {
    const three: SentenceDraft[] = [
      { id: 'a', original: 'A.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
      { id: 'b', original: 'B.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
      { id: 'c', original: 'C.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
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

describe('C-01: tradução e nota nos ajustes', () => {
  const at = (id: string, translation: string, note: string, endsParagraph = false): SentenceDraft => ({
    id,
    original: `Frase ${id}.`,
    endsParagraph,
    translation,
    note,
    startMs: null,
    endMs: null,
  });

  it('corrigir o original mantém tradução e nota', () => {
    const [edited] = editSentence([at('a', 'Sentença a.', 'nota\nem duas linhas')], 0, 'Frase nova.');
    expect(edited).toMatchObject({ original: 'Frase nova.', translation: 'Sentença a.', note: 'nota\nem duas linhas' });
  });

  it('juntar une a tradução com espaço e a nota com quebra de linha', () => {
    const [merged] = mergeWithPrevious([at('a', 'Um.', 'n1'), at('b', 'Dois.', 'n2', true)], 1);
    expect(merged).toMatchObject({ id: 'a', translation: 'Um. Dois.', note: 'n1\nn2' });
  });

  it('juntar com um lado vazio fica só com o outro, sem separador sobrando', () => {
    const only = (translation: string, note: string, first: boolean) => {
      const filled = at('x', translation, note);
      const empty = at('y', '', '');
      const [merged] = mergeWithPrevious(first ? [filled, empty] : [empty, filled], 1);
      return [merged?.translation, merged?.note];
    };
    expect(only('Um.', 'n1', true)).toEqual(['Um.', 'n1']);
    expect(only('Dois.', 'n2', false)).toEqual(['Dois.', 'n2']);
  });

  it('juntar duas frases sem tradução nem nota deixa vazio', () => {
    const [merged] = mergeWithPrevious([at('a', '', ''), at('b', '', '')], 1);
    expect([merged?.translation, merged?.note]).toEqual(['', '']);
  });

  it('dividir deixa tradução e nota na primeira parte e a segunda nasce vazia', () => {
    const result = splitSentence([at('a', 'Um dois.', 'nota')], 0, 'Frase'.length);
    expect(result[0]).toMatchObject({ id: 'a', translation: 'Um dois.', note: 'nota' });
    expect(result[1]).toMatchObject({ translation: '', note: '' });
  });

  it('apagar leva tradução e nota junto; as outras frases ficam como estão', () => {
    const list = [at('a', 'Um.', 'n1'), at('b', 'Dois.', 'n2', true)];
    expect(removeSentence(list, 0)).toEqual([list[1]]);
  });

  it('frase nova da divisão do texto nasce sem tradução nem nota', () => {
    expect(divideText('One.')[0]).toMatchObject({ translation: '', note: '' });
  });
});

describe('C-02: distribuir a tradução completa', () => {
  // Variante: parágrafos com as quantidades dadas; `done` marca posições já traduzidas.
  function variant(counts: number[], done: number[] = []): DistributeSentence[] {
    return counts
      .flatMap((count, paragraph) =>
        Array.from({ length: count }, (_, position) => ({
          original: `O${paragraph}${position}.`,
          endsParagraph: position === count - 1,
          translation: '',
        })),
      )
      .map((item, index) => (done.includes(index) ? { ...item, translation: 'Já.' } : item));
  }
  const texts = (fills: { text: string }[]) => fills.map((fill) => fill.text);

  it('mesmo número de parágrafos e de frases: preenche tudo, um a um', () => {
    const { fills, result } = distributeTranslation(variant([2, 1]), 'A1. A2.\n\nB1.');
    expect(fills).toEqual([
      { index: 0, text: 'A1.' },
      { index: 1, text: 'A2.' },
      { index: 2, text: 'B1.' },
    ]);
    expect(result).toEqual({ kind: 'paragraphs', skipped: [] });
  });

  it('parágrafo com outra quantidade de frases fica de fora; os demais são preenchidos', () => {
    const { fills, result } = distributeTranslation(variant([2, 2, 1]), 'A1. A2.\n\nB1.\n\nC1.');
    expect(fills).toEqual([
      { index: 0, text: 'A1.' },
      { index: 1, text: 'A2.' },
      { index: 4, text: 'C1.' },
    ]);
    expect(result).toEqual({ kind: 'paragraphs', skipped: [{ paragraph: 2, sentences: 2, translated: 1 }] });
  });

  it('número de parágrafos diferente mas mesmo total de frases: preenche na ordem', () => {
    const { fills, result } = distributeTranslation(variant([2, 1]), 'A1. A2. A3.');
    expect(texts(fills)).toEqual(['A1.', 'A2.', 'A3.']);
    expect(fills.map((fill) => fill.index)).toEqual([0, 1, 2]);
    expect(result).toEqual({ kind: 'total' });
  });

  it('nada bate: não preenche e devolve os dois totais', () => {
    const { fills, result } = distributeTranslation(variant([2, 1]), 'A1. A2.');
    expect(fills).toEqual([]);
    expect(result).toEqual({ kind: 'none', sentences: 3, translated: 2 });
  });

  it('uma frase por linha vira um parágrafo por frase', () => {
    const { fills, result } = distributeTranslation(variant([1, 1, 1]), 'A\nB\nC');
    expect(texts(fills)).toEqual(['A', 'B', 'C']);
    expect(result).toEqual({ kind: 'paragraphs', skipped: [] });
  });

  it('frase já traduzida no meio é mantida e ocupa o lugar no alinhamento', () => {
    const { fills } = distributeTranslation(variant([3], [1]), 'A1. A2. A3.');
    expect(fills).toEqual([
      { index: 0, text: 'A1.' },
      { index: 2, text: 'A3.' },
    ]);
    const total = distributeTranslation(variant([2, 1], [1]), 'A1. A2. A3.');
    expect(total.fills).toEqual([
      { index: 0, text: 'A1.' },
      { index: 2, text: 'A3.' },
    ]);
  });

  it('só espaços na tradução da frase conta como vazia', () => {
    const list = variant([1]).map((item) => ({ ...item, translation: '   ' }));
    expect(distributeTranslation(list, 'Um.').fills).toEqual([{ index: 0, text: 'Um.' }]);
  });

  it('tradução completa vazia ou variante sem frases não preenche nada', () => {
    expect(distributeTranslation(variant([2]), '').result).toEqual({ kind: 'none', sentences: 2, translated: 0 });
    expect(distributeTranslation([], 'Um.').result).toEqual({ kind: 'none', sentences: 0, translated: 1 });
    expect(distributeTranslation([], '').fills).toEqual([]);
  });

  it('usa a mesma divisão da 1.2 (Mr. não corta)', () => {
    const { fills } = distributeTranslation(variant([2]), 'Sr. Silva saiu. Mr. Smith ficou.');
    expect(texts(fills)).toEqual(['Sr. Silva saiu.', 'Mr. Smith ficou.']);
  });
});

describe('C-02: tempos nas operações', () => {
  const timed = (id: string, startMs: number | null, endMs: number | null, extra: Partial<SentenceDraft> = {}) =>
    ({
      id,
      original: `Frase ${id} com palavras.`,
      endsParagraph: false,
      translation: `tr ${id}`,
      note: `nota ${id}`,
      startMs,
      endMs,
      ...extra,
    }) satisfies SentenceDraft;
  const times = (list: readonly SentenceDraft[]) => list.map((s) => [s.id, s.startMs, s.endMs]);
  const all = () => [timed('a', 500, 1000), timed('b', 1000, 2000), timed('c', 2000, 3000)];

  it('corrigir a frase mantém os tempos, a tradução e a nota', () => {
    const result = editSentence(all(), 1, 'Texto novo.');
    expect(result[1]).toMatchObject({
      original: 'Texto novo.',
      startMs: 1000,
      endMs: 2000,
      translation: 'tr b',
      note: 'nota b',
    });
    expect(times(result)).toEqual(times(all()));
  });

  it('juntar duas marcadas vai do início da primeira ao fim da segunda (no meio)', () => {
    expect(times(mergeWithPrevious(all(), 1))).toEqual([
      ['a', 500, 2000],
      ['c', 2000, 3000],
    ]);
  });

  it('juntar na primeira e na última frase', () => {
    expect(times(mergeWithPrevious(all(), 2))).toEqual([
      ['a', 500, 1000],
      ['b', 1000, 3000],
    ]);
    expect(times(mergeWithPrevious([timed('a', 0, 400), timed('b', 400, 900)], 1))).toEqual([['a', 0, 900]]);
  });

  it('juntar com uma delas sem tempo deixa a frase unida sem tempo', () => {
    expect(times(mergeWithPrevious([timed('a', 0, 1000), timed('b', null, null), timed('c', 2000, 3000)], 1))).toEqual([
      ['a', null, null],
      ['c', 2000, 3000],
    ]);
    expect(times(mergeWithPrevious([timed('a', null, null), timed('b', 0, 1000)], 1))).toEqual([['a', null, null]]);
  });

  it('juntar não muda os tempos das outras frases', () => {
    const merged = mergeWithPrevious(all(), 1);
    expect(times(merged.slice(1))).toEqual([['c', 2000, 3000]]);
  });

  it('dividir deixa as duas partes sem tempo e não mexe nas outras', () => {
    const result = splitSentence(all(), 1, 8);
    expect(times(result)).toEqual([
      ['a', 500, 1000],
      ['b', null, null],
      [undefined, null, null],
      ['c', 2000, 3000],
    ]);
  });

  it('dividir a primeira e a última frase', () => {
    expect(times(splitSentence(all(), 0, 8))).toEqual([
      ['a', null, null],
      [undefined, null, null],
      ['b', 1000, 2000],
      ['c', 2000, 3000],
    ]);
    expect(times(splitSentence(all(), 2, 8)).slice(2)).toEqual([
      ['c', null, null],
      [undefined, null, null],
    ]);
  });

  it('dividir uma frase sem tempo e corte inválido não inventam tempo', () => {
    expect(times(splitSentence([timed('a', null, null)], 0, 8))).toEqual([
      ['a', null, null],
      [undefined, null, null],
    ]);
    expect(times(splitSentence(all(), 0, 0))).toEqual(times(all()));
  });

  it('apagar leva o tempo junto e as vizinhas não mudam (primeira, meio e última)', () => {
    expect(times(removeSentence(all(), 0))).toEqual([
      ['b', 1000, 2000],
      ['c', 2000, 3000],
    ]);
    expect(times(removeSentence(all(), 1))).toEqual([
      ['a', 500, 1000],
      ['c', 2000, 3000],
    ]);
    expect(times(removeSentence(all(), 2))).toEqual([
      ['a', 500, 1000],
      ['b', 1000, 2000],
    ]);
  });

  it('dividir o texto de novo dá frases sem tempo', () => {
    expect(divideText('One. Two.').map((s) => [s.startMs, s.endMs])).toEqual([
      [null, null],
      [null, null],
    ]);
  });
});
