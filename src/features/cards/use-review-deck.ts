import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { applyPending, type PendingReview } from '@/domain/review-queue';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { getReviewQueue, useOnReviewDelivered, useReviewQueueState } from '@/shared/review/review-queue';
import { reviewDeckQueryOptions } from './queries';

// O baralho do servidor menos o que este aparelho já respondeu. O que a fila solta entre uma leitura e a seguinte segue
// descontado até o baralho novo chegar.
export function useReviewDeck() {
  const queryClient = useQueryClient();
  const query = useSuspenseQuery(reviewDeckQueryOptions());
  const { data } = query;
  useReviewQueueState();
  useOnReviewDelivered(() => void queryClient.invalidateQueries({ queryKey: cardEntityKeys.deck }));
  const seen = useRef<{ data: unknown; items: Map<string, PendingReview> }>({ data: null, items: new Map() });
  if (seen.current.data !== data) seen.current = { data, items: new Map() };
  const current: readonly (PendingReview & { id?: string })[] = [
    ...data.pendingAtRead,
    ...(getReviewQueue()?.items() ?? []),
  ];
  for (const item of current) seen.current.items.set(`${item.cardId}:${item.round}`, item);
  const window = { day: data.day, startMs: Date.parse(data.dayStartIso), endMs: Date.parse(data.dayEndIso) };
  return { ...query, deck: data, queue: applyPending(data, [...seen.current.items.values()], window) };
}
