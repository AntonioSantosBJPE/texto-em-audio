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
        label: '',
        sentences: [
          { original: 'One.', endsParagraph: false },
          { original: 'Two.', endsParagraph: true },
          { original: 'Three.', endsParagraph: true },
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
      label: variant.label,
      sentences: variant.sentences.map((item) => ({ ...item })),
    })),
    ...overrides,
  };
}
