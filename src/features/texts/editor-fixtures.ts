import type { TextDocument } from '@/domain/texts';
import { newId } from '@/shared/lib/id';
import type { SaveTextInput } from './schemas';

// Documento gravado, para os testes da tela.
export function savedText(overrides: Partial<TextDocument> = {}): TextDocument {
  return {
    id: newId(),
    number: 7,
    revision: 1,
    title: 'Oliver Grant',
    sourceUrl: null,
    language: 'en',
    translationLanguage: 'pt-BR',
    phase: 'new',
    notes: '',
    tags: [],
    variants: [
      {
        id: newId(),
        label: '',
        fullTranslation: '',
        audioFileId: null,
        sentences: [
          {
            id: newId(),
            original: 'I am Oliver.',
            endsParagraph: false,
            translation: '',
            note: '',
            startMs: null,
            endMs: null,
          },
          {
            id: newId(),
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
    ...overrides,
  };
}

// O que o servidor devolveria ao gravar `input`: mantém os IDs que vieram e cria os que faltam.
export function echoSaved(input: SaveTextInput, number = 1): TextDocument {
  return {
    id: input.id,
    number,
    revision: input.revision + 1,
    title: input.title.trim(),
    sourceUrl: input.sourceUrl.trim() === '' ? null : input.sourceUrl.trim(),
    language: input.language,
    translationLanguage: input.translationLanguage,
    phase: 'new',
    notes: input.notes,
    tags: input.tags,
    variants: input.variants.map((variant) => ({
      id: variant.id ?? newId(),
      label: variant.label.trim(),
      fullTranslation: variant.fullTranslation,
      audioFileId: variant.audioFileId,
      sentences: variant.sentences.map((item) => ({
        id: item.id ?? newId(),
        original: item.original.trim(),
        endsParagraph: item.endsParagraph,
        translation: item.translation,
        note: item.note,
        startMs: item.startMs,
        endMs: item.endMs,
      })),
    })),
  };
}
