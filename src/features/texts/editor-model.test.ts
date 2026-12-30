import { describe, expect, it } from 'vitest';
import { normalizeTag } from '@/domain/tags';
import { echoSaved, savedText } from './editor-fixtures';
import {
  addVariant,
  applyServerIds,
  applySuggestion,
  confirmTiming,
  countTranslated,
  cutAt,
  divideVariant,
  dropOrphanTiming,
  type EditorValues,
  editAt,
  emptyVariant,
  mergeAt,
  needsDivision,
  nextToCheck,
  nextUntranslated,
  removeAt,
  type SentenceItem,
  stepOf,
  toInput,
  undoSuggestion,
  validate,
  valuesFromSource,
  withAudioReplaced,
  withPendingSentence,
  withPendingTag,
} from './editor-model';
import { editorSearch } from './editor-search';
import { countSuggestion } from './suggestion-counts';

const base = { id: '0190a000-0000-7000-8000-000000000001', revision: 0 };
const newValues = (): EditorValues =>
  valuesFromSource({ kind: 'new', id: base.id, language: 'en', translationLanguage: 'pt-BR' });
const item = (key: string, original: string, endsParagraph = false, id?: string): SentenceItem => ({
  key,
  original,
  endsParagraph,
  translation: '',
  note: '',
  startMs: null,
  endMs: null,
  ...(id === undefined ? {} : { id }),
});

describe('valuesFromSource', () => {
  it('texto novo começa vazio, com os idiomas dados e uma variante sem nome', () => {
    const values = newValues();
    expect(values).toMatchObject({ title: '', language: 'en', translationLanguage: 'pt-BR', tags: [], notes: '' });
    expect(values.variants).toHaveLength(1);
    expect(values.variants[0]).toMatchObject({ label: '', mode: 'text', text: '', sentences: [] });
  });

  it('texto salvo abre nas frases, com as chaves locais e os IDs do servidor', () => {
    const text = savedText();
    const values = valuesFromSource({ kind: 'edit', text });
    expect(values.variants[0]?.mode).toBe('list');
    expect(values.variants[0]?.sentences.map((s) => s.id)).toEqual(text.variants[0]?.sentences.map((s) => s.id));
    expect(new Set(values.variants[0]?.sentences.map((s) => s.key)).size).toBe(2);
  });
});

describe('traduções e notas no documento', () => {
  it('abrir e devolver não perde tradução, nota nem tradução completa', () => {
    const text = savedText({
      variants: [
        {
          id: '0190a000-0000-7000-8000-0000000000a1',
          label: '',
          audioFileId: null,
          fullTranslation: 'Eu sou Oliver.\n\nSou enfermeiro.',
          sentences: [
            {
              id: '0190a000-0000-7000-8000-0000000000b1',
              original: 'I am Oliver.',
              endsParagraph: true,
              translation: 'Eu sou Oliver.',
              note: 'a\nb',
              startMs: null,
              endMs: null,
            },
            {
              id: '0190a000-0000-7000-8000-0000000000b2',
              original: 'I am a nurse.',
              endsParagraph: true,
              translation: '',
              note: '',
              startMs: null,
              endMs: null,
            },
          ],
        },
      ],
    });
    const result = validate(valuesFromSource({ kind: 'edit', text }), { id: text.id, revision: text.revision });
    if (!result.ok) throw new Error('esperava válido');
    expect(result.input.variants[0]).toMatchObject({ fullTranslation: 'Eu sou Oliver.\n\nSou enfermeiro.' });
    expect(result.input.variants[0]?.sentences.map((s) => [s.translation, s.note])).toEqual([
      ['Eu sou Oliver.', 'a\nb'],
      ['', ''],
    ]);
  });

  it('dividir uma frase traduzida deixa a segunda parte sem tradução', () => {
    const list = [{ ...item('a', 'One two.', true), translation: 'Um dois.', note: 'n' }];
    const [first, second] = cutAt(list, 0, 0).sentences;
    expect([first?.translation, first?.note, second?.translation, second?.note]).toEqual(['Um dois.', 'n', '', '']);
  });
});

