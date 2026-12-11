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
