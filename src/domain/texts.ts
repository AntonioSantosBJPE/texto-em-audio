import type { SentenceDraft } from './sentences';
import type { Language } from './settings';
import type { IncompleteReason } from './text-list';

export const TITLE_MAX = 120;
export const SOURCE_URL_MAX = 2000;
export const TEXT_MAX_PER_VARIANT = 20_000;
export const SENTENCES_MAX_PER_VARIANT = 500;
export const NOTES_MAX = 20_000;
export const TRANSLATION_MAX = 2000;
export const SENTENCE_NOTE_MAX = 2000;
export const FULL_TRANSLATION_MAX = 30_000;
export const VARIANTS_MIN = 1;
export const VARIANTS_MAX = 4;
export const VARIANT_LABEL_MAX = 40;

export const PHASES = ['new', 'unraveling', 'practicing', 'mastering', 'done'] as const;
export type Phase = (typeof PHASES)[number];

export type VariantDraft = {
  id?: string | undefined;
  // O áudio a que os tempos das frases pertencem; o servidor confere com o atual da variante (spec 1.5, "Salvar").
  audioFileId: string | null;
  label: string;
  fullTranslation: string;
  sentences: SentenceDraft[];
};

// O que o cadastro envia no Salvar (já normalizado): o documento inteiro do texto.
export type TextInput = {
  id: string;
  // Versão em que a tela se baseou; 0 para texto novo.
  revision: number;
  title: string;
  sourceUrl: string | null;
  language: Language;
  translationLanguage: Language;
  notes: string;
  tags: string[];
  variants: VariantDraft[];
  // Frases cujos cards o usuário aceitou perder neste Salvar (spec 2.1a, D5); o servidor não apaga card fora daqui.
  cardsAcknowledged?: string[];
};

// Tradução da frase: uma linha só (quebra, com os espaços em volta, vira um espaço); só espaços é vazio.
// Uma sequência de espaços por vez: casar `\s*` em volta da quebra é quadrático numa sequência longa sem quebra.
export function normalizeTranslation(raw: string): string {
  return raw.replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? ' ' : run)).trim();
}

// Nota e tradução completa: as quebras ficam; só espaços é vazio.
export function normalizeMultiline(raw: string): string {
  return raw.trim() === '' ? '' : raw.replace(/\r\n?/g, '\n').trim();
}

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
// "localhost:3000" e "exemplo.com:8080" são host e porta, não um protocolo.
const HOST_AND_PORT = /^(?:localhost|[^/:\s]*\.[^/:\s]*):\d+(?:[/?#]|$)/i;

// Vazia vira `null`; sem protocolo completa com `https://`; só http(s). `undefined` quando não vale.
export function normalizeSourceUrl(raw: string): string | null | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (trimmed.length > SOURCE_URL_MAX || /\s/.test(trimmed)) return undefined;
  const withProtocol = HAS_SCHEME.test(trimmed) && !HOST_AND_PORT.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.hostname === '') return undefined;
    return withProtocol;
  } catch {
    return undefined;
  }
}

export function sentencesTextLength(sentences: readonly SentenceDraft[]): number {
  return sentences.reduce((total, sentence) => total + sentence.original.length, 0);
}

const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export type VariantLabelProblem = { index: number; problem: 'empty' | 'repeated' };

// Uma variante só pode ter nome vazio; com mais de uma o nome é obrigatório e não se repete.
export function variantLabelProblems(labels: readonly string[]): VariantLabelProblem[] {
  if (labels.length < 2) return [];
  const problems: VariantLabelProblem[] = [];
  labels.forEach((label, index) => {
    if (label.trim() === '') problems.push({ index, problem: 'empty' });
    else if (labels.slice(0, index).some((other) => sameLabel(other, label)))
      problems.push({ index, problem: 'repeated' });
  });
  return problems;
}

export type SentenceDocument = {
  id: string;
  original: string;
  endsParagraph: boolean;
  translation: string;
  note: string;
  startMs: number | null;
  endMs: number | null;
};
export type VariantDocument = {
  id: string;
  label: string;
  fullTranslation: string;
  // O áudio atual da variante, a que os tempos pertencem.
  audioFileId: string | null;
  sentences: SentenceDocument[];
};

// O texto como está gravado: o que o servidor devolve ao ler e ao salvar.
export type TextDocument = {
  id: string;
  number: number;
  revision: number;
  title: string;
  sourceUrl: string | null;
  language: Language;
  translationLanguage: Language;
  phase: Phase;
  notes: string;
  tags: string[];
  variants: VariantDocument[];
};

export type TextSummary = {
  id: string;
  number: number;
  title: string;
  phase: Phase;
  tags: string[];
  // Frases da primeira variante.
  sentenceCount: number;
  // O primeiro que falta: frases, áudio, depois marcação (ver `incompleteReason`); null quando está completo.
  incompleteReason: IncompleteReason | null;
  archived: boolean;
  // ISO 8601.
  createdAt: string;
  // Escutas do texto, somando as variantes, e o horário (ISO 8601) da mais recente; `null` sem escuta.
  listens: number;
  lastListenAt: string | null;
  // O maior entre a última escuta e o fim da última sessão de estudo (qualquer modo); `null` sem nenhum dos dois. Dá a
  // ordem "Estudados recentemente" na lista e na Hoje.
  lastStudiedAt: string | null;
  // Tem escuta ou mudança de fase gravada: o servidor não deixa apagar (só arquivar).
  hasHistory: boolean;
};
