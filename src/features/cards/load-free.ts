import { parseScope, type ScopeParams } from '@/domain/review-scope';
import { type CardsLoad, keepHeld } from './held-session';
import { freeDeckQueryOptions } from './queries';
import { prepareReviewDelivery } from './review-delivery';

// O que o estudo livre precisa antes de aparecer: as filas com a conta e os cards dos textos. Sem o agendador.
export async function loadFreeDeck({
  context,
  deps,
  location,
  preload,
}: CardsLoad & { deps: { textos?: ScopeParams['textos'] } }) {
  const { queryClient, user } = context;
  const userId = user.id;
  const scope = parseScope(deps);
  const numbers = scope.kind === 'texts' ? scope.numbers : [];
  prepareReviewDelivery(userId);
  if (keepHeld('free', userId, { entry: location?.state.__TSR_key, preload })) return;
  await queryClient.fetchQuery({ ...freeDeckQueryOptions(numbers), staleTime: 0 });
}
