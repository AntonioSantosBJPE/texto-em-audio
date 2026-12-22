import { describe, expect, it } from 'vitest';
import { newId } from '@/shared/lib/id';
import { saveTextInput } from './schemas';

const AUDIO = '0190a000-0000-7000-8000-0000000000c1';
const sentence = (extra: Record<string, unknown> = {}) => ({
  original: 'One.',
  endsParagraph: true,
  translation: '',
  note: '',
  startMs: null,
  endMs: null,
  ...extra,
});
const input = (variant: Record<string, unknown> = {}) => ({
  id: newId(),
  revision: 0,
  title: 'T',
  sourceUrl: '',
  language: 'en',
  translationLanguage: 'pt-BR',
  notes: '',
  tags: [],
  variants: [{ audioFileId: null, label: '', fullTranslation: '', sentences: [sentence()], ...variant }],
});

describe('C-04: tempos no esquema do Salvar', () => {
  it('aceita sem tempo e com tempos de um áudio', () => {
    expect(saveTextInput.safeParse(input()).success).toBe(true);
    const marked = input({ audioFileId: AUDIO, sentences: [sentence({ startMs: 0, endMs: 900 })] });
    expect(saveTextInput.safeParse(marked).success).toBe(true);
  });

  it('recusa o envio sem os campos novos (app antigo)', () => {
    const noAudio = input();
    delete (noAudio.variants[0] as Record<string, unknown>).audioFileId;
    expect(saveTextInput.safeParse(noAudio).success).toBe(false);
    for (const field of ['startMs', 'endMs']) {
      const old = input();
      const target = old.variants[0]?.sentences[0];
      if (target === undefined) throw new Error('sem frase');
      delete (target as Record<string, unknown>)[field];
      expect(saveTextInput.safeParse(old).success).toBe(false);
    }
  });

  it.each([
    ['pela metade', { startMs: 0, endMs: null }, AUDIO],
    ['fim antes do início', { startMs: 900, endMs: 100 }, AUDIO],
    ['com áudio nulo', { startMs: 0, endMs: 900 }, null],
  ])('recusa tempo %s', (_name, times, audioFileId) => {
    const result = saveTextInput.safeParse(input({ audioFileId, sentences: [sentence(times)] }));
    expect(result.success).toBe(false);
  });

  it('recusa frases sobrepostas', () => {
    const overlapping = input({
      audioFileId: AUDIO,
      sentences: [sentence({ startMs: 0, endMs: 900 }), sentence({ startMs: 800, endMs: 1500 })],
    });
    expect(saveTextInput.safeParse(overlapping).success).toBe(false);
  });
});

describe('C-02: limite cru antes de normalizar', () => {
  // Só espaços em volta: depois de normalizar o valor valeria, então a recusa prova que o limite é o do cru.
  const padded = (length: number, value = 'a') => `${' '.repeat(length)}${value}`;
  const messages = (value: unknown) => {
    const result = saveTextInput.safeParse(value);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };
  const rawOver = (max: number) => max * 2 + 1001;

  it.each([
    [
      'tradução da frase',
      input({ sentences: [sentence({ translation: padded(rawOver(2000)) })] }),
      'A tradução da frase aceita até 2 mil caracteres.',
    ],
    [
      'nota da frase',
      input({ sentences: [sentence({ note: padded(rawOver(2000)) })] }),
      'A nota da frase aceita até 2 mil caracteres.',
    ],
    [
      'tradução completa',
      input({ fullTranslation: padded(rawOver(30_000)) }),
      'A tradução completa aceita até 30 mil caracteres.',
    ],
    [
      'texto da frase',
      input({ sentences: [sentence({ original: padded(rawOver(20_000)) })] }),
      'O texto passa de 20 mil caracteres por variante.',
    ],
    ['título', { ...input(), title: padded(rawOver(120)) }, 'O título aceita até 120 caracteres.'],
    ['nome da variante', input({ label: padded(rawOver(40)) }), 'O nome da variante aceita até 40 caracteres.'],
    [
      'endereço',
      { ...input(), sourceUrl: padded(rawOver(2000), 'a.com') },
      'Informe um endereço http ou https válido.',
    ],
    ['tag', { ...input(), tags: [padded(rawOver(30))] }, 'Tag inválida.'],
  ])('recusa %s acima do limite cru', (_name, value, message) => {
    expect(messages(value)).toContain(message);
  });

  it('aceita a folga de espaços que a normalização remove', () => {
    const value = {
      ...input({ sentences: [sentence({ original: padded(500, 'One.'), translation: padded(500, 'Um.') })] }),
      title: padded(500, 'T'),
      tags: [padded(500)],
    };
    const result = saveTextInput.safeParse(value);
    expect(result.success).toBe(true);
    expect(result.data?.title).toBe('T');
    expect(result.data?.variants[0]?.sentences[0]?.translation).toBe('Um.');
  });

  it('1 MB de espaços numa tradução é recusado em menos de 100 ms', () => {
    const value = input({ sentences: [sentence({ translation: `a${' '.repeat(1_000_000)}b` })] });
    const start = performance.now();
    expect(saveTextInput.safeParse(value).success).toBe(false);
    expect(performance.now() - start).toBeLessThan(100);
  });

  it.each([
    ['frases', input({ sentences: Array(501).fill({}) }), ['Cada variante aceita até 500 frases.']],
    ['tags', { ...input(), tags: Array(11).fill(5) }, ['Use até 10 tags.']],
    ['variantes', { ...input(), variants: Array(5).fill({}) }, ['Use até 4 variantes.']],
  ])('vetor de %s acima do máximo não processa os elementos', (_name, value, expected) => {
    expect(messages(value)).toEqual(expected);
  });
});
