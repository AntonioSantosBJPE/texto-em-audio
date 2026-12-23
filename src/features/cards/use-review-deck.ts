import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { buildReviewQueue, type PendingFact, withPending } from '@/domain/review-queue';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import { getReviewQueue, useOnReviewDelivered, useReviewQueueState } from '@/shared/review/review-queue';
import { reviewDeckQueryOptions } from './queries';

// A fila de hoje: o que o servidor leu mais o que este aparelho já respondeu, cortado pelos limites. O que a fila solta
// entre uma leitura e a seguinte segue descontado até o baralho novo chegar.
export function useReviewDeck() {
  const queryClient = useQueryClient();
  const query = useSuspenseQuery(reviewDeckQueryOptions());
  const { data } = query;
  useReviewQueueState();
  useOnReviewDelivered(() => void queryClient.invalidateQueries({ queryKey: cardEntityKeys.deck }));
  const seen = useRef<{ data: unknown; items: Map<string, PendingFact> }>({ data: null, items: new Map() });
  if (seen.current.data !== data) seen.current = { data, items: new Map() };
  for (const item of [...data.pendingAtRead, ...(getReviewQueue()?.items() ?? [])])
    seen.current.items.set(item.id, item);
  const window = { day: data.day, startMs: Date.parse(data.dayStartIso), endMs: Date.parse(data.dayEndIso) };
  const { pool, facts } = withPending(data.pool, data.facts, [...seen.current.items.values()]);
  return { ...query, deck: data, queue: buildReviewQueue(pool, facts, window, { limits: data.limits }) };
}