describe('needsDivision', () => {
  it('texto digitado que não é o das frases precisa dividir; o mesmo texto não', () => {
    const variant = { ...emptyVariant(), text: 'Hello there. Bye.' };
    expect(needsDivision(variant)).toBe(true);
    const divided = divideVariant(variant);
    expect(needsDivision(divided)).toBe(false);
    expect(needsDivision({ ...divided, mode: 'text', text: 'Hello there. Bye.' })).toBe(false);
    expect(needsDivision({ ...divided, mode: 'text', text: 'Hello there. Bye. Extra.' })).toBe(true);
    expect(needsDivision(emptyVariant())).toBe(false);
  });
});

describe('validate', () => {
  it('sem título: recusa e manda o foco ao título', () => {
    const result = validate(newValues(), base);
    expect(result).toMatchObject({ ok: false, focus: { field: 'title' }, errors: { title: 'Dê um título ao texto.' } });
  });

  it('texto não dividido: recusa, com a mensagem na variante e o foco no texto', () => {
    const values = newValues();
    const [variant] = values.variants;
    if (!variant) throw new Error('sem variante');
    const result = validate({ ...values, title: 'T', variants: [{ ...variant, text: 'Algo colado.' }] }, base);
    expect(result).toMatchObject({ ok: false, focus: { field: 'variantText', variantKey: variant.key } });
    if (result.ok) return;
    expect(result.errors.variants[variant.key]?.text).toBe('Divida o texto em frases antes de salvar.');
  });

  it('título e variante sem frases bastam; a fonte sem protocolo vai como digitada (o esquema completa)', () => {
    const result = validate({ ...newValues(), title: 'T', sourceUrl: 'exemplo.com' }, base);
    expect(result.ok).toBe(true);
  });

  it('fonte javascript: é recusada no campo da fonte', () => {
    const result = validate({ ...newValues(), title: 'T', sourceUrl: 'javascript:alert(1)' }, base);
    expect(result).toMatchObject({ ok: false, focus: { field: 'sourceUrl' } });
  });
});

describe('withPendingTag', () => {
  it('a tag digitada e não adicionada entra normalizada; repetida ou vazia não', () => {
    const values = { ...newValues(), tags: ['casa'], tagDraft: '#Vida Diária' };
    expect(withPendingTag(values, normalizeTag)).toMatchObject({ tags: ['casa', 'vida-diária'], tagDraft: '' });
    expect(withPendingTag({ ...values, tagDraft: 'Casa' }, normalizeTag).tags).toEqual(['casa']);
    const blank = { ...values, tagDraft: '   ' };
    expect(withPendingTag(blank, normalizeTag)).toBe(blank);
  });
});

