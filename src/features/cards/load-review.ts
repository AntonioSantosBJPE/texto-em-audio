import type { QueryClient } from '@tanstack/react-query';
import { loadScheduler } from '@/domain/review-schedule';
import { getReviewQueue } from '@/shared/review/review-queue';
import { reviewDeckQueryOptions } from './queries';
import { prepareReviewDelivery } from './review-delivery';

// O que as telas de cards precisam antes de aparecer (a rota importa isto sob demanda, fora da primeira tela do app; se
// não baixar, a rota mostra a falha com "Tentar de novo"): a fila de respostas com a conta, o que ela tinha enviado, o
// agendador (responder sem rede) e o baralho.
export async function loadReviewDeck(queryClient: QueryClient, userId: string): Promise<void> {
  prepareReviewDelivery(userId);
  await getReviewQueue()?.flush();
  await Promise.all([loadScheduler(), queryClient.fetchQuery({ ...reviewDeckQueryOptions(), staleTime: 0 })]);
}
