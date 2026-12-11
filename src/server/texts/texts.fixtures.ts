import type { TextDocument, TextInput } from '@/domain/texts';
import { newId } from '@/shared/lib/id';

export function draft(overrides: Partial<TextInput> = {}): TextInput {
  return {
    id: newId(),
    revision: 0,
    title: 'Título',
    sourceUrl: null,
    language: 'en',
    translationLanguage: 'pt-BR',
    notes: '',
    tags: [],
    variants: [
      {
        audioFileId: null,
        label: '',
        fullTranslation: '',
        sentences: [
          { original: 'One.', endsParagraph: false, translation: '', note: '', startMs: null, endMs: null },
          { original: 'Two.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
          { original: 'Three.', endsParagraph: true, translation: '', note: '', startMs: null, endMs: null },
        ],
      },
    ],
    ...overrides,
  };
}

// Reenvia o documento gravado como entrada (a tela faz isso depois de salvar).
export function asInput(doc: TextDocument, overrides: Partial<TextInput> = {}): TextInput {
  return {
    id: doc.id,
    revision: doc.revision,
    title: doc.title,
    sourceUrl: doc.sourceUrl,
    language: doc.language,
    translationLanguage: doc.translationLanguage,
    notes: doc.notes,
    tags: [...doc.tags],
    variants: doc.variants.map((variant) => ({
      id: variant.id,
      audioFileId: variant.audioFileId,
      label: variant.label,
      fullTranslation: variant.fullTranslation,
      sentences: variant.sentences.map((item) => ({ ...item })),
    })),
    ...overrides,
  };
}
