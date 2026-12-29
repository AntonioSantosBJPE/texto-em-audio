import type { HardList, HardRow, HardText } from '@/domain/hard-sentences';
import { newId } from '@/shared/lib/id';

export function hardRow(position: number, overrides: Partial<HardRow> = {}): HardRow {
  return {
    sentenceId: newId(),
    textId: 'text-1',
    variantId: 'variant-1',
    textNumber: 1,
    textTitle: 'Oliver Grant',
    language: 'en',
    translationLanguage: 'pt-BR',
    sentencePosition: position,
    original: `Sentence number ${position}.`,
    translation: `Frase número ${position}.`,
    startMs: position * 1000,
    endMs: position * 1000 + 800,
    hasAudio: true,
    kinds: [{ kind: 'listening', cardId: newId(), errors: 2, cleared: false }],
    ...overrides,
  };
}

export const hardRows = (count: number, overrides: Partial<HardRow> = {}): HardRow[] =>
  Array.from({ length: count }, (_, index) => hardRow(index, overrides));

export const hardText = (number: number, tags: string[] = []): HardText => ({
  textId: `text-${number}`,
  number,
  title: `Texto ${number}`,
  tags,
});

export const hardList = (rows: HardRow[], overrides: Partial<HardList> = {}): HardList => ({
  status: 'ok',
  rows,
  texts: [hardText(1)],
  enough: true,
  ...overrides,
});