describe('applyServerIds', () => {
  it('casa os IDs pela chave, mesmo com a lista mudada durante o envio, sem tocar no resto', () => {
    const sent: EditorValues = {
      ...newValues(),
      title: 'T',
      variants: [
        {
          ...emptyVariant(),
          mode: 'list',
          sentences: [item('a', 'One.'), item('b', 'Two.'), item('c', 'Three.', true)],
        },
      ],
    };
    const saved = echoSaved(validateInput(sent));
    // Durante o envio: "Two." foi apagada, "One." ganhou texto e uma frase nova entrou no começo.
    const current: EditorValues = {
      ...sent,
      title: 'T mudado',
      variants: [
        {
          ...(sent.variants[0] as (typeof sent.variants)[number]),
          sentences: [item('n', 'Nova.'), item('a', 'One mudada.'), item('c', 'Three.', true)],
        },
      ],
    };
    const result = applyServerIds(current, sent, saved);
    const ids = saved.variants[0]?.sentences.map((s) => s.id) ?? [];
    expect(result.title).toBe('T mudado');
    expect(result.variants[0]?.id).toBe(saved.variants[0]?.id);
    expect(result.variants[0]?.sentences.map((s) => [s.key, s.original, s.id])).toEqual([
      ['n', 'Nova.', undefined],
      ['a', 'One mudada.', ids[0]],
      ['c', 'Three.', ids[2]],
    ]);
  });

  describe('tempos descartados pelo servidor', () => {
    const AUDIO_OLD = '0190a000-0000-7000-8000-0000000000c1';
    const AUDIO_NEW = '0190a000-0000-7000-8000-0000000000c2';
    const setup = () => {
      const sent: EditorValues = {
        ...newValues(),
        title: 'T',
        variants: [
          {
            ...emptyVariant(),
            mode: 'list',
            audioFileId: AUDIO_OLD,
            sentences: [
              { ...item('a', 'One.'), startMs: 0, endMs: 900 },
              { ...item('b', 'Two.', true), startMs: 900, endMs: 1800 },
            ],
          },
        ],
      };
      const input = validateInput(sent);
      const echoed = echoSaved(input);
      const saved = {
        ...echoed,
        variants: echoed.variants.map((variant) => ({
          ...variant,
          audioFileId: AUDIO_NEW,
          sentences: variant.sentences.map((s) => ({ ...s, startMs: null, endMs: null })),
        })),
      };
      return { sent, saved };
    };

    it('envia os tempos e o áudio a que pertencem', () => {
      const { sent } = setup();
      const variant = validateInput(sent).variants[0];
      expect(variant?.audioFileId).toBe(AUDIO_OLD);
      expect(variant?.sentences.map((s) => [s.startMs, s.endMs])).toEqual([
        [0, 900],
        [900, 1800],
      ]);
    });

    it('guarda o que a resposta descartou: tira os tempos enviados e avisa na variante', () => {
      const { sent, saved } = setup();
      const result = applyServerIds(sent, sent, saved, [saved.variants[0]?.id ?? '']);
      const variant = result.variants[0];
      expect(variant?.timingsDiscarded).toBe(true);
      expect(variant?.audioFileId).toBe(AUDIO_NEW);
      expect(variant?.sentences.map((s) => [s.startMs, s.endMs])).toEqual([
        [null, null],
        [null, null],
      ]);
    });

    it('sem descarte, os tempos ficam e a variante não leva aviso', () => {
      const { sent, saved } = setup();
      const same = { ...saved, variants: saved.variants.map((v) => ({ ...v, audioFileId: AUDIO_OLD })) };
      const result = applyServerIds(sent, sent, same, []);
      expect(result.variants[0]?.timingsDiscarded).toBeUndefined();
      expect(result.variants[0]?.sentences.map((s) => s.endMs)).toEqual([900, 1800]);
    });

    it('marcação feita durante o envio não é apagada pelo descarte', () => {
      const { sent, saved } = setup();
      const current: EditorValues = {
        ...sent,
        variants: sent.variants.map((variant) => ({
          ...variant,
          sentences: [...variant.sentences, { ...item('c', 'Three.', true), startMs: 1800, endMs: 2500 }],
        })),
      };
      const result = applyServerIds(current, sent, saved, [saved.variants[0]?.id ?? '']);
      expect(result.variants[0]?.sentences.map((s) => [s.key, s.endMs])).toEqual([
        ['a', null],
        ['b', null],
        ['c', 2500],
      ]);
    });
  });
});

function validateInput(values: EditorValues) {
  const result = validate(values, base);
  if (!result.ok) throw new Error('esperava válido');
  return result.input;
}

