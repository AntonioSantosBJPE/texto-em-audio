import { queryOptions } from '@tanstack/react-query';
import type { Language } from '@/domain/settings';
import { wordKeys } from '@/shared/lib/word-keys';
import { journalMark } from './word-journal';
import {
  getDictionary,
  getTextWords,
  getTriage,
  getVocabularyByText,
  getWordDetail,
  getWordSentences,
} from './words.server';

// Cada leitura anota `mark` antes de pedir: o que o servidor confirmar depois disso é reaplicado por cima dela
// (`useLiveWords`). `staleTime: 0`: uma escolha muda contagens de várias telas.

export const textWordsQueryOptions = (textId: string) =>
  queryOptions({
    queryKey: wordKeys.text(textId),
    queryFn: async () => {
      const mark = journalMark();
      return { ...(await getTextWords({ data: { textId } })), mark };
    },
    retry: false,
    staleTime: 0,
  });

export const dictionaryQueryOptions = (language?: Language) =>
  queryOptions({
    queryKey: wordKeys.dictionary(language),
    queryFn: async () => {
      const mark = journalMark();
      return { ...(await getDictionary({ data: language ? { language } : {} })), mark };
    },
    retry: false,
    staleTime: 0,
  });

export const wordDetailQueryOptions = (language: Language, term: string) =>
  queryOptions({
    queryKey: wordKeys.detail(language, term),
    queryFn: async () => {
      const mark = journalMark();
      return { ...(await getWordDetail({ data: { language, term } })), mark };
    },
    retry: false,
    staleTime: 0,
  });

export const wordSentencesQueryOptions = (language: Language, term: string, page: number) =>
  queryOptions({
    queryKey: wordKeys.sentences(language, term, page),
    queryFn: () => getWordSentences({ data: { language, term, page } }),
    retry: false,
    staleTime: 0,
  });

// Os itens da triagem não mudam com as escolhas: o estado de cada um vem de `textWordsQueryOptions`.
export const triageQueryOptions = (textId: string) =>
  queryOptions({
    queryKey: wordKeys.triage(textId),
    queryFn: () => getTriage({ data: { textId } }),
    retry: false,
    staleTime: 0,
  });

// À parte da lista de textos, que não espera por ela (spec 4.8, D8).
export const vocabularyByTextQueryOptions = () =>
  queryOptions({
    queryKey: wordKeys.byText(),
    queryFn: () => getVocabularyByText(),
    retry: false,
    staleTime: 0,
  });
