import type { Language } from '@/domain/settings';

// Os dicionários de fora (spec 2.2, D27): só o termo vai no endereço.
const DICTIONARIES: Partial<Record<Language, readonly { name: string; url: string }[]>> = {
  en: [
    { name: 'Cambridge', url: 'https://dictionary.cambridge.org/dictionary/english/' },
    { name: 'Oxford Learner’s', url: 'https://www.oxfordlearnersdictionaries.com/definition/english/' },
  ],
  es: [{ name: 'RAE', url: 'https://dle.rae.es/' }],
  'pt-BR': [{ name: 'Priberam', url: 'https://dicionario.priberam.org/' }],
};

export const dictionaryLinks = (language: Language, term: string) =>
  (DICTIONARIES[language] ?? []).map(({ name, url }) => ({ name, href: url + encodeURIComponent(term) }));
