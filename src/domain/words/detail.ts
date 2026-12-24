import type { Language } from '../settings';
import type { WordStatus } from './count';
import type { Word, WordSource } from './ops';

// O que o detalhe de uma palavra e as frases dela trazem do servidor (spec 2.2, D26).

export type WordEvent = {
  kind: 'status' | 'group' | 'ungroup';
  from: WordStatus;
  to: WordStatus;
  // A base de quem se agrupou ou se separou.
  baseTerm: string | null;
  // A palavra do evento: numa base, pode ser uma forma que entrou ou saiu.
  term: string;
  source: WordSource;
  at: string;
};

export type WordDetail =
  | { status: 'not-found' }
  | {
      status: 'found';
      word: Word & { note: string };
      forms: Word[];
      // Do grupo, na base; na forma, só dela.
      texts: number;
      sentences: number;
      history: WordEvent[];
    };

export type WordSentence = {
  sentenceId: string;
  textId: string;
  number: number;
  title: string;
  variantId: string;
  original: string;
  translation: string;
  translationLanguage: Language;
  startMs: number | null;
  endMs: number | null;
  hasAudio: boolean;
  inCards: boolean;
};

export type WordSentences = { total: number; items: WordSentence[] };
