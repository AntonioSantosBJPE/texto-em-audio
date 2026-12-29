import { describe, expect, it } from 'vitest';
import { cardsSummary, isCardReady } from './cards';
import type { StudySentence, StudyVariant } from './study';

const sentence = (overrides: Partial<StudySentence> = {}): StudySentence => ({
  id: 'f',
  original: 'One.',
  endsParagraph: false,
  translation: 'Um.',
  note: '',
  startMs: 0,
  endMs: 1000,
  inCards: true,
  ...overrides,
});
const variant = (sentences: StudySentence[], audioFileId: string | null = 'a'): StudyVariant => ({
  id: 'v',
  label: '',
  audioFileId,
  audioDurationMs: audioFileId === null ? null : 5000,
  savedPosition: null,
  sentences,
});

describe('C-02: resumo dos cards da variante', () => {
  it('conta as frases nos cards e, só delas, as que esperam tradução ou marcação', () => {
    const summary = cardsSummary(
      variant([
        sentence(),
        sentence({ translation: '  ' }),
        sentence({ startMs: null, endMs: null }),
        sentence({ inCards: false, translation: '' }),
      ]),
    );
    expect(summary).toEqual({ total: 4, inCards: 3, waiting: 2 });
  });

  it('sem áudio, toda frase nos cards espera', () => {
    expect(cardsSummary(variant([sentence(), sentence()], null))).toEqual({ total: 2, inCards: 2, waiting: 2 });
  });
});

describe('2.1a D2: o card pronto para a revisão', () => {
  const full = { translation: 'Um.', hasAudio: true, startMs: 0, endMs: 1000 };

  it('Leitura pede só a tradução', () => {
    const bare = { translation: 'Um.', hasAudio: false, startMs: null, endMs: null };
    expect(isCardReady('reading', bare)).toBe(true);
    expect(isCardReady('reading', { ...full, translation: '  ' })).toBe(false);
  });

  it('Escuta pede tradução, áudio e um trecho com fim depois do início', () => {
    expect(isCardReady('listening', full)).toBe(true);
    for (const missing of [
      { translation: '' },
      { hasAudio: false },
      { startMs: null },
      { endMs: null },
      { endMs: 0 },
    ]) {
      expect(isCardReady('listening', { ...full, ...missing })).toBe(false);
    }
  });
});
