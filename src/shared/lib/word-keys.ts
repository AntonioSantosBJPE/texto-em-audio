import type { Language } from '@/domain/settings';

// Tudo sob `['words']`: uma escolha muda contagens de várias telas, e entregar ou apagar texto atinge todas por prefixo.
export const wordKeys = {
  all: ['words'] as const,
  text: (textId: string) => ['words', 'text', textId] as const,
  // Sem idioma, o padrão de Ajustes (quem decide é o servidor).
  dictionary: (language?: Language) => ['words', 'dictionary', language ?? 'default'] as const,
  detail: (language: Language, term: string) => ['words', 'detail', language, term] as const,
  // Todas as páginas de frases de uma palavra.
  sentencesOf: (language: Language, term: string) => ['words', 'sentences', language, term] as const,
  sentences: (language: Language, term: string, page: number) =>
    [...wordKeys.sentencesOf(language, term), page] as const,
  triage: (textId: string) => ['words', 'triage', textId] as const,
  // Os totais de cada texto, para a lista.
  byText: () => ['words', 'by-text'] as const,
};
