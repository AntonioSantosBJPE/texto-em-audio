import type { QueryClient } from '@tanstack/react-query';
import { freeDeckQueryOptions } from './queries';
import { prepareReviewDelivery } from './review-delivery';

// O que o estudo livre precisa antes de aparecer: as filas com a conta e os cards dos textos. Sem o agendador.
export async function loadFreeDeck(queryClient: QueryClient, userId: string, numbers: readonly number[]) {
  prepareReviewDelivery(userId);
  await queryClient.fetchQuery({ ...freeDeckQueryOptions(numbers), staleTime: 0 });
}