describe('operações nas frases', () => {
  const list = () => [
    item('a', 'I am Oliver Grant.', false, 'id-a'),
    item('b', 'I am a nurse.', true, 'id-b'),
    item('c', 'Bye.', true),
  ];

  it('dividir a variante dá frases novas com chaves próprias e fim de parágrafo', () => {
    const result = divideVariant({ ...emptyVariant(), text: 'One. Two.\nThree.' });
    expect(result.mode).toBe('list');
    expect(result.sentences.map((s) => [s.original, s.endsParagraph, s.id])).toEqual([
      ['One.', false, undefined],
      ['Two.', true, undefined],
      ['Three.', true, undefined],
    ]);
    expect(new Set(result.sentences.map((s) => s.key)).size).toBe(3);
  });

  it('juntar com a anterior mantém chave e ID da primeira e o fim de parágrafo da segunda; o foco vai nela', () => {
    const result = mergeAt(list(), 1);
    expect(result.sentences.map((s) => [s.key, s.original, s.id, s.endsParagraph])).toEqual([
      ['a', 'I am Oliver Grant. I am a nurse.', 'id-a', true],
      ['c', 'Bye.', undefined, true],
    ]);
    expect(result.focusKey).toBe('a');
    expect(mergeAt(list(), 0).sentences).toEqual(list());
  });

  it('cortar depois de uma palavra: a primeira parte conserva chave e ID, a segunda é nova e herda o parágrafo', () => {
    const result = cutAt(list(), 1, 1);
    expect(result.sentences.map((s) => [s.original, s.id, s.endsParagraph])).toEqual([
      ['I am Oliver Grant.', 'id-a', false],
      ['I am', 'id-b', false],
      ['a nurse.', undefined, true],
      ['Bye.', undefined, true],
    ]);
    expect(result.sentences[1]?.key).toBe('b');
    expect(result.sentences[2]?.key).not.toBe('b');
    expect(result.focusKey).toBe('b');
  });

  it('cortar depois da última palavra não faz nada', () => {
    expect(cutAt(list(), 2, 0).sentences).toEqual(list());
  });

  it('editar troca o texto e mantém chave e ID; texto em branco não vale', () => {
    expect(editAt(list(), 0, '  Nova   frase. ').sentences[0]).toMatchObject({
      key: 'a',
      id: 'id-a',
      original: 'Nova frase.',
    });
    expect(editAt(list(), 0, '   ').sentences).toEqual(list());
  });

  it('apagar leva o foco à frase que ocupa o lugar, ou à anterior se era a última; apagar a última do parágrafo passa o fim', () => {
    const middle = removeAt(list(), 1);
    expect(middle.sentences.map((s) => [s.key, s.endsParagraph])).toEqual([
      ['a', true],
      ['c', true],
    ]);
    expect(middle.focusKey).toBe('c');
    expect(removeAt(list(), 2).focusKey).toBe('b');
    expect(removeAt([item('x', 'Só.')], 0)).toEqual({ sentences: [], focusKey: undefined });
  });
});

describe('passo 2: contagem e erros por campo', () => {
  const t = (translation: string) => ({ translation });

  it('só espaços conta como sem tradução', () => {
    expect(countTranslated([t('Oi'), t('   '), t(''), t(' Olá ')])).toBe(2);
  });

  it('a próxima sem tradução segue de onde parou e volta ao começo', () => {
    const list = [t('a'), t(''), t('c'), t('  ')];
    expect(nextUntranslated(list, -1)).toBe(1);
    expect(nextUntranslated(list, 1)).toBe(3);
    expect(nextUntranslated(list, 3)).toBe(1);
    expect(nextUntranslated([t('a'), t('b')], 0)).toBe(-1);
    expect(nextUntranslated([], -1)).toBe(-1);
  });

  it('o erro de tradução, nota e tradução completa vai ao campo certo, no passo 2', () => {
    const values = newValues();
    values.title = 'Título';
    const variant = values.variants[0];
    if (variant === undefined) throw new Error('sem variante');
    variant.fullTranslation = 'f'.repeat(30_001);
    variant.sentences = [
      { ...item('a', 'One.', true), translation: 'x'.repeat(2001) },
      { ...item('b', 'Two.', true), note: 'n'.repeat(2001) },
    ];
    const result = validate(values, base);
    if (result.ok) throw new Error('devia recusar');
    const errors = result.errors.variants[variant.key];
    expect(errors?.fullTranslation).toBe('A tradução completa passa de 30.000 caracteres (30.001).');
    expect(errors?.fields?.a?.translation).toBe('A tradução passa de 2.000 caracteres (2.001).');
    expect(errors?.fields?.b?.note).toBe('A nota passa de 2.000 caracteres (2.001).');
    expect(errors?.sentences).toBeUndefined();
    expect(result.focus).toEqual({ field: 'fullTranslation', variantKey: variant.key });
    expect(stepOf(result.focus)).toBe(2);
    expect(stepOf({ field: 'title' })).toBe(1);
  });
});

