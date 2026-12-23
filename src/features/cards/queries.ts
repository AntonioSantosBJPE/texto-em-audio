import { queryOptions } from '@tanstack/react-query';
import type { PendingReview } from '@/domain/review-queue';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { getReviewQueue } from '@/shared/review/review-queue';
import { getReviewDeck } from './cards.server';

export const reviewDeckQueryOptions = () =>
  queryOptions({
    queryKey: cardEntityKeys.deck,
    // O que esperava na fila antes de ler vai junto: entregue durante a leitura, ainda é descontado.
    queryFn: async () => {
      const pendingAtRead: readonly PendingReview[] = getReviewQueue()?.items() ?? [];
      return { ...(await getReviewDeck({ data: {} })), pendingAtRead };
    },
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
