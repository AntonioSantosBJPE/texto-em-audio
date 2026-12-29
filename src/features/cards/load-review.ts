import { NEW_CARD_STATE, scheduleReview } from '@/domain/review-schedule';
import { getReviewQueue } from '@/shared/review/review-queue';
import { type CardsLoad, keepHeld } from './held-session';
import { reviewDeckQueryOptions } from './queries';
import { prepareReviewDelivery } from './review-delivery';

// A biblioteca só baixa o modelo na primeira conta, não ao montar o agendador: uma conta de ensaio deixa a revelação
// pronta para quando não houver rede.
function warmScheduler() {
  const now = new Date().toISOString();
  return scheduleReview({ ...NEW_CARD_STATE, cardId: 'ensaio', createdAt: now }, 3, now);
}

// O que as telas de cards precisam antes de aparecer (a rota importa isto sob demanda, fora da primeira tela do app; se
// não baixar, a rota mostra a falha com "Tentar de novo"): a fila de respostas com a conta, o que ela tinha enviado, o
// agendador (responder sem rede) e o baralho.
export async function loadReviewDeck({ context, location, preload }: CardsLoad): Promise<void> {
  const { queryClient, user } = context;
  const userId = user.id;
  prepareReviewDelivery(userId);
  // Com sessão a continuar não se envia nem se relê antes: ela volta como estava, também sem rede.
  const entry = location?.state.__TSR_key;
  if (keepHeld('review', userId, { entry, preload })) return;
  await getReviewQueue()?.flush();
  await Promise.all([warmScheduler(), queryClient.fetchQuery({ ...reviewDeckQueryOptions(), staleTime: 0 })]);
}
