import type { FreeSearch } from '@/domain/review-scope';
import { getReviewQueue } from '@/shared/review/review-queue';
import { type CardsLoad, keepHeld } from './held-session';
import { freeSessionQueryOptions } from './queries';
import { prepareReviewDelivery } from './review-delivery';

// O que o estudo livre precisa antes de aparecer: as filas com a conta e os cards dos textos ou do treino. Sem o agendador.
export async function loadFreeDeck({ context, deps, location, preload }: CardsLoad & { deps: FreeSearch }) {
  const { queryClient, user } = context;
  const userId = user.id;
  prepareReviewDelivery(userId);
  if (keepHeld('free', userId, { entry: location?.state.__TSR_key, preload })) return;
  // Quem é difícil sai das respostas da revisão: as que esperam vão antes (spec 4.4, D9).
  if (deps.dificeis) await getReviewQueue()?.flush();
  await queryClient.fetchQuery({ ...freeSessionQueryOptions(deps), staleTime: 0 });
}