describe('?passo= da edição', () => {
  it.each([
    [{ passo: 2 }, { passo: 2 }],
    [{ passo: '2' }, { passo: 2 }],
    [{ passo: 3 }, { passo: 3 }],
    [{ passo: '3' }, { passo: 3 }],
    [{ passo: 4 }, {}],
    [{ passo: 1 }, {}],
    [{ passo: 'abc' }, {}],
    [{ passo: '' }, {}],
    [{}, {}],
    [
      { passo: 3, modo: 'marcar' },
      { passo: 3, modo: 'marcar' },
    ],
    [{ modo: 'marcar' }, { modo: 'marcar' }],
    [{ passo: 3, modo: 'outro' }, { passo: 3 }],
    [{ passo: 3, modo: 1 }, { passo: 3 }],
  ])('%j vira %j', (raw, expected) => {
    expect(editorSearch.parse(raw)).toEqual(expected);
  });
});

describe('marca "sugerida" nas operações nas frases', () => {
  const sentence = (key: string, translation: string, suggested?: boolean) => ({
    ...item(key, `Original ${key}.`, false),
    translation,
    ...(suggested === undefined ? {} : { suggested }),
  });

  it.each([
    ['sugerida + digitada', sentence('a', 'Sug.', true), sentence('b', 'Dig.'), false],
    ['digitada + sugerida', sentence('a', 'Dig.'), sentence('b', 'Sug.', true), false],
    ['sugerida + sugerida', sentence('a', 'Sug 1.', true), sentence('b', 'Sug 2.', true), true],
    ['sugerida + vazia', sentence('a', 'Sug.', true), sentence('b', ''), true],
    ['vazia + sugerida', sentence('a', ''), sentence('b', 'Sug.', true), true],
    ['digitada + vazia', sentence('a', 'Dig.'), sentence('b', ''), false],
    ['vazia + vazia', sentence('a', ''), sentence('b', ''), false],
  ])('juntar %s: marcada = %s', (_name, first, second, marked) => {
    const [merged] = mergeAt([first, second], 1).sentences;
    expect(merged?.suggested === true).toBe(marked);
  });

  it('juntar mantém o texto das duas traduções, marcada ou não', () => {
    const [merged] = mergeAt([sentence('a', 'Sug.', true), sentence('b', 'Dig.')], 1).sentences;
    expect(merged?.translation).toBe('Sug. Dig.');
  });

  it('corrigir o original não muda a marca nem cria marca em texto digitado', () => {
    const list = [sentence('a', 'Dig.'), sentence('b', 'Sug.', true)];
    const edited = editAt(list, 0, 'Outro original.').sentences;
    expect(edited.map((s) => s.suggested === true)).toEqual([false, true]);
  });

  it('dividir deixa a segunda parte sem marca e não cria marca em texto digitado', () => {
    const typed = cutAt([{ ...sentence('a', 'Dig.'), original: 'One two.' }], 0, 0).sentences;
    expect(typed.map((s) => s.suggested === true)).toEqual([false, false]);
    const suggested = cutAt([{ ...sentence('a', 'Sug.', true), original: 'One two.' }], 0, 0).sentences;
    expect(suggested.map((s) => s.suggested === true)).toEqual([true, false]);
  });
});

