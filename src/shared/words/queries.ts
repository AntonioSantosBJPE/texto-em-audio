import { queryOptions } from '@tanstack/react-query';
import type { Language } from '@/domain/settings';
import { wordKeys } from '@/shared/lib/word-keys';
import { createWordDelivery } from './word-delivery';
import { journalMark } from './word-queue';
import { applyWordOp, getDictionary, getTextWords } from './words.server';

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

// Liga o envio das escolhas da conta; devolve o desligamento.
export const startWordDelivery = createWordDelivery((data) => applyWordOp({ data }));
