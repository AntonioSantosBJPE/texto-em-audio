import { queryOptions } from '@tanstack/react-query';
import type { PendingFact } from '@/domain/review-queue';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { getReviewQueue } from '@/shared/review/review-queue';
import { getCardStats, getFreeDeck, getReviewDeck } from './cards.server';

export const reviewDeckQueryOptions = () =>
  queryOptions({
    queryKey: cardEntityKeys.deck,
    // O que esperava na fila antes de ler vai junto: entregue durante a leitura, ainda é descontado.
    queryFn: async () => {
      const pendingAtRead: readonly PendingFact[] = getReviewQueue()?.items() ?? [];
      return { ...(await getReviewDeck({ data: {} })), pendingAtRead };
    },
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });

// Os cards do estudo livre são os da entrada: quem relê é o loader.
export const freeDeckQueryOptions = (numbers: readonly number[]) =>
  queryOptions({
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
