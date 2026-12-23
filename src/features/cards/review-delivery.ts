import { openDeviceQueue } from '@/shared/listen/use-device-queue';
import { configureReviewQueue, getReviewQueue } from '@/shared/review/review-queue';
import { recordReview } from './cards.server';

// O envio das respostas dos cards (spec 2.1b, D8). Fica fora da primeira tela: a casca do app importa sob demanda. Quem
// for responder espera este módulo antes, ou a fila não tem conta.
export function startReviewDelivery(userId: string): () => void {
  configureReviewQueue((answer) => recordReview({ data: answer }));
  return openDeviceQueue(getReviewQueue(), userId);
}
