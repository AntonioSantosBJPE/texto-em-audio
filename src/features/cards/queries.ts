import { type QueryKey, queryOptions } from '@tanstack/react-query';
import type { FreeDeck } from '@/domain/review-queue';
import { type FreeSearch, parseScope } from '@/domain/review-scope';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { readWithPendingReviews } from '@/shared/review/review-queue';
import {
  getCardStats,
  getFreeDeck,
  getHardCount,
  getHardSentences,
  getHardTraining,
  getReviewDeck,
} from './cards.server';

export const reviewDeckQueryOptions = () =>
  queryOptions({
    queryKey: cardEntityKeys.deck,
    // O que esperava na fila antes de ler vai junto: entregue durante a leitura, ainda é descontado.
    queryFn: () => readWithPendingReviews(() => getReviewDeck({ data: {} })),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });

// Estudo livre e treino dão a mesma sessão: o mesmo tipo nos dois deixa a fonte ser escolhida pela URL.
// Os cards do estudo livre são os da entrada: quem relê é o loader.
export const freeDeckQueryOptions = (numbers: readonly number[]) =>
  queryOptions<FreeDeck, Error, FreeDeck, QueryKey>({
    queryKey: cardEntityKeys.free(numbers),
    queryFn: async () =>
      numbers.length === 0
        ? { status: 'ok' as const, cards: [] }
        : await getFreeDeck({ data: { numbers: [...numbers] } }),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

// Os números são relidos a cada entrada, como o baralho; a tela não espera por eles.
export const cardStatsQueryOptions = () =>
  queryOptions({
    queryKey: cardEntityKeys.stats,
    queryFn: () => getCardStats(),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });

// A lista é a da entrada: quem relê é o loader e a entrega de uma resposta.
export const hardSentencesQueryOptions = () =>
  queryOptions({
    queryKey: cardEntityKeys.hard,
    queryFn: () => getHardSentences(),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });

export const hardCountQueryOptions = () =>
  queryOptions({
    queryKey: cardEntityKeys.hardCount,
    queryFn: () => getHardCount(),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });

export const hardTrainingQueryOptions = ({ tag, numbers }: { tag?: string; numbers?: readonly number[] }) =>
  queryOptions<FreeDeck, Error, FreeDeck, QueryKey>({
    queryKey: cardEntityKeys.hardTraining(tag ?? '', numbers ?? []),
    queryFn: () =>
      getHardTraining({ data: { ...(tag ? { tag } : {}), ...(numbers?.length ? { numbers: [...numbers] } : {}) } }),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

// O baralho de uma sessão de estudo livre, pela busca da URL: os textos marcados ou, com `dificeis`, o treino do filtro.
export function freeSessionQueryOptions(search: FreeSearch) {
  const scope = parseScope(search);
  const numbers = scope.kind === 'texts' ? scope.numbers : [];
  if (!search.dificeis) return freeDeckQueryOptions(numbers);
  return hardTrainingQueryOptions(scope.kind === 'tag' ? { tag: scope.tag } : { numbers });
}