describe('C-02: tempos no editor', () => {
  const timedText = () =>
    savedText({
      variants: [
        {
          id: '0190a000-0000-7000-8000-0000000000a1',
          label: '',
          audioFileId: '0190a000-0000-7000-8000-0000000000c1',
          fullTranslation: '',
          sentences: [
            {
              id: '0190a000-0000-7000-8000-0000000000b1',
              original: 'One two three.',
              endsParagraph: false,
              translation: 'um',
              note: 'n',
              startMs: 100,
              endMs: 1500,
            },
            {
              id: '0190a000-0000-7000-8000-0000000000b2',
              original: 'Four.',
              endsParagraph: true,
              translation: '',
              note: '',
              startMs: 1500,
              endMs: 2500,
            },
          ],
        },
      ],
    });
  const loaded = () => valuesFromSource({ kind: 'edit', text: timedText() }).variants[0]?.sentences ?? [];

  it('abrir e enviar de volta não perde os tempos', () => {
    const text = timedText();
    const result = validate(valuesFromSource({ kind: 'edit', text }), { id: text.id, revision: text.revision });
    if (!result.ok) throw new Error('esperava válido');
    expect(result.input.variants[0]?.sentences.map((s) => [s.startMs, s.endMs])).toEqual([
      [100, 1500],
      [1500, 2500],
    ]);
  });

  it('corrigir a frase mantém o tempo; dividir zera as duas partes e as outras ficam', () => {
    expect(editAt(loaded(), 0, 'Corrigida.').sentences.map((s) => [s.startMs, s.endMs])).toEqual([
      [100, 1500],
      [1500, 2500],
    ]);
    expect(cutAt(loaded(), 0, 0).sentences.map((s) => [s.startMs, s.endMs])).toEqual([
      [null, null],
      [null, null],
      [1500, 2500],
    ]);
  });

  it('juntar e apagar seguem a regra do domínio', () => {
    expect(mergeAt(loaded(), 1).sentences.map((s) => [s.startMs, s.endMs])).toEqual([[100, 2500]]);
    expect(removeAt(loaded(), 0).sentences.map((s) => [s.startMs, s.endMs])).toEqual([[1500, 2500]]);
  });

  it('dividir de novo perde todos os tempos', () => {
    const variant = valuesFromSource({ kind: 'edit', text: timedText() }).variants[0];
    if (!variant) throw new Error('sem variante');
    const result = divideVariant({ ...variant, mode: 'text', text: 'One two. Three.' });
    expect(result.sentences.map((s) => [s.startMs, s.endMs])).toEqual([
      [null, null],
      [null, null],
    ]);
  });

  it('copiar a variante não leva os tempos', () => {
    const variant = valuesFromSource({ kind: 'edit', text: timedText() }).variants[0];
    if (!variant) throw new Error('sem variante');
    const { variants, newKey } = addVariant([variant], variant.key, { currentLabel: 'A', label: 'B', copy: true });
    const copy = variants.find((item) => item.key === newKey);
    expect(copy?.sentences.map((s) => s.original)).toEqual(['One two three.', 'Four.']);
    expect(copy?.sentences.map((s) => [s.startMs, s.endMs])).toEqual([
      [null, null],
      [null, null],
    ]);
    expect(variants[0]?.sentences.map((s) => s.startMs)).toEqual([100, 1500]);
  });
});

describe('C-12 da 1.11b: frase em edição ainda não aplicada', () => {
  const values = () => valuesFromSource({ kind: 'edit', text: savedText() });
  const draft = (text: string) => {
    const base = values();
    const variant = base.variants[0];
    const sentence = variant?.sentences[0];
    return {
      ...base,
      sentenceDraft: { variantKey: variant?.key ?? '', sentenceKey: sentence?.key ?? '', text },
    };
  };

  it('entra na frase e o rascunho sai', () => {
    const next = withPendingSentence(draft('  I am   Olivia. '));
    expect(next.variants[0]?.sentences.map((s) => s.original)).toEqual(['I am Olivia.', 'I am a nurse.']);
    expect(next.sentenceDraft).toBeNull();
  });

  it('texto igual ou vazio mantém as frases como estavam (a mesma lista)', () => {
    for (const text of ['I am Oliver.', '   ']) {
      const before = draft(text);
      const next = withPendingSentence(before);
      expect(next.variants).toBe(before.variants);
      expect(next.sentenceDraft).toBeNull();
    }
  });

  it('frase que não existe mais: só limpa; sem rascunho, nada muda', () => {
    const before = { ...values(), sentenceDraft: { variantKey: 'x', sentenceKey: 'y', text: 'Z' } };
    expect(withPendingSentence(before).variants).toBe(before.variants);
    const clean = values();
    expect(withPendingSentence(clean)).toBe(clean);
  });
});

