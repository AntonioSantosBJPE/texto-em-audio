import type { Language } from '../settings';

// O que `getTriage` devolve (spec 2.2, D13).

export type TriageSentence = {
  id: string;
  variantId: string;
  original: string;
  translation: string;
  startMs: number | null;
  endMs: number | null;
  hasAudio: boolean;
  inCards: boolean;
};

export type TriageItem = {
  // A unidade: a base, quando a palavra do texto é uma forma.
  term: string;
  // A frase da primeira aparição, com o trecho (do termo que apareceu) nela.
  sentence: TriageSentence;
  start: number;
  end: number;
  // Vezes da unidade no texto, sem repetir frases iguais (D6).
  times: number;
  suggestIgnore: boolean;
  suggestBase: string | null;
};

export type TriageResult =
  | { status: 'not-found' }
  | {
      status: 'found';
      number: number;
      title: string;
      language: Language;
      translationLanguage: Language;
      items: TriageItem[];
    };
