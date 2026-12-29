import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { withPending } from '@/domain/review-pending';
import { buildReviewQueue, type DeckCard, type ScopedQueue } from '@/domain/review-queue';
import { cardEntityKeys } from '@/shared/lib/card-keys';
import {
  getReviewQueue,
  type ReviewQueueItem,
  useOnReviewDelivered,
  useReviewQueueState,
} from '@/shared/review/review-queue';
import { splitPending } from '@/shared/review/review-waiting';
import { reviewDeckQueryOptions } from './queries';

// A fila de hoje: o que o servidor leu mais o que este aparelho já respondeu, cortado pelos limites. O que a fila solta
// entre uma leitura e a seguinte segue descontado até o baralho novo chegar.
export function useReviewDeck() {
  const queryClient = useQueryClient();
  const query = useSuspenseQuery(reviewDeckQueryOptions());
  const { data } = query;
  useReviewQueueState();
  useOnReviewDelivered(() => {
    void queryClient.invalidateQueries({ queryKey: cardEntityKeys.deck });
    void queryClient.invalidateQueries({ queryKey: cardEntityKeys.stats });
  });
  const seen = useRef<{ data: unknown; items: Map<string, ReviewQueueItem> }>({ data: null, items: new Map() });
  if (seen.current.data !== data) seen.current = { data, items: new Map() };
  for (const item of [...data.pendingAtRead, ...(getReviewQueue()?.items() ?? [])])
    seen.current.items.set(item.id, item);
  const today = { day: data.day, startMs: Date.parse(data.dayStartIso), endMs: Date.parse(data.dayEndIso) };
  // Todo número da tela sai daqui: o mesmo `pool` e os mesmos `facts`, já com o que este aparelho respondeu.
  const { answers, undone } = splitPending([...seen.current.items.values()]);
  const { pool, facts } = withPending(data.pool, data.facts, answers, undone);
  const queueFor = (textIds: readonly string[] | null = null): ScopedQueue<DeckCard> =>
    buildReviewQueue(pool, facts, today, { limits: data.limits, textIds });
  return { ...query, deck: data, pool, facts, today, queueFor };
}