describe('a marca da sugestão (spec 4.3)', () => {
  const marked = (key: string, startMs: number, timing?: SentenceItem['timing']): SentenceItem => ({
    ...item(key, `Frase ${key}.`),
    startMs,
    endMs: startMs + 1000,
    ...(timing === undefined ? {} : { timing }),
  });
  const variant = (sentences: SentenceItem[]) => ({ ...emptyVariant(), id: 'v', sentences });
  const marks = (sentences: readonly SentenceItem[]) => sentences.map((s) => s.timing);

  it('aplica só nas posições sugeridas; a duvidosa fica para conferir', () => {
    const before = [marked('a', 0), item('b', 'B.'), item('c', 'C.')];
    const after = applySuggestion(before, [
      { index: 1, startMs: 1000, endMs: 2000, doubtful: true },
      { index: 2, startMs: 2000, endMs: 3000, doubtful: false },
    ]);
    expect(after[0]).toBe(before[0]);
    expect(after.map((s) => [s.startMs, s.endMs, s.timing])).toEqual([
      [0, 1000, undefined],
      [1000, 2000, 'check'],
      [2000, 3000, 'suggested'],
    ]);
  });

  it('desfazer apaga os tempos das sugeridas, mesmo ajustadas, e de nenhuma outra', () => {
    const after = undoSuggestion([marked('a', 0), marked('b', 1500, 'suggested'), marked('c', 3000, 'check')]);
    expect(after.map((s) => [s.startMs, s.timing])).toEqual([
      [0, undefined],
      [null, undefined],
      [null, undefined],
    ]);
  });

  it('a conferida segue sugerida: conta no total e o desfazer a apaga', () => {
    const list = [marked('a', 0, 'confirmed'), marked('b', 1000, 'check')];
    expect(countSuggestion(list)).toEqual({ filled: 2, check: 1, confirmed: true, others: false });
    expect(undoSuggestion(list).map((s) => s.startMs)).toEqual([null, null]);
  });

  it('a marca sai quando a frase perde os tempos (recomeçar, desfazer da marcação)', () => {
    const variants = [variant([{ ...marked('a', 0, 'check'), startMs: null, endMs: null }, marked('b', 1, 'check')])];
    expect(marks(dropOrphanTiming(variants)[0]?.sentences ?? [])).toEqual([undefined, 'check']);
    const clean = [variant([marked('a', 0, 'suggested')])];
    expect(dropOrphanTiming(clean)[0]).toBe(clean[0]);
  });

  it('dividir, juntar, trocar o áudio e tempos descartados pelo servidor tiram a marca', () => {
    const two = [marked('a', 0, 'check'), marked('b', 1000, 'suggested')];
    expect(marks(mergeAt(two, 1).sentences)).toEqual([undefined]);
    const cut = cutAt([marked('a', 0, 'check')], 0, 0).sentences;
    expect(marks(cut)).toEqual([undefined, undefined]);
    expect(marks(withAudioReplaced([variant(two)], 'v', 'novo')[0]?.sentences ?? [])).toEqual([undefined, undefined]);
    const values = { ...newValues(), variants: [variant(two)] };
    const saved = savedText();
    const applied = applyServerIds(values, values, saved, [saved.variants[0]?.id ?? '']);
    expect(marks(applied.variants[0]?.sentences ?? [])).toEqual([undefined, undefined]);
  });

  it('a marca não vai ao servidor', () => {
    const input = toInput({ ...newValues(), variants: [variant([marked('a', 0, 'check')])] }, base);
    expect(input.variants[0]?.sentences[0]).not.toHaveProperty('timing');
  });

  it('conferir só vale sobre os mesmos tempos e o mesmo texto; a próxima a conferir dá a volta', () => {
    const list = [marked('a', 0, 'check'), marked('b', 1000, 'suggested'), marked('c', 2000, 'check')];
    const heard = { original: 'Frase a.', startMs: 0, endMs: 1000 };
    expect(confirmTiming(list, 'a', { ...heard, endMs: 900 })).toBe(list);
    expect(confirmTiming(list, 'a', { ...heard, original: 'Outra.' })).toBe(list);
    expect(marks(confirmTiming(list, 'a', heard))).toEqual(['confirmed', 'suggested', 'check']);
    expect([nextToCheck(list, -1), nextToCheck(list, 0), nextToCheck(list, 2)]).toEqual([0, 2, 0]);
    expect(nextToCheck([marked('a', 0)], -1)).toBe(-1);
  });
});
